import { and, desc, eq, gt, gte, inArray, lt, notInArray, or, sql } from 'drizzle-orm'
import { getDb } from '../../db'
import { leaderboardWeeklyHonors, profiles, xpTransactions } from '../../db/schema'
import {
  LEADERBOARD_EXCLUDED_SOURCES,
  LEADERBOARD_PAGE_SIZE,
  addWeeks,
  compareTotals,
  isCrestRank,
  leaderboardWeeks,
  placeWeeks,
  tallyRecords,
  type CrestRank,
  type CrestRecord,
  type LeaderboardWindow,
  type WeekPlacing,
  type WeeklyTotal,
} from '../leaderboard'
import { resolveMemberPublicName } from '../member-handle'
import { parseLobsterAvatarConfig, type LobsterAvatarConfig } from '../lobster-avatar'

type Db = ReturnType<typeof getDb>

export interface LeaderboardEntry {
  rank: number
  userId: string
  name: string
  handle: string | null
  stage: number
  xp: number
  avatarConfig: LobsterAvatarConfig | null
  /** Crest worn this week from last week's finish. */
  crest: CrestRank | null
}

export interface CrestHolder {
  userId: string
  rank: CrestRank
  xp: number
}

export interface RankHonors {
  /** Monday the crest week started (the finished week the holders placed in). */
  crestWeekStart: string
  holders: CrestHolder[]
  /** Lasting top-3 record for every member who has placed. */
  records: Record<string, CrestRecord>
}

export interface LeaderboardView extends RankHonors {
  window: LeaderboardWindow
  /** Stage filter, or null for everyone. */
  stage: number | null
  offset: number
  /** Ranked members in this view (after the stage filter). */
  total: number
  hasMore: boolean
  weekStart: string
  weekEnd: string
  entries: LeaderboardEntry[]
  /** Crest holders with names and portraits for the podium. */
  podium: LeaderboardEntry[]
  /** The viewer's own row when they are ranked below the list. */
  viewer: LeaderboardEntry | null
}

/** Public render data only: the same visual fields the forum shows. */
const publicAvatarConfig = sql<LobsterAvatarConfig | null>`CASE WHEN ${profiles.avatarConfig} IS NULL THEN NULL ELSE (${profiles.avatarConfig} - 'accessory' - 'claws' - 'equipment') || jsonb_build_object('equipment', CASE WHEN ${profiles.equipmentVersion} = 1 THEN ${profiles.equippedAppearance} ELSE '{}'::jsonb END, 'stage', LEAST(4, GREATEST(1, ${profiles.stage}))) END`

const weekColumn = sql<string>`to_char(date_trunc('week', ${xpTransactions.createdAt}), 'YYYY-MM-DD"T"00:00:00.000"Z"')`

/** XP per member per week for finished weeks in `[after, before)`. */
async function weeklyTotals(db: Db, before: Date, after?: Date | null): Promise<WeeklyTotal[]> {
  const rows = await db
    .select({
      userId: xpTransactions.userId,
      weekStart: weekColumn,
      xp: sql<number>`COALESCE(SUM(${xpTransactions.amount}), 0)::int`,
      lastAt: sql<string>`to_char(MAX(${xpTransactions.createdAt}), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    })
    .from(xpTransactions)
    .where(
      and(
        notInArray(xpTransactions.source, [...LEADERBOARD_EXCLUDED_SOURCES]),
        after ? gte(xpTransactions.createdAt, after) : undefined,
        lt(xpTransactions.createdAt, before),
      ),
    )
    .groupBy(xpTransactions.userId, weekColumn)

  return rows.map((r) => ({
    userId: r.userId,
    weekStart: r.weekStart,
    xp: Number(r.xp) || 0,
    lastAt: r.lastAt || new Date(0).toISOString(),
  }))
}

function buildRankHonors(placings: WeekPlacing[], crestWeekStart: Date): RankHonors {
  const crestKey = crestWeekStart.toISOString()
  return {
    crestWeekStart: crestKey,
    holders: placings
      .filter((p) => p.weekStart === crestKey)
      .sort((a, b) => a.rank - b.rank)
      .map(({ userId, rank, xp }) => ({ userId, rank, xp })),
    records: tallyRecords(placings),
  }
}

async function loadSettledHonors(db: Db, now: Date): Promise<RankHonors> {
  const { currentStart, crestWeekStart } = leaderboardWeeks(now)
  const finishedAt = currentStart.toISOString()

  let settledRows: Array<{ weekStart: Date; rank: number; userId: string; xp: number }> = []
  let canUseTable = true
  try {
    settledRows = await db
      .select({
        weekStart: leaderboardWeeklyHonors.weekStart,
        rank: leaderboardWeeklyHonors.rank,
        userId: leaderboardWeeklyHonors.userId,
        xp: leaderboardWeeklyHonors.xp,
      })
      .from(leaderboardWeeklyHonors)
      .where(lt(leaderboardWeeklyHonors.weekStart, currentStart))
  } catch {
    canUseTable = false
  }

  if (!canUseTable) {
    const totals = await weeklyTotals(db, currentStart)
    return buildRankHonors(placeWeeks(totals.filter((t) => t.weekStart < finishedAt)), crestWeekStart)
  }

  const placings: WeekPlacing[] = settledRows
    .filter((row) => isCrestRank(row.rank))
    .map((row) => ({
      weekStart: (row.weekStart instanceof Date ? row.weekStart : new Date(row.weekStart)).toISOString(),
      rank: row.rank as CrestRank,
      userId: row.userId,
      xp: Number(row.xp) || 0,
    }))

  let latestSettled: Date | null = null
  for (const row of settledRows) {
    const week = row.weekStart instanceof Date ? row.weekStart : new Date(row.weekStart)
    if (!latestSettled || week.getTime() > latestSettled.getTime()) {
      latestSettled = week
    }
  }

  if (!latestSettled || latestSettled.getTime() < crestWeekStart.getTime()) {
    const settleFrom = latestSettled ? addWeeks(latestSettled, 1) : null
    const freshTotals = await weeklyTotals(db, currentStart, settleFrom)
    const newPlacings = placeWeeks(freshTotals.filter((t) => t.weekStart < finishedAt))
    if (newPlacings.length > 0) {
      try {
        await db
          .insert(leaderboardWeeklyHonors)
          .values(
            newPlacings.map((p) => ({
              weekStart: new Date(p.weekStart),
              rank: p.rank,
              userId: p.userId,
              xp: p.xp,
            })),
          )
          .onConflictDoNothing()
      } catch (err) {
        console.warn('[leaderboard] could not persist weekly honors:', err)
      }
      const seenKeys = new Set(placings.map((p) => `${p.weekStart}|${p.rank}`))
      for (const p of newPlacings) {
        const key = `${p.weekStart}|${p.rank}`
        if (!seenKeys.has(key)) {
          seenKeys.add(key)
          placings.push(p)
        }
      }
    }
  }

  return buildRankHonors(placings, crestWeekStart)
}

const RANK_HONORS_TTL_MS = 60 * 60 * 1000
let rankHonorsCache: { key: string; value: RankHonors; expiresAt: number } | null = null
let rankHonorsInFlight: { key: string; promise: Promise<RankHonors> } | null = null

export function invalidateRankHonorsCache(): void {
  rankHonorsCache = null
}

/** Who wears a crest this week, and everyone's lasting record. */
export async function getRankHonors(options: { db?: Db; now?: Date } = {}): Promise<RankHonors> {
  const now = options.now ?? new Date()
  const db = options.db ?? getDb()
  const { currentStart, crestWeekStart } = leaderboardWeeks(now)
  const cacheKey = currentStart.toISOString()
  const bypassCache = Boolean(process.env.VITEST) || Boolean(options.db) || Boolean(options.now)

  if (!bypassCache && rankHonorsCache && rankHonorsCache.key === cacheKey && Date.now() < rankHonorsCache.expiresAt) {
    return rankHonorsCache.value
  }

  if (!bypassCache && rankHonorsInFlight && rankHonorsInFlight.key === cacheKey) {
    return rankHonorsInFlight.promise
  }

  const run = async (): Promise<RankHonors> => {
    try {
      const value = await loadSettledHonors(db, now)
      if (!bypassCache) {
        rankHonorsCache = { key: cacheKey, value, expiresAt: Date.now() + RANK_HONORS_TTL_MS }
      }
      return value
    } catch (err) {
      console.warn('[leaderboard] honors read failed:', err)
      return { crestWeekStart: crestWeekStart.toISOString(), holders: [], records: {} }
    }
  }

  if (bypassCache) return run()

  const promise = run().finally(() => {
    if (rankHonorsInFlight?.promise === promise) rankHonorsInFlight = null
  })
  rankHonorsInFlight = { key: cacheKey, promise }
  return promise
}

async function currentWeekTotals(db: Db, from: Date, to: Date, stage: number | null) {
  const baseWhere = and(
    notInArray(xpTransactions.source, [...LEADERBOARD_EXCLUDED_SOURCES]),
    gte(xpTransactions.createdAt, from),
    lt(xpTransactions.createdAt, to),
  )
  const rows = stage !== null
    ? await db
        .select({
          userId: xpTransactions.userId,
          xp: sql<number>`COALESCE(SUM(${xpTransactions.amount}), 0)::int`,
          lastAt: sql<string>`to_char(MAX(${xpTransactions.createdAt}), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
        })
        .from(xpTransactions)
        .innerJoin(profiles, eq(xpTransactions.userId, profiles.id))
        .where(and(baseWhere, eq(profiles.stage, stage)))
        .groupBy(xpTransactions.userId)
    : await db
        .select({
          userId: xpTransactions.userId,
          xp: sql<number>`COALESCE(SUM(${xpTransactions.amount}), 0)::int`,
          lastAt: sql<string>`to_char(MAX(${xpTransactions.createdAt}), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
        })
        .from(xpTransactions)
        .where(baseWhere)
        .groupBy(xpTransactions.userId)

  return rows
    .map((r) => ({
      userId: r.userId,
      xp: Number(r.xp) || 0,
      lastAt: r.lastAt || new Date(0).toISOString(),
    }))
    .filter((r) => r.xp > 0)
    .sort(compareTotals)
}

async function loadMembers(db: Db, ids: string[]) {
  if (ids.length === 0) return new Map<string, { name: string; handle: string | null; stage: number; xp: number; avatarConfig: LobsterAvatarConfig | null }>()
  const rows = await db
    .select({
      id: profiles.id,
      handle: profiles.handle,
      larvaId: profiles.larvaId,
      stage: profiles.stage,
      xp: profiles.xp,
      avatarConfig: publicAvatarConfig,
    })
    .from(profiles)
    .where(inArray(profiles.id, ids))
  return new Map(
    rows.map((r) => [
      r.id,
      {
        name: resolveMemberPublicName({ userId: r.id, handle: r.handle, larvaId: r.larvaId }),
        handle: r.handle ?? null,
        stage: r.stage ?? 1,
        xp: r.xp ?? 0,
        avatarConfig: r.avatarConfig ? parseLobsterAvatarConfig(r.avatarConfig) : null,
      },
    ]),
  )
}

export async function getLeaderboard(input: {
  window: LeaderboardWindow
  viewerId?: string | null
  limit?: number
  offset?: number
  /** Only members at this stage; ranks are counted within the filtered list. */
  stage?: number | null
  db?: Db
  now?: Date
}): Promise<LeaderboardView> {
  const now = input.now ?? new Date()
  const db = input.db ?? getDb()
  const limit = Math.max(1, Math.min(LEADERBOARD_PAGE_SIZE, Math.trunc(input.limit ?? LEADERBOARD_PAGE_SIZE)))
  const offset = Math.max(0, Math.trunc(input.offset ?? 0))
  const stage = input.stage && input.stage >= 1 && input.stage <= 4 ? Math.trunc(input.stage) : null
  const { currentStart, currentEnd } = leaderboardWeeks(now)
  const base = {
    window: input.window,
    stage,
    offset,
    weekStart: currentStart.toISOString(),
    weekEnd: currentEnd.toISOString(),
  }

  try {
    const honors = await getRankHonors({ db: input.db, now: input.now })
    const crestOf = new Map(honors.holders.map((h) => [h.userId, h.rank]))

    let page: { userId: string; xp: number }[]
    let total: number
    let hasMore: boolean
    let viewerBelow: { userId: string; xp: number; rank: number } | null = null

    if (input.window === 'week') {
      const ranked = await currentWeekTotals(db, currentStart, currentEnd, stage)
      total = ranked.length
      page = ranked.slice(offset, offset + limit).map(({ userId, xp }) => ({ userId, xp }))
      hasMore = total > offset + limit
      const viewerIndex = input.viewerId ? ranked.findIndex((r) => r.userId === input.viewerId) : -1
      if (viewerIndex >= offset + limit) {
        const hit = ranked[viewerIndex]
        viewerBelow = { userId: hit.userId, xp: hit.xp, rank: viewerIndex + 1 }
      }
    } else {
      const baseCondition = and(gt(profiles.xp, 0), stage !== null ? eq(profiles.stage, stage) : undefined)
      const [rows, countRows] = await Promise.all([
        db
          .select({ userId: profiles.id, xp: profiles.xp })
          .from(profiles)
          .where(baseCondition)
          .orderBy(desc(profiles.xp), profiles.createdAt, profiles.id)
          .limit(limit + 1)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(profiles)
          .where(baseCondition),
      ])
      hasMore = rows.length > limit
      page = rows.slice(0, limit).map((r) => ({ userId: r.userId, xp: r.xp }))
      total = Number(countRows[0]?.count ?? 0)

      if (input.viewerId && !page.some((r) => r.userId === input.viewerId)) {
        const [viewerProfile] = await db
          .select({ id: profiles.id, xp: profiles.xp, stage: profiles.stage, createdAt: profiles.createdAt })
          .from(profiles)
          .where(and(eq(profiles.id, input.viewerId), baseCondition))
          .limit(1)
        if (viewerProfile) {
          const [{ ahead }] = await db
            .select({ ahead: sql<number>`count(*)::int` })
            .from(profiles)
            .where(
              and(
                baseCondition,
                or(
                  gt(profiles.xp, viewerProfile.xp),
                  and(
                    eq(profiles.xp, viewerProfile.xp),
                    or(
                      lt(profiles.createdAt, viewerProfile.createdAt),
                      and(eq(profiles.createdAt, viewerProfile.createdAt), lt(profiles.id, viewerProfile.id)),
                    ),
                  ),
                ),
              ),
            )
          const rank = Number(ahead ?? 0) + 1
          if (rank > offset + limit) {
            viewerBelow = { userId: viewerProfile.id, xp: viewerProfile.xp, rank }
          }
        }
      }
    }

    const ids = new Set<string>([...page.map((r) => r.userId), ...(offset === 0 ? honors.holders.map((h) => h.userId) : [])])
    if (viewerBelow) ids.add(viewerBelow.userId)
    const members = await loadMembers(db, [...ids])

    const toEntry = (userId: string, xp: number, rank: number): LeaderboardEntry | null => {
      const m = members.get(userId)
      if (!m) return null
      const crest = crestOf.get(userId) ?? null
      return { rank, userId, name: m.name, handle: m.handle, stage: m.stage, xp, avatarConfig: m.avatarConfig, crest: isCrestRank(crest) ? crest : null }
    }

    const entries = page
      .map((r, i) => toEntry(r.userId, r.xp, offset + i + 1))
      .filter((e): e is LeaderboardEntry => e !== null)
    const podium =
      offset === 0
        ? honors.holders.map((h) => toEntry(h.userId, h.xp, h.rank)).filter((e): e is LeaderboardEntry => e !== null)
        : []
    const viewer = viewerBelow ? toEntry(viewerBelow.userId, viewerBelow.xp, viewerBelow.rank) : null

    return { ...base, ...honors, total, hasMore, entries, podium, viewer }
  } catch (err) {
    console.warn('[leaderboard] read failed:', err)
    return { ...base, crestWeekStart: leaderboardWeeks(now).crestWeekStart.toISOString(), holders: [], records: {}, total: 0, hasMore: false, entries: [], podium: [], viewer: null }
  }
}
