import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RotateCcw, X } from 'lucide-react'
import { useAvatar3D } from '@/hooks/useAvatar3D'
import { useModalPanelFocus } from '@/hooks/useModalPanelFocus'
import { HudButton } from '@/components/ui/HudButton'
import { HUDSpinner } from '@/components/ui/HUDSpinner'
import type { Avatar3DLook, Stage } from '@/lib/avatar3d'
import { sceneStyle3D } from '@/lib/avatar3d-scene'
import { STAGE_PIPELINE_DATA } from '@/lib/codexStages'
import { characterStage, type LobsterAvatarConfig } from '@/lib/lobster-avatar'
import { STAGE_THRESHOLDS } from '@/lib/progression'
import { Avatar3DStage } from './avatar3d/Avatar3DStage'

/** How long the picture is faded out while a replay sets itself up. */
const REPLAY_FADE_MS = 200

export interface StageReachedCardProps {
  stageNum: number
  /** The member's character: undefined while it is still loading, null when they have none. */
  config: LobsterAvatarConfig | null | undefined
  /** Shown instead of the molt when there is no character or no 3D. */
  portrait: React.ReactNode
  onClose: () => void
  onSeeProgress: () => void
}

/** "THE SOFT-SHED" -> "The Soft-Shed" */
function titleCase(text: string) {
  return text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
}

/**
 * Shown once when a member enters a new macro stage: their own character, as it looked in
 * the stage before, molts into the new one, which is then named. It can be left at any point.
 */
export function StageReachedCard({ stageNum, config, portrait, onClose, onSeeProgress }: StageReachedCardProps) {
  const stage = STAGE_THRESHOLDS.find((s) => s.stage === stageNum)
  const info = STAGE_PIPELINE_DATA.find((s) => s.stageNum === stageNum)
  const panelRef = useRef<HTMLDivElement>(null)
  const progressRef = useRef<HTMLButtonElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const replayTimer = useRef<number | undefined>(undefined)

  const support = useAvatar3D()
  const [looks, setLooks] = useState<{ before: Avatar3DLook; after: Avatar3DLook } | null>(null)
  const afterRef = useRef<Avatar3DLook | undefined>(undefined)
  afterRef.current = looks?.after
  const [lookFailed, setLookFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [finished, setFinished] = useState(false)
  const [reducedMotion] = useState(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))

  const molts = support !== false && !lookFailed && (config === undefined || Boolean(config?.seed))
  const named = finished || !molts

  useModalPanelFocus(Boolean(stage), panelRef)
  // On a short screen the button is below the fold: leave the molt in view.
  useEffect(() => progressRef.current?.focus({ preventScroll: true }), [])
  useEffect(() => () => window.clearTimeout(replayTimer.current), [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // The header is on every page, so what turns a saved character into a 3D one loads only here.
  useEffect(() => {
    if (!support || !config?.seed) return
    let cancelled = false
    import('@/lib/avatar3d/look')
      .then(({ lookFromConfig }) => {
        if (cancelled) return
        // The saved character may already say the new stage, or not yet: go by the one being celebrated.
        const at = (n: number) => lookFromConfig({ ...config, stage: characterStage(n) })
        setLooks({ before: at(stageNum - 1), after: at(stageNum) })
      })
      .catch(() => {
        if (!cancelled) setLookFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [support, config, stageNum])

  const play = useCallback((silent: boolean) => {
    setPlaying(true)
    stageRef.current?.molt(undefined, {
      silent,
      into: afterRef.current,
      onDone: () => {
        setPlaying(false)
        setFinished(true)
      },
    })
  }, [])

  const begin = useCallback(() => {
    setReady(true)
    // Nobody asked for this one, so it makes no noise. Watching again does.
    play(true)
  }, [play])

  const replay = () => {
    if (playing) return
    setPlaying(true)
    setResetting(true)
    stageRef.current?.unlockSound()
    replayTimer.current = window.setTimeout(() => {
      play(false)
      setResetting(false)
    }, REPLAY_FADE_MS)
  }

  if (!stage) return null

  const reveal = `transition-opacity duration-500 motion-reduce:transition-none ${named ? 'opacity-100' : 'opacity-0'}`

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 font-sans">
      <button type="button" tabIndex={-1} aria-label="Close" onClick={onClose} className="absolute inset-0 bg-abyss/80 backdrop-blur-sm cursor-default" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="stage-reached-title"
        data-testid="stage-reached"
        data-state={!molts ? 'portrait' : playing ? 'molting' : finished ? 'done' : 'loading'}
        className={`relative flex max-h-full w-full flex-col overflow-y-auto rounded-panel border border-cyan-glow/35 bg-surface-1 shadow-menu text-center animate-in fade-in zoom-in-95 duration-200 ${molts ? 'max-w-xl' : 'max-w-sm'}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-control bg-surface-1/70 text-ink-muted hover:bg-surface-2 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>
        {molts ? (
          <div className="relative h-[min(52dvh,400px)] w-full shrink-0 overflow-hidden rounded-t-panel">
            <div aria-hidden className="absolute inset-0" style={config ? sceneStyle3D(config) : undefined} />
            {looks && (
              <Avatar3DStage
                look={looks.before}
                label="Your character, molting"
                stageOut={stageRef}
                onReady={begin}
                className={`relative transition-opacity duration-200 motion-reduce:transition-none ${ready && !resetting ? 'opacity-100' : 'opacity-0'}`}
              />
            )}
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center">
                <HUDSpinner size="md" aria-label="Loading your character" />
              </div>
            )}
          </div>
        ) : (
          <div className="relative mx-auto mt-6 flex h-32 w-32 shrink-0 items-center justify-center">
            <span aria-hidden="true" className="xp-stage-burst absolute inset-0 rounded-full border-2 border-emerald-300/50" />
            <span aria-hidden="true" className="absolute inset-0 rounded-full p-[5px] bg-gradient-to-br from-cyan-glow to-emerald-300 shadow-[0_0_28px_rgba(0,255,204,0.45)]">
              <span className="block w-full h-full rounded-full bg-surface-1" />
            </span>
            <span className="relative w-[104px] h-[104px] rounded-full overflow-hidden">{portrait}</span>
          </div>
        )}
        <div className="px-6 pb-6 pt-5">
          <div className="eyebrow">Stage {stageNum} reached</div>
          <div data-testid="stage-reached-name" data-shown={named} className={reveal}>
            <h2 id="stage-reached-title" className="mt-1.5 text-2xl font-semibold font-grotesk text-ink">
              {titleCase(stage.title)}
            </h2>
            {info?.subtitle && <p className="mt-2 text-sm text-ink-body leading-relaxed">{info.subtitle}</p>}
          </div>
          <div className="mt-5 flex flex-col items-center gap-2">
            <HudButton ref={progressRef} type="button" size="lg" onClick={onSeeProgress}>
              See your progress
            </HudButton>
            {/* With motion reduced there is only the result, so there is nothing to watch again. */}
            {molts && !reducedMotion && (
              <HudButton
                type="button"
                variant="secondary"
                size="lg"
                onClick={replay}
                aria-hidden={!finished || undefined}
                aria-disabled={playing || undefined}
                className={`${finished ? '' : 'invisible'} ${playing ? 'opacity-50' : ''}`}
                icon={<RotateCcw className="h-4 w-4" aria-hidden />}
              >
                Watch again
              </HudButton>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
