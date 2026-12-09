import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Check,
  Loader2,
  RotateCcw,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { CharacterOverlay } from '@/components/hud/CharacterOverlay'
import { LobsterAvatarSilhouette } from '@/components/hud/LobsterAvatarSilhouette'
import { HorizontalScroll } from '@/components/ui/HorizontalScroll'
import { HudButton } from '@/components/ui/HudButton'
import { HudGhostSkeleton } from '@/components/ui/HudGhostLoader'
import { pillTabClass } from '@/components/ui/pillTab'
import { useToast } from '@/components/ui/ToastProvider'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useHudPersist } from '@/hooks/useHudPersist'
import type { MoltmatchSwipeDirection } from '@/db/schema'
import { requestStill3D } from '@/lib/avatar3d-portrait-queue'
import { getAuthJWTToken } from '@/lib/jwt'
import {
  MOLTMATCH_FILTERS,
  MOLTMATCH_FILTER_LABELS,
  MOLTMATCH_REFILL_THRESHOLD,
  type MoltmatchCard as MoltmatchCardData,
  type MoltmatchDeckResponse,
  type MoltmatchFilter,
  type MoltmatchMatchSummary,
  type MoltmatchViewerSummary,
} from '@/lib/moltmatch'
import { accountKeys, invalidateConnections, useAppQueryClient } from '@/lib/query/account'
import { FRESH } from '@/lib/query/content'
import {
  getMoltmatchDeckFn,
  resetMoltmatchPassesFn,
  swipeMoltmatchFn,
  undoMoltmatchSwipeFn,
} from '@/lib/server/api'
import { MoltmatchCard } from './MoltmatchCard'
import { MoltmatchFXCanvas, type MoltmatchFXHandle } from './MoltmatchFXCanvas'
import { MoltmatchMatchModal } from './MoltmatchMatchModal'
import {
  isMoltmatchMuted,
  moltmatchBuzz,
  playMoltmatchSound,
  setMoltmatchMuted,
  subscribeMoltmatchMuted,
  unlockMoltmatchSound,
} from './moltmatch-sound'

interface FlyingCard {
  key: string
  card: MoltmatchCardData
  direction: MoltmatchSwipeDirection
  startX: number
  startY: number
}

interface UndoEntry {
  card: MoltmatchCardData
  direction: MoltmatchSwipeDirection
}

type QueueOp =
  | { kind: 'swipe'; card: MoltmatchCardData; direction: MoltmatchSwipeDirection }
  | { kind: 'undo'; card: MoltmatchCardData }

interface MatchState {
  match: MoltmatchMatchSummary
  alreadyPoked: boolean
  firstFriendGemUnlocked: boolean
}

const DRAG_X_THRESHOLD = 104
const DRAG_Y_THRESHOLD = 98
const FLICK_VELOCITY = 0.42
const FLICK_MIN_DIST = 44

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export const MoltmatchPage: React.FC = () => {
  const session = useAuthSession()
  const userId = session.userId
  const queryClient = useAppQueryClient()
  const { toast } = useToast()
  const persist = useHudPersist()

  const fxRef = useRef<MoltmatchFXHandle | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)

  const initialCached = userId
    ? queryClient.getQueryData<MoltmatchDeckResponse>(accountKeys.moltmatch(userId, 'all'))
    : undefined

  const [filter, setFilter] = useState<MoltmatchFilter>('all')
  const [deck, setDeck] = useState<MoltmatchCardData[]>(() => initialCached?.cards ?? [])
  const [viewer, setViewer] = useState<MoltmatchViewerSummary | null>(() => initialCached?.viewer ?? null)
  const [remainingPassesCount, setRemainingPassesCount] = useState(() => initialCached?.remainingPassesCount ?? 0)
  const [loading, setLoading] = useState(() => !initialCached)
  const [resetting, setResetting] = useState(false)
  const [flippedId, setFlippedId] = useState<string | null>(null)
  const [inspectCard, setInspectCard] = useState<MoltmatchCardData | null>(null)
  const [matchState, setMatchState] = useState<MatchState | null>(null)
  const [flying, setFlying] = useState<FlyingCard[]>([])
  const [history, setHistory] = useState<UndoEntry[]>([])
  const [swipedCount, setSwipedCount] = useState(0)
  const [matchCount, setMatchCount] = useState(0)
  const [streakCount, setStreakCount] = useState(0)

  const muted = useSyncExternalStore(subscribeMoltmatchMuted, isMoltmatchMuted, () => false)

  // Live refs so rapid swipes and drag callbacks always read fresh state
  const deckRef = useRef<MoltmatchCardData[]>([])
  deckRef.current = deck
  const filterRef = useRef<MoltmatchFilter>(filter)
  filterRef.current = filter
  const sessionSeenRef = useRef<Set<string>>(new Set())
  const refillingRef = useRef(false)
  const exhaustedRef = useRef(false)
  const queueRef = useRef<QueueOp[]>([])
  const processingRef = useRef(false)
  const flyingTimersRef = useRef<number[]>([])

  // Drag physics state
  const [drag, setDrag] = useState<{
    active: boolean
    dx: number
    dy: number
    snapping: boolean
  }>({ active: false, dx: 0, dy: 0, snapping: false })
  const dragOriginRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startTime: number
    lastTrailAt: number
    moved: boolean
  } | null>(null)

  useEffect(() => {
    return () => {
      flyingTimersRef.current.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  const loadDeck = useCallback(
    async (nextFilter: MoltmatchFilter, mode: 'replace' | 'append', force = false) => {
      if (!userId) return
      const key = accountKeys.moltmatch(userId, nextFilter)
      const cached = mode === 'replace' && !force ? queryClient.getQueryData<MoltmatchDeckResponse>(key) : undefined
      if (mode === 'replace') {
        if (cached) {
          setDeck(cached.cards)
          setViewer(cached.viewer)
          setRemainingPassesCount(cached.remainingPassesCount)
          setLoading(false)
        } else {
          setLoading(true)
        }
        exhaustedRef.current = false
      } else {
        if (refillingRef.current || exhaustedRef.current) return
        refillingRef.current = true
      }

      try {
        const res =
          mode === 'replace'
            ? await queryClient.fetchQuery({
                queryKey: key,
                queryFn: async () => {
                  const token = await getAuthJWTToken()
                  return getMoltmatchDeckFn({
                    data: {
                      token: token ?? undefined,
                      filter: nextFilter,
                      excludeIds: [],
                    },
                  })
                },
                staleTime: force ? 0 : FRESH.panel,
              })
            : await (async () => {
                const token = await getAuthJWTToken()
                const excludeIds = [
                  ...new Set([...deckRef.current.map((c) => c.id), ...sessionSeenRef.current]),
                ].slice(-100)
                return getMoltmatchDeckFn({
                  data: {
                    token: token ?? undefined,
                    filter: nextFilter,
                    excludeIds,
                  },
                })
              })()
        if (filterRef.current !== nextFilter) return
        setViewer(res.viewer)
        setRemainingPassesCount(res.remainingPassesCount)

        if (mode === 'replace') {
          setDeck(res.cards)
          setFlippedId(null)
          if (res.cards.length === 0) exhaustedRef.current = true
        } else {
          setDeck((prev) => {
            const existing = new Set(prev.map((c) => c.id))
            const added = res.cards.filter((c) => !existing.has(c.id))
            if (added.length === 0) exhaustedRef.current = true
            const merged = [...prev, ...added]
            queryClient.setQueryData<MoltmatchDeckResponse>(key, {
              cards: merged,
              remainingPassesCount: res.remainingPassesCount,
              viewer: res.viewer,
            })
            return merged
          })
        }
      } catch (err) {
        if (mode === 'replace') {
          toast.error(err instanceof Error ? err.message : 'Could not load Moltmatch deck.')
        }
      } finally {
        if (mode === 'replace') setLoading(false)
        else refillingRef.current = false
      }
    },
    [userId, queryClient, toast],
  )

  useEffect(() => {
    sessionSeenRef.current.clear()
    void loadDeck(filter, 'replace')
  }, [filter, loadDeck])

  // Pre-warm upcoming 3D stills so top cards paint without flicker
  useEffect(() => {
    for (const card of deck.slice(0, 4)) {
      if (card.avatarConfig?.seed) {
        void requestStill3D(card.avatarConfig, 512, 'full').catch(() => {})
      }
    }
  }, [deck])

  // Silently refill when running low
  useEffect(() => {
    if (!loading && deck.length > 0 && deck.length <= MOLTMATCH_REFILL_THRESHOLD) {
      void loadDeck(filter, 'append')
    }
  }, [deck.length, filter, loadDeck, loading])

  const drainQueue = useCallback(async () => {
    if (processingRef.current) return
    processingRef.current = true
    persist.begin('moltmatch')

    try {
      while (queueRef.current.length > 0) {
        const op = queueRef.current.shift()!
        const token = await getAuthJWTToken()

        if (op.kind === 'swipe') {
          try {
            const res = await swipeMoltmatchFn({
              data: {
                targetId: op.card.id,
                direction: op.direction,
                token: token ?? undefined,
              },
            })

            if (op.direction === 'pass') {
              setRemainingPassesCount((c) => c + 1)
            } else {
              void invalidateConnections(queryClient)
              if (res.matched && res.matchCard) {
                setMatchCount((c) => c + 1)
                setHistory((prev) => prev.filter((item) => item.card.id !== op.card.id))
                setMatchState({
                  match: res.matchCard,
                  alreadyPoked: res.poked,
                  firstFriendGemUnlocked: Boolean(res.firstFriendGemUnlocked),
                })
                playMoltmatchSound('match')
                moltmatchBuzz([25, 45, 25, 45, 70])
                fxRef.current?.burst('match')
              }
            }
          } catch (err) {
            // Roll back card cleanly to top of deck
            sessionSeenRef.current.delete(op.card.id)
            setDeck((prev) => (prev.some((c) => c.id === op.card.id) ? prev : [op.card, ...prev]))
            setHistory((prev) => prev.filter((item) => item.card.id !== op.card.id))
            toast.error(err instanceof Error ? err.message : 'Could not record that swipe.')
          }
        } else {
          try {
            await undoMoltmatchSwipeFn({
              data: {
                targetId: op.card.id,
                token: token ?? undefined,
              },
            })
            void invalidateConnections(queryClient)
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not undo that swipe.')
          }
        }
      }
    } finally {
      processingRef.current = false
      persist.end('moltmatch')
    }
  }, [persist, queryClient, toast])

  const commitSwipe = useCallback(
    (direction: MoltmatchSwipeDirection, origin?: { x?: number; y?: number }) => {
      const currentTop = deckRef.current[0]
      if (!currentTop) return

      unlockMoltmatchSound()
      playMoltmatchSound(direction)
      if (direction === 'super') moltmatchBuzz([20, 30, 35])
      else if (direction === 'like') moltmatchBuzz(18)
      else moltmatchBuzz(10)

      const stageRect = stageRef.current?.getBoundingClientRect()
      const fxX = origin?.x ?? (stageRect ? stageRect.left + stageRect.width / 2 : undefined)
      const fxY = origin?.y ?? (stageRect ? stageRect.top + stageRect.height * 0.45 : undefined)
      const nextStreak = direction === 'pass' ? 0 : streakCount + 1

      fxRef.current?.burst(direction, { x: fxX, y: fxY, streak: nextStreak })

      sessionSeenRef.current.add(currentTop.id)
      const nextDeck = deckRef.current.slice(1)
      setDeck(nextDeck)
      if (userId) {
        queryClient.setQueryData<MoltmatchDeckResponse>(accountKeys.moltmatch(userId, filterRef.current), (prev) =>
          prev ? { ...prev, cards: nextDeck } : prev,
        )
      }
      setHistory((prev) => [...prev.slice(-9), { card: currentTop, direction }])
      setSwipedCount((c) => c + 1)
      setStreakCount(nextStreak)
      setFlippedId(null)
      const startX = drag.active ? drag.dx : 0
      const startY = drag.active ? drag.dy : 0
      setDrag({ active: false, dx: 0, dy: 0, snapping: false })
      dragOriginRef.current = null

      const flyKey = `${currentTop.id}-${Date.now()}`
      setFlying((prev) => [...prev, { key: flyKey, card: currentTop, direction, startX, startY }])
      const timer = window.setTimeout(() => {
        setFlying((prev) => prev.filter((item) => item.key !== flyKey))
      }, 260)
      flyingTimersRef.current.push(timer)

      queueRef.current.push({ kind: 'swipe', card: currentTop, direction })
      void drainQueue()
    },
    [drainQueue, streakCount, drag.active, drag.dx, drag.dy, queryClient, userId],
  )

  const handleUndo = useCallback(() => {
    const last = history[history.length - 1]
    if (!last) return

    unlockMoltmatchSound()
    playMoltmatchSound('spring')

    sessionSeenRef.current.delete(last.card.id)
    setFlying((prev) => prev.filter((item) => item.card.id !== last.card.id))
    setHistory((prev) => prev.slice(0, -1))
    const nextDeck = [last.card, ...deckRef.current.filter((c) => c.id !== last.card.id)]
    setDeck(nextDeck)
    if (userId) {
      queryClient.setQueryData<MoltmatchDeckResponse>(accountKeys.moltmatch(userId, filterRef.current), (prev) =>
        prev ? { ...prev, cards: nextDeck } : prev,
      )
    }
    if (last.direction === 'pass') {
      setRemainingPassesCount((c) => Math.max(0, c - 1))
    }
    setFlippedId(null)

    queueRef.current.push({ kind: 'undo', card: last.card })
    void drainQueue()
  }, [drainQueue, history, queryClient, userId])

  const handleResetPasses = async () => {
    if (resetting) return
    setResetting(true)
    persist.begin('moltmatch-reset')
    try {
      const token = await getAuthJWTToken()
      await resetMoltmatchPassesFn({ data: { token: token ?? undefined } })
      sessionSeenRef.current.clear()
      exhaustedRef.current = false
      toast.success('Trench stirred. Passed members are back in the deck.')
      await loadDeck(filter, 'replace', true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not stir the trench.')
    } finally {
      persist.end('moltmatch-reset')
      setResetting(false)
    }
  }

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (matchState || inspectCard) return
      if (isEditableElement(e.target)) return
      const top = deckRef.current[0]
      if (e.key === 'ArrowRight' && top) {
        e.preventDefault()
        commitSwipe('like')
      } else if (e.key === 'ArrowLeft' && top) {
        e.preventDefault()
        commitSwipe('pass')
      } else if (e.key === 'ArrowUp' && top) {
        e.preventDefault()
        commitSwipe('super')
      } else if (e.key === ' ' && top) {
        e.preventDefault()
        unlockMoltmatchSound()
        playMoltmatchSound('flip')
        setFlippedId((prev) => (prev === top.id ? null : top.id))
      } else if ((e.key === 'z' || e.key === 'Z') && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        handleUndo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [commitSwipe, handleUndo, inspectCard, matchState])

  // Pointer drag handlers on top card
  const onCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || deck.length === 0) return
    unlockMoltmatchSound()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      lastTrailAt: 0,
      moved: false,
    }
    setDrag({ active: true, dx: 0, dy: 0, snapping: false })
  }

  const onCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin || origin.pointerId !== e.pointerId) return
    const dx = e.clientX - origin.startX
    const dy = e.clientY - origin.startY
    if (Math.hypot(dx, dy) > 8) origin.moved = true

    setDrag({ active: true, dx, dy, snapping: false })

    const now = performance.now()
    if (now - origin.lastTrailAt > 65) {
      if (dx > 48) {
        origin.lastTrailAt = now
        fxRef.current?.trail(e.clientX, e.clientY, 'like')
      } else if (dx < -48) {
        origin.lastTrailAt = now
        fxRef.current?.trail(e.clientX, e.clientY, 'pass')
      } else if (dy < -54 && Math.abs(dx) < 60) {
        origin.lastTrailAt = now
        fxRef.current?.trail(e.clientX, e.clientY, 'super')
      }
    }
  }

  const onCardPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin || origin.pointerId !== e.pointerId) return
    e.currentTarget.releasePointerCapture?.(e.pointerId)

    const dx = e.clientX - origin.startX
    const dy = e.clientY - origin.startY
    const elapsed = Math.max(16, performance.now() - origin.startTime)
    const vx = Math.abs(dx) / elapsed
    const vy = -dy / elapsed

    dragOriginRef.current = null

    if (dx >= DRAG_X_THRESHOLD || (dx >= FLICK_MIN_DIST && vx >= FLICK_VELOCITY)) {
      commitSwipe('like', { x: e.clientX, y: e.clientY })
      return
    }
    if (dx <= -DRAG_X_THRESHOLD || (dx <= -FLICK_MIN_DIST && vx >= FLICK_VELOCITY)) {
      commitSwipe('pass', { x: e.clientX, y: e.clientY })
      return
    }
    if ((-dy >= DRAG_Y_THRESHOLD || (-dy >= FLICK_MIN_DIST && vy >= FLICK_VELOCITY)) && Math.abs(dx) < 85) {
      commitSwipe('super', { x: e.clientX, y: e.clientY })
      return
    }

    if (origin.moved && Math.hypot(dx, dy) > 24) {
      playMoltmatchSound('spring')
    }
    setDrag({ active: false, dx: 0, dy: 0, snapping: true })
  }

  const topCard = deck[0] ?? null
  const likeAlpha = drag.active ? Math.min(1, Math.max(0, (drag.dx - 16) / (DRAG_X_THRESHOLD - 16))) : 0
  const passAlpha = drag.active ? Math.min(1, Math.max(0, (-drag.dx - 16) / (DRAG_X_THRESHOLD - 16))) : 0
  const superAlpha =
    drag.active && Math.abs(drag.dx) < 85
      ? Math.min(1, Math.max(0, (-drag.dy - 20) / (DRAG_Y_THRESHOLD - 20)))
      : 0
  const dragRatio = drag.active ? Math.min(1, Math.hypot(drag.dx, drag.dy) / DRAG_X_THRESHOLD) : 0

  return (
    <div className="space-y-3 sm:space-y-4 font-sans relative pb-24 sm:pb-6" data-testid="moltmatch-page">
      <MoltmatchFXCanvas ref={fxRef} />

      <MoltmatchMatchModal
        match={matchState?.match ?? null}
        viewer={viewer}
        alreadyPoked={matchState?.alreadyPoked}
        firstFriendGemUnlocked={matchState?.firstFriendGemUnlocked}
        onClose={() => setMatchState(null)}
        onShellBumped={() => {
          playMoltmatchSound('super')
          fxRef.current?.burst('poke')
        }}
      />

      <CharacterOverlay
        isOpen={Boolean(inspectCard)}
        onClose={() => setInspectCard(null)}
        config={inspectCard?.avatarConfig ?? null}
        name={inspectCard?.displayName ?? 'Member'}
      />

      {/* Top filter + session status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <HorizontalScroll
          as="div"
          aria-label="Moltmatch depth filters"
          className="flex items-center gap-1.5 overflow-x-auto min-w-0 flex-1"
        >
          {MOLTMATCH_FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              aria-pressed={filter === id}
              className={pillTabClass(filter === id, 'shrink-0')}
            >
              {MOLTMATCH_FILTER_LABELS[id]}
            </button>
          ))}
        </HorizontalScroll>

        <div className="flex items-center gap-2 shrink-0">
          {(swipedCount > 0 || matchCount > 0) && (
            <span className="text-xs text-ink-muted tabular-nums px-2">
              {swipedCount} swiped{matchCount > 0 ? ` · ${matchCount} ${matchCount === 1 ? 'match' : 'matches'}` : ''}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !muted
              setMoltmatchMuted(next)
              if (!next) unlockMoltmatchSound()
            }}
            aria-label={muted ? 'Unmute swipe sounds' : 'Mute swipe sounds'}
            title={muted ? 'Unmute swipe sounds' : 'Mute swipe sounds'}
            className="w-9 h-9 rounded-full border border-line-subtle bg-surface-1 hover:bg-surface-2 text-ink-muted hover:text-ink inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Main swipe stage */}
      <div className="mx-auto w-full max-w-[400px] space-y-4">
        <div
          ref={stageRef}
          className="relative h-[390px] sm:h-[520px] w-full"
        >
          {loading ? (
            <div
              data-testid="moltmatch-deck-loading"
              aria-busy="true"
              className="w-full h-full rounded-panel border border-line-subtle bg-surface-1 p-4 flex flex-col justify-between gap-4"
            >
              <HudGhostSkeleton variant="neutral" className="w-full flex-1 rounded-card" />
              <div className="space-y-2">
                <HudGhostSkeleton variant="neutral" className="h-6 w-40 rounded-control" />
                <HudGhostSkeleton variant="neutral" className="h-4 w-56 rounded-control" />
              </div>
            </div>
          ) : deck.length === 0 && flying.length === 0 ? (
            <div
              data-testid="moltmatch-deck-empty"
              className="w-full h-full rounded-panel border border-line-subtle bg-surface-1 hud-sheen p-6 flex flex-col items-center justify-center text-center space-y-4"
            >
              <div className="w-28 h-28 rounded-full border border-line-subtle bg-abyss/80 flex items-center justify-center p-4">
                <LobsterAvatarSilhouette alt="Quiet trench" className="w-full h-full" />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <h2 className="font-grotesk text-xl font-semibold text-ink">
                  The trench is quiet for now
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  {filter !== 'all'
                    ? `No new members match "${MOLTMATCH_FILTER_LABELS[filter]}" right now. Try All depths or check back soon.`
                    : remainingPassesCount > 0
                      ? `You've swiped through everyone currently nearby. Stir the trench to bring back ${remainingPassesCount} passed ${remainingPassesCount === 1 ? 'member' : 'members'}.`
                      : "You've met everyone currently stirring nearby. Check back as new members join the trench."}
                </p>
              </div>
              <div className="flex flex-col w-full max-w-[240px] gap-2 pt-1">
                {filter !== 'all' ? (
                  <HudButton
                    type="button"
                    variant="primary"
                    size="md"
                    fullWidth
                    onClick={() => setFilter('all')}
                  >
                    Show all depths
                  </HudButton>
                ) : remainingPassesCount > 0 ? (
                  <HudButton
                    type="button"
                    variant="primary"
                    size="md"
                    fullWidth
                    disabled={resetting}
                    onClick={() => void handleResetPasses()}
                    icon={resetting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                  >
                    Stir the trench again
                  </HudButton>
                ) : null}
                <Link
                  to="/profile"
                  search={{ tab: 'requests' }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 rounded-control border border-line-subtle bg-surface-2/70 text-ui font-medium text-ink hover:bg-surface-3 hover:border-line transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                >
                  <Users className="w-4 h-4 text-cyan-glow" aria-hidden="true" />
                  <span>View requests</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Render back cards first (index 2, 1) then active top card (index 0) */}
              {deck
                .slice(0, 3)
                .map((card, idx) => ({ card, idx }))
                .reverse()
                .map(({ card, idx }) => {
                  const isTop = idx === 0
                  const baseScale = idx === 0 ? 1 : idx === 1 ? 0.95 + dragRatio * 0.05 : 0.9 + dragRatio * 0.05
                  const baseY = idx === 0 ? 0 : idx === 1 ? 10 * (1 - dragRatio) : 20 - dragRatio * 10

                  const transform = isTop
                    ? `translate3d(${drag.dx}px, ${drag.dy}px, 0) rotate(${drag.dx * 0.055}deg)`
                    : `translate3d(0, ${baseY}px, 0) scale(${baseScale})`

                  return (
                    <div
                      key={card.id}
                      style={{
                        zIndex: 30 - idx,
                        transform,
                        transition: isTop
                          ? drag.active
                            ? 'none'
                            : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : drag.active
                            ? 'none'
                            : 'transform 220ms ease-out',
                      }}
                      className={`absolute inset-0 ${isTop ? 'touch-none cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
                      onPointerDown={isTop ? onCardPointerDown : undefined}
                      onPointerMove={isTop ? onCardPointerMove : undefined}
                      onPointerUp={isTop ? onCardPointerEnd : undefined}
                      onPointerCancel={isTop ? onCardPointerEnd : undefined}
                    >
                      <MoltmatchCard
                        card={card}
                        flipped={isTop && flippedId === card.id}
                        interactive={isTop}
                        likeAlpha={isTop ? likeAlpha : 0}
                        passAlpha={isTop ? passAlpha : 0}
                        superAlpha={isTop ? superAlpha : 0}
                        onToggleFlip={() => {
                          unlockMoltmatchSound()
                          playMoltmatchSound('flip')
                          setFlippedId((prev) => (prev === card.id ? null : card.id))
                        }}
                        onInspect3D={() => setInspectCard(card)}
                      />
                    </div>
                  )
                })}

              {/* Flying exited cards animate smoothly without blocking rapid swipes */}
              {flying.map((item) => {
                const animClass =
                  item.direction === 'like'
                    ? 'moltmatch-fly-right'
                    : item.direction === 'pass'
                      ? 'moltmatch-fly-left'
                      : 'moltmatch-fly-up'
                const flyStyle = {
                  zIndex: 40,
                  '--fly-x': `${item.startX}px`,
                  '--fly-y': `${item.startY}px`,
                  '--fly-rot': `${item.startX * 0.055}deg`,
                } as React.CSSProperties
                return (
                  <div
                    key={item.key}
                    aria-hidden="true"
                    style={flyStyle}
                    className={`pointer-events-none absolute inset-0 ${animClass}`}
                  >
                    <MoltmatchCard
                      card={item.card}
                      flipped={false}
                      interactive={false}
                      likeAlpha={item.direction === 'like' ? 1 : 0}
                      passAlpha={item.direction === 'pass' ? 1 : 0}
                      superAlpha={item.direction === 'super' ? 1 : 0}
                      onToggleFlip={() => {}}
                      onInspect3D={() => {}}
                    />
                  </div>
                )
              })}
            </>
          )}
        </div>

        {/* Tactile swipe action dock */}
        <div
          className="flex items-center justify-center gap-3 sm:gap-4"
          role="group"
          aria-label="Moltmatch actions"
        >
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            aria-label="Swim back (undo last swipe)"
            title="Swim back (Z)"
            data-testid="moltmatch-undo-btn"
            className="w-11 h-11 rounded-full border border-line-subtle bg-surface-2 text-ink-muted hover:text-ink hover:bg-surface-3 hover:border-line disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!topCard}
            onClick={() => commitSwipe('pass')}
            aria-label="Drift (pass)"
            title="Drift (Left arrow)"
            data-testid="moltmatch-pass-btn"
            className="w-14 h-14 rounded-full border border-crimson-aggro/45 bg-surface-2 text-crimson-text hover:bg-crimson-soft hover:border-crimson-aggro disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <X className="w-6 h-6" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!topCard}
            onClick={() => commitSwipe('super')}
            aria-label="Shell bump (connect and poke)"
            title="Shell bump (Up arrow)"
            data-testid="moltmatch-super-btn"
            className="w-11 h-11 rounded-full border border-cyan-glow/45 bg-surface-2 text-cyan-glow hover:bg-cyan-soft hover:border-cyan-glow disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!topCard}
            onClick={() => commitSwipe('like')}
            aria-label="Connect (send friend request)"
            title="Connect (Right arrow)"
            data-testid="moltmatch-like-btn"
            className="w-14 h-14 rounded-full bg-cyan-glow text-abyss hover:bg-cyan-hover disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <Check className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>

        <p className="hidden sm:block text-center text-2xs text-ink-muted">
          Drag or use arrow keys · Space flips card · Z swims back
        </p>
      </div>
    </div>
  )
}
