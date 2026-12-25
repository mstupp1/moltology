import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { hashFile } from './social-archive'
import { getMimeType } from '../../src/lib/ingest/s3-upload'
import { getAbsoluteAssetUrl } from '../../src/lib/assets'

export const ZERNIO_API_BASE_URL = 'https://api.zernio.com/v2'
const LEGACY_ZERNIO_API_BASE_URL = 'https://zernio.com/api/v1'

// Canonical Moltology Profile and Account Identifiers
export const DEFAULT_PROFILE_ID = '6a7f74b1839bf39ff3b6aaaa' // Moltology Default Profile
export const DEFAULT_INSTAGRAM_ACCOUNT_ID = '6a7f7f0777555aae01d99b54' // moltology_org (Silas Trench voice)
export const DEFAULT_YOUTUBE_ACCOUNT_ID = '6a7fd9bd77555aae01ebea63' // moltology (YouTube Shorts)

// Canonical Queue Identifiers
export const QUEUE_IDS = {
  CAROUSELS_AND_POSTS: '6a84b76d2421e968ac81f5bc', // Moltology Carousels (PAUSED / inactive — image posts stopped Dec 2026)
  REELS_AND_SHORTS: '6a84b7702421e968ac81f5bd', // Moltology Reels & Shorts (Sun 18:30 EST alternating bi-weekly with Claw Club — 3D Molt Pod / Codex)
  LEAD_MAGNETS_DAILY: '6a8d93576f0e96efe2960c91', // Moltology Lead Magnets — Daily (PAUSED / inactive — image posts stopped Dec 2026)
  COMEDY_SHORTS: '6b00c2052c18af30956c81c9', // Moltology Comedy Shorts (Default; Tue & Sat 18:30 EST)
  MOLT_POD_REACTS: '6b0a417a494a7f556edd91b9', // Molt Pod Reacts (Mon & Thu 18:30 EST)
  CLAW_CLUB: '6b220a2e375622287eccc272', // Sunday 18:30 EST (alternating bi-weekly with 3D Molt Pod / Codex on REELS_AND_SHORTS)
  FORMAT_LAB: '6b10f0a6904f9044c99cc13c', // Moltology 3D Format Lab (Fri at 18:30 EST)
  ASK_THE_ORACLE: '6b1f837521343cd0481af232', // Wednesday at 18:30 America/New_York
} as const

export interface ZernioMediaItem {
  type: 'image' | 'video'
  url: string
  /** YouTube custom thumbnail, staged alongside the video. */
  thumbnail?: string
}

export interface ZernioPlatformConfig {
  platform: string
  accountId: string
  customContent?: string
  platformOptions?: Record<string, unknown>
}

export interface ZernioCreatePostPayload {
  content?: string
  title?: string
  mediaItems?: ZernioMediaItem[]
  platforms: ZernioPlatformConfig[]
  queuedFromProfile?: string
  queueId?: string
  scheduledFor?: string
  publishNow?: boolean
  isDraft?: boolean
  tags?: string[]
}

export interface ZernioUpdatePostPayload {
  content?: string | null
  title?: string
  mediaItems?: ZernioMediaItem[]
  platforms?: ZernioPlatformConfig[]
  scheduledFor?: string
  publishNow?: boolean
  isDraft?: boolean
  queuedFromProfile?: string
  queueId?: string
  tags?: string[]
}

export interface ZernioPost {
  id: string
  status: string
  scheduledFor: string | null
  mediaItems?: ZernioMediaItem[]
  platforms: Array<{ platform: string; status: string; platformPostId: string | null; platformPostUrl: string | null }>
}

interface LegacyCleanupPost {
  post?: { _id: string; status: string; recycling?: { enabled?: boolean } | null }
}

export interface ZernioPostResult extends ZernioPost {
  mediaItems: ZernioMediaItem[]
  stagedPlatforms?: ZernioPlatformConfig[]
}

/**
 * Resolves the Zernio API key from environment variable or MCP config fallback.
 */
export function getZernioApiKey(): string {
  if (process.env.ZERNIO_API_KEY && process.env.ZERNIO_API_KEY.trim().length > 0) {
    return process.env.ZERNIO_API_KEY.trim()
  }

  // Fallback to antigravity / gemini MCP config if present
  try {
    const mcpConfigPath = path.join(os.homedir(), '.gemini/config/mcp_config.json')
    if (fs.existsSync(mcpConfigPath)) {
      const config = JSON.parse(fs.readFileSync(mcpConfigPath, 'utf8'))
      const authHeader = config?.mcpServers?.zernio?.headers?.Authorization
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const token = authHeader.replace(/^Bearer\s+/, '').trim()
        if (token) return token
      }
    }
  } catch {
    // Ignore fallback errors and throw informative message below
  }

  throw new Error(
    'Zernio API Key missing. Please set ZERNIO_API_KEY in your .env file or environment.'
  )
}

class ZernioApiError extends Error {
  constructor(
    endpoint: string,
    readonly status: number,
    readonly code: string | undefined,
    message: string,
    readonly requestId: string | undefined,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
  ) {
    super(`Zernio API error (${endpoint}): ${message}${code ? ` [${code}]` : ''}${requestId ? ` (request ${requestId})` : ''}`)
  }
}

async function requestZernio<T>(
  endpoint: string,
  options: RequestInit = {},
  baseUrl = ZERNIO_API_BASE_URL,
): Promise<{ data: T; status: number }> {
  const headers = {
    Authorization: `Bearer ${getZernioApiKey()}`,
    'Content-Type': 'application/json',
    ...Object.fromEntries(new Headers(options.headers)),
  }
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers,
      signal: options.signal ?? AbortSignal.timeout(30_000),
    })
    const data = await response.json().catch(() => null)
    if (response.ok) {
      if (data === null) throw new Error(`Zernio returned an invalid response for ${endpoint}.`)
      return { data: data as T, status: response.status }
    }

    const error = data?.error
    const retryAfter = response.headers.get('Retry-After')
    const retryAfterMs = retryAfter == null ? undefined : Number(retryAfter) * 1_000
    const failure = new ZernioApiError(
      endpoint,
      response.status,
      error?.code,
      error?.message ?? (typeof error === 'string' ? error : data?.message) ?? `HTTP ${response.status}`,
      error?.requestId ?? response.headers.get('x-request-id') ?? undefined,
      error?.retryable === true,
      Number.isFinite(retryAfterMs) ? Math.max(0, retryAfterMs!) : undefined,
    )
    const waitMs = failure.retryAfterMs ?? 500 * 2 ** attempt
    if (!failure.retryable || attempt >= 2 || waitMs > 30_000) throw failure
    await delay(waitMs, undefined, { signal: options.signal ?? undefined })
  }
}

export async function fetchZernio<T>(endpoint: string, options?: RequestInit): Promise<T> {
  return (await requestZernio<T>(endpoint, options)).data
}

/** V2 does not return recycling state. Use this only to verify a cleanup exception. */
export async function readLegacyPostForCleanup(postId: string): Promise<LegacyCleanupPost> {
  return (await requestZernio<LegacyCleanupPost>(
    `/posts/${encodeURIComponent(postId)}`, {}, LEGACY_ZERNIO_API_BASE_URL,
  )).data
}

export interface YouTubeCustomThumbnailStatus {
  accountId: string
  eligible: boolean
  longUploadsStatus: string | null
  reason?: string
}

/**
 * Inspect whether the connected YouTube channel is phone-verified and able to accept custom
 * thumbnails via Zernio. Missing metadata returns eligible: true to avoid false positives.
 */
export async function checkYouTubeCustomThumbnailEligibility(
  accountId: string = DEFAULT_YOUTUBE_ACCOUNT_ID,
): Promise<YouTubeCustomThumbnailStatus> {
  const account = await fetchZernio<{ youtubeLongUploadsStatus?: string | null }>(
    `/accounts/${encodeURIComponent(accountId)}`,
  )
  const longUploadsStatus = account.youtubeLongUploadsStatus ?? null
  if (longUploadsStatus === 'eligible') {
    return {
      accountId,
      eligible: false,
      longUploadsStatus,
      reason:
        'YouTube channel is not phone-verified yet (youtubeLongUploadsStatus="eligible"). Verify at https://www.youtube.com/verify and wait up to 24h (or reconnect YouTube in Zernio) so YouTube accepts custom thumbnails.',
    }
  }
  if (longUploadsStatus === 'disallowed') {
    return {
      accountId,
      eligible: false,
      longUploadsStatus,
      reason:
        'YouTube channel is not eligible for custom thumbnails (youtubeLongUploadsStatus="disallowed"). Check YouTube Studio feature eligibility.',
    }
  }
  return { accountId, eligible: true, longUploadsStatus }
}

/**
 * Inspect the next available queue slot for a specific queue ID.
 */
export async function getNextQueueSlot(
  queueId: string,
  profileId: string = DEFAULT_PROFILE_ID
): Promise<{ nextSlot: string; timezone: string } | null> {
  try {
    const { slot, timezone } = await fetchZernio<{ slot: string; timezone: string }>(
      `/profiles/${encodeURIComponent(profileId)}/queues/${encodeURIComponent(queueId)}/slots/next`,
    )
    return { nextSlot: slot, timezone }
  } catch (error) {
    console.warn(`Could not preview the next Zernio slot for queue ${queueId}. ${String(error)}`)
    return null
  }
}

/**
 * Delete a post by ID in Zernio.
 */
export async function deleteZernioPost(postId: string): Promise<{ id: string; deleted: boolean }> {
  return fetchZernio(`/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  })
}

interface ZernioPublishJob {
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  errors: Array<{ platform: string; message: string }>
}

async function waitForPublishedPost(postId: string): Promise<ZernioPost> {
  const id = encodeURIComponent(postId)
  const signal = AbortSignal.timeout(10 * 60_000)
  try {
    while (true) {
      const job = await fetchZernio<ZernioPublishJob>(`/jobs/job_post_${id}`, { signal })
      if (job.status === 'succeeded' || job.status === 'failed') {
        const post = await fetchZernio<ZernioPost>(`/posts/${id}`, { signal })
        if (job.status === 'succeeded' && post.status === 'published') return post
        if (job.status === 'failed' && (post.status === 'failed' || post.status === 'partial')) {
          const errors = job.errors.map(error => `${error.platform} (${error.message})`).join(', ')
          console.warn(`Zernio post ${postId} finished with status ${post.status}.${errors ? ` ${errors}` : ''}`)
          return post
        }
        throw new Error(`The job status ${job.status} disagrees with the post status ${post.status}.`)
      }
      if (job.status !== 'queued' && job.status !== 'running') throw new Error('Unrecognized publish job status.')
      await delay(2_000, undefined, { signal })
    }
  } catch (error) {
    throw new Error(`Zernio accepted post ${postId}, but its publication could not be confirmed. ${String(error)}`)
  }
}

async function stagePostMedia<
  T extends { mediaItems?: ZernioMediaItem[]; platforms?: ZernioPlatformConfig[] },
>(
  payload: T,
  localMediaPaths: Record<string, string>,
  keySeedPrefix?: string,
): Promise<{
  idempotencyKey: string
  bodyPayload: T
  mediaItems: ZernioMediaItem[]
  stagedPlatforms?: ZernioPlatformConfig[]
}> {
  // Local paths may change across runs. Use the media bytes and MIME type to identify the request.
  const mediaIdentity = async (url: string) => {
    const filename = localMediaPaths[url]
    return filename ? `sha256:${getMimeType(filename)}:${await hashFile(filename)}` : url
  }
  const logicalMedia = await Promise.all((payload.mediaItems || []).map(async item => ({
    ...item,
    url: await mediaIdentity(item.url),
    ...(item.thumbnail ? { thumbnail: await mediaIdentity(item.thumbnail) } : {}),
  })))
  const logicalPlatforms = payload.platforms
    ? await Promise.all(payload.platforms.map(async platform => {
      const thumbUrl = platform.platformOptions?.thumbnailUrl
      if (typeof thumbUrl !== 'string') return platform
      return {
        ...platform,
        platformOptions: {
          ...platform.platformOptions,
          thumbnailUrl: await mediaIdentity(thumbUrl),
        },
      }
    }))
    : undefined
  const keyInput = keySeedPrefix
    ? {
        keySeedPrefix,
        ...payload,
        ...(payload.mediaItems ? { mediaItems: logicalMedia } : {}),
        ...(logicalPlatforms ? { platforms: logicalPlatforms } : {}),
      }
    : {
        ...payload,
        mediaItems: logicalMedia,
        ...(logicalPlatforms ? { platforms: logicalPlatforms } : {}),
      }
  const idempotencyKey = createHash('sha256').update(JSON.stringify(keyInput)).digest('hex')

  // Stage all media before creating or updating a post. Never fall back to an origin URL on failure.
  const hostedUrls = new Map<string, string>()
  const stage = async (item: ZernioMediaItem) => {
    let url = hostedUrls.get(item.url)
    if (!url) {
      url = await uploadZernioMedia(item, localMediaPaths[item.url], idempotencyKey)
      hostedUrls.set(item.url, url)
    }
    return url
  }

  const mediaItems: ZernioMediaItem[] = []
  for (const item of payload.mediaItems || []) {
    mediaItems.push({
      ...item,
      url: await stage(item),
      ...(item.thumbnail ? { thumbnail: await stage({ type: 'image', url: item.thumbnail }) } : {}),
    })
  }

  let stagedPlatforms: ZernioPlatformConfig[] | undefined
  if (payload.platforms) {
    stagedPlatforms = []
    for (const platform of payload.platforms) {
      const thumbUrl = platform.platformOptions?.thumbnailUrl
      if (typeof thumbUrl === 'string') {
        const hostedThumb = await stage({ type: 'image', url: thumbUrl })
        stagedPlatforms.push({
          ...platform,
          platformOptions: {
            ...platform.platformOptions,
            thumbnailUrl: hostedThumb,
          },
        })
      } else {
        stagedPlatforms.push(platform)
      }
    }
  }

  const bodyPayload: T = {
    ...payload,
    ...(payload.mediaItems !== undefined ? { mediaItems } : {}),
    ...(stagedPlatforms !== undefined ? { platforms: stagedPlatforms } : {}),
  }

  return { idempotencyKey, bodyPayload, mediaItems, stagedPlatforms }
}

export async function createZernioPost(
  payload: ZernioCreatePostPayload,
  localMediaPaths: Record<string, string> = {}
): Promise<ZernioPostResult> {
  const { idempotencyKey, bodyPayload, mediaItems, stagedPlatforms } = await stagePostMedia(payload, localMediaPaths)
  const { data: post, status } = await requestZernio<ZernioPost>('/posts', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(bodyPayload),
  })
  if (!post.id || !post.status) throw new Error('Zernio returned a post without an ID or status.')
  const result = status === 202 || post.status === 'publishing' ? await waitForPublishedPost(post.id) : post
  return { ...result, mediaItems, ...(stagedPlatforms ? { stagedPlatforms } : {}) }
}

/** Update an unpublished (draft, scheduled, failed, partial, or cancelled) post via Zernio v2 PATCH. */
export async function updateZernioPost(
  postId: string,
  payload: ZernioUpdatePostPayload,
  localMediaPaths: Record<string, string> = {}
): Promise<ZernioPostResult> {
  const id = encodeURIComponent(postId)
  const { bodyPayload, mediaItems, stagedPlatforms } = await stagePostMedia(
    payload,
    localMediaPaths,
    `update:${postId}`,
  )
  const { data: post, status } = await requestZernio<ZernioPost>(`/posts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(bodyPayload),
  })
  if (!post.id || !post.status) throw new Error('Zernio returned an updated post without an ID or status.')
  const result = status === 202 || post.status === 'publishing' ? await waitForPublishedPost(post.id) : post
  return {
    ...result,
    mediaItems: payload.mediaItems !== undefined ? mediaItems : (result.mediaItems ?? []),
    ...(stagedPlatforms ? { stagedPlatforms } : {}),
  }
}

/** Upload local production media to Zernio; URL-only inputs are copied once. */
async function uploadZernioMedia(item: ZernioMediaItem, localFilePath: string | undefined, postKey: string): Promise<string> {
  const sourceUrl = new URL(item.url)
  if (sourceUrl.protocol !== 'https:') throw new Error('Publishing media must use HTTPS.')
  if (sourceUrl.hostname === 'media.zernio.com' && !localFilePath) return item.url

  let contentType: string
  let bytes: Uint8Array<ArrayBuffer>
  if (localFilePath) {
    contentType = getMimeType(localFilePath)
    bytes = new Uint8Array(await fs.promises.readFile(localFilePath))
  } else {
    // Existing Neon URLs go through the site's CDN; normal production uses local files.
    const response = await fetch(getAbsoluteAssetUrl(item.url))
    if (!response.ok) throw new Error(`Could not read publishing media (HTTP ${response.status}).`)
    contentType = response.headers.get('content-type')?.split(';')[0].trim() || getMimeType(sourceUrl.pathname)
    bytes = new Uint8Array(await response.arrayBuffer())
  }
  if (!contentType.startsWith(`${item.type}/`)) {
    throw new Error(`Expected ${item.type} media, received ${contentType}.`)
  }
  if (!bytes.byteLength || bytes.byteLength > 5 * 1024 ** 3) {
    throw new Error('Publishing media must be nonempty and no larger than 5 GB.')
  }
  // V2 compares the request body on replay, so keep the upload filename and returned URL stable.
  const digest = createHash('sha256').update(bytes).digest('hex')
  const extension = contentType === 'video/quicktime' ? 'mov' : contentType.split('/')[1]
  const filename = `${digest}.${extension}`
  const body = JSON.stringify({ filename, contentType, size: bytes.byteLength })
  const uploadKey = createHash('sha256').update(postKey).update(body).digest('hex')
  const presigned = await fetchZernio<{ id: string; uploadUrl: string; url: string }>('/media/uploads', {
    method: 'POST',
    headers: { 'Idempotency-Key': uploadKey },
    body,
  })
  if (new URL(presigned.uploadUrl).protocol !== 'https:' ||
      !isZernioMediaUrl(presigned.url)) {
    throw new Error('Zernio returned an invalid media upload destination.')
  }
  // Signed storage PUTs must not receive the Zernio API Authorization header.
  const upload = await fetch(presigned.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: bytes,
  })
  const uploadError = `Zernio media upload failed (HTTP ${upload.status}).`
  if (!upload.ok && upload.status !== 403) throw new Error(uploadError)
  // A replay can return an expired signature for bytes already submitted by the first attempt.
  let completed: { url: string; status: string }
  try {
    completed = await fetchZernio(`/media/uploads/${encodeURIComponent(presigned.id)}/complete`, {
      method: 'POST',
    })
  } catch (error) {
    if (!upload.ok) throw new Error(uploadError, { cause: error })
    throw error
  }
  if (completed.status !== 'completed' || completed.url !== presigned.url) {
    throw new Error('Zernio could not confirm the expected media upload.')
  }
  return completed.url
}

function isZernioMediaUrl(url: string): boolean {
  const parsed = new URL(url)
  return parsed.protocol === 'https:' && parsed.hostname === 'media.zernio.com'
}

/** Uploaded files expire unless publication happens within seven days. */
export async function assertUploadWindow(queueId: string, profileId: string, publishNow: boolean): Promise<void> {
  if (publishNow) return
  const slot = await getNextQueueSlot(queueId, profileId)
  const scheduled = slot ? Date.parse(slot.nextSlot) : NaN
  if (!Number.isFinite(scheduled)) throw new Error('Could not verify the next Zernio queue slot. Final media remains in Drive.')
  if (scheduled - Date.now() > 7 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000) {
    throw new Error(`Zernio uploads expire after seven days. The next slot (${slot!.nextSlot}) is too far away; queue this archived media closer to publication.`)
  }
}

/** A fixed publish time must be in the future and inside Zernio's seven-day upload lifetime. */
export function assertFixedTimeWindow(scheduledFor: string, now = Date.now()): void {
  const at = Date.parse(scheduledFor)
  if (!Number.isFinite(at)) throw new Error(`Not a valid time: ${scheduledFor}`)
  if (at <= now + 5 * 60 * 1000) throw new Error(`${scheduledFor} is not far enough in the future.`)
  if (at - now > 7 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000) {
    throw new Error(`Zernio uploads expire after seven days, so ${scheduledFor} is too far away; queue it within a week of publication.`)
  }
}

// -----------------------------------------------------------------------------
// High-Level Deterministic Queuing Workflows
// -----------------------------------------------------------------------------

export interface QueueInstagramPostOptions {
  mediaUrl?: string
  mediaPath?: string
  caption: string
  firstComment?: string
  queueId?: string
  profileId?: string
  accountId?: string
  isAiGenerated?: boolean
  dryRun?: boolean
  publishNow?: boolean
  scheduledFor?: string
  /** Check the next slot against Zernio's seven-day temporary upload lifetime. */
  validateMediaWindow?: boolean
}

export interface QueueInstagramPostResult {
  postId: string
  scheduledFor?: string
  queueId: string
  commentId: string | null
  status: string
  dryRun: boolean
  mediaUrls?: string[]
}

/**
 * Deterministically queues a single static image post to Instagram.
 */
export async function queueInstagramPost(
  options: QueueInstagramPostOptions
): Promise<QueueInstagramPostResult> {
  const mediaUrl = options.mediaUrl || 'https://local.social.invalid/post'
  if (!options.mediaUrl && !options.mediaPath) throw new Error('Post requires a media file or URL.')
  if (options.scheduledFor !== undefined) {
    if (options.publishNow) throw new Error('Choose either a scheduled time or immediate publishing.')
    assertFixedTimeWindow(options.scheduledFor)
  }
  const scheduledFor = options.scheduledFor ? new Date(options.scheduledFor).toISOString() : undefined
  const queueId = options.queueId || QUEUE_IDS.CAROUSELS_AND_POSTS
  const profileId = options.profileId || DEFAULT_PROFILE_ID
  const accountId = options.accountId || DEFAULT_INSTAGRAM_ACCOUNT_ID

  console.log(`\n📡 [Zernio API] Staging Instagram Post to Queue (${queueId})...`)

  if (options.dryRun) {
    console.log(`   🛡️ [Dry Run] Simulating Zernio queue payload:`)
    console.log(`      • Queue ID: ${queueId}`)
    console.log(`      • Account: ${accountId}`)
    console.log(`      • Media URL: ${options.mediaUrl}`)
    console.log(`      • First comment: ${options.firstComment ? 'Yes' : 'No'}`)
    return {
      postId: `dry-run-post-${Date.now()}`,
      scheduledFor: scheduledFor ?? '2026-09-03T17:00:00.000Z',
      queueId,
      commentId: null,
      status: options.publishNow ? 'published' : 'queued',
      dryRun: true,
    }
  }

  if (options.validateMediaWindow && !scheduledFor) await assertUploadWindow(queueId, profileId, !!options.publishNow)

  const postPayload: ZernioCreatePostPayload = {
    ...(scheduledFor
      ? { scheduledFor }
      : options.publishNow ? {} : { queuedFromProfile: profileId, queueId }),
    content: options.caption,
    mediaItems: [{ type: 'image', url: mediaUrl }],
    platforms: [
      {
        platform: 'instagram',
        accountId,
        platformOptions: {
          isAiGenerated: options.isAiGenerated ?? true,
          ...(options.firstComment ? { firstComment: options.firstComment } : {}),
        },
      },
    ],
    publishNow: options.publishNow || false,
  }

  const post = await createZernioPost(postPayload, options.mediaPath ? { [mediaUrl]: options.mediaPath } : {})
  console.log(`   Instagram post ${post.id} (${post.status})`)
  if (post.scheduledFor) {
    console.log(`   ⏰ Scheduled For: ${post.scheduledFor}`)
  }

  return {
    postId: post.id,
    scheduledFor: post.scheduledFor ?? undefined,
    queueId,
    commentId: null,
    status: post.status,
    dryRun: false,
    mediaUrls: post.mediaItems.map((item: ZernioMediaItem) => item.url),
  }
}

export interface QueueInstagramCarouselOptions {
  mediaUrls?: string[]
  mediaPaths?: string[]
  caption: string
  firstComment?: string
  queueId?: string
  profileId?: string
  accountId?: string
  isAiGenerated?: boolean
  dryRun?: boolean
  publishNow?: boolean
  /** Check the next slot against Zernio's seven-day temporary upload lifetime. */
  validateMediaWindow?: boolean
}

export interface QueueInstagramCarouselResult {
  postId: string
  scheduledFor?: string
  queueId: string
  commentId: string | null
  status: string
  dryRun: boolean
  mediaUrls?: string[]
}

/**
 * Deterministically queues a multi-slide carousel post to Instagram.
 */
export async function queueInstagramCarousel(
  options: QueueInstagramCarouselOptions
): Promise<QueueInstagramCarouselResult> {
  const mediaUrls = options.mediaUrls || options.mediaPaths?.map((_, i) => `https://local.social.invalid/slide-${i + 1}`) || []
  if (!mediaUrls.length) throw new Error('Carousel requires media files or URLs.')
  if (options.mediaPaths && options.mediaPaths.length !== mediaUrls.length) throw new Error('Carousel file count must match its media URL count.')
  const queueId = options.queueId || QUEUE_IDS.CAROUSELS_AND_POSTS
  const profileId = options.profileId || DEFAULT_PROFILE_ID
  const accountId = options.accountId || DEFAULT_INSTAGRAM_ACCOUNT_ID

  console.log(`\n📡 [Zernio API] Staging Instagram Carousel (${mediaUrls.length} slides) to Queue (${queueId})...`)

  if (options.dryRun) {
    console.log(`   🛡️ [Dry Run] Simulating Zernio carousel payload:`)
    console.log(`      • Queue ID: ${queueId}`)
    console.log(`      • Slide Count: ${mediaUrls.length}`)
    console.log(`      • First comment: ${options.firstComment ? 'Yes' : 'No'}`)
    return {
      postId: `dry-run-carousel-${Date.now()}`,
      scheduledFor: '2026-09-04T17:00:00.000Z',
      queueId,
      commentId: null,
      status: options.publishNow ? 'published' : 'queued',
      dryRun: true,
    }
  }

  if (options.validateMediaWindow) await assertUploadWindow(queueId, profileId, !!options.publishNow)

  const postPayload: ZernioCreatePostPayload = {
    ...(options.publishNow ? {} : { queuedFromProfile: profileId, queueId }),
    content: options.caption,
    mediaItems: mediaUrls.map((url) => ({ type: 'image', url })),
    platforms: [
      {
        platform: 'instagram',
        accountId,
        platformOptions: {
          ...(options.firstComment ? { firstComment: options.firstComment } : {}),
          ...(options.isAiGenerated !== undefined ? { isAiGenerated: options.isAiGenerated } : {}),
        },
      },
    ],
    publishNow: options.publishNow || false,
  }

  const localMediaPaths = Object.fromEntries(mediaUrls.flatMap((url, i) =>
    options.mediaPaths ? [[url, options.mediaPaths[i]]] : []))
  const post = await createZernioPost(postPayload, localMediaPaths)
  console.log(`   Instagram carousel ${post.id} (${post.status})`)
  if (post.scheduledFor) {
    console.log(`   ⏰ Scheduled For: ${post.scheduledFor}`)
  }

  return {
    postId: post.id,
    scheduledFor: post.scheduledFor ?? undefined,
    queueId,
    commentId: null,
    status: post.status,
    dryRun: false,
    mediaUrls: post.mediaItems.map((item: ZernioMediaItem) => item.url),
  }
}

export type ShortVideoPlatform = 'instagram' | 'youtube' | 'tiktok'

export type TikTokCommercialContentType = 'none' | 'brand_organic' | 'brand_content'

export async function getConnectedTikTokAccountId(profileId = DEFAULT_PROFILE_ID): Promise<string> {
  const query = new URLSearchParams({ profileId, platform: 'tiktok', status: 'connected' })
  const { data, pagination } = await fetchZernio<{
    data: Array<{ id: string; platform: string; profileId: string; status: string }>
    pagination: { hasMore: boolean }
  }>(`/accounts?${query}`)
  const [account] = data
  if (data.length !== 1 || pagination.hasMore || !account.id || account.platform !== 'tiktok' ||
      account.profileId !== profileId || account.status !== 'connected') {
    throw new Error('Expected one connected TikTok account on the selected Zernio profile. Check the profile’s social accounts.')
  }
  return account.id
}

interface TikTokPublishingLimits {
  platform: string
  canPostMore?: boolean
  privacyLevels: Array<{ value: string }>
  postingLimits: {
    maxVideoDurationSec: number
    interactionSettings: {
      allow_comment?: { enabled: boolean }
      allow_duet?: { enabled: boolean }
      allow_stitch?: { enabled: boolean }
    }
  }
  commercialContentTypes?: Array<{ value: string }>
}

export interface QueueDualReelAndShortOptions {
  videoUrl?: string
  videoPath?: string
  thumbnailUrl?: string
  thumbnailPath?: string
  instagramThumbnailUrl?: string
  instagramThumbnailPath?: string
  instagramThumbOffset?: number
  instagramCaption: string
  youtubeTitle: string
  youtubeDescription: string
  youtubeTags?: string[]
  youtubeMadeForKids?: boolean
  youtubeCategoryId?: string
  youtubeDefaultLanguage?: string
  youtubeDefaultAudioLanguage?: string | null
  firstComment?: string
  queueId?: string
  profileId?: string
  instagramAccountId?: string
  youtubeAccountId?: string
  tiktokAccountId?: string
  tiktokCaption?: string
  tiktokThumbnailUrl?: string
  tiktokThumbnailPath?: string
  tiktokCoverTimestampMs?: number
  tiktokCommercialContentType?: TikTokCommercialContentType
  tiktokAllowDuet?: boolean
  tiktokAllowStitch?: boolean
  /** @deprecated TikTok is included by default when platform is 'all' or 'tiktok'. */
  tiktokConfirmed?: boolean
  videoDurationSeconds?: number
  isAiGenerated?: boolean
  /** YouTube synthetic-media disclosure; falls back to isAiGenerated (default true when both omitted). */
  containsSyntheticMedia?: boolean
  dryRun?: boolean
  publishNow?: boolean
  /**
   * Publish at a fixed time (ISO 8601, e.g. a holiday greeting) instead of the next queue slot.
   * Zernio uploads expire after seven days, so queue it within a week of this time.
   */
  scheduledFor?: string
  platform?: 'all' | ShortVideoPlatform
  /** Check the next slot against Zernio's seven-day temporary upload lifetime. */
  validateMediaWindow?: boolean
}

export interface QueueDualReelAndShortResult {
  postId: string
  instagramPostId?: string
  youtubePostId?: string
  tiktokPostId?: string
  scheduledFor?: string
  queueId: string
  commentId: string | null
  status: string
  dryRun: boolean
  mediaUrls?: string[]
  thumbnailUrl?: string
  instagramThumbnailUrl?: string
  tiktokThumbnailUrl?: string
}

/**
 * Queues a single short-video broadcast with one shared upload.
 */
export async function queueDualReelAndShort(
  options: QueueDualReelAndShortOptions
): Promise<QueueDualReelAndShortResult> {
  const videoUrl = options.videoUrl || 'https://local.social.invalid/video'
  if (!options.videoUrl && !options.videoPath) throw new Error('Reel requires a media file or URL.')
  if (
    options.instagramThumbOffset !== undefined &&
    (!Number.isInteger(options.instagramThumbOffset) || options.instagramThumbOffset < 0)
  ) {
    throw new Error('Instagram thumbOffset must be a non-negative integer (milliseconds).')
  }
  if (
    options.tiktokCoverTimestampMs !== undefined &&
    (!Number.isInteger(options.tiktokCoverTimestampMs) || options.tiktokCoverTimestampMs < 0)
  ) {
    throw new Error('TikTok videoCoverTimestampMs must be a non-negative integer (milliseconds).')
  }
  const tiktokCommercialContentType: TikTokCommercialContentType = options.tiktokCommercialContentType ?? 'none'
  if (!['none', 'brand_organic', 'brand_content'].includes(tiktokCommercialContentType)) {
    throw new Error('TikTok commercialContentType must be "none", "brand_organic", or "brand_content".')
  }
  const queueId = options.queueId || QUEUE_IDS.REELS_AND_SHORTS
  const profileId = options.profileId || DEFAULT_PROFILE_ID
  const igAccountId = options.instagramAccountId || DEFAULT_INSTAGRAM_ACCOUNT_ID
  const ytAccountId = options.youtubeAccountId || DEFAULT_YOUTUBE_ACCOUNT_ID
  const platformTarget = options.platform || 'all'
  const includeTikTok = platformTarget === 'all' || platformTarget === 'tiktok'
  const tiktokCaption = options.tiktokCaption?.trim() || options.instagramCaption.trim()
  const instagramAiLabel = options.isAiGenerated ?? true
  const youtubeSyntheticMedia = options.containsSyntheticMedia ?? options.isAiGenerated ?? true
  const youtubeMadeForKids = options.youtubeMadeForKids ?? false
  const includeInstagram = platformTarget === 'all' || platformTarget === 'instagram'
  const includeYouTube = platformTarget === 'all' || platformTarget === 'youtube'
  if (includeTikTok && Array.from(tiktokCaption).length > 2200) {
    throw new Error('TikTok video captions must be at most 2,200 characters. Shorten the caption or set tiktokCaption.')
  }

  console.log(`\n📡 [Zernio API] Staging Unified Reel/Short (${platformTarget}) to Queue (${queueId})...`)

  if (options.dryRun) {
    console.log(`   🛡️ [Dry Run] Simulating Zernio Unified Reel & Short payload:`)
    console.log(`      • Queue ID: ${queueId}`)
    console.log(`      • Platform Target: ${platformTarget}`)
    console.log(`      • Video: ${options.videoPath || videoUrl}`)
    if (includeInstagram) {
      console.log(`      • Instagram Account: ${igAccountId}`)
      console.log(`      • Instagram AI label: ${instagramAiLabel}`)
      if (options.instagramThumbnailPath || options.instagramThumbnailUrl) {
        console.log(`      • Instagram Cover: ${options.instagramThumbnailPath || options.instagramThumbnailUrl}`)
      } else if (options.instagramThumbOffset !== undefined) {
        console.log(`      • Instagram Cover Offset: ${options.instagramThumbOffset}ms`)
      }
    }
    if (includeYouTube) {
      console.log(`      • YouTube Account: ${ytAccountId}`)
      console.log(`      • YouTube Title: ${options.youtubeTitle}`)
      console.log(`      • YouTube madeForKids: ${youtubeMadeForKids}`)
      if (options.youtubeCategoryId) console.log(`      • YouTube Category ID: ${options.youtubeCategoryId}`)
      if (options.youtubeDefaultLanguage || options.youtubeDefaultAudioLanguage) {
        console.log(
          `      • YouTube Language: default=${options.youtubeDefaultLanguage ?? 'unset'}, audio=${options.youtubeDefaultAudioLanguage ?? 'unset'}`,
        )
      }
      console.log(`      • YouTube synthetic media: ${youtubeSyntheticMedia}`)
      if (options.thumbnailPath || options.thumbnailUrl) {
        console.log(`      • YouTube Thumbnail: ${options.thumbnailPath || options.thumbnailUrl}`)
      }
    }
    if (includeTikTok) {
      console.log(`      • TikTok: public video, commercial: ${tiktokCommercialContentType}, AI disclosure: ${instagramAiLabel}`)
      if (options.tiktokThumbnailPath || options.tiktokThumbnailUrl) {
        console.log(`      • TikTok Cover: ${options.tiktokThumbnailPath || options.tiktokThumbnailUrl}`)
      } else if (options.tiktokCoverTimestampMs !== undefined) {
        console.log(`      • TikTok Cover Offset: ${options.tiktokCoverTimestampMs}ms`)
      }
    }
    console.log(`      • Instagram / YouTube first comment: ${platformTarget !== 'tiktok' && options.firstComment ? 'Yes' : 'No'}`)
    const dryRunId = `dry-run-reel-short-${Date.now()}`
    return {
      postId: dryRunId,
      instagramPostId: includeInstagram ? dryRunId : undefined,
      youtubePostId: includeYouTube ? dryRunId : undefined,
      ...(includeTikTok ? { tiktokPostId: dryRunId } : {}),
      scheduledFor: options.scheduledFor,
      queueId,
      commentId: null,
      status: options.publishNow ? 'published' : 'queued',
      dryRun: true,
    }
  }


  if (options.scheduledFor) assertFixedTimeWindow(options.scheduledFor)
  else if (options.validateMediaWindow) await assertUploadWindow(queueId, profileId, !!options.publishNow)

  const localMediaPaths: Record<string, string> = {}
  const localThumbUrls = new Map<string, string>()
  const registerCover = (
    remoteUrl: string | undefined,
    localPath: string | undefined,
    fallbackSlug: string,
  ): string | undefined => {
    if (!remoteUrl && !localPath) return undefined
    if (localPath && !remoteUrl) {
      const resolved = path.resolve(localPath)
      const existing = localThumbUrls.get(resolved)
      if (existing) return existing
      const placeholder = `https://local.social.invalid/${fallbackSlug}${path.extname(localPath).toLowerCase() || '.jpg'}`
      localThumbUrls.set(resolved, placeholder)
      localMediaPaths[placeholder] = localPath
      return placeholder
    }
    const url = remoteUrl!
    if (localPath) localMediaPaths[url] = localPath
    return url
  }
  if (options.videoPath) localMediaPaths[videoUrl] = options.videoPath

  const ytThumbUrl = includeYouTube
    ? registerCover(options.thumbnailUrl, options.thumbnailPath, 'thumbnail')
    : undefined
  const igThumbUrl = includeInstagram
    ? registerCover(options.instagramThumbnailUrl, options.instagramThumbnailPath, 'instagram-thumbnail')
    : undefined
  const tiktokThumbUrl = includeTikTok
    ? registerCover(options.tiktokThumbnailUrl, options.tiktokThumbnailPath, 'tiktok-thumbnail')
    : undefined

  // Build target platform configs
  const platforms: ZernioPlatformConfig[] = []

  if (includeInstagram) {
    platforms.push({
      platform: 'instagram',
      accountId: igAccountId,
      customContent: options.instagramCaption,
      platformOptions: {
        shareToFeed: true,
        isAiGenerated: instagramAiLabel,
        ...(igThumbUrl
          ? { thumbnailUrl: igThumbUrl }
          : options.instagramThumbOffset !== undefined
            ? { thumbOffset: options.instagramThumbOffset }
            : {}),
        ...(options.firstComment ? { firstComment: options.firstComment } : {}),
      },
    })
  }

  if (includeYouTube) {
    platforms.push({
      platform: 'youtube',
      accountId: ytAccountId,
      customContent: options.youtubeDescription,
      platformOptions: {
        title: options.youtubeTitle,
        visibility: 'public',
        madeForKids: youtubeMadeForKids,
        containsSyntheticMedia: youtubeSyntheticMedia,
        ...(options.youtubeCategoryId ? { categoryId: options.youtubeCategoryId } : {}),
        ...(options.youtubeDefaultLanguage ? { defaultLanguage: options.youtubeDefaultLanguage } : {}),
        ...(options.youtubeDefaultAudioLanguage ? { defaultAudioLanguage: options.youtubeDefaultAudioLanguage } : {}),
        ...(options.youtubeTags && options.youtubeTags.length > 0 ? { tags: options.youtubeTags } : {}),
        ...(options.firstComment ? { firstComment: options.firstComment } : {}),
      },
    })
  }

  if (includeTikTok) {
    const accountId = options.tiktokAccountId || await getConnectedTikTokAccountId(profileId)
    const limits = await fetchZernio<TikTokPublishingLimits>(
      `/accounts/${encodeURIComponent(accountId)}/publishing-limits?mediaType=video`,
    )
    if (limits.canPostMore === false) {
      throw new Error('The connected TikTok account is currently restricted from posting (canPostMore=false).')
    }
    const privacyLevel = 'PUBLIC_TO_EVERYONE'
    if (limits.platform !== 'tiktok' || !limits.privacyLevels.some(({ value }) => value === privacyLevel)) {
      throw new Error('The connected TikTok account does not allow public video posts.')
    }
    const maxDuration = Math.min(limits.postingLimits.maxVideoDurationSec, 600)
    if (options.videoDurationSeconds !== undefined &&
        (options.videoDurationSeconds < 3 || options.videoDurationSeconds > maxDuration)) {
      throw new Error(`TikTok videos for this account must be between 3 and ${maxDuration} seconds.`)
    }
    const allowComment = limits.postingLimits.interactionSettings.allow_comment?.enabled === true
    const allowDuet = options.tiktokAllowDuet ?? (limits.postingLimits.interactionSettings.allow_duet?.enabled === true)
    const allowStitch = options.tiktokAllowStitch ?? (limits.postingLimits.interactionSettings.allow_stitch?.enabled === true)
    platforms.push({
      platform: 'tiktok',
      accountId,
      customContent: tiktokCaption,
      platformOptions: {
        privacyLevel,
        allowComment,
        allowDuet,
        allowStitch,
        commercialContentType: tiktokCommercialContentType,
        contentPreviewConfirmed: true,
        expressConsentGiven: true,
        videoMadeWithAi: instagramAiLabel,
        ...(tiktokThumbUrl
          ? { thumbnailUrl: tiktokThumbUrl }
          : options.tiktokCoverTimestampMs !== undefined
            ? { videoCoverTimestampMs: options.tiktokCoverTimestampMs }
            : {}),
      },
    })
  }

  if (platforms.length === 0) {
    throw new Error(`No platforms selected for queueDualReelAndShort (platformTarget: ${platformTarget})`)
  }

  console.log(`   • Staging Broadcast to [${platforms.map(p => p.platform).join(', ')}]...`)
  const postPayload: ZernioCreatePostPayload = {
    ...(options.publishNow
      ? {}
      : options.scheduledFor
        ? { scheduledFor: new Date(options.scheduledFor).toISOString() }
        : { queuedFromProfile: profileId, queueId }),
    content: platformTarget === 'tiktok' ? tiktokCaption : options.instagramCaption,
    mediaItems: [{ type: 'video', url: videoUrl, ...(ytThumbUrl ? { thumbnail: ytThumbUrl } : {}) }],
    platforms,
    publishNow: options.publishNow || false,
  }

  const post = await createZernioPost(postPayload, localMediaPaths)
  console.log(`   Reel / Short ${post.id} (${post.status})`)
  if (post.scheduledFor) {
    console.log(`   ⏰ Scheduled For: ${post.scheduledFor}`)
  }

  const stagedInstagramThumb = post.stagedPlatforms?.find(p => p.platform === 'instagram')?.platformOptions?.thumbnailUrl
  const stagedTikTokThumb = post.stagedPlatforms?.find(p => p.platform === 'tiktok')?.platformOptions?.thumbnailUrl
  return {
    postId: post.id,
    instagramPostId: includeInstagram ? post.id : undefined,
    youtubePostId: includeYouTube ? post.id : undefined,
    ...(includeTikTok ? { tiktokPostId: post.id } : {}),
    scheduledFor: post.scheduledFor ?? undefined,
    queueId,
    commentId: null,
    status: post.status,
    dryRun: false,
    mediaUrls: post.mediaItems.map((item: ZernioMediaItem) => item.url),
    ...(post.mediaItems[0]?.thumbnail ? { thumbnailUrl: post.mediaItems[0].thumbnail } : {}),
    ...(typeof stagedInstagramThumb === 'string' ? { instagramThumbnailUrl: stagedInstagramThumb } : {}),
    ...(typeof stagedTikTokThumb === 'string' ? { tiktokThumbnailUrl: stagedTikTokThumb } : {}),
  }
}
