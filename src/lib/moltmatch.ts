import type { MoltmatchSwipeDirection } from '../db/schema'
import type { EquipSlotId, EquipmentRarity } from './chassis-loadout'
import {
  AVATAR_RACE_LABELS,
  SHELL_FINISH_LABELS,
  SHELL_PALETTE_MAP,
  resolveAvatarTraits,
  type AvatarRace,
  type LobsterAvatarConfig,
} from './lobster-avatar'

export const MOLTMATCH_DECK_LIMIT = 18
export const MOLTMATCH_PASS_COOLDOWN_DAYS = 14
export const MOLTMATCH_REFILL_THRESHOLD = 4

export const MOLTMATCH_FILTERS = ['all', 'stage', 'lobster', 'crab'] as const
export type MoltmatchFilter = (typeof MOLTMATCH_FILTERS)[number]

export const MOLTMATCH_FILTER_LABELS: Readonly<Record<MoltmatchFilter, string>> = {
  all: 'All depths',
  stage: 'My stage',
  lobster: 'Lobsters',
  crab: 'Crabs',
}

export const MOLTMATCH_MATCH_HEADLINES = [
  "It's a molt!",
  'Shells locked!',
  'Synaptic match!',
] as const

export interface MoltmatchGearChip {
  slot: EquipSlotId
  appearanceKey: string
  name: string
  rarity: EquipmentRarity
}

export interface MoltmatchCard {
  id: string
  larvaId: string
  handle: string | null
  displayName: string
  stage: number
  stageLabel: string
  avatarConfig: LobsterAvatarConfig | null
  bio: string | null
  traits: Array<{ id: string; label: string }>
  race: AvatarRace
  raceLabel: string
  shellId: string
  shellLabel: string
  finishLabel: string
  gearCount: number
  gearIcons: MoltmatchGearChip[]
  moltmax: {
    score: number | null
    clearance: string | null
    shellHardness: number
    pincerTorque: number
    depth: number
  }
  memberSince: string
  isPremium: boolean
  sharedSignals: string[]
  bonds: Array<{ label: string }>
}

export interface MoltmatchViewerSummary {
  id: string
  displayName: string
  stage: number
  avatarConfig: LobsterAvatarConfig | null
}

export interface MoltmatchDeckResponse {
  cards: MoltmatchCard[]
  remainingPassesCount: number
  viewer: MoltmatchViewerSummary
}

export interface MoltmatchMatchSummary {
  id: string
  displayName: string
  handle: string | null
  larvaId: string
  stage: number
  stageLabel: string
  avatarConfig: LobsterAvatarConfig | null
  sharedSignals: string[]
}

export interface MoltmatchSwipeResult {
  ok: true
  direction: MoltmatchSwipeDirection
  targetId: string
  matched: boolean
  requestId: string | null
  poked: boolean
  firstFriendGemUnlocked?: boolean
  matchCard?: MoltmatchMatchSummary
}

export function isMoltmatchFilter(value: unknown): value is MoltmatchFilter {
  return typeof value === 'string' && (MOLTMATCH_FILTERS as readonly string[]).includes(value)
}

export function parseMoltmatchFilter(value: unknown): MoltmatchFilter {
  return isMoltmatchFilter(value) ? value : 'all'
}

export function pickMatchHeadline(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0
  }
  const index = Math.abs(hash) % MOLTMATCH_MATCH_HEADLINES.length
  return MOLTMATCH_MATCH_HEADLINES[index] ?? MOLTMATCH_MATCH_HEADLINES[0]
}

export function resolveMoltmatchLookMeta(config: LobsterAvatarConfig | null | undefined): {
  race: AvatarRace
  raceLabel: string
  shellId: string
  shellLabel: string
  finishLabel: string
} {
  if (!config?.seed) {
    return {
      race: 'lobster',
      raceLabel: AVATAR_RACE_LABELS.lobster,
      shellId: 'coral',
      shellLabel: 'Coral',
      finishLabel: 'Satin',
    }
  }
  const traits = resolveAvatarTraits(config)
  const palette = SHELL_PALETTE_MAP[traits.shellColor]
  return {
    race: traits.race,
    raceLabel: AVATAR_RACE_LABELS[traits.race] ?? 'Lobster',
    shellId: traits.shellColor,
    shellLabel: palette?.label ?? traits.shellColor,
    finishLabel: SHELL_FINISH_LABELS[traits.shellFinish] ?? traits.shellFinish,
  }
}

export function buildMoltmatchSharedSignals(
  viewer: {
    stage: number
    race?: AvatarRace | null
    shellId?: string | null
  },
  candidate: {
    stage: number
    stageLabel: string
    race: AvatarRace
    shellId: string
    shellLabel: string
    gearCount: number
    moltmaxClearance?: string | null
    traits?: Array<{ label: string }>
  },
): string[] {
  const signals: string[] = []

  if (candidate.stage === viewer.stage) {
    signals.push(`Same stage · ${candidate.stageLabel}`)
  } else if (Math.abs(candidate.stage - viewer.stage) === 1) {
    signals.push(`Nearby depth · Stage ${candidate.stage}`)
  }

  if (viewer.shellId && candidate.shellId === viewer.shellId) {
    signals.push(`Matching ${candidate.shellLabel.toLowerCase()} shell`)
  } else if (viewer.race && candidate.race === viewer.race) {
    signals.push(candidate.race === 'crab' ? 'Fellow crab' : 'Fellow lobster')
  }

  if (signals.length < 2 && candidate.gearCount >= 3) {
    signals.push(`Wears ${candidate.gearCount} gear`)
  }

  if (signals.length < 2 && candidate.moltmaxClearance) {
    signals.push(`Moltmax · ${candidate.moltmaxClearance}`)
  }

  if (signals.length < 2 && candidate.traits && candidate.traits.length > 0) {
    signals.push(candidate.traits[0].label)
  }

  if (signals.length === 0) {
    signals.push(candidate.race === 'crab' ? 'Deep-water crab' : 'Trench lobster')
  }

  return signals.slice(0, 2)
}

export function matchesMoltmatchFilter(
  candidate: { stage: number; race: AvatarRace },
  filter: MoltmatchFilter,
  viewerStage: number,
): boolean {
  if (filter === 'all') return true
  if (filter === 'stage') return candidate.stage === viewerStage
  if (filter === 'lobster') return candidate.race === 'lobster'
  if (filter === 'crab') return candidate.race === 'crab'
  return true
}

function shuffleWithJitter<T>(items: T[], rng: () => number): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/**
 * Interleaves incoming admirers (~25-30%, starting around card #2), stage-close
 * active members (~50%), and deep-trench wildcards (~20%) so every swipe session
 * feels lively and matches land naturally mid-deck.
 */
export function blendMoltmatchDeck<T extends { id: string }>(input: {
  incoming: T[]
  stageClose: T[]
  wildcards: T[]
  limit?: number
  rng?: () => number
}): T[] {
  const limit = Math.max(0, input.limit ?? MOLTMATCH_DECK_LIMIT)
  if (limit === 0) return []
  const rng = input.rng ?? Math.random

  const seen = new Set<string>()
  const unique = (rows: T[]) =>
    rows.filter((row) => {
      if (seen.has(row.id)) return false
      seen.add(row.id)
      return true
    })

  // Prioritize incoming admirers first in dedupe, then stage-close, then wildcards.
  const incomingQueue = shuffleWithJitter(unique(input.incoming), rng)
  const stageQueue = shuffleWithJitter(unique(input.stageClose), rng)
  const wildcardQueue = shuffleWithJitter(unique(input.wildcards), rng)

  // Slots where an incoming admirer can naturally drop in (index 1 = 2nd card, then 4, 7, 10, 14...)
  const incomingSlots = new Set([1, 4, 7, 10, 14, 17])
  const wildcardSlots = new Set([3, 8, 12, 16])

  const result: T[] = []
  while (result.length < limit) {
    const slot = result.length
    let picked: T | undefined

    if (incomingSlots.has(slot) && incomingQueue.length > 0) {
      picked = incomingQueue.shift()
    } else if (wildcardSlots.has(slot) && wildcardQueue.length > 0) {
      picked = wildcardQueue.shift()
    } else if (stageQueue.length > 0) {
      picked = stageQueue.shift()
    } else if (wildcardQueue.length > 0) {
      picked = wildcardQueue.shift()
    } else if (incomingQueue.length > 0) {
      picked = incomingQueue.shift()
    }

    if (!picked) break
    result.push(picked)
  }

  return result
}

export function moltmatchPassCutoff(now: Date = new Date()): Date {
  const next = new Date(now.getTime())
  next.setUTCDate(next.getUTCDate() - MOLTMATCH_PASS_COOLDOWN_DAYS)
  return next
}
