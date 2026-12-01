/**
 * Pokes: a member taps another member's profile with one of a few small actions, and the
 * other member is told to poke back. Each pair of members takes turns: after you poke
 * someone you wait until they poke you back. Server rules live in ./server/pokes.ts.
 */
import { ACTIVITY_EVENT_KIND_POKE_RECEIVED, ACTIVITY_EVENT_KIND_POKE_SENT } from './activity-events'
import { resolveMemberPublicName } from './member-handle'

export const POKE_ACTION_IDS = ['tap', 'pinch', 'snap', 'antenna', 'bubble', 'bump'] as const
export type PokeActionId = (typeof POKE_ACTION_IDS)[number]

export interface PokeAction {
  id: PokeActionId
  /** Menu label, an imperative ("Pinch"). */
  label: string
  /** Past tense with the object slot, filled by `{name}`: "pinched {name}". */
  past: string
}

export const POKE_ACTIONS: readonly PokeAction[] = [
  { id: 'tap', label: 'Tap a claw', past: 'tapped {name} with a claw' },
  { id: 'pinch', label: 'Pinch', past: 'pinched {name}' },
  { id: 'snap', label: 'Snap your claws', past: 'snapped their claws at {name}' },
  { id: 'antenna', label: 'Wave an antenna', past: 'waved an antenna at {name}' },
  { id: 'bubble', label: 'Blow a bubble', past: 'blew a bubble at {name}' },
  { id: 'bump', label: 'Bump shells', past: 'bumped shells with {name}' },
]

/** Pokes one member can send in a rolling 24 hours. */
export const POKES_PER_DAY = 30

export const NOTIFICATION_KIND_POKE = 'poke' as const

/**
 * Where a viewer stands with the member whose profile they are on.
 * `none`: nobody has poked yet, so the viewer can poke.
 * `yourTurn`: the other member poked last, so the viewer can poke back.
 * `waiting`: the viewer poked last and waits for a poke back.
 */
export type PokeTurn = 'none' | 'yourTurn' | 'waiting'

export interface PokeState {
  turn: PokeTurn
  /** The last action between the two, if any. */
  lastAction: PokeActionId | null
  /** Total pokes between the two members. */
  count: number
}

export const EMPTY_POKE_STATE: PokeState = { turn: 'none', lastAction: null, count: 0 }

export function isPokeActionId(value: unknown): value is PokeActionId {
  return typeof value === 'string' && (POKE_ACTION_IDS as readonly string[]).includes(value)
}

export function getPokeAction(id: string | null | undefined): PokeAction {
  return POKE_ACTIONS.find((action) => action.id === id) ?? POKE_ACTIONS[0]
}

/** The two member ids in a fixed order, so a pair has one row whoever pokes first. */
export function normalizePokePair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}

/** Turn for `viewerId` given who poked last. */
export function resolvePokeTurn(viewerId: string, lastPokerId: string | null | undefined): PokeTurn {
  if (!lastPokerId) return 'none'
  return lastPokerId === viewerId ? 'waiting' : 'yourTurn'
}

/** One notification per pair: each new poke replaces the last one the recipient got. */
export function pokeNotificationSourceKey(pokerId: string): string {
  return `poke:${pokerId}`
}

/** Activity rows are unique per poke number within a pair. */
export function pokeActivitySourceKey(pairKey: string, count: number): string {
  return `poke:${pairKey}:${count}`
}

function fill(template: string, name: string): string {
  return template.replace('{name}', name)
}

/** "pinched you" / "snapped their claws at you" */
function pastToYou(action: PokeAction): string {
  return fill(action.past, 'you')
}

export function pokeCountLabel(count: number): string {
  if (count <= 1) return 'First poke between you'
  return `${count} pokes between you`
}

/** Bell copy for the member who was poked. */
export function presentPokeNotification(
  actionId: string | null | undefined,
  actor: { userId?: string | null; handle?: string | null; larvaId?: string | null },
): { title: string; detail: string } {
  const name = resolveMemberPublicName(actor)
  return {
    title: `${name} ${pastToYou(getPokeAction(actionId))}`,
    detail: 'Poke back to keep it going.',
  }
}

/** Activity copy for the member who poked. */
export function buildPokeSentCopy(actionId: PokeActionId, peerName: string, count: number) {
  const action = getPokeAction(actionId)
  return {
    kind: ACTIVITY_EVENT_KIND_POKE_SENT,
    title: `You ${fill(action.past, peerName.trim() || 'a member')}`,
    detail: pokeCountLabel(count),
  }
}

/** Activity copy for the member who was poked. */
export function buildPokeReceivedCopy(actionId: PokeActionId, peerName: string, count: number) {
  const action = getPokeAction(actionId)
  return {
    kind: ACTIVITY_EVENT_KIND_POKE_RECEIVED,
    title: `${peerName.trim() || 'A member'} ${pastToYou(action)}`,
    detail: pokeCountLabel(count),
  }
}

/** Toast after a poke goes out. */
export function pokeSentToast(actionId: PokeActionId, peerName: string): string {
  const action = getPokeAction(actionId)
  return `You ${fill(action.past, peerName.trim() || 'them')}.`
}
