import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, History, X } from 'lucide-react'
import { DEFAULT_PROMPT_SHORTCUTS, type PromptIdeaGroup, type PromptShortcut } from './oracle-starters'
import { canPlayCoreMotion } from '@/lib/ai/oracle-core-dive'
import type { OracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'
import { ORACLE_GUEST_LIMITS } from '@/lib/ai/usage-limits'
import { HorizontalScroll } from '@/components/ui/HorizontalScroll'
import { pillTabClass } from '@/components/ui/pillTab'
import { OracleCoreGlyph } from './OracleCoreGlyph'

const LazySynapticEntityCanvas = React.lazy(() =>
  import('./SynapticEntityCanvas').then((m) => ({ default: m.SynapticEntityCanvas }))
)

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

export interface SynapticEntityHudProps {
  bridge: OracleEntityBridge
  isGuest: boolean
  isPhone: boolean
  isCompact?: boolean
  isNarrow?: boolean
  isNewChat: boolean
  disabled?: boolean
  shortcuts?: PromptShortcut[]
  moreIdeas?: PromptIdeaGroup[]
  onSubmitShortcut: (data: { text: string }) => void
  onOpenAuthModal: () => void
  children: React.ReactNode
  composer: React.ReactNode
  /** On a fresh core view, one quiet chip to pick the latest chat back up. */
  continueChat?: { title: string; onOpen: () => void } | null
}

type CorePose = 'welcome' | 'chat' | 'ideas'

/** Fit both the body and its orbits in the space left by the text and composer. */
export function computeCoreBox(width: number, height: number, pose: CorePose) {
  if (pose === 'chat') {
    // Allow the docked core to sit top-aligned in the header and hang slightly below it.
    const side = Math.floor(Math.min(width, height, 72))
    return { size: Math.floor(side * 0.8), side }
  }
  const compact = pose === 'ideas'
  const limit = compact ? 136 : 240
  const widthLimit = width * (compact ? 0.32 : 0.46)
  const size = Math.floor(Math.min(limit, widthLimit, Math.min(width, height) * 0.48))
  return { size, side: Math.min(Math.round(size * 2.4), Math.floor(width), Math.floor(height)) }
}

export const SynapticEntityHud: React.FC<SynapticEntityHudProps> = ({
  bridge,
  isGuest,
  isPhone,
  isCompact = false,
  isNarrow = false,
  isNewChat,
  disabled = false,
  shortcuts = DEFAULT_PROMPT_SHORTCUTS,
  moreIdeas = [],
  onSubmitShortcut,
  onOpenAuthModal,
  children,
  composer,
  continueChat = null,
}) => {
  const [stillVisible, setStillVisible] = useState(true)
  const [painted, setPainted] = useState(false)
  const onFirstFrame = React.useCallback(() => setPainted(true), [])
  useEffect(() => {
    if (!painted || !stillVisible) return
    // Remove the still after its first-frame crossfade (see .oracle-core-ignite-out).
    const hide = window.setTimeout(() => setStillVisible(false), 240)
    return () => window.clearTimeout(hide)
  }, [painted, stillVisible])

  const [startView, setStartView] = useState<'suggested' | 'ideas'>('suggested')
  const [ideaTab, setIdeaTab] = useState(0)
  const coreSpaceRef = useRef<HTMLDivElement>(null)
  const artRef = useRef<HTMLDivElement>(null)
  const previousSlot = useRef<{ pose: CorePose; center: number; side: number } | null>(null)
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
    const nested = target?.closest?.('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')
    if (nested && !nested.contains(e.currentTarget)) return
    e.preventDefault()
    e.stopPropagation()
    closeMoreIdeas(true)
  }

  const pose: CorePose = !isNewChat ? 'chat' : showIdeas ? 'ideas' : 'welcome'

  // Measure the actual slot, so opening chats, resizing the popout or raising
  // the keyboard all reframe the same running canvas.
  const [coreBox, setCoreBox] = useState<ReturnType<typeof computeCoreBox> | null>(null)
  useLayoutEffect(() => {
    const space = coreSpaceRef.current
    if (!space) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = space
      const next = computeCoreBox(width, height, pose)
      if (!next.size) return
      const prev = previousSlot.current
      const pane = space.closest('.oracle-pane')
      const center = space.getBoundingClientRect().top - (pane?.getBoundingClientRect().top ?? 0) + height / 2
      previousSlot.current = { pose, center, side: next.side }
      // Both slots share the pane's horizontal center. Animate the artwork
      // only on a change of state, never on each resize or streamed token.
      const art = artRef.current
      if (prev && prev.pose !== pose && canPlayCoreMotion(art)) {
        const dy = prev.center - center
        art.animate(
          [{ transform: `translateY(${dy}px) scale(${prev.side / next.side})` }, { transform: 'none' }],
          { duration: 280, easing: 'cubic-bezier(0.2, 0.75, 0.3, 1)' },
        )
      }
      setCoreBox(current => current?.size === next.size && current.side === next.side ? current : next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(space)
    return () => observer.disconnect()
  }, [pose])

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
      disabled={disabled}
      onClick={() => onSubmitShortcut({ text: s.prompt })}
      className={shortcutPillClass}
    >
      <span>{s.label}</span>
      <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-cyan-glow shrink-0 transition-colors" />
    </button>
  )

  return (
    <div
      data-testid="synaptic-entity-hud"
      onKeyDown={handleHudKeyDown}
      className={`flex-1 min-h-0 flex flex-col pb-3 ${isNewChat ? 'oracle-hud relative gap-3 px-3' : ''}`}
    >
      {showIdeas && (
        <div
          aria-hidden="true"
          data-testid="oracle-more-ideas-backdrop"
          onClick={() => closeMoreIdeas(false)}
          className="absolute inset-0 z-10"
        />
      )}
      <div
        data-pose={pose}
        className={isNewChat ? 'mx-auto w-full max-w-2xl flex-1 min-h-0 flex flex-col' : 'contents'}
      >
        <div
          ref={coreSpaceRef}
          data-core-space
          data-testid="synaptic-core-space"
          className={`oracle-space grid ${isNewChat ? 'place-items-center relative flex-1' : 'items-start justify-items-center oracle-dock'}`}
        >
          {coreBox && (
            <div
              ref={artRef}
              data-testid="synaptic-core-box"
              className="absolute oracle-core-box"
              style={{ width: coreBox.side, height: coreBox.side }}
            >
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
        {isNewChat ? (
          <div inert={showIdeas || undefined} className={showIdeas ? 'hidden' : 'oracle-enter flex flex-col gap-3 overflow-y-auto overscroll-contain'}>
            <h2 className="font-grotesk text-xl sm:text-2xl font-semibold text-ink tracking-tight text-center">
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

            {isGuest && (
              <p className="text-xs leading-relaxed text-ink-muted text-center">
                Guests get {ORACLE_GUEST_LIMITS.perDay} messages a day. Chats aren't saved.{' '}
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className={`inline-flex font-medium text-cyan-glow hover:underline cursor-pointer rounded-chip ${FOCUS}`}
                >
                  Sign up free
                </button>
              </p>
            )}

            {moreIdeas.length > 0 && renderPromptViewsTablist(false)}

            {shortcuts.length > 0 &&
              (isPhone || isNarrow ? (
                <HorizontalScroll
                  as="ul"
                  aria-label="Suggested questions"
                  className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-0.5 py-1"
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
          </div>
        ) : children}

        {showIdeas && ideaGroup && (
          <section
            aria-label="More ideas"
            data-testid="oracle-more-ideas"
            className="oracle-ideas relative z-20 flex flex-col min-h-0 max-h-96 overflow-y-auto rounded-card border border-line bg-surface-1/90 backdrop-blur-md shadow-menu animate-in fade-in duration-150 motion-reduce:animate-none"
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
            <div className="flex-auto min-h-0 overflow-y-auto overscroll-contain p-2">
              <ul role="tabpanel" aria-label={ideaGroup.label} className="flex flex-col">
                {ideaGroup.prompts.map((s) => (
                  <li key={s.label}>
                    <button
                      type="button"
                      disabled={disabled}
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
      </div>
      <div className={`relative z-30 shrink-0 ${isNewChat ? '' : 'px-3'}`}>
        <div className="mx-auto w-full max-w-2xl">{composer}</div>
      </div>
    </div>
  )
}
