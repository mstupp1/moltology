/**
 * Seasonal calendar intelligence for 3D character shorts, Continuity reports, and bi-weekly reviews.
 * Mirrors the rules in content/annual-content-calendar.md using America/New_York dates and live
 * catalog release state from src/lib/gear/.
 */
import fs from 'node:fs'
import path from 'node:path'
import { collectionReleased, GEAR_COLLECTIONS } from '../../src/lib/gear/collections'
import { GEAR_PIECES } from '../../src/lib/gear/pieces'
import { artKey, loadManifest, type ArtManifest } from './character-animation/set-art'

export type SeasonalIntensity = 'evergreen' | 'season-only' | 'restrained' | 'strong' | 'reset'

export interface SeasonalGearOption {
  collectionId: string
  collectionName: string
  released: boolean
  releasesOn?: string
  tier: 'subtle' | 'costume'
  pieces: { key: string; slot: string; rarity: string; name: string }[]
}

export interface SeasonalPlateStatus {
  set: string
  variant: string
  artKey: string
  cached: boolean
}

export interface SeasonalShiftWarning {
  date: string
  daysAway: number
  anchorLabel: string
  intensity: SeasonalIntensity
  setVariant?: string
}

export interface SeasonalLookaheadItem {
  anchorId: string
  label: string
  startDate: string
  peakDate: string
  daysUntilStart: number
  setVariant: string
  missingGearCollections: boolean
  suggestedCollections: string[]
  missingPlates: string[]
}

export interface SeasonalPacingSummary {
  sampleSize: number
  seasonalTaggedCount: number
  wardrobeCount: number
  targetShare: number
  status: 'on-track' | 'behind' | 'empty'
  nudge: string
}

export interface SeasonalLedgerLike {
  channel?: string
  holidayOrEvent?: string | null
  seasonalTreatment?: string
  setVariant?: string
  wardrobe?: string[]
  when?: string
}

export interface SeasonalContext {
  date: string
  timezone: 'America/New_York'
  anchorId: string
  anchorLabel: string
  secondaryAnchors: string[]
  intensity: SeasonalIntensity
  setVariant?: string
  wardrobeTargetShare: number
  seasonalStoryShare: number
  recommendedCollections: SeasonalGearOption[]
  companionFacePieces: { key: string; name: string; rarity: string }[]
  plateStatuses: SeasonalPlateStatus[]
  upcomingShift: SeasonalShiftWarning | null
  lookahead: SeasonalLookaheadItem[]
  pacing: SeasonalPacingSummary | null
  tentpoleNote?: string
}

const RECURRING_SETS = ['podcast-studio', 'abyssal-court', 'codex-study', 'reef-breakroom', 'surface-window'] as const

const COLLECTION_FOR_ANCHOR: Record<string, { subtle: string[]; costume: string[] }> = {
  christmas: {
    subtle: ['polar-shelf', 'winter-molt'],
    costume: ['santas-workshop', 'snow-day', 'hanukkah-lights', 'kwanzaa'],
  },
  'new-years': {
    subtle: ['polar-shelf'],
    costume: ['winter-molt', 'kwanzaa', 'midnight-reef'],
  },
  winter: {
    subtle: ['polar-shelf'],
    costume: ['winter-molt'],
  },
  thanksgiving: {
    subtle: [],
    costume: ['harvest-table'],
  },
  halloween: {
    subtle: [],
    costume: [],
  },
  valentines: {
    subtle: [],
    costume: ['reef-romance'],
  },
  'earth-day': {
    subtle: [],
    costume: [],
  },
  'world-oceans-day': {
    subtle: ['tidepool-summer'],
    costume: [],
  },
  'independence-day': {
    subtle: ['tidepool-summer'],
    costume: [],
  },
  summer: {
    subtle: ['tidepool-summer'],
    costume: [],
  },
  spring: {
    subtle: [],
    costume: [],
  },
  autumn: {
    subtle: [],
    costume: [],
  },
}

const COMPANION_FACE_PIECES = [
  { key: 'wire-reading-glasses', name: 'Wire reading glasses', rarity: 'uncommon' },
  { key: 'dark-sunglasses', name: 'Dark sunglasses', rarity: 'rare' },
  { key: 'brass-reading-glasses', name: 'Brass reading glasses', rarity: 'uncommon' },
  { key: 'tortoiseshell-glasses', name: 'Tortoiseshell glasses', rarity: 'uncommon' },
  { key: 'creator-headset', name: 'Headset', rarity: 'common' },
]

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

export function nyIsoDate(input: Date | string = new Date()): string {
  if (typeof input === 'string') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) {
      throw new Error(`Expected YYYY-MM-DD date string, received "${input}"`)
    }
    return input
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(input)
}

function parseIso(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number)
  return { year: y, month: m, day: d }
}

export function addDaysIso(iso: string, days: number): string {
  const { year, month, day } = parseIso(iso)
  const dt = new Date(Date.UTC(year, month - 1, day + days))
  return isoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIso(fromIso)
  const b = parseIso(toIso)
  const utcA = Date.UTC(a.year, a.month - 1, a.day)
  const utcB = Date.UTC(b.year, b.month - 1, b.day)
  return Math.round((utcB - utcA) / 86_400_000)
}

/** 1-indexed month (1..12), JS weekday (0=Sun..6=Sat), 1-indexed occurrence. */
function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): string {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const offset = (weekday - firstDow + 7) % 7
  const day = 1 + offset + (nth - 1) * 7
  return isoDate(year, month, day)
}

export function thanksgivingIso(year: number): string {
  return nthWeekdayOfMonth(year, 11, 4, 4)
}

interface BaseWindowState {
  anchorId: string
  anchorLabel: string
  secondaryAnchors: string[]
  intensity: SeasonalIntensity
  setVariant?: string
  wardrobeTargetShare: number
  seasonalStoryShare: number
  tentpoleNote?: string
}

function seasonFallback(month: number): BaseWindowState {
  if (month === 12 || month === 1 || month === 2) {
    return {
      anchorId: 'winter',
      anchorLabel: 'Winter season',
      secondaryAnchors: [],
      intensity: 'season-only',
      setVariant: 'winter',
      wardrobeTargetShare: 0.35,
      seasonalStoryShare: 0.25,
    }
  }
  if (month >= 3 && month <= 5) {
    return {
      anchorId: 'spring',
      anchorLabel: 'Spring season',
      secondaryAnchors: [],
      intensity: 'season-only',
      setVariant: 'spring',
      wardrobeTargetShare: 0.2,
      seasonalStoryShare: 0.25,
    }
  }
  if (month >= 6 && month <= 8) {
    return {
      anchorId: 'summer',
      anchorLabel: 'Summer season',
      secondaryAnchors: [],
      intensity: 'season-only',
      setVariant: 'summer',
      wardrobeTargetShare: 0.35,
      seasonalStoryShare: 0.25,
    }
  }
  return {
    anchorId: 'autumn',
    anchorLabel: 'Autumn season',
    secondaryAnchors: [],
    intensity: 'season-only',
    setVariant: 'autumn',
    wardrobeTargetShare: 0.25,
    seasonalStoryShare: 0.25,
  }
}

function resolveBaseSeasonalState(iso: string): BaseWindowState {
  const { year, month, day } = parseIso(iso)

  // Dec 26–31: Christmas reset -> New Year transition (NYE Dec 31 strong).
  if (month === 12 && day >= 26) {
    return {
      anchorId: 'new-years',
      anchorLabel: day >= 30 ? "New Year's Eve (strong)" : 'Post-Christmas reset → New Year',
      secondaryAnchors: ['Christmas expired (no Christmas gear or trees)'],
      intensity: day >= 30 ? 'strong' : 'reset',
      setVariant: 'newyear',
      wardrobeTargetShare: 0.45,
      seasonalStoryShare: day >= 30 ? 0.65 : 0.4,
    }
  }

  // Jan 1–3: New Year's Day (strong on Jan 1, settling into winter reset).
  if (month === 1 && day <= 3) {
    return {
      anchorId: 'new-years',
      anchorLabel: day === 1 ? "New Year's Day (strong)" : 'New Year reset',
      secondaryAnchors: [],
      intensity: day === 1 ? 'strong' : 'restrained',
      setVariant: 'newyear',
      wardrobeTargetShare: 0.4,
      seasonalStoryShare: 0.6,
    }
  }

  // Dec 1–25: Christmas runway.
  if (month === 12 && day <= 25) {
    if (day >= 11) {
      return {
        anchorId: 'christmas',
        anchorLabel: 'Christmas (strong · Dec 11–25)',
        secondaryAnchors: ['Hanukkah / Winter Molt / Snow Day also eligible'],
        intensity: 'strong',
        setVariant: 'christmas',
        wardrobeTargetShare: 0.9,
        seasonalStoryShare: 0.8,
        tentpoleNote: 'Dec 24–25 holiday greeting tentpole exists at content/animation/holidays/christmas-2026/sketch.json — complement it without duplicating.',
      }
    }
    return {
      anchorId: 'christmas',
      anchorLabel: 'Christmas (restrained · Nov 15–Dec 10)',
      secondaryAnchors: [],
      intensity: 'restrained',
      setVariant: 'christmas',
      wardrobeTargetShare: 0.6,
      seasonalStoryShare: 0.5,
      tentpoleNote: 'Dec 24–25 holiday greeting tentpole exists at content/animation/holidays/christmas-2026/sketch.json.',
    }
  }

  // Nov 1–30: Thanksgiving (dynamic) + Christmas lead-in.
  if (month === 11) {
    const tgiving = thanksgivingIso(year)
    const daysToTg = diffDaysIso(iso, tgiving)
    const xmasLeadActive = day >= 15
    if (daysToTg >= 0 && daysToTg <= 7) {
      return {
        anchorId: 'thanksgiving',
        anchorLabel: 'Thanksgiving (strong)',
        secondaryAnchors: xmasLeadActive ? ['Christmas (restrained · begins after Thanksgiving)'] : [],
        intensity: 'strong',
        setVariant: 'autumn',
        wardrobeTargetShare: 0.85,
        seasonalStoryShare: 0.75,
      }
    }
    if (daysToTg >= 8 && daysToTg <= 14) {
      return {
        anchorId: 'thanksgiving',
        anchorLabel: 'Thanksgiving (restrained)',
        secondaryAnchors: xmasLeadActive ? ['Christmas (restrained)'] : [],
        intensity: 'restrained',
        setVariant: 'autumn',
        wardrobeTargetShare: 0.55,
        seasonalStoryShare: 0.45,
      }
    }
    if (xmasLeadActive) {
      // Nov 15–30 outside Thanksgiving's 0–14d window (mostly post-Thanksgiving Nov 27–30).
      return {
        anchorId: 'christmas',
        anchorLabel: 'Christmas (restrained · Nov 15–Dec 10)',
        secondaryAnchors: [],
        intensity: 'restrained',
        setVariant: 'christmas',
        wardrobeTargetShare: 0.6,
        seasonalStoryShare: 0.5,
      }
    }
    return {
      anchorId: 'thanksgiving',
      anchorLabel: 'Late autumn / Thanksgiving lead-in (season-only)',
      secondaryAnchors: ['Christmas (season-only · no explicit Christmas props before Nov 15)'],
      intensity: 'season-only',
      setVariant: 'autumn',
      wardrobeTargetShare: 0.3,
      seasonalStoryShare: 0.25,
    }
  }

  // Oct 3–31: Halloween runway.
  if (month === 10 && day >= 3) {
    if (day >= 24) {
      return {
        anchorId: 'halloween',
        anchorLabel: 'Halloween (strong · Oct 24–31)',
        secondaryAnchors: [],
        intensity: 'strong',
        setVariant: 'halloween',
        wardrobeTargetShare: 0.85,
        seasonalStoryShare: 0.8,
      }
    }
    if (day >= 17) {
      return {
        anchorId: 'halloween',
        anchorLabel: 'Halloween (restrained · Oct 17–23)',
        secondaryAnchors: [],
        intensity: 'restrained',
        setVariant: 'halloween',
        wardrobeTargetShare: 0.55,
        seasonalStoryShare: 0.5,
      }
    }
    return {
      anchorId: 'halloween',
      anchorLabel: 'October autumn atmosphere (season-only · Oct 3–16)',
      secondaryAnchors: ['No pumpkins/ghosts before Oct 17'],
      intensity: 'season-only',
      setVariant: 'autumn',
      wardrobeTargetShare: 0.25,
      seasonalStoryShare: 0.25,
    }
  }

  // Standard 28-day lead-in anchors for the rest of the year.
  const standardAnchors: { id: string; label: string; date: string; variant: string }[] = [
    { id: 'valentines', label: "Valentine's Day", date: isoDate(year, 2, 14), variant: 'valentine' },
    { id: 'earth-day', label: 'Earth Day', date: isoDate(year, 4, 22), variant: 'spring' },
    { id: 'world-oceans-day', label: 'World Oceans Day', date: isoDate(year, 6, 8), variant: 'summer' },
    { id: 'independence-day', label: 'Independence Day (US)', date: isoDate(year, 7, 4), variant: 'summer' },
    { id: 'labor-day', label: 'Labor Day (US)', date: nthWeekdayOfMonth(year, 9, 1, 1), variant: 'autumn' },
  ]

  for (const anchor of standardAnchors) {
    const d = diffDaysIso(iso, anchor.date)
    if (d >= 0 && d <= 7) {
      return {
        anchorId: anchor.id,
        anchorLabel: `${anchor.label} (strong)`,
        secondaryAnchors: [],
        intensity: 'strong',
        setVariant: anchor.variant,
        wardrobeTargetShare: 0.65,
        seasonalStoryShare: 0.6,
      }
    }
    if (d >= 8 && d <= 14) {
      return {
        anchorId: anchor.id,
        anchorLabel: `${anchor.label} (restrained)`,
        secondaryAnchors: [],
        intensity: 'restrained',
        setVariant: anchor.variant,
        wardrobeTargetShare: 0.45,
        seasonalStoryShare: 0.4,
      }
    }
    if (d >= 15 && d <= 28) {
      return {
        anchorId: anchor.id,
        anchorLabel: `${anchor.label} lead-in (season-only)`,
        secondaryAnchors: [],
        intensity: 'season-only',
        setVariant: seasonFallback(month).setVariant,
        wardrobeTargetShare: 0.3,
        seasonalStoryShare: 0.25,
      }
    }
  }

  return seasonFallback(month)
}

function buildGearOptions(anchorId: string, intensity: SeasonalIntensity, atDate: Date): SeasonalGearOption[] {
  const mapping = COLLECTION_FOR_ANCHOR[anchorId] ?? { subtle: [], costume: [] }
  // Outside restrained/strong windows, omit full holiday costume collections so agents don't wear Santa hats on Nov 5.
  const allowCostumes = intensity === 'restrained' || intensity === 'strong'
  const entries: { id: string; tier: 'subtle' | 'costume' }[] = [
    ...mapping.subtle.map((id) => ({ id, tier: 'subtle' as const })),
    ...(allowCostumes ? mapping.costume.map((id) => ({ id, tier: 'costume' as const })) : []),
  ]
  const seen = new Set<string>()
  const out: SeasonalGearOption[] = []
  for (const { id, tier } of entries) {
    if (seen.has(id)) continue
    seen.add(id)
    const col = GEAR_COLLECTIONS.find((c) => c.id === id)
    if (!col) continue
    const released = collectionReleased(id, atDate)
    const pieces = GEAR_PIECES.filter((p) => p.collection === id && !p.retired).map((p) => ({
      key: p.key,
      slot: p.slot === 'claws' ? 'claws-1/2' : p.slot,
      rarity: p.rarity,
      name: p.name,
    }))
    out.push({
      collectionId: id,
      collectionName: col.name,
      released,
      ...(col.releasesOn ? { releasesOn: col.releasesOn } : {}),
      tier,
      pieces,
    })
  }
  return out
}

function plateStatusesFor(variant: string | undefined, manifest: ArtManifest): SeasonalPlateStatus[] {
  if (!variant) return []
  return RECURRING_SETS.map((set) => {
    const key = artKey(set, variant)
    const inManifest = Boolean(manifest[key]?.plate)
    const localFile = path.resolve(process.cwd(), 'tmp/anim-art', key, 'plate.jpg')
    return {
      set,
      variant,
      artKey: key,
      cached: inManifest || fs.existsSync(localFile),
    }
  })
}

function findUpcomingShift(iso: string, current: BaseWindowState): SeasonalShiftWarning | null {
  for (let d = 1; d <= 7; d++) {
    const nextIso = addDaysIso(iso, d)
    const next = resolveBaseSeasonalState(nextIso)
    if (next.anchorId !== current.anchorId || next.intensity !== current.intensity || next.setVariant !== current.setVariant) {
      return {
        date: nextIso,
        daysAway: d,
        anchorLabel: next.anchorLabel,
        intensity: next.intensity,
        setVariant: next.setVariant,
      }
    }
  }
  return null
}

function buildLookahead(iso: string, lookaheadDays: number, manifest: ArtManifest): SeasonalLookaheadItem[] {
  const { year } = parseIso(iso)
  const candidates: { anchorId: string; label: string; startOffset: number; peakDate: string; setVariant: string }[] = []
  for (const y of [year, year + 1]) {
    candidates.push(
      { anchorId: 'new-years', label: "New Year's Day", startOffset: 6, peakDate: isoDate(y, 1, 1), setVariant: 'newyear' },
      { anchorId: 'valentines', label: "Valentine's Day", startOffset: 14, peakDate: isoDate(y, 2, 14), setVariant: 'valentine' },
      { anchorId: 'earth-day', label: 'Earth Day', startOffset: 14, peakDate: isoDate(y, 4, 22), setVariant: 'spring' },
      { anchorId: 'world-oceans-day', label: 'World Oceans Day', startOffset: 14, peakDate: isoDate(y, 6, 8), setVariant: 'summer' },
      { anchorId: 'independence-day', label: 'Independence Day (US)', startOffset: 14, peakDate: isoDate(y, 7, 4), setVariant: 'summer' },
      { anchorId: 'labor-day', label: 'Labor Day (US)', startOffset: 14, peakDate: nthWeekdayOfMonth(y, 9, 1, 1), setVariant: 'autumn' },
      { anchorId: 'halloween', label: 'Halloween', startOffset: 14, peakDate: isoDate(y, 10, 31), setVariant: 'halloween' },
      { anchorId: 'thanksgiving', label: 'Thanksgiving (US)', startOffset: 14, peakDate: thanksgivingIso(y), setVariant: 'autumn' },
      { anchorId: 'christmas', label: 'Christmas', startOffset: 40, peakDate: isoDate(y, 12, 25), setVariant: 'christmas' },
    )
  }

  const out: SeasonalLookaheadItem[] = []
  for (const c of candidates) {
    const startDate = addDaysIso(c.peakDate, -c.startOffset)
    const daysUntilPeak = diffDaysIso(iso, c.peakDate)
    const daysUntilStart = diffDaysIso(iso, startDate)
    // Include anchors whose peak hasn't passed and whose window is active or starts within lookaheadDays.
    if (daysUntilPeak < 0 || daysUntilStart > lookaheadDays) continue
    const map = COLLECTION_FOR_ANCHOR[c.anchorId] ?? { subtle: [], costume: [] }
    const suggestedCollections = [...new Set([...map.subtle, ...map.costume])]
    const missingPlates = RECURRING_SETS.map((s) => artKey(s, c.setVariant)).filter((k) => !manifest[k]?.plate)
    out.push({
      anchorId: c.anchorId,
      label: c.label,
      startDate,
      peakDate: c.peakDate,
      daysUntilStart,
      setVariant: c.setVariant,
      missingGearCollections: suggestedCollections.length === 0,
      suggestedCollections,
      missingPlates,
    })
  }
  return out.sort((a, b) => a.peakDate.localeCompare(b.peakDate))
}

function summarizePacing(
  entries: SeasonalLedgerLike[],
  current: BaseWindowState,
): SeasonalPacingSummary | null {
  const reels = entries.filter((e) => !e.channel || e.channel === 'reel').slice(0, 8)
  if (!reels.length) {
    return {
      sampleSize: 0,
      seasonalTaggedCount: 0,
      wardrobeCount: 0,
      targetShare: current.wardrobeTargetShare,
      status: 'empty',
      nudge: 'No recent reels recorded yet.',
    }
  }
  const seasonalTaggedCount = reels.filter(
    (r) => Boolean(r.holidayOrEvent) || (r.seasonalTreatment && r.seasonalTreatment !== 'evergreen') || Boolean(r.setVariant),
  ).length
  const wardrobeCount = reels.filter((r) => Array.isArray(r.wardrobe) && r.wardrobe.length > 0).length
  const actualShare = Math.max(seasonalTaggedCount, wardrobeCount) / reels.length
  const target = current.wardrobeTargetShare
  const behind = target >= 0.45 && actualShare + 0.15 < target
  const status: SeasonalPacingSummary['status'] = behind ? 'behind' : 'on-track'
  const pct = Math.round(target * 100)
  const nudge = behind
    ? `Behind ${current.anchorLabel} target (~${pct}%): add seasonal cast[].equipment, setVariant/backdrop, and/or seasonal writing in the next episode.`
    : `On track for ${current.anchorLabel} (~${pct}% target; keep mixing evergreen & seasonal cleanly).`
  return {
    sampleSize: reels.length,
    seasonalTaggedCount,
    wardrobeCount,
    targetShare: target,
    status,
    nudge,
  }
}

export function resolveSeasonalContext(opts?: {
  forDate?: Date | string
  lookaheadDays?: number
  manifest?: ArtManifest
  recentEntries?: SeasonalLedgerLike[]
}): SeasonalContext {
  const iso = nyIsoDate(opts?.forDate)
  // Noon NY time (17:00 UTC) so collection release timestamps (05:00 UTC) resolve accurately for that NY day.
  const atDate = new Date(`${iso}T17:00:00Z`)
  const manifest = opts?.manifest ?? loadManifest()
  const base = resolveBaseSeasonalState(iso)
  const recommendedCollections = buildGearOptions(base.anchorId, base.intensity, atDate)
  const plateStatuses = plateStatusesFor(base.setVariant, manifest)
  const upcomingShift = findUpcomingShift(iso, base)
  const lookahead = buildLookahead(iso, opts?.lookaheadDays ?? 28, manifest)
  const pacing = opts?.recentEntries ? summarizePacing(opts.recentEntries, base) : null

  return {
    date: iso,
    timezone: 'America/New_York',
    anchorId: base.anchorId,
    anchorLabel: base.anchorLabel,
    secondaryAnchors: base.secondaryAnchors,
    intensity: base.intensity,
    setVariant: base.setVariant,
    wardrobeTargetShare: base.wardrobeTargetShare,
    seasonalStoryShare: base.seasonalStoryShare,
    recommendedCollections,
    companionFacePieces: COMPANION_FACE_PIECES,
    plateStatuses,
    upcomingShift,
    lookahead,
    pacing,
    ...(base.tentpoleNote ? { tentpoleNote: base.tentpoleNote } : {}),
  }
}

export function formatSeasonalBrief(ctx: SeasonalContext): string {
  const lines: string[] = []
  lines.push(`Seasonal & 3D Wardrobe Brief (${ctx.date} · ${ctx.timezone}):`)
  lines.push(`  Active window: ${ctx.anchorLabel}${ctx.setVariant ? ` | setVariant: "${ctx.setVariant}"` : ''}`)
  lines.push(
    `  Target mix: ~${Math.round(ctx.wardrobeTargetShare * 100)}% seasonal wardrobe (` +
      `~${Math.round(ctx.seasonalStoryShare * 100)}% seasonal writing/backdrop in high-fit formats)`,
  )
  if (ctx.secondaryAnchors.length) {
    lines.push(`  Also active: ${ctx.secondaryAnchors.join(' · ')}`)
  }
  if (ctx.upcomingShift) {
    lines.push(
      `  Window shift in ${ctx.upcomingShift.daysAway}d (${ctx.upcomingShift.date}): → ${ctx.upcomingShift.anchorLabel} (use scheduled slot date when queueing ahead!)`,
    )
  }
  if (ctx.tentpoleNote) {
    lines.push(`  Tentpole: ${ctx.tentpoleNote}`)
  }

  if (ctx.recommendedCollections.length) {
    lines.push('  Unlocked 3D seasonal gear (`cast[].equipment`):')
    for (const col of ctx.recommendedCollections) {
      if (!col.released) {
        lines.push(`    • ${col.collectionName} (${col.collectionId}): locked until ${col.releasesOn}`)
        continue
      }
      const list = col.pieces.map((p) => `${p.slot}: ${p.key} (${p.rarity})`).join(', ')
      lines.push(`    • ${col.collectionName} [${col.tier}]: ${list}`)
    }
    lines.push(
      `    • Companion face gear (pairs with any head hat): ${ctx.companionFacePieces.map((f) => `face: ${f.key} (${f.rarity})`).join(', ')}`,
    )
  } else {
    lines.push('  Unlocked 3D seasonal gear: none dedicated to this anchor yet (use house look, custom Path A plate, or propose a collection).')
  }

  if (ctx.plateStatuses.length) {
    const cached = ctx.plateStatuses.filter((p) => p.cached).map((p) => p.artKey)
    const missing = ctx.plateStatuses.filter((p) => !p.cached).map((p) => p.artKey)
    lines.push(
      `  Seasonal set plates: cached [${cached.length ? cached.join(', ') : 'none'}] | missing [${missing.length ? missing.join(', ') : 'none'}]`,
    )
  }

  if (ctx.pacing) {
    lines.push(
      `  Recent pacing (last ${ctx.pacing.sampleSize} reels): ${ctx.pacing.seasonalTaggedCount}/${ctx.pacing.sampleSize} seasonal-tagged, ` +
        `${ctx.pacing.wardrobeCount}/${ctx.pacing.sampleSize} wearing temp wardrobe — ${ctx.pacing.nudge}`,
    )
  }

  if (ctx.lookahead.length) {
    lines.push('  Upcoming anchors (lookahead):')
    for (const item of ctx.lookahead) {
      const when = item.daysUntilStart <= 0 ? `active now, peak ${item.peakDate}` : `starts ${item.startDate} (in ${item.daysUntilStart}d), peak ${item.peakDate}`
      const gaps: string[] = []
      if (item.missingGearCollections) gaps.push('NO 3D gear collection yet')
      if (item.missingPlates.length) gaps.push(`missing plates: ${item.missingPlates.join(', ')}`)
      lines.push(`    • ${item.label} (${when})${gaps.length ? ` — ${gaps.join('; ')}` : ' — ready'}`)
    }
  }

  return lines.join('\n')
}
