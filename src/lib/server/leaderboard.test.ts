import { describe, expect, it, vi } from 'vitest'
import { leaderboardWeeklyHonors, xpTransactions } from '../../db/schema'
import { getRankHonors } from './leaderboard'

function makeMockDb(input: {
  settledRows?: Array<{ weekStart: Date; rank: number; userId: string; xp: number }>
  settledError?: Error
  xpRows?: Array<{ userId: string; weekStart: string; xp: number; lastAt: string }>
}) {
  const inserted: unknown[] = []
  const queriedTables: unknown[] = []

  const db = {
    select: () => ({
      from: (table: unknown) => {
        queriedTables.push(table)
        if (table === leaderboardWeeklyHonors) {
          return {
            where: async () => {
              if (input.settledError) throw input.settledError
              return input.settledRows ?? []
            },
          }
        }
        if (table === xpTransactions) {
          return {
            where: () => ({
              groupBy: async () => input.xpRows ?? [],
            }),
          }
        }
        throw new Error(`Unexpected table query in leaderboard test: ${String(table)}`)
      },
    }),
    insert: (table: unknown) => ({
      values: (rows: unknown) => ({
        onConflictDoNothing: async () => {
          if (table === leaderboardWeeklyHonors) inserted.push(rows)
        },
      }),
    }),
  }

  return { db: db as never, inserted, queriedTables }
}

describe('getRankHonors incremental settlement', () => {
  const now = new Date('2026-11-18T12:00:00.000Z')
  const crestWeek = new Date('2026-11-09T00:00:00.000Z')
  const priorWeek = new Date('2026-11-02T00:00:00.000Z')

  it('skips scanning xp_transactions when settled rows already cover the crest week', async () => {
    const mock = makeMockDb({
      settledRows: [
        { weekStart: priorWeek, rank: 1, userId: 'u1', xp: 200 },
        { weekStart: crestWeek, rank: 1, userId: 'u2', xp: 300 },
        { weekStart: crestWeek, rank: 2, userId: 'u1', xp: 150 },
      ],
    })
    const honors = await getRankHonors({ db: mock.db, now })
    expect(mock.queriedTables).toEqual([leaderboardWeeklyHonors])
    expect(mock.inserted).toHaveLength(0)
    expect(honors.crestWeekStart).toBe(crestWeek.toISOString())
    expect(honors.holders).toEqual([
      { userId: 'u2', rank: 1, xp: 300 },
      { userId: 'u1', rank: 2, xp: 150 },
    ])
    expect(honors.records.u1).toEqual({ gold: 1, silver: 1, bronze: 0, weeks: 2 })
    expect(honors.records.u2).toEqual({ gold: 1, silver: 0, bronze: 0, weeks: 1 })
  })

  it('settles only missing finished weeks and persists top-3 placings', async () => {
    const mock = makeMockDb({
      settledRows: [{ weekStart: priorWeek, rank: 1, userId: 'u1', xp: 200 }],
      xpRows: [
        { userId: 'u3', weekStart: crestWeek.toISOString(), xp: 400, lastAt: '2026-11-10T12:00:00.000Z' },
        { userId: 'u1', weekStart: crestWeek.toISOString(), xp: 250, lastAt: '2026-11-11T12:00:00.000Z' },
        { userId: 'u4', weekStart: crestWeek.toISOString(), xp: 100, lastAt: '2026-11-12T12:00:00.000Z' },
        { userId: 'u5', weekStart: crestWeek.toISOString(), xp: 50, lastAt: '2026-11-12T12:00:00.000Z' },
      ],
    })
    const honors = await getRankHonors({ db: mock.db, now })
    expect(mock.queriedTables).toEqual([leaderboardWeeklyHonors, xpTransactions])
    expect(mock.inserted).toHaveLength(1)
    expect(mock.inserted[0]).toEqual([
      { weekStart: crestWeek, rank: 1, userId: 'u3', xp: 400 },
      { weekStart: crestWeek, rank: 2, userId: 'u1', xp: 250 },
      { weekStart: crestWeek, rank: 3, userId: 'u4', xp: 100 },
    ])
    expect(honors.holders.map((h) => h.userId)).toEqual(['u3', 'u1', 'u4'])
    expect(honors.records.u1).toEqual({ gold: 1, silver: 1, bronze: 0, weeks: 2 })
  })

  it('falls back cleanly to live xp_transactions when honors table is unavailable', async () => {
    const mock = makeMockDb({
      settledError: new Error('relation "leaderboard_weekly_honors" does not exist'),
      xpRows: [
        { userId: 'u1', weekStart: crestWeek.toISOString(), xp: 180, lastAt: '2026-11-10T12:00:00.000Z' },
      ],
    })
    const honors = await getRankHonors({ db: mock.db, now })
    expect(honors.holders).toEqual([{ userId: 'u1', rank: 1, xp: 180 }])
    expect(mock.inserted).toHaveLength(0)
  })
})
