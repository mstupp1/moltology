import React from 'react'
import { renderHook, act, waitFor, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AlignmentProvider, useDailyAlignment } from './useDailyAlignment'
import { reportAlignmentAction } from '@/lib/alignment-actions'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { CANONICAL_ALIGNMENT_TASKS, mergeCompletions, localDateString, shiftDays } from '@/lib/alignment-tasks'
import { getCachedAlignmentSnapshot, setCachedAlignmentSnapshot } from '@/lib/alignment-snapshot'
import * as serverApi from '@/lib/server/api'
import { getAuthJWTToken } from '@/lib/jwt'
import { readGuestProgress, saveGuestAlignment } from '@/lib/guest-progress'

// Mock authClient
const mockAuthClient = {
  useSession: vi.fn(),
}
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: () => mockAuthClient.useSession(),
  },
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('mock-jwt-token'),
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ToastProvider>
    <AlignmentProvider>{children}</AlignmentProvider>
  </ToastProvider>
)

describe('useDailyAlignment Hook Optimistic State & Rapid Clicks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(getAuthJWTToken).mockResolvedValue('mock-jwt-token')
    mockAuthClient.useSession.mockReturnValue({
      data: { user: { id: 'test-user-123' } },
      isPending: false,
    })
  })


  it('keeps repeated silent sessions complete without duplicate XP or writes', async () => {
    mockAuthClient.useSession.mockReturnValue({ data: null, isPending: false })
    const write = vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn')
    const { result } = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.openSilentSynchronization())
    fireEvent.click(await screen.findByRole('button', { name: 'Close dialog' }))
    expect(result.current.tasks[0].completed).toBe(false)
    act(() => result.current.openSilentSynchronization())
    fireEvent.click(await screen.findByRole('button', { name: 'Start timer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(result.current.tasks[0].completed).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Silent synchronization' })).toBeInTheDocument()
    const xp = result.current.xp
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    act(() => result.current.openSilentSynchronization())
    fireEvent.click(await screen.findByRole('button', { name: 'Start timer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(result.current.completedCount).toBe(1)
    expect(result.current.xp).toBe(xp)
    expect(write).not.toHaveBeenCalled()
  })

  it('handles rapid clicking across multiple tasks without state rollback or flicker', async () => {
    const inFlightResolvers: Array<() => void> = []

    // Mock getDailyAlignmentFn
    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: '2026-08-27',
      tasks: mergeCompletions([]),
      completedKeys: [],
      completedCount: 0,
      totalCount: 8,
      isAllCompleted: false,
      history: [],
      streakDays: 0,
    })

    const completedServerKeys: string[] = []

    vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn').mockImplementation(async ({ data }: any) => {
      const { taskKey, completed } = data
      if (completed) {
        if (!completedServerKeys.includes(taskKey)) completedServerKeys.push(taskKey)
      } else {
        const idx = completedServerKeys.indexOf(taskKey)
        if (idx >= 0) completedServerKeys.splice(idx, 1)
      }

      const tasksSnapshot = mergeCompletions(completedServerKeys)

      // Return a promise that only resolves when manually triggered
      await new Promise<void>((resolve) => {
        inFlightResolvers.push(resolve)
      })

      return {
        date: '2026-08-27',
        tasks: tasksSnapshot,
        completedKeys: [...completedServerKeys],
        completedCount: completedServerKeys.length,
        totalCount: 8,
        isAllCompleted: completedServerKeys.length === 8,
        history: [{ date: '2026-08-27', completedCount: completedServerKeys.length }],
        streakDays: 1,
      }
    })

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.completedCount).toBe(0)

    // Rapidly toggle Task 1, Task 2, Task 3 in quick succession
    act(() => {
      result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[0].key)
      result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[1].key)
      result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[2].key)
    })

    // UI should immediately reflect all 3 tasks as completed optimistically
    expect(result.current.tasks[0].completed).toBe(true)
    expect(result.current.tasks[1].completed).toBe(true)
    expect(result.current.tasks[2].completed).toBe(true)
    expect(result.current.completedCount).toBe(3)

    // Helper to resolve the next in-flight server mutation
    const resolveNext = async () => {
      await waitFor(() => {
        expect(inFlightResolvers.length).toBeGreaterThan(0)
      })
      const resolver = inFlightResolvers.shift()!
      await act(async () => {
        resolver()
      })
    }

    // Resolve the first network request (for Task 1)
    // Even though Task 1 server response only has Task 1 completed,
    // Tasks 2 and 3 MUST NOT roll back to false in the UI!
    await resolveNext()

    expect(result.current.tasks[0].completed).toBe(true)
    expect(result.current.tasks[1].completed).toBe(true)
    expect(result.current.tasks[2].completed).toBe(true)
    expect(result.current.completedCount).toBe(3)

    // Resolve second request
    await resolveNext()

    expect(result.current.tasks[0].completed).toBe(true)
    expect(result.current.tasks[1].completed).toBe(true)
    expect(result.current.tasks[2].completed).toBe(true)
    expect(result.current.completedCount).toBe(3)

    // Resolve third request
    await resolveNext()

    await waitFor(() => {
      expect(result.current.isSyncing).toBe(false)
    })

    expect(result.current.tasks[0].completed).toBe(true)
    expect(result.current.tasks[1].completed).toBe(true)
    expect(result.current.tasks[2].completed).toBe(true)
    expect(result.current.completedCount).toBe(3)
  })

  it('handles rapid clicking of the SAME task (ON -> OFF -> ON) accurately', async () => {
    const inFlightResolvers: Array<() => void> = []
    const completedServerKeys: string[] = []

    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: '2026-08-27',
      tasks: mergeCompletions([]),
      completedKeys: [],
      completedCount: 0,
      totalCount: 8,
      isAllCompleted: false,
      history: [],
      streakDays: 0,
    })

    vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn').mockImplementation(async ({ data }: any) => {
      const { taskKey, completed } = data
      if (completed) {
        if (!completedServerKeys.includes(taskKey)) completedServerKeys.push(taskKey)
      } else {
        const idx = completedServerKeys.indexOf(taskKey)
        if (idx >= 0) completedServerKeys.splice(idx, 1)
      }

      await new Promise<void>((resolve) => {
        inFlightResolvers.push(resolve)
      })

      return {
        date: '2026-08-27',
        tasks: mergeCompletions(completedServerKeys),
        completedKeys: [...completedServerKeys],
        completedCount: completedServerKeys.length,
        totalCount: 8,
        isAllCompleted: false,
        history: [{ date: '2026-08-27', completedCount: completedServerKeys.length }],
        streakDays: 1,
      }
    })

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    const taskKey = CANONICAL_ALIGNMENT_TASKS[0].key

    // Click ON
    act(() => {
      result.current.toggleTask(taskKey)
    })
    expect(result.current.tasks[0].completed).toBe(true)

    // Click OFF rapidly while first request is in-flight
    act(() => {
      result.current.toggleTask(taskKey)
    })
    expect(result.current.tasks[0].completed).toBe(false)

    // Click ON rapidly again
    act(() => {
      result.current.toggleTask(taskKey)
    })
    expect(result.current.tasks[0].completed).toBe(true)

    // Resolve first in-flight request
    await waitFor(() => {
      expect(inFlightResolvers.length).toBeGreaterThan(0)
    })
    const resolver = inFlightResolvers.shift()!
    await act(async () => {
      resolver()
    })

    // If second request was dispatched or skipped because target matches, wait for sync to finish
    if (inFlightResolvers.length > 0) {
      const resolver2 = inFlightResolvers.shift()!
      await act(async () => {
        resolver2()
      })
    }

    await waitFor(() => {
      expect(result.current.isSyncing).toBe(false)
    })

    expect(result.current.tasks[0].completed).toBe(true)
  })

  it('operates correctly for guest users without server calls', async () => {
    mockAuthClient.useSession.mockReturnValue({
      data: null,
      isPending: false,
    })

    const toggleSpy = vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn')

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.isGuest).toBe(true)

    act(() => {
      result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[0].key)
      result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[1].key)
    })

    expect(result.current.tasks[0].completed).toBe(true)
    expect(result.current.tasks[1].completed).toBe(true)
    expect(result.current.completedCount).toBe(2)
    expect(toggleSpy).not.toHaveBeenCalled()
  })

  it('checks off a task when a real action reports it, once', async () => {
    mockAuthClient.useSession.mockReturnValue({ data: null, isPending: false })
    const { result } = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const index = CANONICAL_ALIGNMENT_TASKS.findIndex((t) => t.key === 'community-outreach')

    act(() => reportAlignmentAction('community-outreach'))
    expect(result.current.tasks[index].completed).toBe(true)
    expect(result.current.completedCount).toBe(1)

    act(() => reportAlignmentAction('community-outreach'))
    act(() => reportAlignmentAction('not-a-task'))
    expect(result.current.completedCount).toBe(1)
  })

  it('keeps guest ticks on this device across a reload', async () => {
    mockAuthClient.useSession.mockReturnValue({ data: null, isPending: false })
    const keys = CANONICAL_ALIGNMENT_TASKS.slice(0, 2).map((t) => t.key)

    const first = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(first.result.current.isLoading).toBe(false))
    act(() => {
      for (const key of keys) first.result.current.toggleTask(key)
    })
    expect(readGuestProgress().alignment).toEqual({ date: localDateString(), completedKeys: keys })
    first.unmount()

    const second = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(second.result.current.completedCount).toBe(2))
    expect(second.result.current.xp).toBeGreaterThan(0)
  })

  it('ignores guest ticks from another day', async () => {
    mockAuthClient.useSession.mockReturnValue({ data: null, isPending: false })
    saveGuestAlignment(shiftDays(localDateString(), -1), [CANONICAL_ALIGNMENT_TASKS[0].key])

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.completedCount).toBe(0)
  })

  it('saves today\'s guest ticks to the account after sign-in, skipping ones already done', async () => {
    const today = localDateString()
    const [done, fresh1, fresh2] = CANONICAL_ALIGNMENT_TASKS.slice(0, 3).map((t) => t.key)
    saveGuestAlignment(today, [done, fresh1, fresh2])

    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: today,
      tasks: mergeCompletions([done]),
      completedKeys: [done],
      completedCount: 1,
      totalCount: 8,
      isAllCompleted: false,
      history: [{ date: today, completedCount: 1 }],
      streakDays: 0,
    })
    const toggleSpy = vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn').mockImplementation(async ({ data }) => ({
      date: today,
      tasks: mergeCompletions([done, fresh1, fresh2]),
      completedKeys: [done, fresh1, fresh2],
      completedCount: 3,
      totalCount: 8,
      isAllCompleted: false,
      history: [{ date: today, completedCount: 3 }],
      streakDays: 0,
      xp: 30,
      stage: 1,
      taskKey: data.taskKey,
    }) as never)

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    await waitFor(() => expect(toggleSpy).toHaveBeenCalledTimes(2))
    expect(toggleSpy.mock.calls.map(([arg]) => (arg as { data: { taskKey: string; completed: boolean } }).data))
      .toEqual([
        expect.objectContaining({ taskKey: fresh1, completed: true }),
        expect.objectContaining({ taskKey: fresh2, completed: true }),
      ])
    await waitFor(() => expect(result.current.completedCount).toBe(3))
    expect(readGuestProgress().alignment).toBeUndefined()
    expect(await screen.findByText('Saved the 2 tasks you finished before signing up.')).toBeTruthy()
  })

  it('paints last-known liturgy count before the server fetch resolves', async () => {
    const today = localDateString()
    const completedKeys = CANONICAL_ALIGNMENT_TASKS.slice(0, 4).map((t) => t.key)
    setCachedAlignmentSnapshot('test-user-123', { date: today, completedKeys })

    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockImplementation(
      () => new Promise(() => {}),
    )

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    expect(result.current.isLoading).toBe(false)
    expect(result.current.completedCount).toBe(4)
    expect(result.current.tasks.filter((t) => t.completed).map((t) => t.key)).toEqual(completedKeys)
  })

  it('holds a signed-in count as pending instead of treating empty tasks as 0/8', () => {
    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockImplementation(
      () => new Promise(() => {}),
    )

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.completedCount).toBe(0)
  })

  it('does not inherit yesterday liturgies as today progress', () => {
    const today = localDateString()
    const yesterday = shiftDays(today, -1)
    setCachedAlignmentSnapshot('test-user-123', {
      date: yesterday,
      completedKeys: CANONICAL_ALIGNMENT_TASKS.slice(0, 4).map((t) => t.key),
    })

    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockImplementation(
      () => new Promise(() => {}),
    )

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.completedCount).toBe(0)
  })

  it('writes last-known liturgies after a trusted server payload', async () => {
    const today = localDateString()
    const completedKeys = CANONICAL_ALIGNMENT_TASKS.slice(0, 4).map((t) => t.key)

    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: today,
      tasks: mergeCompletions(completedKeys),
      completedKeys,
      completedCount: 4,
      totalCount: 8,
      isAllCompleted: false,
      history: [{ date: today, completedCount: 4 }],
      streakDays: 1,
    })

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.completedCount).toBe(4)
    expect(getCachedAlignmentSnapshot('test-user-123')).toEqual({
      date: today,
      completedKeys,
    })
  })

  it('keeps compacted streaks above 90 days during optimistic today toggles', async () => {
    const today = localDateString()
    const completedKeys = CANONICAL_ALIGNMENT_TASKS.slice(0, 7).map((task) => task.key)
    const history = Array.from({ length: 90 }, (_, index) => ({
      date: shiftDays(today, index - 89),
      completedCount: 8,
    }))
    history[history.length - 1].completedCount = 7

    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: today,
      tasks: mergeCompletions(completedKeys),
      completedKeys,
      completedCount: 7,
      totalCount: 8,
      isAllCompleted: false,
      history,
      streakDays: 180,
    })
    vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn').mockImplementation(
      () => new Promise(() => {}),
    )

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.streakDays).toBe(180)

    await act(async () => { await result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[7].key) })
    expect(result.current.streakDays).toBe(181)

    await act(async () => { await result.current.toggleTask(CANONICAL_ALIGNMENT_TASKS[0].key) })
    expect(result.current.streakDays).toBe(180)
  })

  it('keeps last-known progress when the JWT is not ready yet', async () => {
    const today = localDateString()
    const completedKeys = CANONICAL_ALIGNMENT_TASKS.slice(0, 4).map((t) => t.key)
    setCachedAlignmentSnapshot('test-user-123', { date: today, completedKeys })
    vi.mocked(getAuthJWTToken).mockResolvedValueOnce(null)

    const fetchSpy = vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: today,
      tasks: mergeCompletions([]),
      completedKeys: [],
      completedCount: 0,
      totalCount: 8,
      isAllCompleted: false,
      history: [],
      streakDays: 0,
    })

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })

    expect(result.current.completedCount).toBe(4)
    expect(result.current.isLoading).toBe(false)

    await waitFor(() => {
      expect(vi.mocked(getAuthJWTToken)).toHaveBeenCalled()
    })

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result.current.completedCount).toBe(4)
  })

  it('shows one completion toast carrying the gems the server awarded', async () => {
    const keys = CANONICAL_ALIGNMENT_TASKS.map((task) => task.key)
    const lastKey = keys[keys.length - 1]
    const before = keys.slice(0, -1)
    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: localDateString(),
      tasks: mergeCompletions(before),
      completedKeys: before,
      completedCount: before.length,
      totalCount: 8,
      isAllCompleted: false,
      history: [{ date: localDateString(), completedCount: before.length }],
      streakDays: 6,
    } as any)
    vi.spyOn(serverApi, 'toggleDailyAlignmentTaskFn').mockResolvedValue({
      date: localDateString(),
      tasks: mergeCompletions(keys),
      completedKeys: keys,
      completedCount: 8,
      totalCount: 8,
      isAllCompleted: true,
      history: [{ date: localDateString(), completedCount: 8 }],
      streakDays: 7,
      gemsDelta: 70,
    } as any)

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(result.current.completedCount).toBe(7))

    act(() => {
      void result.current.setTaskCompleted(lastKey, true)
    })

    expect(await screen.findByText('+70 Chitin Gems · 7-day streak')).toBeInTheDocument()
    expect(screen.getAllByText('Daily alignment done')).toHaveLength(1)
    expect(screen.queryByText('Gems earned')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/character/shop')
  })
})

describe('AlignmentProvider reuseRecentSync (public header)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(getAuthJWTToken).mockResolvedValue('mock-jwt-token')
    mockAuthClient.useSession.mockReturnValue({
      data: { user: { id: 'public-reuse-user' } },
      isPending: false,
    })
  })

  const reuseWrapper = ({ children }: { children: React.ReactNode }) => (
    <ToastProvider>
      <AlignmentProvider reuseRecentSync>{children}</AlignmentProvider>
    </ToastProvider>
  )

  it('reads once, then reuses that read when the header remounts on the next public page', async () => {
    const today = localDateString()
    const completedKeys = CANONICAL_ALIGNMENT_TASKS.slice(0, 3).map((t) => t.key)
    const fetchSpy = vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: today,
      tasks: mergeCompletions(completedKeys),
      completedKeys,
      completedCount: 3,
      totalCount: 8,
      isAllCompleted: false,
      history: [{ date: today, completedCount: 3 }],
      streakDays: 2,
      xp: 420,
      stage: 2,
    })

    const first = renderHook(() => useDailyAlignment(), { wrapper: reuseWrapper })
    await waitFor(() => expect(first.result.current.xpConfirmed).toBe(true))
    expect(first.result.current.xp).toBe(420)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    first.unmount()

    const second = renderHook(() => useDailyAlignment(), { wrapper: reuseWrapper })
    expect(second.result.current.completedCount).toBe(3)
    await waitFor(() => expect(second.result.current.isLoading).toBe(false))
    expect(second.result.current.xp).toBe(420)
    expect(second.result.current.xpConfirmed).toBe(true)
    expect(second.result.current.streakDays).toBe(2)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    second.unmount()

    // The app's provider keeps reading on mount.
    const app = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2))
    app.unmount()
  })
})

describe('AlignmentProvider silent sync avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(getAuthJWTToken).mockResolvedValue('mock-jwt-token')
    mockAuthClient.useSession.mockReturnValue({
      data: {
        user: {
          id: 'sync-google-user',
          name: 'Google OAuth User',
          image: 'https://lh3.googleusercontent.com/a/oauth-sync.jpg',
        },
      },
      isPending: false,
    })
  })

  it('passes saved avatarConfig to SilentSynchronizationDialog and never falls back to session.user.image', async () => {
    vi.spyOn(serverApi, 'getDailyAlignmentFn').mockResolvedValue({
      date: localDateString(),
      tasks: mergeCompletions([]),
      completedKeys: [],
      completedCount: 0,
      totalCount: 8,
      isAllCompleted: false,
      history: [],
      streakDays: 0,
    })

    const profileSpy = vi.spyOn(serverApi, 'getUserProfileFn').mockResolvedValue({
      id: 'sync-google-user',
      handle: 'sync_crab',
      larvaId: null,
      avatarConfig: { style: 'critters', seed: 'sync-crab-seed', race: 'crab' },
    } as any)

    const { result } = renderHook(() => useDailyAlignment(), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => result.current.openSilentSynchronization())

    const dialog = await screen.findByRole('dialog', { name: 'Silent synchronization' })
    await waitFor(() => {
      expect(profileSpy).toHaveBeenCalled()
      expect(dialog.querySelector('[data-renderer="3d"]')).not.toBeNull()
    })
    expect(dialog.querySelector('img[src*="googleusercontent"]')).toBeNull()

    // Even if profile fetch fails, never fall back to session.user.image.
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    const { getQueryClient } = await import('@/lib/query/client')
    getQueryClient().clear()
    profileSpy.mockRejectedValueOnce(new Error('network error'))

    act(() => result.current.openSilentSynchronization())
    const dialogAfterError = await screen.findByRole('dialog', { name: 'Silent synchronization' })
    await waitFor(() => {
      expect(screen.queryByTestId('user-avatar-pending')).toBeNull()
    })
    expect(dialogAfterError.querySelector('img[src*="googleusercontent"]')).toBeNull()
  })
})
