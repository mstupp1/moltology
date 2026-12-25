import { beforeEach, describe, expect, it, vi } from 'vitest'

const renderStill = vi.hoisted(() => vi.fn((_look: unknown, px: number, shot: string) => `data:image/webp;base64,${shot}-${px}`))
vi.mock('./avatar3d', () => ({
  Avatar3DUnavailable: class extends Error {},
  lookFromConfig: (config: unknown) => config,
  preloadTextures: async () => undefined,
  renderStill,
}))

import { primeStillCache, readyStill3D, requestStill3D, resetStillsForTests } from './avatar3d-portrait-queue'
import { gearStill } from './avatar3d-gear-icon'

const config = { style: 'critters', seed: 'queue-test', race: 'crab' } as const

describe('3D still queue', () => {
  beforeEach(() => {
    resetStillsForTests()
    renderStill.mockClear()
  })

  it('draws each picture once, however many avatars ask for it', async () => {
    const [a, b] = await Promise.all([requestStill3D(config, 128), requestStill3D({ race: 'crab', seed: 'queue-test', style: 'critters' }, 128)])
    expect(a).toBe('data:image/webp;base64,portrait-128')
    expect(b).toBe(a)
    expect(renderStill).toHaveBeenCalledTimes(1)
    expect(readyStill3D(config, 128)).toBe(a)
  })

  it('tells characters apart by what they wear', async () => {
    const crown = await requestStill3D({ ...config, equipment: { head: { visualKey: 'creator-crown', rarity: 'common' } } }, 128, 'gear:head')
    const bow = await requestStill3D({ ...config, equipment: { head: { visualKey: 'creator-bow', rarity: 'common' } } }, 128, 'gear:head')
    expect(renderStill).toHaveBeenCalledTimes(2)
    expect(crown).toBe(bow) // the mock draws by framing only; what matters is that both were drawn
  })

  it('keeps faces, full figures and gear close-ups apart', async () => {
    await requestStill3D(config, 128, 'portrait')
    await requestStill3D(config, 128, 'full')
    await requestStill3D(config, 128, 'gear:head')
    expect(renderStill.mock.calls.map((call) => call[2])).toEqual(['portrait', 'full', 'gear:head'])
  })

  it('caches stage stills per stage, ignores pose, and bypasses saved head portraits', async () => {
    const withSavedPortrait = { ...config, still: 'saved-hash', stage: 1 as const, pose: 'flex' as const }
    await requestStill3D(withSavedPortrait, 512, 'stage')
    await requestStill3D({ ...withSavedPortrait, pose: 'cheer' as const }, 512, 'stage')
    await requestStill3D({ ...withSavedPortrait, stage: 4 as const }, 512, 'stage')
    expect(renderStill).toHaveBeenCalledTimes(2)
    expect(renderStill.mock.calls.map((call) => call[2])).toEqual(['stage', 'stage'])
    expect(renderStill.mock.calls.map((call) => (call[0] as { stage?: number }).stage)).toEqual([1, 4])
  })

  it('skips a picture nobody wants any more instead of drawing it', async () => {
    const stop = new AbortController()
    const first = requestStill3D({ ...config, seed: 'busy' }, 128)
    const stale = requestStill3D({ ...config, seed: 'stale' }, 128, 'portrait', stop.signal)
    stop.abort()
    await first
    expect(await stale).toBeNull()
    expect(renderStill).toHaveBeenCalledTimes(1)
  })

  it('primes the in-memory still cache without rendering again', async () => {
    primeStillCache(config, 128, 'portrait', 'data:image/webp;base64,PRIMED')
    expect(readyStill3D(config, 128, 'portrait')).toBe('data:image/webp;base64,PRIMED')
    expect(await requestStill3D(config, 128, 'portrait')).toBe('data:image/webp;base64,PRIMED')
    expect(renderStill).not.toHaveBeenCalled()
  })

  it('groups queued jobs by detail bucket and shape affinity so repaints run back to back', async () => {
    const a1 = { ...config, seed: 'a1', race: 'crab' as const, shellColor: 'coral' }
    const b1 = { ...config, seed: 'b1', race: 'lobster' as const, shellColor: 'coral' }
    const a2 = { ...config, seed: 'a2', race: 'crab' as const, shellColor: 'cobalt' }
    await Promise.all([
      requestStill3D(a1, 128, 'portrait'),
      requestStill3D(b1, 128, 'portrait'),
      requestStill3D(a2, 128, 'portrait'),
    ])
    const races = renderStill.mock.calls.map((c) => (c[0] as { race: string }).race)
    expect(races).toEqual(['crab', 'crab', 'lobster'])
  })

  it('shows every catalog item on a plain mannequin, close in on its slot', () => {
    const crown = gearStill('creator-crown')
    expect(crown?.shot).toBe('gear:head')
    expect(crown?.config.equipment).toEqual({ head: { visualKey: 'creator-crown' } })
    expect(gearStill('no-such-item')).toBeNull()
  })
})
