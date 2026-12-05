import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@tanstack/react-router'
import { Check, Loader2, Sparkles, UserCheck, X } from 'lucide-react'
import { LobsterAvatarPortrait } from '@/components/hud/LobsterAvatarPortrait'
import { HudButton } from '@/components/ui/HudButton'
import { useToast } from '@/components/ui/ToastProvider'
import { useModalPanelFocus } from '@/hooks/useModalPanelFocus'
import { useHudPersist } from '@/hooks/useHudPersist'
import { getAuthJWTToken } from '@/lib/jwt'
import { resolveMemberPublicParam } from '@/lib/member-handle'
import { pickMatchHeadline, type MoltmatchMatchSummary, type MoltmatchViewerSummary } from '@/lib/moltmatch'
import { sendPokeFn } from '@/lib/server/api'

export interface MoltmatchMatchModalProps {
  match: MoltmatchMatchSummary | null
  viewer: MoltmatchViewerSummary | null
  alreadyPoked?: boolean
  firstFriendGemUnlocked?: boolean
  onClose: () => void
  onShellBumped?: () => void
}

function ClawlockCrest() {
  return (
    <span className="w-11 h-11 rounded-full bg-surface-2 border border-cyan-glow/60 shadow-menu grid place-items-center text-cyan-glow">
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 13c-2.5-1.5-3.5-4.8-2-7.5 1.8 1.2 3.2 2.4 4 4" />
        <path d="M17 13c2.5-1.5 3.5-4.8 2-7.5-1.8 1.2-3.2 2.4-4 4" />
        <path d="M12 20c-3.5-2.6-5.5-5.3-5.5-8.2A3.7 3.7 0 0 1 12 9.4a3.7 3.7 0 0 1 5.5 2.4c0 2.9-2 5.6-5.5 8.2Z" />
      </svg>
    </span>
  )
}

export const MoltmatchMatchModal: React.FC<MoltmatchMatchModalProps> = ({
  match,
  viewer,
  alreadyPoked = false,
  firstFriendGemUnlocked = false,
  onClose,
  onShellBumped,
}) => {
  const [mounted, setMounted] = useState(false)
  const [bumped, setBumped] = useState(alreadyPoked)
  const [bumping, setBumping] = useState(false)
  const [joltKey, setJoltKey] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const { toast } = useToast()
  const persist = useHudPersist()

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    setBumped(alreadyPoked)
    setBumping(false)
  }, [match?.id, alreadyPoked])

  useModalPanelFocus(Boolean(match) && mounted, panelRef)

  useEffect(() => {
    if (!match) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [match, onClose])

  if (!mounted || !match) return null

  const headline = pickMatchHeadline(match.id)
  const profileParam = resolveMemberPublicParam(match)

  const handleBumpShells = async () => {
    if (bumping || bumped) return
    setBumping(true)
    persist.begin('moltmatch-bump')
    try {
      const token = await getAuthJWTToken()
      await sendPokeFn({
        data: {
          targetId: match.id,
          action: 'bump',
          token: token ?? undefined,
        },
      })
      setBumped(true)
      setJoltKey((k) => k + 1)
      onShellBumped?.()
      toast.success(`You bumped shells with ${match.displayName}.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not bump shells right now.')
    } finally {
      persist.end('moltmatch-bump')
      setBumping(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-4 font-sans"
      data-testid="moltmatch-match-modal"
    >
      <button
        type="button"
        aria-label="Close match overlay"
        onClick={onClose}
        className="absolute inset-0 bg-abyss/85 backdrop-blur-sm cursor-default"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="moltmatch-match-title"
        tabIndex={-1}
        className="relative w-full max-w-md rounded-panel border border-cyan-glow/45 bg-surface-1 shadow-menu p-6 text-center overflow-hidden space-y-5"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-control flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* Dual portrait shell-bump stage with sonar rings */}
        <div className="relative mx-auto pt-3 pb-2 flex items-center justify-center">
          <span
            aria-hidden="true"
            className="moltmatch-sonar-ring pointer-events-none absolute w-40 h-40 rounded-full border border-cyan-glow/40"
          />
          <span
            aria-hidden="true"
            className="moltmatch-sonar-ring-delay pointer-events-none absolute w-40 h-40 rounded-full border border-emerald-500/35"
          />

          <div
            key={joltKey}
            className={`relative z-10 flex items-center justify-center ${joltKey > 0 ? 'poke-jolt' : ''}`}
          >
            <div className="moltmatch-bump-left -mr-3 relative">
              <LobsterAvatarPortrait
                config={viewer?.avatarConfig ?? null}
                alt={viewer?.displayName ?? 'Your character'}
                className="w-24 h-24 sm:w-28 sm:h-28"
                size={256}
              />
            </div>

            <div className="moltmatch-crest-pop relative z-20 -mx-2">
              <ClawlockCrest />
            </div>

            <div className="moltmatch-bump-right -ml-3 relative">
              <LobsterAvatarPortrait
                config={match.avatarConfig ?? null}
                alt={`${match.displayName}'s character`}
                className="w-24 h-24 sm:w-28 sm:h-28"
                size={256}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2 relative z-10">
          <div className="eyebrow text-cyan-glow">Synaptic match</div>
          <h2
            id="moltmatch-match-title"
            className="font-grotesk text-2xl sm:text-3xl font-semibold text-ink tracking-tight"
          >
            {headline}
          </h2>
          <p className="text-sm text-ink-body leading-relaxed">
            You and <span className="font-semibold text-ink">{match.displayName}</span> are now friends in the trench.
          </p>
          {match.sharedSignals.length > 0 && (
            <p className="text-xs text-ink-muted">
              {match.sharedSignals.join(' · ')}
            </p>
          )}
          {firstFriendGemUnlocked && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-chip bg-cyan-soft border border-cyan-glow/35 text-2xs font-semibold text-cyan-glow">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              First friend milestone · Chitin Gems awarded
            </div>
          )}
        </div>

        <div className="space-y-2 relative z-10 pt-1">
          <HudButton
            ref={primaryRef}
            type="button"
            variant="primary"
            size="md"
            fullWidth
            disabled={bumping || bumped}
            onClick={() => void handleBumpShells()}
            icon={
              bumping ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : bumped ? (
                <Check className="w-4 h-4" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )
            }
          >
            {bumped ? 'Shells bumped!' : 'Bump shells'}
          </HudButton>

          <div className="flex items-center gap-2">
            <Link
              to="/member/$profileId"
              params={{ profileId: profileParam }}
              onClick={onClose}
              className="flex-1 min-h-10 inline-flex items-center justify-center rounded-control border border-line-subtle bg-surface-2/70 text-ui font-medium text-ink hover:bg-surface-3 hover:border-line transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              View profile
            </Link>
            <HudButton
              type="button"
              variant="ghost"
              size="md"
              className="flex-1"
              onClick={onClose}
            >
              Keep swiping
            </HudButton>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
