import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/server/api', () => ({ getPublicChangelogsFn: vi.fn() }))

import { getPublicChangelogsFn } from '@/lib/server/api'
import { getPublicChangelogs } from './changelogs'

describe('getPublicChangelogs', () => {
  beforeEach(() => {
    vi.mocked(getPublicChangelogsFn).mockReset()
  })

  it('asks the server for only as many releases as the page shows', async () => {
    vi.mocked(getPublicChangelogsFn).mockResolvedValue([{ slug: 'a' }] as never)
    await expect(getPublicChangelogs(3)).resolves.toEqual([{ slug: 'a' }])
    expect(getPublicChangelogsFn).toHaveBeenCalledWith({ data: { limit: 3 } })
  })

  it('returns an empty list when the read fails', async () => {
    vi.mocked(getPublicChangelogsFn).mockRejectedValue(new Error('offline'))
    await expect(getPublicChangelogs()).resolves.toEqual([])
  })
})
