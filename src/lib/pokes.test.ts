import { describe, expect, it } from 'vitest'
import {
  POKE_ACTIONS,
  buildPokeReceivedCopy,
  buildPokeSentCopy,
  getPokeAction,
  isPokeActionId,
  normalizePokePair,
  pokeCountLabel,
  presentPokeNotification,
  resolvePokeTurn,
} from './pokes'
import { presentNotificationView } from './notifications'
import { hubUrlForNotificationKind } from './system-notifications'
import { resolveActivityKindMeta } from './activity-events'

describe('pokes', () => {
  it('offers six actions with unique ids', () => {
    expect(POKE_ACTIONS).toHaveLength(6)
    expect(new Set(POKE_ACTIONS.map((a) => a.id)).size).toBe(6)
    expect(isPokeActionId('pinch')).toBe(true)
    expect(isPokeActionId('slap')).toBe(false)
    expect(getPokeAction('nope').id).toBe('tap')
  })

  it('takes turns from who poked last', () => {
    expect(resolvePokeTurn('a', null)).toBe('none')
    expect(resolvePokeTurn('a', 'a')).toBe('waiting')
    expect(resolvePokeTurn('a', 'b')).toBe('yourTurn')
    expect(normalizePokePair('b', 'a')).toEqual(['a', 'b'])
  })

  it('writes plain copy for both sides', () => {
    expect(buildPokeSentCopy('pinch', 'Juno', 1)).toMatchObject({ title: 'You pinched Juno', detail: 'First poke between you' })
    expect(buildPokeReceivedCopy('snap', 'Kit', 4)).toMatchObject({
      title: 'Kit snapped their claws at you',
      detail: '4 pokes between you',
    })
    expect(pokeCountLabel(2)).toBe('2 pokes between you')
    expect(presentPokeNotification('bubble', { userId: 'x', handle: 'kit' }).title).toBe('kit blew a bubble at you')
  })

  it('shows unread pokes as needing a poke back and links to the poker', () => {
    const base = {
      id: 'n1',
      kind: 'poke' as const,
      title: 'stale',
      detail: 'stale',
      actorUserId: 'u1',
      actorLarvaId: 'LARVA UNIT #1',
      actorHandle: 'kit',
      payload: { pokeAction: 'antenna', profileId: 'u1', handle: 'kit' },
      createdAt: new Date().toISOString(),
    }
    const unread = presentNotificationView({ ...base, readAt: null })
    expect(unread.title).toBe('kit waved an antenna at you')
    expect(unread.actionable).toBe(true)
    expect(presentNotificationView({ ...base, readAt: new Date().toISOString() }).actionable).toBe(false)
    expect(hubUrlForNotificationKind('poke', base.payload)).toBe('/member/kit')
  })

  it('keeps poke activity out of the circle feed', () => {
    expect(resolveActivityKindMeta('poke_sent').defaultVisibility).toBe('private')
    expect(resolveActivityKindMeta('poke_received').defaultVisibility).toBe('private')
  })
})
