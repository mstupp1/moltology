import { describe, expect, it } from 'vitest'
import { formatSeasonalBrief, resolveSeasonalContext, thanksgivingIso } from './seasonal-calendar'

describe('seasonal calendar', () => {
  it('computes dynamic US Thanksgiving dates accurately', () => {
    expect(thanksgivingIso(2026)).toBe('2026-11-26')
    expect(thanksgivingIso(2027)).toBe('2027-11-25')
  })

  it('resolves Dec 5 as Christmas restrained, warns about the Dec 11 shift, and surfaces unlocked December gear', () => {
    const ctx = resolveSeasonalContext({ forDate: '2026-12-05', manifest: {} })
    expect(ctx.anchorId).toBe('christmas')
    expect(ctx.intensity).toBe('restrained')
    expect(ctx.setVariant).toBe('christmas')
    expect(ctx.upcomingShift).toMatchObject({
      date: '2026-12-11',
      daysAway: 6,
      intensity: 'strong',
      setVariant: 'christmas',
    })
    const ids = ctx.recommendedCollections.map((c) => c.collectionId)
    expect(ids).toContain('polar-shelf')
    expect(ids).toContain('winter-molt')
    expect(ids).toContain('santas-workshop')
    expect(ids).toContain('snow-day')
    expect(ctx.recommendedCollections.every((c) => c.released)).toBe(true)

    const brief = formatSeasonalBrief(ctx)
    expect(brief).toContain('Christmas (restrained')
    expect(brief).toContain('Window shift in 6d (2026-12-11)')
    expect(brief).toContain('santa-hat')
    expect(brief).toContain('wire-reading-glasses')
  })

  it('respects collection release dates before December 1', () => {
    const preDrop = resolveSeasonalContext({ forDate: '2026-11-28', manifest: {} })
    expect(preDrop.anchorId).toBe('christmas')
    expect(preDrop.intensity).toBe('restrained')
    const santas = preDrop.recommendedCollections.find((c) => c.collectionId === 'santas-workshop')!
    const polar = preDrop.recommendedCollections.find((c) => c.collectionId === 'polar-shelf')!
    expect(santas.released).toBe(false)
    expect(polar.released).toBe(true)
  })

  it('resolves Dec 18 as Christmas strong with cached plate detection', () => {
    const ctx = resolveSeasonalContext({
      forDate: '2026-12-18',
      manifest: {
        'podcast-studio@christmas': { plate: { key: 'animation/sets/podcast-studio/variants/christmas/plate.jpg', sha: 'abc123' } },
      },
    })
    expect(ctx.intensity).toBe('strong')
    expect(ctx.wardrobeTargetShare).toBeGreaterThanOrEqual(0.85)
    expect(ctx.plateStatuses.find((p) => p.set === 'podcast-studio')?.cached).toBe(true)
    expect(ctx.plateStatuses.find((p) => p.set === 'abyssal-court')?.cached).toBe(false)
  })

  it('resets Christmas immediately on Dec 27 and unlocks Midnight Reef for NYE (Dec 31–Jan 1)', () => {
    const ctx = resolveSeasonalContext({ forDate: '2026-12-27', manifest: {} })
    expect(ctx.intensity).toBe('reset')
    expect(ctx.anchorId).toBe('new-years')
    expect(ctx.setVariant).toBe('newyear')
    expect(ctx.recommendedCollections.map((c) => c.collectionId)).not.toContain('santas-workshop')
    expect(ctx.recommendedCollections.map((c) => c.collectionId)).toContain('polar-shelf')

    const nye = resolveSeasonalContext({ forDate: '2026-12-31', manifest: {} })
    expect(nye.intensity).toBe('strong')
    expect(nye.recommendedCollections.map((c) => c.collectionId)).toContain('midnight-reef')
    expect(nye.recommendedCollections.find((c) => c.collectionId === 'midnight-reef')?.released).toBe(true)
  })

  it('unlocks Reef Romance for the Valentine window (Feb 10–14)', () => {
    const ctx = resolveSeasonalContext({ forDate: '2027-02-12', manifest: {} })
    expect(ctx.anchorId).toBe('valentines')
    expect(ctx.recommendedCollections.map((c) => c.collectionId)).toContain('reef-romance')
    expect(ctx.recommendedCollections.find((c) => c.collectionId === 'reef-romance')?.released).toBe(true)
  })

  it('resolves Oct 28 as Halloween strong and flags the missing Halloween 3D gear collection in lookahead', () => {
    const ctx = resolveSeasonalContext({ forDate: '2026-10-28', lookaheadDays: 28, manifest: {} })
    expect(ctx.anchorId).toBe('halloween')
    expect(ctx.intensity).toBe('strong')
    expect(ctx.setVariant).toBe('halloween')
    const halloweenAhead = ctx.lookahead.find((l) => l.anchorId === 'halloween')!
    expect(halloweenAhead.missingGearCollections).toBe(true)
    expect(formatSeasonalBrief(ctx)).toContain('NO 3D gear collection yet')
  })

  it('resolves Nov 22 as Thanksgiving strong with Harvest Table unlocked', () => {
    const ctx = resolveSeasonalContext({ forDate: '2026-11-22', manifest: {} })
    expect(ctx.anchorId).toBe('thanksgiving')
    expect(ctx.intensity).toBe('strong')
    expect(ctx.recommendedCollections.map((c) => c.collectionId)).toContain('harvest-table')
    expect(ctx.secondaryAnchors.some((s) => s.includes('Christmas'))).toBe(true)
  })
})
