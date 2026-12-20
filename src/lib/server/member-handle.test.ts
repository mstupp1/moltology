import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../user-sync', () => ({
  ensureUserProfile: vi.fn().mockResolvedValue(null),
}))

vi.mock('../../db', () => ({
  getDb: vi.fn(() => ({ mocked: true })),
}))

vi.mock('./referrals', () => ({
  tryQualifyReferral: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./gems', () => ({
  tryCheckGemMilestones: vi.fn().mockResolvedValue(undefined),
}))

import { claimMemberHandleHandler } from './db-services'
import {
  HANDLE_CHANGE_COOLDOWN_MS,
  HANDLE_MESSAGES,
  HANDLE_TAKEN_MESSAGE,
  formatHandleCooldownError,
} from '../member-handle'

const MEMBER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MEMBER_B = '753a434e-b4c6-4681-9f6c-db3e5e5ca284'
const NOW = new Date('2026-10-15T12:00:00.000Z')

function mockDb(options: {
  current?: { handle: string | null; larvaId: string; handleChangedAt: Date | null } | null
  takenId?: string | null
  latest?: { handleChangedAt: Date | null } | null
  updated?: Record<string, unknown> | null
  updateError?: Error
}) {
  const currentRow =
    options.current === undefined
      ? { handle: null, larvaId: 'LARVA UNIT #2468', handleChangedAt: null }
      : options.current
  const selectQueue: Array<unknown[]> = [
    currentRow ? [currentRow] : [],
    options.takenId ? [{ id: options.takenId }] : [],
    options.latest ? [options.latest] : [],
  ]
  const selectLimit = vi.fn().mockImplementation(async () => selectQueue.shift() ?? [])
  const set = vi.fn()
  const returning = options.updateError
    ? vi.fn().mockRejectedValue(options.updateError)
    : vi.fn().mockResolvedValue(options.updated ? [options.updated] : [])
  return {
    select: vi.fn().mockImplementation(() => ({
      from: vi.fn().mockImplementation(() => ({
        where: vi.fn().mockImplementation(() => ({
          limit: selectLimit,
        })),
      })),
    })),
    update: vi.fn().mockImplementation(() => ({
      set: (values: Record<string, unknown>) => {
        set(values)
        return {
          where: vi.fn().mockImplementation(() => ({
            returning,
          })),
        }
      },
    })),
    selectLimit,
    set,
  }
}

describe('claimMemberHandleHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('rejects reserved designations without writing', async () => {
    const db = mockDb({})
    await expect(
      claimMemberHandleHandler({
        data: { handle: 'oracle' },
        context: { user: { sub: MEMBER_A }, db: db as any },
      }),
    ).rejects.toThrow(HANDLE_MESSAGES.reserved)
    expect(db.update).not.toHaveBeenCalled()
  })

  it('rejects a designation already held by another member', async () => {
    const db = mockDb({ takenId: MEMBER_B })
    await expect(
      claimMemberHandleHandler({
        data: { handle: 'claw_lord' },
        context: { user: { sub: MEMBER_A }, db: db as any },
      }),
    ).rejects.toThrow(HANDLE_TAKEN_MESSAGE)
    expect(db.update).not.toHaveBeenCalled()
  })

  it('claims an initial designation without starting the change cooldown', async () => {
    const db = mockDb({
      current: { handle: null, larvaId: 'LARVA UNIT #2468', handleChangedAt: null },
      updated: {
        handle: 'claw_lord',
        larvaId: 'LARVA UNIT #2468',
        handleChangedAt: null,
      },
    })
    const res = await claimMemberHandleHandler({
      data: { handle: 'claw_lord' },
      context: { user: { sub: MEMBER_A }, db: db as any },
    })
    expect(res.handle).toBe('claw_lord')
    expect(res.displayName).toBe('claw_lord')
    expect(res.larvaId).toBe('LARVA UNIT #2468')
    expect(res.handleChangedAt).toBeNull()
    expect(db.set).toHaveBeenCalledWith({ handle: 'claw_lord', updatedAt: NOW })
    expect(db.set.mock.calls[0][0]).not.toHaveProperty('handleChangedAt')
  })

  it('treats saving the exact same handle as a no-op even while locked', async () => {
    const changedAt = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000)
    const db = mockDb({
      current: { handle: 'claw_lord', larvaId: 'LARVA UNIT #2468', handleChangedAt: changedAt },
    })
    const res = await claimMemberHandleHandler({
      data: { handle: 'claw_lord' },
      context: { user: { sub: MEMBER_A }, db: db as any },
    })
    expect(res).toEqual({
      handle: 'claw_lord',
      displayName: 'claw_lord',
      larvaId: 'LARVA UNIT #2468',
      handleChangedAt: changedAt,
    })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('records handleChangedAt on the first rename', async () => {
    const db = mockDb({
      current: { handle: 'old_name', larvaId: 'LARVA UNIT #2468', handleChangedAt: null },
      updated: {
        handle: 'new_name',
        larvaId: 'LARVA UNIT #2468',
        handleChangedAt: NOW,
      },
    })
    const res = await claimMemberHandleHandler({
      data: { handle: 'new_name' },
      context: { user: { sub: MEMBER_A }, db: db as any },
    })
    expect(res.handle).toBe('new_name')
    expect(res.handleChangedAt).toEqual(NOW)
    expect(db.set).toHaveBeenCalledWith({
      handle: 'new_name',
      handleChangedAt: NOW,
      updatedAt: NOW,
    })
  })

  it('rejects renaming within 30 days without updating', async () => {
    const changedAt = new Date(NOW.getTime() - 5 * 24 * 60 * 60 * 1000)
    const expectedNext = new Date(changedAt.getTime() + HANDLE_CHANGE_COOLDOWN_MS)
    const db = mockDb({
      current: { handle: 'old_name', larvaId: 'LARVA UNIT #2468', handleChangedAt: changedAt },
    })
    await expect(
      claimMemberHandleHandler({
        data: { handle: 'new_name' },
        context: { user: { sub: MEMBER_A }, db: db as any },
      }),
    ).rejects.toThrow(formatHandleCooldownError(expectedNext))
    expect(db.update).not.toHaveBeenCalled()
  })

  it('allows renaming after 30 days and refreshes handleChangedAt', async () => {
    const changedAt = new Date(NOW.getTime() - HANDLE_CHANGE_COOLDOWN_MS)
    const db = mockDb({
      current: { handle: 'old_name', larvaId: 'LARVA UNIT #2468', handleChangedAt: changedAt },
      updated: {
        handle: 'new_name',
        larvaId: 'LARVA UNIT #2468',
        handleChangedAt: NOW,
      },
    })
    const res = await claimMemberHandleHandler({
      data: { handle: 'new_name' },
      context: { user: { sub: MEMBER_A }, db: db as any },
    })
    expect(res.handle).toBe('new_name')
    expect(res.handleChangedAt).toEqual(NOW)
    expect(db.set).toHaveBeenCalledWith({
      handle: 'new_name',
      handleChangedAt: NOW,
      updatedAt: NOW,
    })
  })

  it('reports the cooldown error when a concurrent rename wins the update', async () => {
    const raceChangedAt = new Date(NOW.getTime() - 1000)
    const expectedNext = new Date(raceChangedAt.getTime() + HANDLE_CHANGE_COOLDOWN_MS)
    const db = mockDb({
      current: { handle: 'old_name', larvaId: 'LARVA UNIT #2468', handleChangedAt: null },
      updated: null,
      latest: { handleChangedAt: raceChangedAt },
    })
    await expect(
      claimMemberHandleHandler({
        data: { handle: 'new_name' },
        context: { user: { sub: MEMBER_A }, db: db as any },
      }),
    ).rejects.toThrow(formatHandleCooldownError(expectedNext))
  })

  it('treats a unique-index race as taken rather than coercing', async () => {
    const db = mockDb({
      updateError: Object.assign(new Error('duplicate key value violates unique constraint "profiles_handle_lower_uidx"'), {
        code: '23505',
      }),
    })
    await expect(
      claimMemberHandleHandler({
        data: { handle: 'claw_lord' },
        context: { user: { sub: MEMBER_A }, db: db as any },
      }),
    ).rejects.toThrow(HANDLE_TAKEN_MESSAGE)
  })
})
