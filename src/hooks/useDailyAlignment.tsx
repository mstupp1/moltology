import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react'
import { useAuthSession } from '@/hooks/useAuthSession'
import { getAuthJWTToken } from '@/lib/jwt'
import { useOptionalToast } from '@/components/ui/ToastProvider'
import {
  TOTAL_ALIGNMENT_TASKS,
  mergeCompletions,
  computeStreak,
  buildStreakHistory,
  localDateString,
  type AlignmentTaskItem,
  type DailyStreakDay,
} from '@/lib/alignment-tasks'
import {
  getCachedProgressSnapshot,
  getFreshAlignmentSnapshot,
  setCachedAlignmentSnapshot,
  setCachedProgressSnapshot,
  snapshotFromCompletedKeys,
} from '@/lib/alignment-snapshot'
import {
  getDailyAlignmentFn,
  toggleDailyAlignmentTaskFn,
} from '@/lib/server/api'
import { getQueryClient } from '@/lib/query/client'
import { accountProfileQuery, type AccountProfile } from '@/hooks/useAccountProfile'
import { useHudPersist } from '@/hooks/useHudPersist'
import { gemStreakBonus } from '@/lib/gems'
import { getAssetUrl } from '@/lib/assets'
import {
  calculateProgression,
  calculateXpFromHistory,
  type ProgressionState,
} from '@/lib/progression'
import { SilentSynchronizationDialog } from '@/components/hud/SilentSynchronizationDialog'
import {
  ALIGNMENT_ACTION_EVENT,
  type AlignmentActionDetail,
  type AlignmentPractice,
} from '@/lib/alignment-actions'
import { parseLobsterAvatarConfig, type LobsterAvatarConfig } from '@/lib/lobster-avatar'
import { resolveMemberPublicName } from '@/lib/member-handle'
import { clearGuestAlignment, guestAlignmentFor, saveGuestAlignment } from '@/lib/guest-progress'
import { isPracticeDay, normalizeSchedule, practiceDayChecker, type PracticeSchedule } from '@/lib/practice-days'

const PRACTICE_ANYWAY_KEY = 'moltology:alignment:practice-anyway'

/** The off day this device chose to practise on anyway (YYYY-MM-DD), if any. */
function readPracticeAnyway(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(PRACTICE_ANYWAY_KEY)
  } catch {
    return null
  }
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** The one toast shown when the day's tasks are all done, with the gems they earned. */
function completionToastCopy(gems: number, streakDays: number): { message: string; withGems: boolean } {
  if (gems <= 0) return { message: `All ${TOTAL_ALIGNMENT_TASKS} tasks done for today.`, withGems: false }
  const streak = gemStreakBonus(streakDays) > 0 ? ` · ${streakDays}-day streak` : ''
  return { message: `+${gems} Chitin Gems${streak}`, withGems: true }
}

function GemIcon() {
  return <img src={getAssetUrl('/images/chitin_gem.png')} alt="" className="w-4 h-4 object-contain" />
}

export interface AlignmentContextValue {
  tasks: AlignmentTaskItem[]
  completedCount: number
  totalCount: number
  isAllCompleted: boolean
  streakDays: number
  streakHistory: DailyStreakDay[]
  history: Array<{ date: string; completedCount: number }>
  isLoading: boolean
  isSyncing: boolean
  toggleTask: (taskKey: string) => Promise<void>
  setTaskCompleted: (taskKey: string, completed: boolean) => Promise<void>
  openSilentSynchronization: () => void
  /** Opens the timer for Silent Synchronization or Do deep work. */
  openPractice: (practice: AlignmentPractice) => void
  /** Signed-in member's id, or null for guests (keys device-only notes such as today's one thing). */
  memberId: string | null
  refetch: () => Promise<void>
  currentDate: string
  isGuest: boolean
  xp: number
  stage: number
  progression: ProgressionState
  /**
   * True once this member's XP is known, from the server or from the last reading saved on
   * this device, so XP displays never jump from zero. Show a placeholder while false.
   */
  xpReady: boolean
  /** True only once the server has confirmed XP; gains and level-ups are measured from here. */
  xpConfirmed: boolean
  /** True once the streak is known (server, or today's saved reading). */
  streakReady: boolean
  /** The member's practice-day changes, oldest first; empty means the default (Mon to Fri). */
  practiceSchedule: PracticeSchedule
  /** Today is not one of the member's practice days. */
  isOffDay: boolean
  /** Off day with nothing done and no "Practice anyway": show the rest-day note instead of tasks. */
  showRestDay: boolean
  /** Brings today's tasks back on an off day. */
  practiceAnyway: () => void
  /** Replaces the schedule after Settings saves a change. */
  setPracticeSchedule: (schedule: PracticeSchedule) => void
}

const PRACTICE_TASK_KEY: Record<AlignmentPractice, string> = {
  silent: 'silent-synchronization',
  'deep-work': 'iterative-refinement',
}

const AlignmentContext = createContext<AlignmentContextValue | null>(null)

/** How long a server read stays good enough for a provider that remounts often (public pages). */
const RECENT_SYNC_MS = 5 * 60_000
/** Last successful server read per member, for this tab only; a full page load always reads once. */
const recentSync = new Map<string, { date: string; at: number }>()

function syncedRecently(userId: string, date: string): boolean {
  const last = recentSync.get(userId)
  return Boolean(last && last.date === date && Date.now() - last.at < RECENT_SYNC_MS)
}

export interface AlignmentProviderProps {
  children: React.ReactNode
  /**
   * Skip the mount read when this tab read today's alignment in the last few minutes and the
   * saved copy is current. For the public header, which remounts on every public page.
   */
  reuseRecentSync?: boolean
}

export function AlignmentProvider({ children, reuseRecentSync = false }: AlignmentProviderProps) {
  const session = useAuthSession()
  const userId = session.userId
  const isAuthPending = session.isPending
  const isGuest = session.isGuest
  const persist = useHudPersist()

  const toastCtx = useOptionalToast()
  const toast = toastCtx?.toast ?? {
    success: () => '',
    error: () => '',
    warning: () => '',
    info: () => '',
    hud: () => '',
  }

  const [currentDate, setCurrentDate] = useState<string>(() => localDateString())
  const [tasks, setTasks] = useState<AlignmentTaskItem[]>(() => mergeCompletions([]))
  const [history, setHistory] = useState<Array<{ date: string; completedCount: number }>>([])
  const [serverStreakDays, setServerStreakDays] = useState<number>(0)
  const [practiceSchedule, setPracticeScheduleState] = useState<PracticeSchedule>([])
  const [practiceAnywayDate, setPracticeAnywayDate] = useState<string | null>(null)
  useEffect(() => setPracticeAnywayDate(readPracticeAnyway()), [])
  const [serverTodayWasComplete, setServerTodayWasComplete] = useState(false)
  const [hasServerStreakBaseline, setHasServerStreakBaseline] = useState(false)
  const [serverXp, setServerXp] = useState<number>(0)
  const [serverStage, setServerStage] = useState<number>(1)
  const [serverXpUserId, setServerXpUserId] = useState<string | null>(null)
  const [cachedXpUserId, setCachedXpUserId] = useState<string | null>(null)
  const [optimisticXpDelta, setOptimisticXpDelta] = useState<number>(0)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [silentDialogOpen, setSilentDialogOpen] = useState(false)
  const [dialogPractice, setDialogPractice] = useState<AlignmentPractice>('silent')
  const [silentDialogDate, setSilentDialogDate] = useState<string | null>(null)
  const silentDialogUserRef = useRef<string | null>(null)
  const [silentAvatarConfig, setSilentAvatarConfig] = useState<LobsterAvatarConfig | null | undefined>(undefined)
  const [silentAvatarName, setSilentAvatarName] = useState<string | undefined>()

  const loadSilentAvatar = useCallback(async () => {
    if (!userId) {
      setSilentAvatarConfig(null)
      setSilentAvatarName(undefined)
      return
    }
    const activeUserId = userId
    const query = accountProfileQuery(activeUserId)
    const cached = getQueryClient().getQueryData<AccountProfile | null>(query.queryKey)
    if (cached !== undefined) {
      setSilentAvatarConfig(parseLobsterAvatarConfig(cached?.avatarConfig))
      setSilentAvatarName(resolveMemberPublicName({ userId: activeUserId, handle: cached?.handle, larvaId: cached?.larvaId }))
    } else {
      setSilentAvatarConfig(undefined)
    }
    try {
      // Shared profile cache: usually already loaded by the top pill, so no extra request.
      const profile = await getQueryClient().fetchQuery(query)
      if (userIdRef.current !== activeUserId) return
      setSilentAvatarConfig(parseLobsterAvatarConfig(profile?.avatarConfig))
      setSilentAvatarName(resolveMemberPublicName({ userId: activeUserId, handle: profile?.handle, larvaId: profile?.larvaId }))
    } catch {
      if (userIdRef.current !== activeUserId) return
      setSilentAvatarConfig(null)
      setSilentAvatarName(resolveMemberPublicName({ userId: activeUserId }))
    }
  }, [userId])

  /* Profile data is fetched only when the member opens this practice. */
  const profileAvatarRef = useRef(loadSilentAvatar)
  profileAvatarRef.current = loadSilentAvatar
  useEffect(() => {
    if (!userId) {
      setSilentAvatarConfig(null)
      setSilentAvatarName(undefined)
      return
    }
    setSilentAvatarConfig(undefined)
    const onAvatarChanged = () => { void profileAvatarRef.current() }
    window.addEventListener('profile-avatar-changed', onAvatarChanged)
    return () => window.removeEventListener('profile-avatar-changed', onAvatarChanged)
  }, [userId])

  // Synchronous references to eliminate stale closures and race conditions on rapid clicks
  const tasksRef = useRef<AlignmentTaskItem[]>(tasks)
  tasksRef.current = tasks

  const userIdRef = useRef<string | null>(userId)
  userIdRef.current = userId

  const currentDateRef = useRef<string>(currentDate)
  currentDateRef.current = currentDate

  const toastRef = useRef(toast)
  toastRef.current = toast
  const completionToastPendingRef = useRef(false)
  const showCompletionToast = useCallback((gems: number, streakDays: number) => {
    const copy = completionToastCopy(gems, streakDays)
    toastRef.current.success(copy.message, {
      id: 'daily-alignment-complete-toast',
      title: 'Daily alignment done',
      duration: 6000,
      ...(copy.withGems ? { icon: <GemIcon />, action: { label: 'Shop', href: '/character/shop' } } : {}),
    })
  }, [])

  const persistRef = useRef(persist)
  persistRef.current = persist

  const initialFetchDoneRef = useRef(false)
  const snapshotUserRef = useRef<string | null>(null)
  const hasTrustworthyCountRef = useRef(false)

  // Track pending optimistic target states per task key to prevent server responses from stomping in-flight clicks
  const pendingOverridesRef = useRef<Map<string, boolean>>(new Map())
  // Serial queue of task keys to persist sequentially to the backend
  const queueRef = useRef<string[]>([])
  const isProcessingRef = useRef<boolean>(false)

  const persistSnapshot = useCallback((date: string, nextTasks: AlignmentTaskItem[]) => {
    const id = userIdRef.current
    if (!id) return
    setCachedAlignmentSnapshot(
      id,
      snapshotFromCompletedKeys(
        date,
        nextTasks.filter((t) => t.completed).map((t) => t.key),
      ),
    )
  }, [])

  const markCountReady = useCallback((nextTasks: AlignmentTaskItem[], date: string) => {
    hasTrustworthyCountRef.current = true
    persistSnapshot(date, nextTasks)
    setIsLoading(false)
  }, [persistSnapshot])

  const applyPendingOverrides = useCallback((serverTasks: AlignmentTaskItem[]): AlignmentTaskItem[] => {
    if (pendingOverridesRef.current.size === 0) return serverTasks
    return serverTasks.map((t) => {
      if (pendingOverridesRef.current.has(t.key)) {
        return {
          ...t,
          completed: pendingOverridesRef.current.get(t.key)!,
        }
      }
      return t
    })
  }, [])

  // Fetch alignment from backend for authenticated users
  const fetchAlignment = useCallback(async (targetDate: string, isSilent = false) => {
    if (!userId) {
      hasTrustworthyCountRef.current = true
      setIsLoading(false)
      return
    }

    if (!isSilent && !hasTrustworthyCountRef.current) {
      setIsLoading(true)
    }

    try {
      const token = await getAuthJWTToken()
      if (!token) {
        // Signed-in chrome with no JWT yet: do not paint the unauthenticated empty stub as 0/8.
        return
      }

      const data = await getDailyAlignmentFn({
        data: { date: targetDate, token },
      })
      if (data) {
        const serverHistory = data.history || []
        const schedule = normalizeSchedule(data.practiceSchedule)
        setPracticeScheduleState(schedule)
        setServerStreakDays(data.streakDays || 0)
        setServerTodayWasComplete(
          serverHistory.find((day) => day.date === targetDate)?.completedCount === TOTAL_ALIGNMENT_TASKS,
        )
        setHasServerStreakBaseline(true)
        const mergedTasks = applyPendingOverrides(data.tasks)
        tasksRef.current = mergedTasks
        setTasks(mergedTasks)
        markCountReady(mergedTasks, targetDate)

        setServerXp(data.xp ?? 0)
        setServerStage(data.stage ?? 1)
        setServerXpUserId(userId)
        recentSync.set(userId, { date: targetDate, at: Date.now() })
        setCachedProgressSnapshot(userId, {
          date: targetDate,
          xp: data.xp ?? 0,
          stage: data.stage ?? 1,
          streakDays: data.streakDays || 0,
          todayWasComplete:
            serverHistory.find((day) => day.date === targetDate)?.completedCount === TOTAL_ALIGNMENT_TASKS,
          history: serverHistory,
          practiceSchedule: schedule,
        })

        if (pendingOverridesRef.current.size === 0) {
          setHistory(serverHistory)
          setOptimisticXpDelta(0)
        } else {
          // If pending overrides are active, merge history while preserving currentDate's optimistic count
          const optimisticCount = mergedTasks.filter((t) => t.completed).length
          const withoutToday = serverHistory.filter((h) => h.date !== targetDate)
          setHistory([...withoutToday, { date: targetDate, completedCount: optimisticCount }])
        }
      }
    } catch (err) {
      console.warn('[useDailyAlignment] Failed to fetch alignment from server:', err)
    } finally {
      if (hasTrustworthyCountRef.current) {
        setIsLoading(false)
      }
      initialFetchDoneRef.current = true
    }
  }, [userId, applyPendingOverrides, markCountReady])

  // Seed last-known liturgies before paint so the header never flashes a fake 0/8
  useIsomorphicLayoutEffect(() => {
    if (!userId) {
      snapshotUserRef.current = null
      if (!isAuthPending) {
        // Guests pick up today's ticks from this device, so a reload keeps them.
        const today = localDateString()
        const guestKeys = guestAlignmentFor(today)
        const guestTasks = mergeCompletions(guestKeys)
        tasksRef.current = guestTasks
        setTasks(guestTasks)
        setHistory(guestKeys.length > 0 ? [{ date: today, completedCount: guestKeys.length }] : [])
        setHasServerStreakBaseline(false)
        setPracticeScheduleState([])
        hasTrustworthyCountRef.current = true
        setIsLoading(false)
      }
      return
    }

    if (snapshotUserRef.current === userId && hasTrustworthyCountRef.current) return
    snapshotUserRef.current = userId

    const today = localDateString()
    // Last-known XP (any age) and streak (today only), so nothing paints as Stage 1 / 0.
    const progress = getCachedProgressSnapshot(userId)
    if (progress) {
      setServerXp(progress.xp)
      setServerStage(progress.stage)
      setCachedXpUserId(userId)
      setPracticeScheduleState(progress.practiceSchedule ?? [])
      if (progress.date === today) {
        setServerStreakDays(progress.streakDays)
        setServerTodayWasComplete(progress.todayWasComplete)
        setHistory(progress.history)
        setHasServerStreakBaseline(true)
      }
    }
    const snapshot = getFreshAlignmentSnapshot(userId, today)
    if (!snapshot) return

    const merged = applyPendingOverrides(mergeCompletions(snapshot.completedKeys))
    tasksRef.current = merged
    setTasks(merged)
    markCountReady(merged, today)
  }, [userId, isAuthPending, applyPendingOverrides, markCountReady])

  // Re-fetch on user login or date change
  useEffect(() => {
    const today = localDateString()
    setCurrentDate(today)
    currentDateRef.current = today

    if (userId) {
      const progress = reuseRecentSync ? getCachedProgressSnapshot(userId) : null
      if (
        reuseRecentSync &&
        syncedRecently(userId, today) &&
        getFreshAlignmentSnapshot(userId, today) &&
        progress?.date === today
      ) {
        // Seeded from the saved copy above, which this tab confirmed minutes ago.
        setServerXpUserId(userId)
        hasTrustworthyCountRef.current = true
        initialFetchDoneRef.current = true
        setIsLoading(false)
        return
      }
      fetchAlignment(today, hasTrustworthyCountRef.current)
    } else if (!isAuthPending) {
      hasTrustworthyCountRef.current = true
      setIsLoading(false)
    }
  }, [userId, isAuthPending, fetchAlignment, reuseRecentSync])

  // Check for local calendar date turnover on window focus
  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleFocus = () => {
      const today = localDateString()
      if (today !== currentDate) {
        setCurrentDate(today)
        currentDateRef.current = today
        if (userId) {
          const snapshot = getFreshAlignmentSnapshot(userId, today)
          if (snapshot) {
            const merged = applyPendingOverrides(mergeCompletions(snapshot.completedKeys))
            tasksRef.current = merged
            setTasks(merged)
            markCountReady(merged, today)
            fetchAlignment(today, true)
          } else {
            hasTrustworthyCountRef.current = false
            setIsLoading(true)
            fetchAlignment(today, false)
          }
        } else {
          const fresh = mergeCompletions([])
          tasksRef.current = fresh
          setTasks(fresh)
          hasTrustworthyCountRef.current = true
          setIsLoading(false)
        }
      }
    }

    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [currentDate, userId, fetchAlignment, applyPendingOverrides, markCountReady])

  // Serial queue worker to process mutations sequentially without race conditions
  const triggerQueueProcessing = useCallback(() => {
    if (isProcessingRef.current) return
    isProcessingRef.current = true
    setIsSyncing(true)
    persistRef.current.begin('daily-alignment')

    const runQueue = async () => {
      try {
        while (queueRef.current.length > 0) {
          const nextKey = queueRef.current.shift()!
          const targetCompleted = pendingOverridesRef.current.get(nextKey)
          if (targetCompleted === undefined) {
            continue
          }

          try {
            const token = await getAuthJWTToken()
            const response = await toggleDailyAlignmentTaskFn({
              data: {
                taskKey: nextKey,
                completed: targetCompleted,
                date: currentDateRef.current,
                userId: userIdRef.current || undefined,
                token: token ?? undefined,
              },
            })

            // If the pending override has not changed during this in-flight call, clear it
            if (pendingOverridesRef.current.get(nextKey) === targetCompleted) {
              pendingOverridesRef.current.delete(nextKey)
            }

            if (response) {
              const merged = response.tasks.map((serverTask) => {
                if (pendingOverridesRef.current.has(serverTask.key)) {
                  return {
                    ...serverTask,
                    completed: pendingOverridesRef.current.get(serverTask.key)!,
                  }
                }
                return serverTask
              })

              tasksRef.current = merged
              setTasks(merged)
              persistSnapshot(currentDateRef.current, merged)

              const gemsDelta = response.gemsDelta ?? 0
              const serverAllDone = response.tasks.every((task) => task.completed)
              if (completionToastPendingRef.current && (serverAllDone || queueRef.current.length === 0)) {
                completionToastPendingRef.current = false
                showCompletionToast(serverAllDone ? gemsDelta : 0, response.streakDays ?? 0)
              } else if (gemsDelta > 0) {
                toastRef.current.success(`+${gemsDelta} Chitin Gems`, {
                  id: 'daily-alignment-gems-toast',
                  title: 'Gems earned',
                  icon: <GemIcon />,
                  action: { label: 'Shop', href: '/character/shop' },
                })
              }

              const remainingOverridesCount = pendingOverridesRef.current.size
              setServerXp(response.xp ?? 0)
              setServerStage(response.stage ?? 1)
              const responseHistory = response.history || []
              if (response.practiceSchedule) setPracticeScheduleState(normalizeSchedule(response.practiceSchedule))
              setServerStreakDays(response.streakDays || 0)
              setServerTodayWasComplete(
                responseHistory.find((day) => day.date === currentDateRef.current)?.completedCount === TOTAL_ALIGNMENT_TASKS,
              )
              setHasServerStreakBaseline(true)

              if (remainingOverridesCount > 0) {
                const optimisticCount = merged.filter((t) => t.completed).length
                const withoutToday = responseHistory.filter((h) => h.date !== currentDateRef.current)
                setHistory([...withoutToday, { date: currentDateRef.current, completedCount: optimisticCount }])
              } else {
                setHistory(responseHistory)
                setOptimisticXpDelta(0)
              }
            }
          } catch (err) {
            console.warn('[useDailyAlignment] Remote alignment sync disrupted:', err)
            pendingOverridesRef.current.delete(nextKey)
            if (completionToastPendingRef.current && queueRef.current.length === 0) {
              completionToastPendingRef.current = false
              showCompletionToast(0, 0)
            }
            toastRef.current.warning("Saved on this device. We'll sync it when you're back online.", {
              id: 'daily-alignment-sync-warning',
              duration: 4000,
            })
          }
        }
      } finally {
        isProcessingRef.current = false
        setIsSyncing(false)
        persistRef.current.end('daily-alignment')
      }
    }

    runQueue()
  }, [showCompletionToast])

  const completedTasks = useMemo(() => tasks.filter((t) => t.completed), [tasks])
  const completedCount = completedTasks.length
  const isAllCompleted = completedCount === TOTAL_ALIGNMENT_TASKS

  const streakDays = useMemo(() => {
    if (userId && hasServerStreakBaseline) {
      const optimisticTodayIsComplete = tasks.every((task) => task.completed)
      if (serverTodayWasComplete && !optimisticTodayIsComplete) {
        return Math.max(0, serverStreakDays - 1)
      }
      if (!serverTodayWasComplete && optimisticTodayIsComplete) {
        return serverStreakDays + 1
      }
      return serverStreakDays
    }
    return computeStreak(history, currentDate, TOTAL_ALIGNMENT_TASKS, practiceDayChecker(practiceSchedule))
  }, [userId, hasServerStreakBaseline, serverTodayWasComplete, serverStreakDays, tasks, history, currentDate, practiceSchedule])

  const streakHistory = useMemo(() => {
    return buildStreakHistory(history, currentDate, 14, TOTAL_ALIGNMENT_TASKS, practiceDayChecker(practiceSchedule))
  }, [history, currentDate, practiceSchedule])

  const isOffDay = !isPracticeDay(currentDate, practiceSchedule)
  const showRestDay = isOffDay && completedCount === 0 && practiceAnywayDate !== currentDate
  const practiceAnyway = useCallback(() => {
    const date = currentDateRef.current
    setPracticeAnywayDate(date)
    try {
      window.localStorage.setItem(PRACTICE_ANYWAY_KEY, date)
    } catch {
      // Private mode: it lasts for this visit only.
    }
  }, [])
  const setPracticeSchedule = useCallback((schedule: PracticeSchedule) => {
    const next = normalizeSchedule(schedule)
    setPracticeScheduleState(next)
    const id = userIdRef.current
    const progress = id ? getCachedProgressSnapshot(id) : null
    if (id && progress) setCachedProgressSnapshot(id, { ...progress, practiceSchedule: next })
  }, [])

  const setTaskCompleted = useCallback(
    async (taskKeyOrId: string, nextCompleted: boolean) => {
      const targetKey = taskKeyOrId.toLowerCase().trim()
      const currentTasks = tasksRef.current
      const currentTask = currentTasks.find((t) => t.key === targetKey || t.id === targetKey)
      if (!currentTask) return

      const canonicalKey = currentTask.key

      // Determine next completion state based on current optimistic state
      if (currentTask.completed === nextCompleted) return

      // Record pending override
      pendingOverridesRef.current.set(canonicalKey, nextCompleted)

      // Compute updated tasks array immediately
      const prevCount = currentTasks.filter((t) => t.completed).length
      const nextTasks = currentTasks.map((t) =>
        t.key === canonicalKey ? { ...t, completed: nextCompleted } : t
      )
      const nextCount = nextTasks.filter((t) => t.completed).length

      // Synchronously update ref & React state
      tasksRef.current = nextTasks
      setTasks(nextTasks)
      persistSnapshot(currentDateRef.current, nextTasks)

      // Synchronously update local history for instant streak/heatmap alignment
      setHistory((prev) => {
        const existing = prev.filter((h) => h.date !== currentDateRef.current)
        return [...existing, { date: currentDateRef.current, completedCount: nextCount }]
      })

      // Completion celebration trigger
      // Completion: signed-in members wait for the server so gems land in the same toast.
      if (prevCount < TOTAL_ALIGNMENT_TASKS && nextCount === TOTAL_ALIGNMENT_TASKS) {
        if (userIdRef.current) completionToastPendingRef.current = true
        else showCompletionToast(0, 0)
      } else if (!nextCompleted) {
        completionToastPendingRef.current = false
      }

      // Optimistic XP adjustment
      const willComplete = nextCompleted
      let delta = willComplete ? 10 : -10
      if (willComplete && nextCount === TOTAL_ALIGNMENT_TASKS) {
        delta += 20
      } else if (!willComplete && prevCount === TOTAL_ALIGNMENT_TASKS) {
        delta -= 20
      }
      setOptimisticXpDelta((prev) => prev + delta)

      // Authenticated users: enqueue background sync. Guests keep today's ticks on this device
      // until they sign in, when the claim below saves them to the account.
      if (userIdRef.current) {
        if (!queueRef.current.includes(canonicalKey)) {
          queueRef.current.push(canonicalKey)
        }
        triggerQueueProcessing()
      } else {
        saveGuestAlignment(currentDateRef.current, nextTasks.filter((t) => t.completed).map((t) => t.key))
      }
    },
    [triggerQueueProcessing, persistSnapshot, showCompletionToast]
  )

  const toggleTask = useCallback(async (taskKey: string) => {
    const key = taskKey.toLowerCase().trim()
    const current = tasksRef.current.find((task) => task.key === key || task.id === key)
    if (current) await setTaskCompleted(taskKey, !current.completed)
  }, [setTaskCompleted])
  // Once the new member's day has loaded, save the ticks they made as a guest today.
  const guestClaimUserRef = useRef<string | null>(null)
  useEffect(() => {
    if (!userId || !hasServerStreakBaseline || guestClaimUserRef.current === userId) return
    guestClaimUserRef.current = userId
    const guestKeys = guestAlignmentFor(currentDateRef.current)
    clearGuestAlignment()
    const missing = guestKeys.filter((key) => !tasksRef.current.find((task) => task.key === key)?.completed)
    if (missing.length === 0) return
    toastRef.current.success(
      missing.length === 1 ? 'Saved the task you finished before signing up.' : `Saved the ${missing.length} tasks you finished before signing up.`,
      { id: 'guest-alignment-claimed' },
    )
    for (const key of missing) void setTaskCompleted(key, true)
  }, [userId, hasServerStreakBaseline, setTaskCompleted])

  const openPractice = useCallback((practice: AlignmentPractice) => {
    silentDialogUserRef.current = userIdRef.current
    setSilentDialogDate(currentDateRef.current)
    setDialogPractice(practice)
    setSilentDialogOpen(true)
    void profileAvatarRef.current()
  }, [])
  const openSilentSynchronization = useCallback(() => openPractice('silent'), [openPractice])
  const completeSilentSynchronization = useCallback(() => {
    const sameDate = silentDialogDate === currentDateRef.current
    const sameUser = silentDialogUserRef.current === userIdRef.current
    if (sameDate && sameUser) {
      void setTaskCompleted(PRACTICE_TASK_KEY[dialogPractice], true)
    }
  }, [silentDialogDate, dialogPractice, setTaskCompleted])

  // Real actions elsewhere in the app (a forum reply, a finished lesson, an Oracle message)
  // check off the matching task for today. Already-done tasks stay as they are.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onAction = (event: Event) => {
      const key = (event as CustomEvent<AlignmentActionDetail>).detail?.taskKey
      const task = key ? tasksRef.current.find((t) => t.key === key) : undefined
      if (!task || task.completed) return
      void setTaskCompleted(task.key, true)
      toastRef.current.success(`${task.title} checked off`, { id: `alignment-action-${task.key}` })
    }
    window.addEventListener(ALIGNMENT_ACTION_EVENT, onAction)
    return () => window.removeEventListener(ALIGNMENT_ACTION_EVENT, onAction)
  }, [setTaskCompleted])

  const refetch = useCallback(async () => {
    await fetchAlignment(currentDateRef.current)
  }, [fetchAlignment])

  const progression = useMemo<ProgressionState>(() => {
    if (userId) {
      const currentXp = Math.max(0, serverXp + optimisticXpDelta)
      return calculateProgression(currentXp)
    }
    const guestXp = calculateXpFromHistory(history, currentDate, tasks)
    return calculateProgression(guestXp)
  }, [userId, serverXp, optimisticXpDelta, history, currentDate, tasks])

  const effectiveXp = progression.xp
  const effectiveStage = progression.stage
  const xpConfirmed = !userId || serverXpUserId === userId
  const xpReady = xpConfirmed || cachedXpUserId === userId
  const streakReady = !userId || hasServerStreakBaseline

  const value = useMemo<AlignmentContextValue>(() => ({
    tasks,
    completedCount,
    totalCount: TOTAL_ALIGNMENT_TASKS,
    isAllCompleted,
    streakDays,
    streakHistory,
    history,
    isLoading,
    isSyncing,
    toggleTask,
    setTaskCompleted,
    openSilentSynchronization,
    openPractice,
    memberId: userId ?? null,
    refetch,
    currentDate,
    isGuest,
    xp: effectiveXp,
    stage: effectiveStage,
    progression,
    xpReady,
    xpConfirmed,
    streakReady,
    practiceSchedule,
    isOffDay,
    showRestDay,
    practiceAnyway,
    setPracticeSchedule,
  }), [
    tasks,
    completedCount,
    isAllCompleted,
    streakDays,
    streakHistory,
    history,
    isLoading,
    isSyncing,
    toggleTask,
    setTaskCompleted,
    openSilentSynchronization,
    openPractice,
    userId,
    refetch,
    currentDate,
    isGuest,
    effectiveXp,
    effectiveStage,
    progression,
    xpReady,
    xpConfirmed,
    streakReady,
    practiceSchedule,
    isOffDay,
    showRestDay,
    practiceAnyway,
    setPracticeSchedule,
  ])

  return (
    <AlignmentContext.Provider value={value}>
      {children}
      <SilentSynchronizationDialog
        open={silentDialogOpen}
        onClose={() => setSilentDialogOpen(false)}
        onComplete={completeSilentSynchronization}
        avatarConfig={silentAvatarConfig}
        avatarPending={Boolean(userId) && silentAvatarConfig === undefined}
        avatarName={silentAvatarName}
        practice={dialogPractice}
      />
    </AlignmentContext.Provider>
  )
}

function useStandaloneDailyAlignment(): AlignmentContextValue {
  const [tasks, setTasks] = useState<AlignmentTaskItem[]>(() => mergeCompletions([]))
  const tasksRef = useRef<AlignmentTaskItem[]>(tasks)
  tasksRef.current = tasks
  const currentDate = useMemo(() => localDateString(), [])
  const completedTasks = useMemo(() => tasks.filter((t) => t.completed), [tasks])
  const completedCount = completedTasks.length
  const isAllCompleted = completedCount === TOTAL_ALIGNMENT_TASKS

  const toggleTask = useCallback(async (taskKeyOrId: string) => {
    const targetKey = taskKeyOrId.toLowerCase().trim()
    setTasks((prev) => {
      const next = prev.map((t) =>
        t.key === targetKey || t.id === targetKey
          ? { ...t, completed: !t.completed }
          : t
      )
      tasksRef.current = next
      return next
    })
  }, [])
  const setTaskCompleted = useCallback(async (taskKeyOrId: string, completed: boolean) => {
    const key = taskKeyOrId.toLowerCase().trim()
    setTasks((prev) => {
      const next = prev.map((t) => t.key === key || t.id === key ? { ...t, completed } : t)
      tasksRef.current = next
      return next
    })
  }, [])
  const openSilentSynchronization = useCallback(() => {}, [])
  const openPractice = useCallback((_practice: AlignmentPractice) => {}, [])

  const refetch = useCallback(async () => {}, [])

  const progression = useMemo<ProgressionState>(() => {
    const xp = calculateXpFromHistory([], currentDate, tasks)
    return calculateProgression(xp)
  }, [currentDate, tasks])

  return {
    tasks,
    completedCount,
    totalCount: TOTAL_ALIGNMENT_TASKS,
    isAllCompleted,
    streakDays: 0,
    streakHistory: buildStreakHistory([], currentDate, 14),
    history: [],
    isLoading: false,
    isSyncing: false,
    toggleTask,
    setTaskCompleted,
    openSilentSynchronization,
    openPractice,
    memberId: null,
    refetch,
    currentDate,
    isGuest: true,
    xp: progression.xp,
    stage: progression.stage,
    progression,
    xpReady: true,
    xpConfirmed: true,
    streakReady: true,
    practiceSchedule: [],
    isOffDay: false,
    showRestDay: false,
    practiceAnyway: noop,
    setPracticeSchedule: noop,
  }
}

function noop() {}

export function useDailyAlignment(): AlignmentContextValue {
  const ctx = useContext(AlignmentContext)
  if (!ctx) {
    return useStandaloneDailyAlignment()
  }
  return ctx
}
