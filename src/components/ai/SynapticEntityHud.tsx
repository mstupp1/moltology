import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowUpRight,
  ChevronUp,
  History,
  Maximize2,
  Minus,
  ScrollText,
  Shield,
  UserPlus,
  X,
} from 'lucide-react'
import {
  MessageContent,
  MessageCopyButton,
  MessageResponse,
  MessageRetryButton,
  MessageThinkingDots,
  withStreamingCursor,
} from '../ai-elements/message'
import { DEFAULT_PROMPT_SHORTCUTS, type PromptIdeaGroup, type PromptShortcut } from './oracle-starters'
import type { OracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'
import type { OracleReadItem } from '@/lib/oracle-reads'
import { OracleReadCards } from './OracleReadCards'
import { ORACLE_GUEST_LIMITS } from '@/lib/ai/usage-limits'
import { HorizontalScroll } from '@/components/ui/HorizontalScroll'
import { pillTabClass } from '@/components/ui/pillTab'
import { BenthicCTAButton } from '../hud/BenthicCTAButton'
import { OracleCoreGlyph } from './OracleCoreGlyph'

const LazySynapticEntityCanvas = React.lazy(() =>
  import('./SynapticEntityCanvas').then((m) => ({ default: m.SynapticEntityCanvas }))
)

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

function plainPreviewText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~>#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface EntityHudMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  isGuest?: boolean
  failedError?: string
  stopped?: boolean
  skill?: { id: string; name: string }
  reads?: OracleReadItem[]
}

export interface SynapticEntityHudProps {
  bridge: OracleEntityBridge
  messages: EntityHudMessage[]
  isSending: boolean
  isGuest: boolean
  isPhone: boolean
  isCompact?: boolean
  isNarrow?: boolean
  isNewChat: boolean
  disabled?: boolean
  signedIn?: boolean
  hasEarlierMessages?: boolean
  shortcuts?: PromptShortcut[]
  moreIdeas?: PromptIdeaGroup[]
  onSubmitShortcut: (data: { text: string }) => void
  onOpenFullConversation?: () => void
  onRetryFailed: (failedId: string) => void
  onEditFailed: (failedId: string) => void
  onOpenAuthModal: () => void
  composer: React.ReactNode
  /**
   * Hold the 3D canvas back this long (while the dive-in opens the view) and show a
   * cheap still of the core instead, so building the scene never stutters the motion.
   */
  deferCanvasMs?: number
  /** On a fresh core view, one quiet chip to pick the latest chat back up. */
  continueChat?: { title: string; onOpen: () => void } | null
  /** Incrementing this minimizes the live reply card when the member goes to type a reply. */
  minimizeSignal?: number
}

/** The core's diameter on every surface, unless the open space is shorter. */
export const CORE_SIZE_PX = 240
/** The drawn square is this many core widths across, so the rings and glow fit. */
const CORE_BOX_SCALE = 2.4

export interface CoreBox {
  /** Core diameter in pixels. */
  size: number
  /** Side of the square canvas around it. */
  side: number
  /** Center of the core, in the HUD's coordinates. */
  cx: number
  cy: number
}

/** Where and how big to draw the core inside a HUD of this size. */
export function computeCoreBox(width: number, height: number, space: { top: number; height: number }): CoreBox {
  const open = space.height > 0 ? space.height : height * 0.5
  // Leave room for the two poles of the halo. In short spaces, bring the
  // square's radial fade in too, so the orbits recede before the prompt text.
  const size = Math.round(Math.min(CORE_SIZE_PX, open * 0.8, width * 0.7))
  const side = Math.round(Math.min(size * CORE_BOX_SCALE, width, (open * 4) / 3))
  const cy = space.height > 0 ? space.top + space.height / 2 : height / 2
  return { size, side, cx: width / 2, cy }
}

export const SynapticEntityHud: React.FC<SynapticEntityHudProps> = ({
  bridge,
  messages,
  isSending,
  isGuest,
  isPhone,
  isCompact = false,
  isNarrow = false,
  isNewChat,
  disabled = false,
  signedIn = false,
  hasEarlierMessages = false,
  shortcuts = DEFAULT_PROMPT_SHORTCUTS,
  moreIdeas = [],
  onSubmitShortcut,
  onOpenFullConversation,
  onRetryFailed,
  onEditFailed,
  onOpenAuthModal,
  composer,
  deferCanvasMs = 0,
  continueChat = null,
  minimizeSignal = 0,
}) => {
  // Read once at mount: later prop changes must not unmount a running canvas.
  const [canvasReady, setCanvasReady] = useState(() => deferCanvasMs <= 0)
  const [stillVisible, setStillVisible] = useState(true)
  const [painted, setPainted] = useState(false)
  const onFirstFrame = React.useCallback(() => setPainted(true), [])
  const deferMsRef = useRef(deferCanvasMs)
  useEffect(() => {
    if (canvasReady) return
    const show = window.setTimeout(() => setCanvasReady(true), deferMsRef.current)
    return () => window.clearTimeout(show)
  }, [canvasReady])
  useEffect(() => {
    if (!painted || !stillVisible) return
    // Remove the still after its first-frame crossfade (see .oracle-core-ignite-out).
    const hide = window.setTimeout(() => setStillVisible(false), 240)
    return () => window.clearTimeout(hide)
  }, [painted, stillVisible])

  const [startView, setStartView] = useState<'suggested' | 'ideas'>('suggested')
  const [ideaTab, setIdeaTab] = useState(0)
  const [isCaptionMinimized, setIsCaptionMinimized] = useState(false)
  const [hudHeight, setHudHeight] = useState(0)
  const liveScrollRef = useRef<HTMLDivElement>(null)
  // The open space between the top controls and the lower HUD; phones center the core in it.
  const coreSpaceRef = useRef<HTMLDivElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)
  const stickLiveBottomRef = useRef(true)
  const moreIdeasTriggerRef = useRef<HTMLButtonElement>(null)
  const ideasActiveTabRef = useRef<HTMLButtonElement>(null)
  const restoreIdeasFocusRef = useRef(false)

  useEffect(() => {
    if (!isNewChat) {
      restoreIdeasFocusRef.current = false
      setStartView('suggested')
    }
  }, [isNewChat])

  const ideaGroup = moreIdeas.length > 0 ? moreIdeas[Math.min(ideaTab, moreIdeas.length - 1)] : undefined
  const showIdeas = isNewChat && startView === 'ideas' && Boolean(ideaGroup)
  const ideasMaxHeight = hudHeight ? Math.max(120, Math.min(340, Math.round(hudHeight - 140))) : 320

  const closeMoreIdeas = React.useCallback((restoreFocus = true) => {
    restoreIdeasFocusRef.current = restoreFocus
    setStartView('suggested')
  }, [])

  useEffect(() => {
    if (showIdeas) {
      ideasActiveTabRef.current?.focus()
      return
    }
    if (restoreIdeasFocusRef.current) {
      restoreIdeasFocusRef.current = false
      moreIdeasTriggerRef.current?.focus()
    }
  }, [showIdeas])

  useEffect(() => {
    if (!showIdeas) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== 'Escape') return
      const target = e.target as HTMLElement | null
      if (target?.closest?.('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')) return
      e.preventDefault()
      closeMoreIdeas(true)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [showIdeas, closeMoreIdeas])

  const handleHudKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!showIdeas || e.key !== 'Escape' || e.defaultPrevented) return
    const target = e.target as HTMLElement | null
    if (target?.closest?.('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')) return
    e.preventDefault()
    e.stopPropagation()
    closeMoreIdeas(true)
  }

  // One core size everywhere (~240px), smaller only when the open space is too short,
  // centered in that space. The canvas is a square around it, not the whole panel.
  const [coreBox, setCoreBox] = useState<CoreBox | null>(null)
  useLayoutEffect(() => {
    const hud = hudRef.current
    const space = coreSpaceRef.current
    if (!hud || !space) return
    const measure = () => {
      const frame = hud.getBoundingClientRect()
      const box = space.getBoundingClientRect()
      const nextHeight = Math.round(frame.height)
      setHudHeight((prev) => (prev === nextHeight ? prev : nextHeight))
      const next = computeCoreBox(frame.width, frame.height, {
        top: box.top - frame.top,
        height: box.height,
      })
      setCoreBox((prev) =>
        prev &&
        Math.abs(prev.size - next.size) < 1 &&
        Math.abs(prev.cy - next.cy) < 1 &&
        Math.abs(prev.cx - next.cx) < 1 &&
        prev.side === next.side
          ? prev
          : next
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(hud)
    observer.observe(space)
    return () => observer.disconnect()
  }, [])

  // Identify latest user message, latest assistant reply, and prior history turns
  const lastUserIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') return i
    }
    return -1
  })()

  const latestUserMsg = lastUserIndex >= 0 ? messages[lastUserIndex] : null
  const latestAssistantMsg =
    lastUserIndex >= 0
      ? messages.slice(lastUserIndex + 1).find((m) => m.role === 'assistant') ?? null
      : [...messages].reverse().find((m) => m.role === 'assistant') ?? null

  const priorMessages = lastUserIndex > 0 ? messages.slice(0, lastUserIndex) : []
  const hasConversation = messages.length > 0
  const fullConversationTitle =
    priorMessages.length > 0
      ? `Full conversation (${priorMessages.length} earlier)`
      : hasEarlierMessages
        ? 'Full conversation (earlier messages available)'
        : 'Full conversation'
  const latestTurnKey = `${latestUserMsg?.id ?? ''}:${latestAssistantMsg?.id ?? ''}`
  const prevTurnKeyRef = useRef('')
  const prevMinimizeSignalRef = useRef(minimizeSignal)

  useEffect(() => {
    if (isNewChat) {
      prevTurnKeyRef.current = ''
      setIsCaptionMinimized(false)
      return
    }
    if (hasConversation && latestTurnKey !== prevTurnKeyRef.current) {
      prevTurnKeyRef.current = latestTurnKey
      setIsCaptionMinimized(false)
    }
  }, [isNewChat, hasConversation, latestTurnKey])

  useEffect(() => {
    if (minimizeSignal === prevMinimizeSignalRef.current) return
    prevMinimizeSignalRef.current = minimizeSignal
    if (!isNewChat && hasConversation && !isSending) {
      setIsCaptionMinimized(true)
    }
  }, [minimizeSignal, isNewChat, hasConversation, isSending])

  // Keep live streaming response scrolled to bottom unless user scrolled up inside the card
  useLayoutEffect(() => {
    const el = liveScrollRef.current
    if (!el || !stickLiveBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [latestAssistantMsg?.content, isSending, isCaptionMinimized])

  const handleLiveScroll = () => {
    const el = liveScrollRef.current
    if (!el) return
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 48
    stickLiveBottomRef.current = nearBottom
  }

  // Expand caption automatically when a new message starts sending
  useEffect(() => {
    if (isSending) {
      setIsCaptionMinimized(false)
      stickLiveBottomRef.current = true
    }
  }, [isSending])

  const promptDisabled = disabled || isSending

  const renderPromptViewsTablist = (insideModal: boolean) => (
    <div role="tablist" aria-label="Prompt views" className="flex items-center justify-center gap-1 text-xs">
      {(
        [
          ['suggested', 'Suggested'],
          ['ideas', 'More ideas'],
        ] as const
      ).map(([id, label], index) => {
        const selected = startView === id
        return (
          <React.Fragment key={id}>
            {index > 0 && (
              <span aria-hidden="true" className="text-ink-muted/60">
                ·
              </span>
            )}
            <button
              ref={
                !insideModal && id === 'ideas'
                  ? moreIdeasTriggerRef
                  : insideModal && id === 'ideas'
                    ? ideasActiveTabRef
                    : undefined
              }
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                if (id === 'suggested' && insideModal) {
                  closeMoreIdeas(true)
                } else {
                  setStartView(id)
                }
              }}
              className={`rounded-control px-2 py-1 font-medium transition-colors cursor-pointer ${FOCUS} ${
                selected ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          </React.Fragment>
        )
      })}
    </div>
  )

  const shortcutPillClass =
    `group inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-surface-1/75 backdrop-blur-md hover:bg-surface-2 hover:border-line px-3 py-1.5 text-xs text-ink-body hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`

  const renderShortcutChip = (s: PromptShortcut) => (
    <button
      type="button"
      disabled={promptDisabled}
      onClick={() => onSubmitShortcut({ text: s.prompt })}
      className={shortcutPillClass}
    >
      <span>{s.label}</span>
      <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-cyan-glow shrink-0 transition-colors" />
    </button>
  )

  return (
    <div
      ref={hudRef}
      data-testid="synaptic-entity-hud"
      onKeyDown={handleHudKeyDown}
      className="flex-1 min-h-0 relative flex flex-col justify-between overflow-hidden bg-abyss select-none"
    >
      {/* 3D Procedural Synaptic Brain Backdrop */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <div data-core-flight className="absolute inset-0 pointer-events-none">
          {coreBox && (
            <div
              data-testid="synaptic-core-box"
              className="absolute oracle-core-box"
              style={{
                left: coreBox.cx - coreBox.side / 2,
                top: coreBox.cy - coreBox.side / 2,
                width: coreBox.side,
                height: coreBox.side,
              }}
            >
              {canvasReady && (
                <React.Suspense fallback={null}>
                  <LazySynapticEntityCanvas
                    bridge={bridge}
                    isCompact={isCompact || isPhone}
                    coreSize={coreBox.size}
                    onFirstFrame={onFirstFrame}
                    interactive
                    className="w-full h-full !min-h-0"
                  />
                </React.Suspense>
              )}
              {stillVisible && (
                <span
                  aria-hidden
                  className={`absolute inset-0 grid place-items-center ${painted ? 'oracle-core-ignite-out' : ''}`}
                >
                  <OracleCoreGlyph size={coreBox.size} fullSize quiet />
                </span>
              )}
            </div>
          )}
        </div>
        {/* Subtle top/bottom vignette for HUD legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-abyss/80 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-abyss via-abyss/60 to-transparent"
        />
      </div>

      {/* Click-away backdrop while More ideas is floating over the lower HUD */}
      {showIdeas && (
        <div
          aria-hidden="true"
          data-testid="oracle-more-ideas-backdrop"
          onClick={() => closeMoreIdeas(false)}
          className="absolute inset-0 z-20 bg-abyss/40"
        />
      )}

      {/* Spacer keeping the center of the 3D core unobstructed */}
      <div
        ref={coreSpaceRef}
        data-core-space
        data-testid="synaptic-core-space"
        className="relative flex-1 min-h-12 pointer-events-none"
      >
        <div aria-hidden className="absolute inset-0 grid place-items-center">
          <span
            data-core-echo
            className="oracle-core-echo"
            style={{ width: coreBox?.size, height: coreBox?.size }}
          />
        </div>
      </div>

      {/* Lower-Third Live Conversational HUD + Docked Composer */}
      <div
        data-core-controls
        className={`relative ${showIdeas ? 'z-30' : 'z-10'} flex min-h-0 flex-col gap-2 px-3 pb-2 pointer-events-none`}
      >
        {isNewChat ? (
          /* New Chat State: Resting layout kept in flow while More ideas floats above the composer */
          <div
            aria-hidden={showIdeas || undefined}
            inert={showIdeas || undefined}
            className={`mx-auto w-full max-w-2xl flex flex-col gap-2.5 overflow-y-auto ${
              showIdeas ? 'invisible pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <h2 className="font-grotesk text-sm sm:text-base font-semibold text-ink tracking-tight text-center">
              Ask the Oracle
            </h2>

            {continueChat && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={continueChat.onOpen}
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-full border border-line-subtle bg-surface-1/75 backdrop-blur-md hover:bg-surface-2 hover:border-line px-3 py-1.5 text-xs text-ink-body hover:text-ink transition-colors cursor-pointer ${FOCUS}`}
                >
                  <History className="w-3.5 h-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span className="truncate">Continue: {continueChat.title}</span>
                </button>
              </div>
            )}

            {moreIdeas.length > 0 && renderPromptViewsTablist(false)}

            {shortcuts.length > 0 &&
              (isPhone || isNarrow ? (
                <HorizontalScroll
                  as="ul"
                  aria-label="Suggested questions"
                  className="flex items-center gap-1.5 overflow-x-auto px-0.5 py-1"
                >
                  {shortcuts.map((s) => (
                    <li key={s.label} className="shrink-0">
                      {renderShortcutChip(s)}
                    </li>
                  ))}
                </HorizontalScroll>
              ) : (
                <ul aria-label="Suggested questions" className="flex flex-wrap justify-center gap-1.5">
                  {shortcuts.map((s) => (
                    <li key={s.label}>{renderShortcutChip(s)}</li>
                  ))}
                </ul>
              ))}

            {isGuest && (
              <div className="p-2.5 bg-surface-1/80 backdrop-blur-md hud-sheen border border-line-subtle rounded-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-left">
                <div className="flex items-center gap-1.5 text-xs text-ink-body">
                  <Shield className="w-3.5 h-3.5 text-cyan-glow shrink-0" aria-hidden="true" />
                  <span>
                    Guests get {ORACLE_GUEST_LIMITS.perDay} messages a day, and chats aren't saved. Sign up free to keep them.
                  </span>
                </div>
                <BenthicCTAButton
                  variant="cyan"
                  size="sm"
                  onClick={onOpenAuthModal}
                  className="shrink-0 w-full sm:w-auto !py-1 !px-3"
                >
                  <span className="flex items-center justify-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Sign up</span>
                  </span>
                </BenthicCTAButton>
              </div>
            )}
          </div>
        ) : hasConversation ? (
          /* Active Conversation State: Live Turn Card or Compact Minimized Bar Above Composer */
          isCaptionMinimized ? (
            <div
              data-testid="entity-minimized-bar"
              className="pointer-events-auto mx-auto w-full max-w-2xl flex items-center gap-1 rounded-card bg-surface-1/80 backdrop-blur-md border border-line-subtle hover:border-line pl-3 pr-1.5 py-1.5 shadow-menu transition-colors"
            >
              <button
                type="button"
                onClick={() => setIsCaptionMinimized(false)}
                aria-label="Expand reply"
                aria-expanded={false}
                className={`min-w-0 flex-1 flex items-center gap-2 py-0.5 text-left cursor-pointer rounded-control ${FOCUS}`}
              >
                {latestUserMsg?.failedError ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-crimson-text shrink-0" aria-hidden="true" />
                    <span className="truncate text-xs text-crimson-text">{latestUserMsg.failedError}</span>
                  </>
                ) : isSending && !latestAssistantMsg?.content ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-glow animate-pulse shrink-0" aria-hidden="true" />
                    <span className="truncate text-xs text-ink-muted">Aligning synaptic pathways…</span>
                  </>
                ) : (
                  <span className="truncate text-xs text-ink-body">
                    {latestAssistantMsg?.content
                      ? plainPreviewText(latestAssistantMsg.content)
                      : latestUserMsg?.content || 'Latest reply'}
                  </span>
                )}
              </button>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCaptionMinimized(false)}
                  aria-label="Show reply"
                  title="Show reply"
                  className={`inline-flex items-center justify-center w-6 h-6 rounded-control text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer ${FOCUS}`}
                >
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                {onOpenFullConversation && (
                  <button
                    type="button"
                    onClick={onOpenFullConversation}
                    aria-label="Full conversation"
                    title={fullConversationTitle}
                    data-testid="entity-expand-full"
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-control text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer ${FOCUS}`}
                  >
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              data-testid="entity-live-turn-card"
              className="pointer-events-auto mx-auto w-full max-w-2xl rounded-card bg-surface-1/80 backdrop-blur-md border border-line-subtle shadow-menu overflow-hidden select-text"
            >
              {/* Latest Prompt + Window Controls (Minimize / Full height) */}
              {(latestUserMsg || latestAssistantMsg) && (
                <div className="flex items-start justify-between gap-2 border-b border-line-subtle bg-surface-2/50 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    {latestUserMsg ? (
                      <>
                        <p className="text-xs font-medium text-ink line-clamp-2">{latestUserMsg.content}</p>
                        {latestUserMsg.failedError && (
                          <p
                            role="alert"
                            className="mt-1 flex items-center gap-1.5 text-2xs text-crimson-text"
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{latestUserMsg.failedError}</span>
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-xs font-medium text-ink-muted">Oracle reply</p>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {latestUserMsg?.failedError && (
                      <>
                        <MessageRetryButton onRetry={() => onRetryFailed(latestUserMsg.id)} />
                        <button
                          type="button"
                          onClick={() => onEditFailed(latestUserMsg.id)}
                          className={`inline-flex items-center h-7 px-1.5 rounded-control text-2xs text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer ${FOCUS}`}
                        >
                          Edit
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsCaptionMinimized(true)}
                      aria-label="Minimize conversation"
                      title="Minimize"
                      data-testid="entity-minimize-card"
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-control text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer ${FOCUS}`}
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {onOpenFullConversation && (
                      <button
                        type="button"
                        onClick={onOpenFullConversation}
                        aria-label="Full conversation"
                        title={fullConversationTitle}
                        data-testid="entity-expand-full"
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-control text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer ${FOCUS}`}
                      >
                        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Streaming or Completed Assistant Response */}
              {latestAssistantMsg && (
                <div
                  ref={liveScrollRef}
                  onScroll={handleLiveScroll}
                  aria-live="polite"
                  aria-busy={isSending}
                  className="max-h-44 sm:max-h-56 overflow-y-auto px-3.5 py-2.5 text-sm text-ink-body"
                >
                  <MessageContent>
                    {latestAssistantMsg.skill && (
                      <Link
                        to="/character/shop"
                        search={{ tab: 'skills', skill: latestAssistantMsg.skill.id } as never}
                        className={`mb-1 inline-flex items-center gap-1 rounded-chip text-2xs font-medium text-ink-muted hover:text-ink ${FOCUS}`}
                        title="About this skill"
                      >
                        <ScrollText className="w-3 h-3 text-cyan-glow" aria-hidden="true" />
                        Using {latestAssistantMsg.skill.name}
                      </Link>
                    )}
                    {latestAssistantMsg.content ? (
                      <MessageResponse>
                        {isSending
                          ? withStreamingCursor(latestAssistantMsg.content)
                          : latestAssistantMsg.content}
                      </MessageResponse>
                    ) : latestAssistantMsg.stopped ? null : (
                      <div className="flex items-center gap-2 py-1 text-xs text-ink-muted">
                        <MessageThinkingDots />
                        <span>Aligning synaptic pathways…</span>
                      </div>
                    )}
                    {latestAssistantMsg.stopped && (
                      <p className="text-2xs text-ink-muted">
                        {latestAssistantMsg.content
                          ? 'Stopped.'
                          : 'Stopped before a reply came through.'}
                      </p>
                    )}
                    {latestAssistantMsg.reads?.length ? (
                      <OracleReadCards reads={latestAssistantMsg.reads} signedIn={Boolean(signedIn)} />
                    ) : null}
                  </MessageContent>

                  {/* Footer Actions & Guest Nudge */}
                  {!isSending && latestAssistantMsg.content && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-1.5">
                      <div className="flex items-center gap-1">
                        <MessageCopyButton text={latestAssistantMsg.content} />
                      </div>
                      {(latestAssistantMsg.isGuest || isGuest) && (
                        <div className="flex items-center gap-2 text-2xs text-ink-muted">
                          <span>Sign up free to save this chat.</span>
                          <button
                            type="button"
                            onClick={onOpenAuthModal}
                            className={`inline-flex items-center gap-1 font-medium text-cyan-glow hover:underline cursor-pointer rounded-chip ${FOCUS}`}
                          >
                            <UserPlus className="w-3 h-3" aria-hidden="true" />
                            <span>Sign up</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        ) : null}

        {/* Shared PromptInput Dock (+ Floating More Ideas Card when open) */}
        <div className="relative z-30 pointer-events-auto mx-auto w-full max-w-2xl shrink-0">
          {showIdeas && ideaGroup && (
            <section
              aria-label="More ideas"
              data-testid="oracle-more-ideas"
              style={{ maxHeight: ideasMaxHeight }}
              className="absolute inset-x-0 bottom-full mb-2 z-20 flex flex-col overflow-hidden rounded-card border border-line bg-surface-1/90 backdrop-blur-md shadow-menu animate-in fade-in duration-150 motion-reduce:animate-none"
            >
              <div className="px-3 pt-2.5 pb-2 border-b border-line-subtle flex flex-col gap-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="w-7 shrink-0" aria-hidden="true" />
                  {renderPromptViewsTablist(true)}
                  <button
                    type="button"
                    onClick={() => closeMoreIdeas(true)}
                    aria-label="Close more ideas"
                    title="Close"
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-control text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer ${FOCUS}`}
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <HorizontalScroll
                  as="div"
                  role="tablist"
                  aria-label="Idea groups"
                  className="flex items-center gap-1 overflow-x-auto px-0.5 py-0.5"
                >
                  {moreIdeas.map((g, i) => {
                    const active = g.id === ideaGroup.id
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setIdeaTab(i)}
                        className={pillTabClass(active, 'min-h-8 px-2.5 text-xs shrink-0 cursor-pointer')}
                      >
                        {g.label}
                      </button>
                    )
                  })}
                </HorizontalScroll>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2">
                <ul role="tabpanel" aria-label={ideaGroup.label} className="flex flex-col">
                  {ideaGroup.prompts.map((s) => (
                    <li key={s.label}>
                      <button
                        type="button"
                        disabled={promptDisabled}
                        onClick={() => {
                          onSubmitShortcut({ text: s.prompt })
                          setStartView('suggested')
                        }}
                        className={`group w-full flex items-center justify-between gap-2 rounded-control px-2.5 py-2 text-left text-sm text-ink-body hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`}
                      >
                        <span className="min-w-0">{s.label}</span>
                        <ArrowUpRight
                          className="w-3.5 h-3.5 text-ink-muted group-hover:text-cyan-glow shrink-0 transition-colors"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
          <div className="relative z-30">{composer}</div>
        </div>
      </div>
    </div>
  )
}
