/**
 * Poke reads and writes. Rules (turns, daily cap, copy) live in ../pokes.ts.
 *
 * One `pokes` row per pair keeps whose turn it is. A poke is a single conditional upsert, so
 * two quick taps (or two tabs) can't both land: the second finds the sender already waiting.
 */
import { and, eq, gte, sql } from 'drizzle-orm'
import { getDb } from '../../db'
import { activityEvents, notifications, pokes, profiles } from '../../db/schema'
import {
  ACTIVITY_EVENT_KIND_POKE_SENT,
} from '../activity-events'
import { resolveMemberPublicName } from '../member-handle'
import {
  EMPTY_POKE_STATE,
  NOTIFICATION_KIND_POKE,
  POKES_PER_DAY,
  isPokeActionId,
  normalizePokePair,
  pokeNotificationSourceKey,
  presentPokeNotification,
  resolvePokeTurn,
  type PokeActionId,
  type PokeState,
} from '../pokes'
import { recordPokeEvents } from './activity-log'
import { resolveWriteAuth, type WriteAuthContext } from './write-auth'

type Db = ReturnType<typeof getDb>

const DAY_MS = 24 * 60 * 60 * 1000

export async function getPokeState(db: Db, viewerId: string, targetId: string): Promise<PokeState> {
  if (!viewerId || !targetId || viewerId === targetId) return EMPTY_POKE_STATE
  const [userAId, userBId] = normalizePokePair(viewerId, targetId)
  const [row] = await db
    .select({ lastPokerId: pokes.lastPokerId, lastAction: pokes.lastAction, count: pokes.count })
    .from(pokes)
    .where(and(eq(pokes.userAId, userAId), eq(pokes.userBId, userBId)))
    .limit(1)
  if (!row) return EMPTY_POKE_STATE
  return {
    turn: resolvePokeTurn(viewerId, row.lastPokerId),
    lastAction: isPokeActionId(row.lastAction) ? row.lastAction : null,
    count: row.count,
  }
}

async function countPokesSentToday(db: Db, userId: string, now: Date): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(activityEvents)
    .where(
      and(
        eq(activityEvents.userId, userId),
        eq(activityEvents.kind, ACTIVITY_EVENT_KIND_POKE_SENT),
        gte(activityEvents.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    )
  return Number(row?.count ?? 0)
}

export async function sendPoke(
  db: Db,
  input: { pokerId: string; targetId: string; action: PokeActionId; now?: Date },
): Promise<PokeState> {
  const { pokerId, targetId, action } = input
  const now = input.now ?? new Date()
  if (!isPokeActionId(action)) throw new Error('Pick a poke from the list.')
  if (pokerId === targetId) throw new Error("You can't poke yourself.")

  const members = await db
    .select({ id: profiles.id, handle: profiles.handle, larvaId: profiles.larvaId })
    .from(profiles)
    .where(sql`${profiles.id} IN (${pokerId}, ${targetId})`)
  const poker = members.find((m) => m.id === pokerId)
  const target = members.find((m) => m.id === targetId)
  if (!poker || !target) throw new Error('That member could not be found.')
  const targetName = resolveMemberPublicName({ userId: target.id, handle: target.handle, larvaId: target.larvaId })

  if ((await countPokesSentToday(db, pokerId, now)) >= POKES_PER_DAY) {
    throw new Error(`You've sent ${POKES_PER_DAY} pokes today. Try again tomorrow.`)
  }

  const [userAId, userBId] = normalizePokePair(pokerId, targetId)
  // Lands only if this pair is new or the other member poked last.
  const [row] = await db
    .insert(pokes)
    .values({ userAId, userBId, lastPokerId: pokerId, lastAction: action, count: 1, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [pokes.userAId, pokes.userBId],
      set: {
        lastPokerId: pokerId,
        lastAction: action,
        count: sql`${pokes.count} + 1`,
        updatedAt: now,
      },
      setWhere: sql`${pokes.lastPokerId} <> ${pokerId}`,
    })
    .returning({ count: pokes.count })
  if (!row) throw new Error(`Wait for ${targetName} to poke back.`)

  const copy = presentPokeNotification(action, { userId: poker.id, handle: poker.handle, larvaId: poker.larvaId })
  // One bell row per pair: a new poke refreshes it and marks it unread again.
  await db
    .insert(notifications)
    .values({
      userId: targetId,
      kind: NOTIFICATION_KIND_POKE,
      actorUserId: pokerId,
      title: copy.title,
      detail: copy.detail,
      payload: { pokeAction: action, profileId: pokerId, handle: poker.handle?.trim() || undefined },
      sourceKey: pokeNotificationSourceKey(pokerId),
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: [notifications.userId, notifications.sourceKey],
      set: {
        title: copy.title,
        detail: copy.detail,
        payload: { pokeAction: action, profileId: pokerId, handle: poker.handle?.trim() || undefined },
        readAt: null,
        createdAt: now,
      },
    })
  // Poking back answers the poke the sender had waiting in their own bell.
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.userId, pokerId),
        eq(notifications.sourceKey, pokeNotificationSourceKey(targetId)),
        sql`${notifications.readAt} IS NULL`,
      ),
    )

  try {
    await recordPokeEvents(db, { poker, target, action, count: row.count })
  } catch (err) {
    console.warn('[sendPoke] Activity persist error:', err)
  }

  return { turn: 'waiting', lastAction: action, count: row.count }
}

/* ── Server function handlers ─────────────────────────────── */

export async function sendPokeHandler(args: {
  data: { token?: string; userId?: string; targetId: string; action: PokeActionId }
  context?: WriteAuthContext
}): Promise<PokeState> {
  const auth = await resolveWriteAuth(args)
  if (!auth) throw new Error('Sign in to poke members.')
  return sendPoke(getDb(), { pokerId: auth.userId, targetId: args.data.targetId, action: args.data.action })
}
