/**
 * A gift to the whole community: every member gets a set of pieces for good, and the simulated
 * members put some of it on, so the gift is seen being worn straight away.
 *
 * Real members only gain unlocks. What they are wearing is never read or changed.
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { getDb } from '../../db'
import { gearUnlocks, profiles, userGearItems } from '../../db/schema'
import { gearCatalogRowByKey } from '../equipment-seed-data'
import { collectionReleased } from '../gear/collections'
import { seededRandom } from '../lobster-avatar'
import { ensureGearCatalog } from './gear-catalog'
import { dressSimulatedMember, type Outfit } from './simulation-wardrobe'

type Db = ReturnType<typeof getDb>

/** December 2026: one piece from each part of the gear that was just rebuilt. */
export const COMMUNITY_GIFT = [
  'plaid-hoodie',
  'cable-knit-sweater',
  'royal-breastplate',
  'berry-scarf',
  'navy-velvet-cape',
  'architect-crown-plate',
] as const

/** The gift's catalog rows. Throws on a piece that is missing, retired or not on sale yet. */
export function giftRows(keys: readonly string[] = COMMUNITY_GIFT, now = new Date()) {
  return keys.map((key) => {
    const row = gearCatalogRowByKey(key)
    if (!row || row.retired || !collectionReleased(row.collection, now)) throw new Error(`Cannot gift ${key}: it is not in the shop.`)
    return row
  })
}

function shuffled<T>(rng: () => number, list: readonly T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * What each bot puts on. Pieces are dealt from a shuffled deck per slot, so they spread evenly
 * instead of clumping. Everyone wears a gifted body piece; about three in four add neckwear and
 * one in three the helmet. The same seed always deals the same outfits, so a rerun changes nothing.
 */
export function dealGiftOutfits(count: number, rows: { id: string; category: string }[], seed = 'community-gift'): Outfit[] {
  const rng = seededRandom(seed)
  const deck = (category: string) => {
    const ids = rows.filter((r) => r.category === category).map((r) => r.id)
    const cards: string[] = []
    while (ids.length && cards.length < count) cards.push(...shuffled(rng, ids))
    return cards
  }
  const [body, neck, head] = [deck('carapace'), deck('belt'), deck('head')]
  return Array.from({ length: count }, (_, i) => ({
    ...(body[i] ? { carapace: body[i] } : {}),
    ...(neck[i] && rng() < 0.75 ? { belt: neck[i] } : {}),
    ...(head[i] && rng() < 0.34 ? { head: head[i] } : {}),
  }))
}

export async function giveCommunityGift(db: Db, options: { apply?: boolean; keys?: readonly string[] } = {}) {
  const rows = giftRows(options.keys)
  const ids = rows.map((r) => r.id)
  const [{ members, held }] = await db
    .select({
      members: sql<number>`count(*)::int`,
      held: sql<number>`(SELECT count(*)::int FROM ${gearUnlocks} WHERE ${inArray(gearUnlocks.catalogItemId, ids)})`,
    })
    .from(profiles)
  const bots = await db
    .select({ id: profiles.id, handle: profiles.handle })
    .from(profiles)
    .where(and(eq(profiles.isSimulated, true), sql`${profiles.avatarConfig} IS NOT NULL`))
    .orderBy(asc(profiles.createdAt), asc(profiles.id))
  const gifts = dealGiftOutfits(bots.length, rows)

  if (options.apply) {
    await ensureGearCatalog(db)
    const list = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)
    await db.execute(sql`INSERT INTO gear_unlocks ("userId", "catalogItemId", source)
      SELECT p.id, piece.id, 'grant' FROM profiles p CROSS JOIN unnest(ARRAY[${list}]) AS piece(id)
      ON CONFLICT DO NOTHING`)
  }

  const dressed: { handle: string | null; wears: Outfit; skipped?: string }[] = []
  for (const [i, bot] of bots.entries()) {
    // The rest of what the bot has on stays; the gift only takes over its own slots.
    const worn = await db
      .select({ slot: userGearItems.equippedSlot, id: userGearItems.catalogItemId })
      .from(userGearItems)
      .where(and(eq(userGearItems.userId, bot.id), sql`${userGearItems.equippedSlot} IS NOT NULL`))
    const outfit: Outfit = { ...Object.fromEntries(worn.map((w) => [w.slot === 'claws' ? 'claws-1' : w.slot, w.id])), ...gifts[i] }
    if (!options.apply) {
      dressed.push({ handle: bot.handle, wears: gifts[i] })
      continue
    }
    const result = await dressSimulatedMember(db, bot.id, outfit)
    dressed.push({ handle: bot.handle, wears: gifts[i], ...(result.dressed ? {} : { skipped: result.reason }) })
  }
  return { pieces: rows, members, newUnlocks: members * ids.length - held, dressed }
}
