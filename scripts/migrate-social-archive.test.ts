import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkZernioDependencies } from './migrate-social-archive'
import { fetchZernio, readLegacyPostForCleanup } from './lib/zernio-client'

vi.mock('./lib/zernio-client', () => ({
  fetchZernio: vi.fn(), readLegacyPostForCleanup: vi.fn(), DEFAULT_PROFILE_ID: 'profile',
}))
afterEach(() => vi.resetAllMocks())

describe('live Zernio cleanup dependencies', () => {
  const url = 'https://example.storage.neon.tech/moltology-public-assets/images/social/posts/old.png'
  const post = { id: 'old', status: 'published', mediaItems: [{ url }], platforms: [{ status: 'published' }] }
  function response(data: unknown[], count = data.length, nextCursor: string | null = null) {
    return { data, pagination: { nextCursor, hasMore: nextCursor !== null, total: { count, precision: 'exact' } } }
  }

  it('retains published references unless explicitly authorized to discard them', async () => {
    vi.mocked(fetchZernio).mockResolvedValue(response([post]))
    vi.mocked(readLegacyPostForCleanup).mockResolvedValue({ post: { _id: post.id, status: 'published', recycling: { enabled: false } } })
    expect((await checkZernioDependencies()).references).toContain('images/social/posts/old.png')
    expect(readLegacyPostForCleanup).not.toHaveBeenCalled()
    expect(await checkZernioDependencies(true)).toEqual({ complete: true, references: [] })
    expect(readLegacyPostForCleanup).toHaveBeenCalledWith(post.id)
  })

  it.each([
    { ...post, status: 'scheduled' },
    { ...post, platforms: [{ status: 'pending' }] },
    { ...post, platforms: [] },
  ])('keeps references for posts without fully published destinations', async value => {
    vi.mocked(fetchZernio).mockResolvedValue(response([value]))
    expect((await checkZernioDependencies(true)).references).toContain('images/social/posts/old.png')
    expect(readLegacyPostForCleanup).not.toHaveBeenCalled()
  })

  it.each([{ enabled: true }, undefined])('protects recycling or unverified published media', async recycling => {
    vi.mocked(fetchZernio).mockResolvedValue(response([post]))
    vi.mocked(readLegacyPostForCleanup).mockResolvedValue({ post: { _id: post.id, status: 'published', recycling } })
    expect((await checkZernioDependencies(true)).references).toContain('images/social/posts/old.png')
  })

  it('preserves the filters and reads the next cursor through to the exact total', async () => {
    vi.mocked(fetchZernio)
      .mockResolvedValueOnce(response([{ ...post, id: 'other', mediaItems: [] }], 2, 'next+/='))
      .mockResolvedValueOnce(response([post], 2))
    expect(await checkZernioDependencies()).toEqual({ complete: true, references: ['images/social/posts/old.png'] })
    expect(new URL(`https://api.zernio.com/v2${vi.mocked(fetchZernio).mock.calls[1][0]}`).searchParams)
      .toEqual(new URLSearchParams({ profileId: 'profile', limit: '100', include: 'total,metadata,platformOptions', cursor: 'next+/=' }))
  })

  it('fails closed on incomplete pagination', async () => {
    vi.mocked(fetchZernio).mockResolvedValue(response([post], 2))
    expect((await checkZernioDependencies(true)).complete).toBe(false)
  })

  it('fails closed on a repeated post across pages', async () => {
    vi.mocked(fetchZernio)
      .mockResolvedValueOnce(response([post], 2, 'next'))
      .mockResolvedValueOnce(response([post], 2))
    expect((await checkZernioDependencies()).complete).toBe(false)
  })
})
