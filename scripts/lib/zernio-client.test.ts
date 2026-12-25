import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_PROFILE_ID,
  DEFAULT_INSTAGRAM_ACCOUNT_ID,
  DEFAULT_YOUTUBE_ACCOUNT_ID,
  QUEUE_IDS,
  getZernioApiKey,
  getConnectedTikTokAccountId,
  checkYouTubeCustomThumbnailEligibility,
  getNextQueueSlot,
  createZernioPost,
  updateZernioPost,
  queueInstagramPost,
  queueInstagramCarousel,
  queueDualReelAndShort,
  assertFixedTimeWindow,
} from './zernio-client'

function json(data: unknown, status = 201) {
  return Response.json(data, { status })
}

describe('zernio-client', () => {
  const originalEnv = process.env
  const mockApiKey = 'mock_zernio_test_key_placeholder'

  beforeEach(() => {
    process.env = { ...originalEnv, ZERNIO_API_KEY: mockApiKey }
    vi.restoreAllMocks()
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('exports valid default identifiers and queue IDs', () => {
    expect(DEFAULT_PROFILE_ID).toBe('6a7f74b1839bf39ff3b6aaaa')
    expect(DEFAULT_INSTAGRAM_ACCOUNT_ID).toBe('6a7f7f0777555aae01d99b54')
    expect(DEFAULT_YOUTUBE_ACCOUNT_ID).toBe('6a7fd9bd77555aae01ebea63')
    expect(QUEUE_IDS.CAROUSELS_AND_POSTS).toBe('6a84b76d2421e968ac81f5bc')
    expect(QUEUE_IDS.REELS_AND_SHORTS).toBe('6a84b7702421e968ac81f5bd')
    expect(QUEUE_IDS.LEAD_MAGNETS_DAILY).toBe('6a8d93576f0e96efe2960c91')
    expect(QUEUE_IDS.COMEDY_SHORTS).toBe('6b00c2052c18af30956c81c9')
    expect(QUEUE_IDS.MOLT_POD_REACTS).toBe('6b0a417a494a7f556edd91b9')
    expect(QUEUE_IDS.FORMAT_LAB).toBe('6b10f0a6904f9044c99cc13c')
  })

  it('retrieves API key from environment', () => {
    expect(getZernioApiKey()).toBe(mockApiKey)
  })

  it('resolves the connected TikTok account on the Moltology profile', async () => {
    const account = { id: 'tiktok-account', platform: 'tiktok', profileId: DEFAULT_PROFILE_ID, status: 'connected' }
    const pagination = { hasMore: false, nextCursor: null }
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ data: [account], pagination }, 200))
      .mockResolvedValueOnce(json({ data: [], pagination }, 200))

    await expect(getConnectedTikTokAccountId()).resolves.toBe(account.id)
    expect(Object.fromEntries(new URL(String(spy.mock.calls[0][0])).searchParams))
      .toEqual({ profileId: DEFAULT_PROFILE_ID, platform: 'tiktok', status: 'connected' })
    await expect(getConnectedTikTokAccountId()).rejects.toThrow('Expected one connected TikTok account')
  })

  const mockTikTokAccountsResponse = () => json({
    data: [{ id: 'tiktok-account', platform: 'tiktok', profileId: DEFAULT_PROFILE_ID, status: 'connected' }],
    pagination: { hasMore: false, nextCursor: null },
  }, 200)
  const mockTikTokLimitsResponse = (overrides?: Record<string, unknown>) => json({
    platform: 'tiktok',
    canPostMore: true,
    privacyLevels: [{ value: 'PUBLIC_TO_EVERYONE' }],
    postingLimits: {
      maxVideoDurationSec: 600,
      interactionSettings: {
        allow_comment: { enabled: true },
        allow_duet: { enabled: true },
        allow_stitch: { enabled: true },
      },
    },
    ...overrides,
  }, 200)

  it('checks public visibility for a TikTok-only post without requiring extra confirmation', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({
      platform: 'tiktok',
      privacyLevels: [{ value: 'SELF_ONLY' }],
    }, 200))
    const options = {
      platform: 'tiktok' as const,
      videoPath: '/missing.mp4',
      instagramCaption: 'Caption',
      youtubeTitle: 'Title',
      youtubeDescription: 'Description',
      tiktokAccountId: 'tiktok-account',
    }
    await expect(queueDualReelAndShort(options))
      .rejects.toThrow('does not allow public video posts')
    expect(spy).toHaveBeenCalledOnce()
  })

  it('creates a post via Zernio REST API', async () => {
    const mockPost = {
      id: 'post_123',
      status: 'scheduled',
      scheduledFor: '2026-09-03T17:00:00.000Z',
      platforms: [{ platform: 'instagram' }],
    }

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(mockPost))

    const result = await createZernioPost({
      queuedFromProfile: DEFAULT_PROFILE_ID,
      queueId: QUEUE_IDS.CAROUSELS_AND_POSTS,
      content: 'Test post caption',
      platforms: [{ platform: 'instagram', accountId: DEFAULT_INSTAGRAM_ACCOUNT_ID }],
    })

    expect(result.id).toBe('post_123')
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.zernio.com/v2/posts',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: `Bearer ${mockApiKey}`,
          'Content-Type': 'application/json',
        }),
      })
    )

    const sentBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)
    expect(sentBody.queuedFromProfile).toBe(DEFAULT_PROFILE_ID)
    expect(sentBody.queueId).toBe(QUEUE_IDS.CAROUSELS_AND_POSTS)
  })

  it('reads the next queue slot from the v2 profile queue', async () => {
    const slot = '2026-12-12T23:30:00.000Z'
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ slot, timezone: 'America/New_York' }, 200))
    await expect(getNextQueueSlot(QUEUE_IDS.COMEDY_SHORTS)).resolves.toEqual({ nextSlot: slot, timezone: 'America/New_York' })
    expect(spy.mock.calls[0][0]).toBe(
      `https://api.zernio.com/v2/profiles/${DEFAULT_PROFILE_ID}/queues/${QUEUE_IDS.COMEDY_SHORTS}/slots/next`,
    )
  })

  it('honors a retryable rate-limit response with the same post request', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json(
        { error: { code: 'rate_limited', message: 'Try again', retryable: true } },
        { status: 429, headers: { 'Retry-After': '0' } },
      ))
      .mockResolvedValueOnce(json({ id: 'same-post', status: 'scheduled' }))
    await expect(createZernioPost({ platforms: [], isDraft: true })).resolves.toMatchObject({ id: 'same-post' })
    expect(spy.mock.calls[1][1]?.body).toBe(spy.mock.calls[0][1]?.body)
    expect(new Headers(spy.mock.calls[1][1]?.headers).get('Idempotency-Key'))
      .toBe(new Headers(spy.mock.calls[0][1]?.headers).get('Idempotency-Key'))
  })

  it('reports v2 error codes and request IDs without retrying a refused payload', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({
      error: { code: 'unknown_field', message: 'Unknown field', retryable: false, requestId: 'test-request' },
    }, 400))
    await expect(createZernioPost({ platforms: [], isDraft: true })).rejects.toThrow(/unknown_field.*test-request/)
    expect(spy).toHaveBeenCalledOnce()
  })

  it('queues an Instagram post with a deferred first comment and AI disclosure', async () => {
    const mockPost = {
      id: 'post_ig_1',
      status: 'scheduled',
      scheduledFor: '2026-09-04T17:00:00.000Z',
    }

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(mockPost))

    const result = await queueInstagramPost({
      mediaUrl: 'https://media.zernio.com/post.png',
      caption: 'Awesome caption',
      firstComment: 'Comment "GUIDE" for link',
      queueId: QUEUE_IDS.LEAD_MAGNETS_DAILY,
    })

    expect(result.dryRun).toBe(false)
    expect(result.postId).toBe('post_ig_1')
    expect(result.commentId).toBeNull()
    expect(result.queueId).toBe(QUEUE_IDS.LEAD_MAGNETS_DAILY)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const payload = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)
    expect(payload.platforms[0].platformOptions).toEqual({ firstComment: 'Comment "GUIDE" for link', isAiGenerated: true })
  })

  it('polls a publish job without queue fields and preserves failed status', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ id: 'failed_1', status: 'publishing' }, 202))
      .mockResolvedValueOnce(json({ status: 'failed', errors: [{ platform: 'instagram', message: 'Account disconnected' }] }, 200))
      .mockResolvedValueOnce(json({ id: 'failed_1', status: 'failed' }, 200))
    const result = await queueInstagramPost({ mediaUrl: 'https://media.zernio.com/post.png', caption: 'A quiet hour.', publishNow: true })
    const payload = JSON.parse(spy.mock.calls[0][1]?.body as string)
    expect(payload.publishNow).toBe(true)
    expect(payload).not.toHaveProperty('queueId')
    expect(payload).not.toHaveProperty('queuedFromProfile')
    expect(result.status).toBe('failed')
    expect(spy.mock.calls.map(([url]) => url)).toEqual([
      'https://api.zernio.com/v2/posts',
      'https://api.zernio.com/v2/jobs/job_post_failed_1',
      'https://api.zernio.com/v2/posts/failed_1',
    ])
  })

  it('supports dry-run mode for Instagram posts without making HTTP calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const result = await queueInstagramPost({
      mediaUrl: 'https://media.zernio.com/post.png',
      caption: 'Awesome caption',
      firstComment: 'Comment "GUIDE"',
      dryRun: true,
    })

    expect(result.dryRun).toBe(true)
    expect(result.postId).toContain('dry-run')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('queues an Instagram carousel with multiple slides and schedules one first comment', async () => {
    const mockPost = {
      id: 'carousel_1',
      status: 'scheduled',
      scheduledFor: '2026-09-05T17:00:00.000Z',
    }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(mockPost))

    const result = await queueInstagramCarousel({
      mediaUrls: ['https://media.zernio.com/s1.png', 'https://media.zernio.com/s2.png'],
      caption: 'Carousel caption',
      firstComment: 'Swipe to see',
      queueId: QUEUE_IDS.CAROUSELS_AND_POSTS,
    })

    expect(result.dryRun).toBe(false)
    expect(result.postId).toBe('carousel_1')
    expect(result.commentId).toBeNull()
    expect(fetchSpy).toHaveBeenCalledOnce()

    const postPayload = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)
    expect(postPayload.mediaItems).toHaveLength(2)
    expect(postPayload.mediaItems[0].url).toBe('https://media.zernio.com/s1.png')
    expect(postPayload.platforms[0].platformOptions.firstComment).toBe('Swipe to see')
  })

  it('queues reviewed carousel copy with AI disclosure and one native first comment', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ id: 'swipe_lab_1', status: 'scheduled' }))
    const result = await queueInstagramCarousel({
      mediaUrls: ['https://media.zernio.com/s1.png', 'https://media.zernio.com/s2.png'],
      caption: 'One task can fit inside a quiet hour.',
      firstComment: 'https://moltology.org/quiz',
      isAiGenerated: true,
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(result.commentId).toBeNull()
    expect(result.status).toBe('scheduled')
    const payload = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)
    expect(payload.platforms[0].platformOptions).toEqual({
      isAiGenerated: true, firstComment: 'https://moltology.org/quiz',
    })
  })

  it('queues a unified broadcast for Reel, Short, and TikTok into Reels & Shorts queue by default', async () => {
    const mockPost = { id: 'unified_reel_1', status: 'scheduled', scheduledFor: '2026-09-05T22:30:00.000Z' }

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockTikTokAccountsResponse())
      .mockResolvedValueOnce(mockTikTokLimitsResponse())
      .mockResolvedValueOnce(json(mockPost))

    const result = await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG Reel caption',
      youtubeTitle: 'Epic YouTube Title #Shorts',
      youtubeDescription: 'Full description',
      youtubeTags: ['shorts', 'molt'],
      firstComment: 'Comment QUIZ',
      queueId: QUEUE_IDS.REELS_AND_SHORTS,
    })

    expect(result.dryRun).toBe(false)
    expect(result.postId).toBe('unified_reel_1')
    expect(result.instagramPostId).toBe('unified_reel_1')
    expect(result.youtubePostId).toBe('unified_reel_1')
    expect(result.tiktokPostId).toBe('unified_reel_1')
    expect(result.commentId).toBeNull()
    expect(fetchSpy).toHaveBeenCalledTimes(3)

    const postPayload = JSON.parse(fetchSpy.mock.calls[2][1]?.body as string)
    expect(postPayload.queueId).toBe(QUEUE_IDS.REELS_AND_SHORTS)
    expect(postPayload.mediaItems).toHaveLength(1)
    expect(postPayload.mediaItems[0].url).toBe('https://media.zernio.com/reel.mp4')
    expect(postPayload.platforms).toHaveLength(3)

    // Instagram platform target
    expect(postPayload.platforms[0].platform).toBe('instagram')
    expect(postPayload.platforms[0].customContent).toBe('IG Reel caption')
    expect(postPayload.platforms[0].platformOptions).not.toHaveProperty('contentType')
    expect(postPayload.platforms[0].platformOptions.shareToFeed).toBe(true)
    expect(postPayload.platforms[0].platformOptions.isAiGenerated).toBe(true)
    expect(postPayload.platforms[0].platformOptions.firstComment).toBe('Comment QUIZ')

    // YouTube platform target
    expect(postPayload.platforms[1].platform).toBe('youtube')
    expect(postPayload.platforms[1].customContent).toBe('Full description')
    expect(postPayload.platforms[1].platformOptions.title).toBe('Epic YouTube Title #Shorts')
    expect(postPayload.platforms[1].platformOptions.visibility).toBe('public')
    expect(postPayload.platforms[1].platformOptions.madeForKids).toBe(false)
    expect(postPayload.platforms[1].platformOptions.tags).toEqual(['shorts', 'molt'])
    expect(postPayload.platforms[1].platformOptions.firstComment).toBe('Comment QUIZ')
    expect(postPayload.platforms[1].platformOptions.containsSyntheticMedia).toBe(true)

    // TikTok platform target (included automatically by default)
    expect(postPayload.platforms[2].platform).toBe('tiktok')
    expect(postPayload.platforms[2].accountId).toBe('tiktok-account')
    expect(postPayload.platforms[2].customContent).toBe('IG Reel caption')
    expect(postPayload.platforms[2].platformOptions.privacyLevel).toBe('PUBLIC_TO_EVERYONE')
    expect(postPayload.platforms[2].platformOptions.allowComment).toBe(true)
    expect(postPayload.platforms[2].platformOptions.allowDuet).toBe(true)
    expect(postPayload.platforms[2].platformOptions.allowStitch).toBe(true)
    expect(postPayload.platforms[2].platformOptions.commercialContentType).toBe('none')
    expect(postPayload.platforms[2].platformOptions.videoMadeWithAi).toBe(true)
  })

  it('supports dry-run mode for unified Reel, Short, and TikTok without making HTTP calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const result = await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG Reel caption',
      youtubeTitle: 'Epic YouTube Title #Shorts',
      youtubeDescription: 'Full description',
      dryRun: true,
    })

    expect(result.dryRun).toBe(true)
    expect(result.postId).toContain('dry-run-reel-short')
    expect(result.instagramPostId).toBe(result.postId)
    expect(result.youtubePostId).toBe(result.postId)
    expect(result.tiktokPostId).toBe(result.postId)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('queues a YouTube-only short when platform is youtube', async () => {
    const mockPost = { id: 'yt_short_1', status: 'scheduled', scheduledFor: '2026-09-05T22:30:00.000Z' }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(mockPost))

    const result = await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG caption',
      youtubeTitle: 'YouTube Short Title #Shorts',
      youtubeDescription: 'Full YT description',
      platform: 'youtube',
    })

    expect(result.postId).toBe('yt_short_1')
    expect(result.youtubePostId).toBe('yt_short_1')
    expect(result.instagramPostId).toBeUndefined()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    const postPayload = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)
    expect(postPayload.platforms).toHaveLength(1)
    expect(postPayload.platforms[0].platform).toBe('youtube')
    expect(postPayload.platforms[0].platformOptions.title).toBe('YouTube Short Title #Shorts')
  })

  it('publishes immediately without queue fields or redundant inbox comment calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockTikTokAccountsResponse())
      .mockResolvedValueOnce(mockTikTokLimitsResponse())
      .mockResolvedValueOnce(json({ id: 'live_dual_1', status: 'publishing' }, 202))
      .mockResolvedValueOnce(json({ status: 'succeeded' }, 200))
      .mockResolvedValueOnce(json({ id: 'live_dual_1', status: 'published' }, 200))

    const result = await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG live caption',
      youtubeTitle: 'YT live Short #Shorts',
      youtubeDescription: 'Full YT live description',
      firstComment: 'More crustacean logic: https://moltology.org',
      queueId: QUEUE_IDS.MOLT_POD_REACTS,
      publishNow: true,
    })

    expect(result.postId).toBe('live_dual_1')
    expect(result.status).toBe('published')
    expect(result.commentId).toBeNull()
    expect(fetchSpy.mock.calls.slice(2).map(([url]) => url)).toEqual([
      'https://api.zernio.com/v2/posts',
      'https://api.zernio.com/v2/jobs/job_post_live_dual_1',
      'https://api.zernio.com/v2/posts/live_dual_1',
    ])

    const postPayload = JSON.parse(fetchSpy.mock.calls[2][1]?.body as string)
    expect(postPayload.publishNow).toBe(true)
    expect(postPayload).not.toHaveProperty('queueId')
    expect(postPayload).not.toHaveProperty('queuedFromProfile')
    expect(postPayload).not.toHaveProperty('scheduledFor')
    expect(postPayload.platforms).toHaveLength(3)
    expect(postPayload.platforms[0].platformOptions.firstComment).toBe('More crustacean logic: https://moltology.org')
    expect(postPayload.platforms[1].platformOptions.firstComment).toBe('More crustacean logic: https://moltology.org')
    expect(postPayload.platforms[2].platform).toBe('tiktok')
  })

  it('supports false and independent per-platform AI disclosure flags on unified reels', async () => {
    const mockPost = { id: 'dual_flags', status: 'scheduled' }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) => {
        if (String(url).includes('/accounts?')) return mockTikTokAccountsResponse()
        if (String(url).includes('/publishing-limits')) return mockTikTokLimitsResponse()
        return json(mockPost)
      })

    await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
      isAiGenerated: false,
    })
    const postCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).endsWith('/v2/posts'))
    let payload = JSON.parse(postCalls()[0][1]?.body as string)
    expect(payload.platforms[0].platformOptions.isAiGenerated).toBe(false)
    expect(payload.platforms[1].platformOptions.containsSyntheticMedia).toBe(false)
    expect(payload.platforms[2].platformOptions.videoMadeWithAi).toBe(false)

    await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
      isAiGenerated: true,
      containsSyntheticMedia: false,
    })
    payload = JSON.parse(postCalls()[1][1]?.body as string)
    expect(payload.platforms[0].platformOptions.isAiGenerated).toBe(true)
    expect(payload.platforms[1].platformOptions.containsSyntheticMedia).toBe(false)
    expect(payload.platforms[2].platformOptions.videoMadeWithAi).toBe(true)

    await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
      isAiGenerated: false,
      containsSyntheticMedia: true,
    })
    payload = JSON.parse(postCalls()[2][1]?.body as string)
    expect(payload.platforms[0].platformOptions.isAiGenerated).toBe(false)
    expect(payload.platforms[1].platformOptions.containsSyntheticMedia).toBe(true)
    expect(payload.platforms[2].platformOptions.videoMadeWithAi).toBe(false)
  })

  it('updates an existing post via Zernio v2 PATCH', async () => {
    const mockUpdated = {
      id: 'post_update_1',
      status: 'scheduled',
      scheduledFor: '2026-12-16T17:30:00.000Z',
      platforms: [{ platform: 'instagram', status: 'pending', platformPostId: null, platformPostUrl: null }],
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(mockUpdated, 200))

    const result = await updateZernioPost('post_update_1', {
      platforms: [
        {
          platform: 'instagram',
          accountId: DEFAULT_INSTAGRAM_ACCOUNT_ID,
          platformOptions: { isAiGenerated: false, shareToFeed: true },
        },
      ],
    })

    expect(result.id).toBe('post_update_1')
    expect(result.status).toBe('scheduled')
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.zernio.com/v2/posts/post_update_1',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: `Bearer ${mockApiKey}`,
          'Content-Type': 'application/json',
        }),
      }),
    )
    const sentBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)
    expect(sentBody.platforms[0].platformOptions).toEqual({ isAiGenerated: false, shareToFeed: true })
  })

  it('forwards Shorts thumbnails and Instagram Reel cover options cleanly', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) => {
        if (String(url).includes('/accounts?')) return mockTikTokAccountsResponse()
        if (String(url).includes('/publishing-limits')) return mockTikTokLimitsResponse()
        return json({ id: 'thumb_post_1', status: 'scheduled' })
      })

    // Unified broadcast: YouTube gets mediaItems[0].thumbnail and Instagram gets thumbnailUrl (overriding thumbOffset)
    const dualResult = await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      thumbnailUrl: 'https://media.zernio.com/yt-thumb.jpg',
      instagramThumbnailUrl: 'https://media.zernio.com/ig-cover.jpg',
      instagramThumbOffset: 2500,
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
      isAiGenerated: false,
    })
    const postCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).endsWith('/v2/posts'))
    let payload = JSON.parse(postCalls()[0][1]?.body as string)
    expect(payload.mediaItems[0].thumbnail).toBe('https://media.zernio.com/yt-thumb.jpg')
    expect(payload.platforms[0].platformOptions.thumbnailUrl).toBe('https://media.zernio.com/ig-cover.jpg')
    expect(payload.platforms[0].platformOptions).not.toHaveProperty('thumbOffset')
    expect(dualResult.thumbnailUrl).toBe('https://media.zernio.com/yt-thumb.jpg')
    expect(dualResult.instagramThumbnailUrl).toBe('https://media.zernio.com/ig-cover.jpg')

    // Instagram-only: omits mediaItems[0].thumbnail and applies thumbOffset when no cover URL is given
    await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      thumbnailUrl: 'https://media.zernio.com/yt-thumb.jpg',
      instagramThumbOffset: 1500,
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
      platform: 'instagram',
    })
    payload = JSON.parse(postCalls()[1][1]?.body as string)
    expect(payload.mediaItems[0]).not.toHaveProperty('thumbnail')
    expect(payload.platforms).toHaveLength(1)
    expect(payload.platforms[0].platformOptions.thumbOffset).toBe(1500)

    await expect(
      queueDualReelAndShort({
        videoUrl: 'https://media.zernio.com/reel.mp4',
        instagramThumbOffset: -1,
        instagramCaption: 'IG',
        youtubeTitle: 'YT',
        youtubeDescription: 'Desc',
      }),
    ).rejects.toThrow('non-negative integer')
  })

  it('supports TikTok commercial opt-in, interaction overrides, canPostMore guard, covers, and YouTube metadata', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) => {
        if (String(url).includes('/accounts?')) return mockTikTokAccountsResponse()
        if (String(url).includes('/publishing-limits')) {
          return mockTikTokLimitsResponse({
            postingLimits: {
              maxVideoDurationSec: 600,
              interactionSettings: {
                allow_comment: { enabled: true },
                allow_duet: { enabled: false },
                allow_stitch: { enabled: true },
              },
            },
          })
        }
        return json({ id: 'opt_post_1', status: 'scheduled' })
      })

    const res1 = await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      thumbnailUrl: 'https://media.zernio.com/yt-thumb.jpg',
      tiktokThumbnailUrl: 'https://media.zernio.com/tt-cover.jpg',
      tiktokCoverTimestampMs: 500,
      tiktokCommercialContentType: 'brand_organic',
      tiktokAllowStitch: false,
      youtubeCategoryId: '23',
      youtubeDefaultLanguage: 'en',
      youtubeDefaultAudioLanguage: 'en',
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
    })
    const postCalls = () => fetchSpy.mock.calls.filter(([url]) => String(url).endsWith('/v2/posts'))
    let payload = JSON.parse(postCalls()[0][1]?.body as string)
    expect(payload.platforms[1].platformOptions).toMatchObject({
      madeForKids: false,
      categoryId: '23',
      defaultLanguage: 'en',
      defaultAudioLanguage: 'en',
    })
    expect(payload.platforms[2].platformOptions).toMatchObject({
      allowComment: true,
      allowDuet: false,
      allowStitch: false,
      commercialContentType: 'brand_organic',
      thumbnailUrl: 'https://media.zernio.com/tt-cover.jpg',
    })
    expect(payload.platforms[2].platformOptions).not.toHaveProperty('videoCoverTimestampMs')
    expect(res1.tiktokThumbnailUrl).toBe('https://media.zernio.com/tt-cover.jpg')

    await queueDualReelAndShort({
      videoUrl: 'https://media.zernio.com/reel.mp4',
      tiktokCoverTimestampMs: 0,
      tiktokCommercialContentType: 'brand_content',
      tiktokAllowDuet: true,
      youtubeDefaultLanguage: 'en',
      youtubeDefaultAudioLanguage: null,
      instagramCaption: 'IG',
      youtubeTitle: 'YT',
      youtubeDescription: 'Desc',
    })
    payload = JSON.parse(postCalls()[1][1]?.body as string)
    expect(payload.platforms[1].platformOptions.defaultLanguage).toBe('en')
    expect(payload.platforms[1].platformOptions).not.toHaveProperty('defaultAudioLanguage')
    expect(payload.platforms[2].platformOptions).toMatchObject({
      allowDuet: true,
      allowStitch: true,
      commercialContentType: 'brand_content',
      videoCoverTimestampMs: 0,
    })

    // Validation errors
    await expect(
      queueDualReelAndShort({
        videoUrl: 'https://media.zernio.com/reel.mp4',
        tiktokCoverTimestampMs: -5,
        instagramCaption: 'IG',
        youtubeTitle: 'YT',
        youtubeDescription: 'Desc',
      }),
    ).rejects.toThrow('non-negative integer')

    await expect(
      queueDualReelAndShort({
        videoUrl: 'https://media.zernio.com/reel.mp4',
        tiktokCommercialContentType: 'sponsored' as never,
        instagramCaption: 'IG',
        youtubeTitle: 'YT',
        youtubeDescription: 'Desc',
      }),
    ).rejects.toThrow('commercialContentType')

    // canPostMore === false guard
    fetchSpy.mockImplementationOnce(async () => mockTikTokLimitsResponse({ canPostMore: false }))
    await expect(
      queueDualReelAndShort({
        videoUrl: 'https://media.zernio.com/reel.mp4',
        platform: 'tiktok',
        tiktokAccountId: 'tiktok-account',
        instagramCaption: 'IG',
        youtubeTitle: 'YT',
        youtubeDescription: 'Desc',
      }),
    ).rejects.toThrow('canPostMore=false')
  })

  it('checks YouTube custom thumbnail eligibility from youtubeLongUploadsStatus', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ id: DEFAULT_YOUTUBE_ACCOUNT_ID, youtubeLongUploadsStatus: 'allowed' }, 200))
      .mockResolvedValueOnce(json({ id: DEFAULT_YOUTUBE_ACCOUNT_ID, youtubeLongUploadsStatus: 'eligible' }, 200))
      .mockResolvedValueOnce(json({ id: DEFAULT_YOUTUBE_ACCOUNT_ID, youtubeLongUploadsStatus: 'disallowed' }, 200))
      .mockResolvedValueOnce(json({ id: DEFAULT_YOUTUBE_ACCOUNT_ID, youtubeLongUploadsStatus: null }, 200))

    await expect(checkYouTubeCustomThumbnailEligibility()).resolves.toEqual({
      accountId: DEFAULT_YOUTUBE_ACCOUNT_ID,
      eligible: true,
      longUploadsStatus: 'allowed',
    })
    const unverified = await checkYouTubeCustomThumbnailEligibility()
    expect(unverified).toMatchObject({
      accountId: DEFAULT_YOUTUBE_ACCOUNT_ID,
      eligible: false,
      longUploadsStatus: 'eligible',
    })
    expect(unverified.reason).toContain('https://www.youtube.com/verify')
    const disallowed = await checkYouTubeCustomThumbnailEligibility()
    expect(disallowed).toMatchObject({
      accountId: DEFAULT_YOUTUBE_ACCOUNT_ID,
      eligible: false,
      longUploadsStatus: 'disallowed',
    })
    await expect(checkYouTubeCustomThumbnailEligibility()).resolves.toEqual({
      accountId: DEFAULT_YOUTUBE_ACCOUNT_ID,
      eligible: true,
      longUploadsStatus: null,
    })
    expect(spy).toHaveBeenCalledTimes(4)
    expect(spy.mock.calls[0][0]).toBe(`https://api.zernio.com/v2/accounts/${DEFAULT_YOUTUBE_ACCOUNT_ID}`)
  })

  it('stages a local thumbnail on updateZernioPost without re-uploading an existing Zernio video URL', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zernio-patch-thumb-'))
    try {
      const thumbPath = path.join(dir, 'frame-zero.jpg')
      fs.writeFileSync(thumbPath, new Uint8Array([0xff, 0xd8, 0xff]))
      const hostedThumb = 'https://media.zernio.com/temp/thumb-01.jpg'
      const existingVideo = 'https://media.zernio.com/media/existing-video.mp4'
      const uploadTarget = 'https://uploads.r2.cloudflarestorage.com/thumb-put'

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(json({ id: 'up-thumb', uploadUrl: uploadTarget, url: hostedThumb }, 200))
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
        .mockResolvedValueOnce(json({ id: 'up-thumb', url: hostedThumb, status: 'completed' }, 200))
        .mockResolvedValueOnce(json({ id: 'scheduled_1', status: 'scheduled' }, 200))

      const result = await updateZernioPost(
        'scheduled_1',
        {
          mediaItems: [{ type: 'video', url: existingVideo, thumbnail: 'https://local.social.invalid/thumbnail.jpg' }],
        },
        { 'https://local.social.invalid/thumbnail.jpg': thumbPath },
      )

      expect(fetchSpy).toHaveBeenCalledTimes(4)
      expect(fetchSpy.mock.calls[0][0]).toBe('https://api.zernio.com/v2/media/uploads')
      expect(fetchSpy.mock.calls[3][0]).toBe('https://api.zernio.com/v2/posts/scheduled_1')
      const patchBody = JSON.parse(fetchSpy.mock.calls[3][1]?.body as string)
      expect(patchBody.mediaItems).toEqual([{ type: 'video', url: existingVideo, thumbnail: hostedThumb }])
      expect(patchBody).not.toHaveProperty('platforms')
      expect(result.mediaItems[0].thumbnail).toBe(hostedThumb)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('assertFixedTimeWindow', () => {
  const now = Date.parse('2026-12-20T15:00:00Z')
  it('accepts a time inside the seven-day upload lifetime', () => {
    expect(() => assertFixedTimeWindow('2026-12-25T10:00:00-05:00', now)).not.toThrow()
  })
  it('rejects a time too far away, in the past, or unreadable', () => {
    expect(() => assertFixedTimeWindow('2026-12-31T10:00:00-05:00', now)).toThrow(/seven days/)
    expect(() => assertFixedTimeWindow('2026-12-19T10:00:00-05:00', now)).toThrow(/future/)
    expect(() => assertFixedTimeWindow('Christmas', now)).toThrow(/valid/)
  })
})
