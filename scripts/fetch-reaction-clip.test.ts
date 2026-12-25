import { describe, expect, it } from 'vitest'
import { REACTION_LANES, resolveSearchArgs } from './fetch-reaction-clip'

describe('fetch-reaction-clip core pillar lanes', () => {
  it('defines all four core Molt Pod Reacts lanes with non-empty seed queries', () => {
    expect(Object.keys(REACTION_LANES)).toEqual(['self-improvement', 'focus', 'ai-tech', 'productivity'])
    for (const lane of Object.values(REACTION_LANES)) {
      expect(lane.label.trim().length).toBeGreaterThan(0)
      expect(lane.angle.trim().length).toBeGreaterThan(0)
      expect(lane.queries.length).toBeGreaterThanOrEqual(3)
      for (const q of lane.queries) expect(q.trim().length).toBeGreaterThan(0)
    }
  })

  it('resolves --lane, --seed, extra terms, and raw query searches cleanly', () => {
    const first = resolveSearchArgs(['--lane', 'ai-tech', '--limit', '4'])
    expect(first.limit).toBe(4)
    expect(first.lane?.id).toBe('ai-tech')
    expect(first.seed).toBe(0)
    expect(first.query).toBe(REACTION_LANES['ai-tech'].queries[0])

    const wrapped = resolveSearchArgs(['--lane', 'focus', '--seed', String(REACTION_LANES.focus.queries.length + 1), '2026'])
    expect(wrapped.query).toBe(`${REACTION_LANES.focus.queries[1]} 2026`)

    const raw = resolveSearchArgs(['bryan', 'johnson', 'routine', '--limit', '8'])
    expect(raw.lane).toBeUndefined()
    expect(raw.limit).toBe(8)
    expect(raw.query).toBe('bryan johnson routine')
  })

  it('rejects unknown lanes, invalid seeds, and empty search calls', () => {
    expect(() => resolveSearchArgs(['--lane', 'casserole'])).toThrow(/Unknown --lane "casserole"/)
    expect(() => resolveSearchArgs(['--lane', 'focus', '--seed', '-1'])).toThrow(/--seed/)
    expect(() => resolveSearchArgs(['--limit', '5'])).toThrow(/Pass a search query or --lane/)
  })
})
