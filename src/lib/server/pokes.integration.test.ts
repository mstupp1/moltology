import { randomUUID } from 'node:crypto'
import { neonConfig } from '@neondatabase/serverless'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { and, eq, inArray } from 'drizzle-orm'
import { getDb } from '../../db'
import { activityEvents, notifications, pokes, profiles } from '../../db/schema'
import { resolveIntegrationDatabaseUrl } from '../../../scripts/lib/integration-database'
import { POKES_PER_DAY, normalizePokePair, pokeNotificationSourceKey } from '../pokes'
import { getPokeState, sendPoke } from './pokes'

const db = getDb()
neonConfig.disableWarningInBrowsers = true
const kit = randomUUID(), juno = randomUUID(), spammer = randomUUID()
const crowd = Array.from({ length: POKES_PER_DAY + 1 }, () => randomUUID())
const ids = [kit, juno, spammer, ...crowd]

describe.skipIf(process.env.RUN_POKES_INTEGRATION !== '1')('pokes on explicit development database', () => {
  beforeAll(async () => {
    expect(resolveIntegrationDatabaseUrl(process.env)).toBe(process.env.DATABASE_URL)
    await db.insert(profiles).values(ids.map((id) => ({ id, handle: `poke_${id.slice(0, 8)}` })))
  })
  afterAll(async () => { await db.delete(profiles).where(inArray(profiles.id, ids)) })

  it('takes turns, keeps one bell row per pair, and logs private activity for both', async () => {
    expect(await getPokeState(db, kit, juno)).toEqual({ turn: 'none', lastAction: null, count: 0 })

    // Two taps at once: exactly one lands.
    const results = await Promise.allSettled([
      sendPoke(db, { pokerId: kit, targetId: juno, action: 'pinch' }),
      sendPoke(db, { pokerId: kit, targetId: juno, action: 'pinch' }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await getPokeState(db, kit, juno)).toMatchObject({ turn: 'waiting', count: 1 })
    expect(await getPokeState(db, juno, kit)).toMatchObject({ turn: 'yourTurn', lastAction: 'pinch' })
    await expect(sendPoke(db, { pokerId: kit, targetId: juno, action: 'tap' })).rejects.toThrow(/poke back/)

    const [bell] = await db.select().from(notifications)
      .where(and(eq(notifications.userId, juno), eq(notifications.sourceKey, pokeNotificationSourceKey(kit))))
    expect(bell.kind).toBe('poke')
    expect(bell.readAt).toBeNull()
    expect(bell.title).toBe(`poke_${kit.slice(0, 8)} pinched you`)

    await sendPoke(db, { pokerId: juno, targetId: kit, action: 'bubble' })
    const [answered] = await db.select().from(notifications)
      .where(and(eq(notifications.userId, juno), eq(notifications.sourceKey, pokeNotificationSourceKey(kit))))
    expect(answered.readAt).not.toBeNull()

    await sendPoke(db, { pokerId: kit, targetId: juno, action: 'bump' })
    const junoBells = await db.select().from(notifications).where(eq(notifications.userId, juno))
    expect(junoBells).toHaveLength(1)
    expect(junoBells[0].readAt).toBeNull()
    expect(junoBells[0].title).toBe(`poke_${kit.slice(0, 8)} bumped shells with you`)

    const [a, b] = normalizePokePair(kit, juno)
    const [pair] = await db.select().from(pokes).where(and(eq(pokes.userAId, a), eq(pokes.userBId, b)))
    expect(pair).toMatchObject({ count: 3, lastPokerId: kit, lastAction: 'bump' })

    const kitFeed = await db.select().from(activityEvents).where(eq(activityEvents.userId, kit))
    expect(kitFeed.map((row) => row.kind).sort()).toEqual(['poke_received', 'poke_sent', 'poke_sent'])
    expect(kitFeed.every((row) => row.visibility === 'private')).toBe(true)
    expect(kitFeed.find((row) => row.title.startsWith('You pinched'))?.detail).toBe('First poke between you')
  })

  it('refuses self pokes and caps a member at the daily limit', async () => {
    await expect(sendPoke(db, { pokerId: kit, targetId: kit, action: 'tap' })).rejects.toThrow(/yourself/)
    for (const target of crowd.slice(0, POKES_PER_DAY)) {
      await sendPoke(db, { pokerId: spammer, targetId: target, action: 'tap' })
    }
    await expect(sendPoke(db, { pokerId: spammer, targetId: crowd[POKES_PER_DAY], action: 'tap' })).rejects.toThrow(/today/)
  }, 60_000)
})
