import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  History,
  Shield,
  UserPlus,
} from 'lucide-react'
import {
  MessageContent,
  MessageCopyButton,
  MessageResponse,
  MessageRetryButton,
  MessageThinkingDots,
  withStreamingCursor,
} from '../ai-elements/message'
import { DEFAULT_PROMPT_SHORTCUTS, type PromptShortcut } from './NewChatScreen'
import type { OracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'
import { BenthicCTAButton } from '../hud/BenthicCTAButton'
import { OracleCoreGlyph } from './OracleCoreGlyph'

const LazySynapticEntityCanvas = React.lazy(() =>
  import('./SynapticEntityCanvas').then((m) => ({ default: m.SynapticEntityCanvas }))
)

export interface EntityHudMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  isGuest?: boolean
  failedError?: string
  stopped?: boolean
}

export interface SynapticEntityHudProps {
  bridge: OracleEntityBridge
  messages: EntityHudMessage[]
  isSending: boolean
  isGuest: boolean
  isPhone: boolean
  isCompact?: boolean
  shortcuts?: PromptShortcut[]
  onSubmitShortcut: (data: { text: string }) => void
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
  const side = Math.round(Math.min(size * CORE_BOX_SCALE, width, open * 4 / 3))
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
  shortcuts = DEFAULT_PROMPT_SHORTCUTS,
  onSubmitShortcut,
  onRetryFailed,
  onEditFailed,
  onOpenAuthModal,
  composer,
  deferCanvasMs = 0,
  continueChat = null,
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
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [isCaptionMinimized, setIsCaptionMinimized] = useState(false)
  const liveScrollRef = useRef<HTMLDivElement>(null)
  // The open space between the top controls and the lower HUD; phones center the core in it.
  const coreSpaceRef = useRef<HTMLDivElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)
  const stickLiveBottomRef = useRef(true)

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
      const next = computeCoreBox(frame.width, frame.height, {
        top: box.top - frame.top,
        height: box.height,
      })
      setCoreBox((prev) =>
        prev && Math.abs(prev.size - next.size) < 1 && Math.abs(prev.cy - next.cy) < 1 && Math.abs(prev.cx - next.cx) < 1 && prev.side === next.side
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

  return (
    <div
      ref={hudRef}
      data-testid="synaptic-entity-hud"
      className="flex-1 min-h-0 relative flex flex-col justify-between overflow-hidden bg-abyss select-none"
    >
      {/* 3D Procedural Synaptic Brain Backdrop */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <div data-core-flight className="absolute inset-0 pointer-events-none">
          {coreBox && (
            <div
              data-testid="synaptic-core-box"
              className="absolute oracle-core-box"
              style={{ left: coreBox.cx - coreBox.side / 2, top: coreBox.cy - coreBox.side / 2, width: coreBox.side, height: coreBox.side }}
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

      {/* Floating conversation controls */}
      <div className="relative z-10 flex items-center justify-end gap-2 px-3 pt-2.5 pb-1 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5">
          {priorMessages.length > 0 && (
            <button
              type="button"
              onClick={() => setIsHistoryOpen((prev) => !prev)}
              aria-expanded={isHistoryOpen}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface-1/75 backdrop-blur-md border border-line-subtle hover:border-line hover:bg-surface-2 px-2.5 py-1 text-2xs font-medium text-ink-body hover:text-ink transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <History className="w-3.5 h-3.5 text-cyan-glow" />
              <span>Context ({priorMessages.length})</span>
              {isHistoryOpen ? (
                <ChevronUp className="w-3 h-3 text-ink-muted" />
              ) : (
                <ChevronDown className="w-3 h-3 text-ink-muted" />
              )}
            </button>
          )}

          {hasConversation && (
            <button
              type="button"
              onClick={() => setIsCaptionMinimized((prev) => !prev)}
              aria-label={isCaptionMinimized ? 'Show response HUD' : 'Minimize response HUD'}
              title={isCaptionMinimized ? 'Show response HUD' : 'Minimize response HUD'}
              className="inline-flex items-center gap-1 rounded-full bg-surface-1/75 backdrop-blur-md border border-line-subtle hover:border-line hover:bg-surface-2 px-2.5 py-1 text-2xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              {isCaptionMinimized ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-cyan-glow" />
                  <span className="hidden sm:inline">Show HUD</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Focus Core</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Prior Context Transcript Drawer */}
      {isHistoryOpen && priorMessages.length > 0 && (
        <div
          data-testid="entity-context-drawer"
          className="relative z-20 mx-3 mt-1 max-h-56 overflow-y-auto rounded-card bg-surface-1/90 backdrop-blur-md border border-line shadow-menu p-3 space-y-2.5 select-text"
        >
          <div className="flex items-center justify-between border-b border-line-subtle pb-1.5">
            <span className="eyebrow font-mono">
              Prior Neural Context ({priorMessages.length} {priorMessages.length === 1 ? 'turn' : 'turns'})
            </span>
            <button
              type="button"
              onClick={() => setIsHistoryOpen(false)}
              className="text-2xs text-ink-muted hover:text-ink rounded-control px-1.5 py-0.5 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="space-y-2.5">
            {priorMessages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-control p-2 text-xs ${
                  msg.role === 'user'
                    ? 'bg-surface-2/80 border border-line-subtle text-ink'
                    : 'bg-abyss/60 border border-line-subtle text-ink-body'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-2xs text-ink-muted">
                  <span className="font-semibold">
                    {msg.role === 'user' ? 'You' : 'Synaptic Oracle'}
                  </span>
                  {msg.timestamp && <span>{msg.timestamp}</span>}
                </div>
                <MessageContent>
                  {msg.role === 'user' ? (
                    msg.content
                  ) : (
                    <MessageResponse>{msg.content}</MessageResponse>
                  )}
                </MessageContent>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Spacer keeping the center of the 3D core unobstructed */}
      <div ref={coreSpaceRef} data-core-space data-testid="synaptic-core-space" className="relative flex-1 min-h-12 pointer-events-none">
        <div aria-hidden className="absolute inset-0 grid place-items-center">
          <span data-core-echo className="oracle-core-echo" style={{ width: coreBox?.size, height: coreBox?.size }} />
        </div>
      </div>

      {/* Lower-Third Live Conversational HUD + Docked Composer */}
      <div data-core-controls className="relative z-10 flex min-h-0 flex-col gap-2 px-3 pb-2 pointer-events-none">
        {!hasConversation ? (
          /* New Chat State: Compact Floating Prompt Shortcuts + Optional Guest Banner */
          <div className="pointer-events-auto mx-auto w-full max-w-2xl flex flex-col gap-2.5 overflow-y-auto">
            <div className="flex items-center justify-center gap-1.5 text-center">
              <span className="font-grotesk text-xs sm:text-sm font-medium text-ink-body">
                Interface with the Synaptic Core
              </span>
            </div>

            {continueChat && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={continueChat.onOpen}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line-subtle bg-surface-1/75 backdrop-blur-md hover:bg-surface-2 hover:border-line px-3 py-1.5 text-xs text-ink-body hover:text-ink transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                >
                  <History className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
                  <span className="truncate">Continue: {continueChat.title}</span>
                </button>
              </div>
            )}

            {shortcuts.length > 0 && (
              <ul
                aria-label="Suggested questions"
                className="flex flex-wrap justify-center gap-1.5"
              >
                {shortcuts.map((s) => (
                  <li key={s.label}>
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => onSubmitShortcut({ text: s.prompt })}
                      className="group inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-surface-1/75 backdrop-blur-md hover:bg-surface-2 hover:border-line px-3 py-1.5 text-xs text-ink-body hover:text-ink transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                    >
                      <span>{s.label}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-cyan-glow shrink-0 transition-colors" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {isGuest && (
              <div className="p-2.5 bg-surface-1/80 backdrop-blur-md hud-sheen border border-line-subtle rounded-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-left">
                <div className="flex items-center gap-1.5 text-xs text-ink-body">
                  <Shield className="w-3.5 h-3.5 text-cyan-glow shrink-0" />
                  <span>Guest chats aren't saved. Sign up free to keep them and ask more.</span>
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
        ) : (
          /* Active Conversation State: Live Turn Teleprompter Card */
          !isCaptionMinimized && (
            <div
              data-testid="entity-live-turn-card"
              className="pointer-events-auto mx-auto w-full max-w-2xl rounded-card bg-surface-1/80 backdrop-blur-md border border-line-subtle shadow-menu overflow-hidden select-text"
            >
              {/* Latest User Prompt Chip */}
              {latestUserMsg && (
                <div className="flex items-start justify-between gap-2 border-b border-line-subtle bg-surface-2/50 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <span className="eyebrow mr-2 font-mono">
                      Query
                    </span>
                    <span className="text-xs text-ink line-clamp-2">{latestUserMsg.content}</span>
                    {latestUserMsg.failedError && (
                      <p
                        role="alert"
                        className="mt-1 flex items-center gap-1.5 text-2xs text-crimson-text"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{latestUserMsg.failedError}</span>
                      </p>
                    )}
                  </div>
                  {latestUserMsg.failedError && (
                    <div className="flex items-center gap-1 shrink-0">
                      <MessageRetryButton onRetry={() => onRetryFailed(latestUserMsg.id)} />
                      <button
                        type="button"
                        onClick={() => onEditFailed(latestUserMsg.id)}
                        className="inline-flex items-center h-7 px-1.5 rounded-control text-2xs text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  )}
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
                  </MessageContent>

                  {/* Footer Actions & Guest Nudge */}
                  {!isSending && latestAssistantMsg.content && (
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-line-subtle pt-1.5">
                      <div className="flex items-center gap-1">
                        <MessageCopyButton text={latestAssistantMsg.content} />
                      </div>
                      {(latestAssistantMsg.isGuest || isGuest) && (
                        <button
                          type="button"
                          onClick={onOpenAuthModal}
                          className="inline-flex items-center gap-1 text-2xs font-medium text-cyan-glow hover:underline cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Sign up to keep this chat</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        )}

        {/* Shared PromptInput Dock */}
        <div className="pointer-events-auto mx-auto w-full max-w-2xl shrink-0">{composer}</div>
      </div>
    </div>
  )
}
