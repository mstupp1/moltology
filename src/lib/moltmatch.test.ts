import { describe, it, expect } from 'vitest'
import {
  MOLTMATCH_PASS_COOLDOWN_DAYS,
  blendMoltmatchDeck,
  buildMoltmatchSharedSignals,
  matchesMoltmatchFilter,
  moltmatchPassCutoff,
  parseMoltmatchFilter,
  pickMatchHeadline,
  resolveMoltmatchLookMeta,
} from './moltmatch'
import { parseProfilePageTab, profilePageSection, moltmatchLocation } from './connections'

describe('moltmatch domain helpers', () => {
  it('parses profile moltmatch tab and alias', () => {
    expect(parseProfilePageTab('moltmatch')).toBe('moltmatch')
    expect(parseProfilePageTab('match')).toBe('moltmatch')
    expect(profilePageSection('moltmatch')).toBe('moltmatch')
    expect(moltmatchLocation()).toEqual({ to: '/profile', search: { tab: 'moltmatch' } })
  })

  it('parses filter strings with a safe fallback', () => {
    expect(parseMoltmatchFilter('crab')).toBe('crab')
    expect(parseMoltmatchFilter('lobster')).toBe('lobster')
    expect(parseMoltmatchFilter('stage')).toBe('stage')
    expect(parseMoltmatchFilter('unknown')).toBe('all')
    expect(parseMoltmatchFilter(undefined)).toBe('all')
  })

  it('builds at most two honest shared signals without invented math', () => {
    const signals = buildMoltmatchSharedSignals(
      { stage: 2, race: 'crab', shellId: 'coral' },
      {
        stage: 2,
        stageLabel: 'Soft-Shed',
        race: 'crab',
        shellId: 'coral',
        shellLabel: 'Coral',
        gearCount: 5,
        moltmaxClearance: 'E2',
        traits: [{ label: 'Dry-trench wit' }],
      },
    )
    expect(signals).toEqual(['Same stage · Soft-Shed', 'Matching coral shell'])
    expect(signals.join(' ')).not.toMatch(/%/)
  })

  it('falls back to gear, audit clearance, or traits when stage and look differ', () => {
    const signals = buildMoltmatchSharedSignals(
      { stage: 1, race: 'lobster', shellId: 'crimson' },
      {
        stage: 4,
        stageLabel: 'Ascendant',
        race: 'crab',
        shellId: 'cobalt',
        shellLabel: 'Cobalt',
        gearCount: 4,
        moltmaxClearance: 'C1',
        traits: [{ label: 'Pre-dawn locker' }],
      },
    )
    expect(signals).toEqual(['Wears 4 gear', 'Moltmax · C1'])
  })

  it('resolves look metadata safely from avatar config or defaults', () => {
    expect(resolveMoltmatchLookMeta(null)).toEqual({
      race: 'lobster',
      raceLabel: 'Lobster',
      shellId: 'coral',
      shellLabel: 'Coral',
      finishLabel: 'Satin',
    })
    const meta = resolveMoltmatchLookMeta({
      style: 'critters',
      seed: 'crab-1',
      race: 'crab',
      shellColor: 'lagoon',
      shellFinish: 'pearl',
    })
    expect(meta).toEqual({
      race: 'crab',
      raceLabel: 'Crab',
      shellId: 'lagoon',
      shellLabel: 'Lagoon',
      finishLabel: 'Pearlescent',
    })
  })

  it('filters cards by depth and species', () => {
    const crabStage2 = { stage: 2, race: 'crab' as const }
    const lobsterStage3 = { stage: 3, race: 'lobster' as const }
    expect(matchesMoltmatchFilter(crabStage2, 'all', 2)).toBe(true)
    expect(matchesMoltmatchFilter(crabStage2, 'stage', 2)).toBe(true)
    expect(matchesMoltmatchFilter(lobsterStage3, 'stage', 2)).toBe(false)
    expect(matchesMoltmatchFilter(crabStage2, 'crab', 2)).toBe(true)
    expect(matchesMoltmatchFilter(lobsterStage3, 'crab', 2)).toBe(false)
    expect(matchesMoltmatchFilter(lobsterStage3, 'lobster', 2)).toBe(true)
  })

  it('blends incoming admirers naturally into the deck without duplicates', () => {
    const incoming = [{ id: 'inc-1' }, { id: 'inc-2' }, { id: 'stage-1' }]
    const stageClose = Array.from({ length: 8 }, (_, i) => ({ id: `stage-${i + 1}` }))
    const wildcards = Array.from({ length: 4 }, (_, i) => ({ id: `wild-${i + 1}` }))

    const deck = blendMoltmatchDeck({
      incoming,
      stageClose,
      wildcards,
      limit: 12,
      rng: () => 0.4,
    })

    const ids = deck.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(12)
    // Incoming admirer slots begin at index 1 (second card), never front-loading everything at index 0.
    expect(ids[0]).toMatch(/^stage-/)
    expect(['inc-1', 'inc-2', 'stage-1']).toContain(ids[1])
  })

  it('handles empty buckets and cooldown cutoffs cleanly', () => {
    expect(
      blendMoltmatchDeck({
        incoming: [{ id: 'only-1' }],
        stageClose: [],
        wildcards: [],
      }),
    ).toEqual([{ id: 'only-1' }])

    const now = new Date('2026-12-05T12:00:00.000Z')
    const cutoff = moltmatchPassCutoff(now)
    const diffDays = (now.getTime() - cutoff.getTime()) / (24 * 60 * 60 * 1000)
    expect(diffDays).toBe(MOLTMATCH_PASS_COOLDOWN_DAYS)
    expect(pickMatchHeadline('member-42').length).toBeGreaterThan(0)
  })
})
