import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createZernioPost, queueDualReelAndShort, queueInstagramCarousel, queueInstagramPost } from './zernio-client'

const origin = 'https://br-bitter-dew-ayea5tmh.storage.c-5.us-east-2.aws.neon.tech/moltology-public-assets'
const storageUrl = 'https://uploads.r2.cloudflarestorage.com/test?signature=test'
const hosted = 'https://media.zernio.com/temp/test.png'
const json = (data: unknown) => Response.json(data)
const startUpload = (url = hosted, id = 'upload-1') => json({ id, uploadUrl: storageUrl, url })
const completeUpload = (url = hosted, id = 'upload-1') => json({ id, url, status: 'completed' })

describe('Zernio hosted publishing media', () => {
  let tempDir: string
  beforeEach(() => {
    vi.stubEnv('ZERNIO_API_KEY', 'test-key')
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zernio-media-'))
    fs.writeFileSync(path.join(tempDir, 'post.png'), new Uint8Array([1, 2, 3]))
    fs.writeFileSync(path.join(tempDir, 'reel.mp4'), new Uint8Array([4, 5, 6]))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('uploads the local image without reading Neon and queues the hosted URL with existing settings', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(completeUpload())
      .mockResolvedValueOnce(json({ id: 'new-post', status: 'scheduled', scheduledFor: '2026-10-15T17:00:00Z' }))
    const result = await queueInstagramPost({
      mediaUrl: `${origin}/images/social/posts/a.png`, mediaPath: path.join(tempDir, 'post.png'),
      caption: 'A caption', firstComment: 'https://moltology.org/quiz',
    })
    expect(spy).toHaveBeenCalledTimes(4)
    expect(spy.mock.calls[0][0]).toBe('https://api.zernio.com/v2/media/uploads')
    expect(JSON.parse(spy.mock.calls[0][1]!.body as string)).toEqual({
      filename: expect.stringMatching(/^[a-f0-9]{64}\.png$/), contentType: 'image/png', size: 3,
    })
    expect(new Headers(spy.mock.calls[0][1]!.headers).get('Idempotency-Key')).toMatch(/^[a-f0-9]{64}$/)
    expect(spy.mock.calls[1][0]).toBe(storageUrl)
    expect(spy.mock.calls[1][1]!.headers).toEqual({ 'Content-Type': 'image/png' })
    expect(Array.from(spy.mock.calls[1][1]!.body as Uint8Array)).toEqual([1, 2, 3])
    expect(spy.mock.calls[2][0]).toBe('https://api.zernio.com/v2/media/uploads/upload-1/complete')
    const payload = JSON.parse(spy.mock.calls[3][1]!.body as string)
    expect(payload.mediaItems).toEqual([{ type: 'image', url: hosted }])
    expect(payload.platforms[0].platformOptions).toEqual({ isAiGenerated: true, firstComment: 'https://moltology.org/quiz' })
    expect(result.status).toBe('scheduled')
  })

  it('copies a URL-only Neon source through the CDN before creating the post', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array([7, 8]), { headers: { 'Content-Type': 'image/png' } }))
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload())
      .mockResolvedValueOnce(json({ id: 'copied', status: 'scheduled' }))
    await createZernioPost({ platforms: [], mediaItems: [{ type: 'image', url: `${origin}/images/social/posts/a.png` }] })
    expect(spy.mock.calls[0][0]).toBe('https://moltology.org/media/images/social/posts/a.png')
    expect(JSON.parse(spy.mock.calls[4][1]!.body as string).mediaItems[0].url).toBe(hosted)
  })

  it('stops before post creation when storage upload fails', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    await expect(queueInstagramPost({ mediaUrl: `${origin}/a.png`, mediaPath: path.join(tempDir, 'post.png'), caption: 'A caption' }))
      .rejects.toThrow('Zernio media upload failed (HTTP 503)')
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('stops before uploading or creating a post when the source download fails', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 404 }))
    await expect(queueInstagramPost({ mediaUrl: `${origin}/a.png`, caption: 'A caption' })).rejects.toThrow('HTTP 404')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('uploads each carousel slide in order and reuses duplicate media within a post', async () => {
    const firstUrl = `${origin}/images/social/carousels/a/1.png`
    const secondUrl = `${origin}/images/social/carousels/a/2.png`
    const secondHosted = 'https://media.zernio.com/temp/second.png'
    const firstPath = path.join(tempDir, 'post.png')
    const secondPath = path.join(tempDir, 'second.png')
    fs.writeFileSync(secondPath, new Uint8Array([5, 4, 3]))
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload())
      .mockResolvedValueOnce(startUpload(secondHosted, 'upload-2'))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload(secondHosted, 'upload-2'))
      .mockResolvedValueOnce(json({ id: 'carousel', status: 'scheduled' }))
    await queueInstagramCarousel({
      mediaUrls: [firstUrl, secondUrl, firstUrl], mediaPaths: [firstPath, secondPath, firstPath],
      caption: 'A caption',
    })
    expect(spy).toHaveBeenCalledTimes(7)
    expect(JSON.parse(spy.mock.calls[6][1]!.body as string).mediaItems.map((item: { url: string }) => item.url))
      .toEqual([hosted, secondHosted, hosted])
  })

  it('uploads a short video once for all three platforms by default without requiring tiktokConfirmed', async () => {
    const hostedVideo = 'https://media.zernio.com/temp/reel.mp4'
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({
        platform: 'tiktok',
        canPostMore: true,
        privacyLevels: [{ value: 'PUBLIC_TO_EVERYONE' }],
        postingLimits: {
          maxVideoDurationSec: 60,
          interactionSettings: {
            allow_comment: { enabled: true },
            allow_duet: { enabled: true },
            allow_stitch: { enabled: true },
          },
        },
      }))
      .mockResolvedValueOnce(startUpload(hostedVideo))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload(hostedVideo))
      .mockResolvedValueOnce(json({ id: 'reel', status: 'scheduled' }))
    const result = await queueDualReelAndShort({
      videoUrl: `${origin}/videos/social/reels/a.mp4`, videoPath: path.join(tempDir, 'reel.mp4'),
      instagramCaption: 'Caption', youtubeTitle: 'Title', youtubeDescription: 'Description',
      tiktokAccountId: 'tiktok-account', tiktokCaption: 'TikTok caption',
      videoDurationSeconds: 30, firstComment: 'Instagram and YouTube comment',
    })
    expect(spy.mock.calls[0][0]).toBe('https://api.zernio.com/v2/accounts/tiktok-account/publishing-limits?mediaType=video')
    const payload = JSON.parse(spy.mock.calls[4][1]!.body as string)
    expect(spy).toHaveBeenCalledTimes(5)
    expect(payload.mediaItems).toEqual([{ type: 'video', url: hostedVideo }])
    expect(payload.platforms.map((p: { platform: string }) => p.platform)).toEqual(['instagram', 'youtube', 'tiktok'])
    expect(payload.platforms[2]).toEqual({
      platform: 'tiktok', accountId: 'tiktok-account', customContent: 'TikTok caption',
      platformOptions: {
        privacyLevel: 'PUBLIC_TO_EVERYONE', allowComment: true, allowDuet: true, allowStitch: true,
        commercialContentType: 'none', contentPreviewConfirmed: true,
        expressConsentGiven: true, videoMadeWithAi: true,
      },
    })
    expect(result.tiktokPostId).toBe('reel')
  })

  it('stages a shared local cover image once for YouTube, Instagram, and TikTok', async () => {
    const thumbPath = path.join(tempDir, 'frame-zero.jpg')
    fs.writeFileSync(thumbPath, new Uint8Array([9, 8, 7]))
    const hostedVideo = 'https://media.zernio.com/temp/reel.mp4'
    const hostedThumb = 'https://media.zernio.com/temp/thumb.jpg'
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({
        platform: 'tiktok',
        canPostMore: true,
        privacyLevels: [{ value: 'PUBLIC_TO_EVERYONE' }],
        postingLimits: {
          maxVideoDurationSec: 60,
          interactionSettings: {
            allow_comment: { enabled: true },
            allow_duet: { enabled: true },
            allow_stitch: { enabled: true },
          },
        },
      }))
      .mockResolvedValueOnce(startUpload(hostedVideo, 'up-vid'))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload(hostedVideo, 'up-vid'))
      .mockResolvedValueOnce(startUpload(hostedThumb, 'up-img'))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload(hostedThumb, 'up-img'))
      .mockResolvedValueOnce(json({ id: 'reel-with-thumb', status: 'scheduled' }))

    const result = await queueDualReelAndShort({
      videoPath: path.join(tempDir, 'reel.mp4'),
      thumbnailPath: thumbPath,
      instagramThumbnailPath: thumbPath,
      tiktokThumbnailPath: thumbPath,
      instagramCaption: 'Caption',
      youtubeTitle: 'Title',
      youtubeDescription: 'Description',
      tiktokAccountId: 'tiktok-account',
      isAiGenerated: false,
      containsSyntheticMedia: false,
    })

    const uploadCalls = spy.mock.calls.filter(([url]) => String(url).endsWith('/media/uploads'))
    expect(uploadCalls).toHaveLength(2)
    expect(spy).toHaveBeenCalledTimes(8)
    const payload = JSON.parse(spy.mock.calls[7][1]!.body as string)
    expect(payload.mediaItems).toEqual([{ type: 'video', url: hostedVideo, thumbnail: hostedThumb }])
    expect(payload.platforms[0].platformOptions.thumbnailUrl).toBe(hostedThumb)
    expect(payload.platforms[2].platformOptions.thumbnailUrl).toBe(hostedThumb)
    expect(payload.platforms.map((p: { platform: string }) => p.platform)).toEqual(['instagram', 'youtube', 'tiktok'])
    expect(result.thumbnailUrl).toBe(hostedThumb)
    expect(result.instagramThumbnailUrl).toBe(hostedThumb)
    expect(result.tiktokThumbnailUrl).toBe(hostedThumb)
    expect(result.tiktokPostId).toBe('reel-with-thumb')
  })

  it('does not upload, download, or read missing files in any dry-run path', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    await queueInstagramPost({ mediaUrl: `${origin}/a.png`, mediaPath: '/missing', caption: 'Caption', dryRun: true })
    await queueInstagramCarousel({ mediaUrls: [`${origin}/a.png`], mediaPaths: ['/missing'], caption: 'Caption', dryRun: true })
    await queueDualReelAndShort({ videoUrl: `${origin}/a.mp4`, videoPath: '/missing', instagramCaption: 'Caption', youtubeTitle: 'Title', youtubeDescription: 'Description', dryRun: true })
    const result = await queueDualReelAndShort({ videoPath: '/missing', instagramCaption: 'Caption', youtubeTitle: 'Title', youtubeDescription: 'Description', platform: 'tiktok', dryRun: true })
    expect(result).toMatchObject({ tiktokPostId: expect.any(String), instagramPostId: undefined, youtubePostId: undefined })
    expect(spy).not.toHaveBeenCalled()
  })

  it('rejects mismatched carousel paths before any network calls', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    await expect(queueInstagramCarousel({ mediaUrls: [`${origin}/a.png`], mediaPaths: [], caption: 'Caption' }))
      .rejects.toThrow('Carousel file count')
    expect(spy).not.toHaveBeenCalled()
  })

  it('rejects wrong media types before contacting Zernio', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    await expect(queueInstagramPost({ mediaUrl: `${origin}/a.png`, mediaPath: path.join(tempDir, 'reel.mp4'), caption: 'Caption' }))
      .rejects.toThrow('Expected image media')
    expect(spy).not.toHaveBeenCalled()
  })

  it('stops before uploading when the next queue slot exceeds temporary media lifetime', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ slot: new Date(Date.now() + 10 * 86400000).toISOString(), timezone: 'America/New_York' }))
    await expect(queueInstagramPost({ mediaPath: path.join(tempDir, 'post.png'), caption: 'Caption', validateMediaWindow: true })).rejects.toThrow('expire after seven days')
    expect(spy).toHaveBeenCalledOnce()
  })

  it('accepts local-only inputs and returns the hosted media URLs', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload())
      .mockResolvedValueOnce(json({ id: 'local', status: 'scheduled' }))
    const result = await queueInstagramPost({ mediaPath: path.join(tempDir, 'post.png'), caption: 'Caption' })
    expect(result.mediaUrls).toEqual([hosted])
    expect(spy).toHaveBeenCalledTimes(4)
  })

  it('rejects missing media and mismatched local slide counts before uploading', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    await expect(queueInstagramPost({ caption: 'Caption' })).rejects.toThrow('requires')
    await expect(queueInstagramCarousel({ mediaUrls: [hosted], mediaPaths: [], caption: 'Caption' })).rejects.toThrow('count')
    expect(spy).not.toHaveBeenCalled()
  })

  it('keeps local-only retry identities stable across file renames and changes them for different bytes', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/media/uploads')) return startUpload()
      if (String(url).endsWith('/complete')) return completeUpload()
      if (url === storageUrl) return new Response(null)
      return json({ id: 'id', status: 'scheduled' })
    })
    const original = path.join(tempDir, 'post.png')
    await queueInstagramPost({ mediaPath: original, caption: 'Caption' })
    const renamed = path.join(tempDir, 'renamed.png')
    fs.renameSync(original, renamed)
    await queueInstagramPost({ mediaPath: renamed, caption: 'Caption' })
    fs.writeFileSync(renamed, new Uint8Array([9, 8, 7]))
    await queueInstagramPost({ mediaPath: renamed, caption: 'Caption' })
    for (const endpoint of ['/media/uploads', '/posts']) {
      const keys = spy.mock.calls
        .filter(([url]) => String(url).endsWith(endpoint))
        .map(([, request]) => new Headers(request?.headers).get('Idempotency-Key'))
      expect(keys[0]).toBe(keys[1])
      expect(keys[2]).not.toBe(keys[0])
    }
  })

  it('replays the same post key and body after losing the original response', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(completeUpload())
      .mockRejectedValueOnce(new TypeError('Network disconnected'))
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(completeUpload())
      .mockResolvedValueOnce(json({ id: 'same-post', status: 'scheduled' }))
    const options = { mediaUrl: `${origin}/a.png`, mediaPath: path.join(tempDir, 'post.png'), caption: 'Caption' }
    await expect(queueInstagramPost(options)).rejects.toThrow('Network disconnected')
    await expect(queueInstagramPost(options)).resolves.toMatchObject({ postId: 'same-post' })
    for (const [first, retry] of [[0, 4], [3, 7]]) {
      const requests = [first, retry].map(i => spy.mock.calls[i][1]!)
      const [firstKey, retryKey] = requests.map(options => new Headers(options.headers).get('Idempotency-Key'))
      expect(firstKey).toMatch(/^[a-f0-9]{64}$/)
      expect(retryKey).toBe(firstKey)
      expect(requests[0].body).toBe(requests[1].body)
    }
  })

  it('stops before creating a post if Zernio cannot complete the upload', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(startUpload())
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(Response.json({ error: { code: 'media_not_found', message: 'Upload not found' } }, { status: 404 }))
    await expect(queueInstagramPost({ mediaPath: path.join(tempDir, 'post.png'), caption: 'Caption' })).rejects.toThrow('media_not_found')
    expect(spy).toHaveBeenCalledTimes(3)
  })
})
