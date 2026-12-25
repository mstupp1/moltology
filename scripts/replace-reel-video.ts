#!/usr/bin/env node
/**
 * Swap the video of a reel that is already scheduled, keeping its captions, accounts and time.
 *
 *   npm run reel:replace -- --post <zernio post id> --custom-video tmp/anim-<id>/final.mp4 --content-json tmp/anim-<id>/draft.json [--dry-run]
 *
 * The new file is archived in Drive first (the old bundle stays), then the post's media is replaced,
 * read back and checked, and the ledger entry points at the new bundle.
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { archivePath, publishArchivedSocial, requireArchiveRoot } from './lib/social-archive'
import { fetchZernio, updateZernioPost, type ZernioPost } from './lib/zernio-client'

const LEDGER = 'content/social/instagram-reel-history.json'
const VIDEO = 'https://local.social.invalid/video'
const THUMBNAIL = 'https://local.social.invalid/thumbnail.jpg'
/** Leave the publisher room: closer than this, the old video may already be on its way out. */
const MARGIN_MS = 10 * 60_000

type LivePost = ZernioPost & { content?: string | null; platforms: Array<Record<string, unknown>> }

/** Why this post's video can't be replaced now, if it can't. */
export function replaceProblem(post: Pick<ZernioPost, 'status' | 'scheduledFor'>, now = Date.now()): string | null {
  if (post.status !== 'scheduled') return `The post is ${post.status}, not scheduled.`
  if (!post.scheduledFor || !(Date.parse(post.scheduledFor) - now > MARGIN_MS)) return `The post goes out at ${post.scheduledFor}, too soon to replace safely.`
  return null
}

/** Everything about a post that replacing its video must leave alone. */
export function keptSettings(post: LivePost): string {
  return JSON.stringify({
    status: post.status,
    scheduledFor: post.scheduledFor && Date.parse(post.scheduledFor),
    content: post.content,
    platforms: post.platforms.map((p) => {
      const options = Object.entries((p.platformOptions ?? {}) as Record<string, unknown>)
        .filter(([key]) => key !== 'thumbnailUrl')
        .sort(([a], [b]) => a.localeCompare(b))
      return { platform: p.platform, accountId: p.accountId, copy: p.customContent, options }
    }),
  })
}

export async function replaceReelVideo(o: { postId: string; video: string; draft: string; dryRun?: boolean }) {
  const readPost = () => fetchZernio<LivePost>(`/posts/${encodeURIComponent(o.postId)}?include=platformOptions`)
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', o.video], { encoding: 'utf8' }))
  const picture = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video')
  if (picture?.width !== 1080 || picture?.height !== 1920) throw new Error('The new video must be 1080x1920.')
  if (!probe.streams.some((s: { codec_type: string }) => s.codec_type === 'audio')) throw new Error('The new video has no sound.')
  const durationSeconds = Math.round(Number(probe.format.duration))

  const ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8'))
  const entry = ledger.reels.find((r: { zernioPostId?: string }) => r.zernioPostId === o.postId)
  if (!entry?.archivePath) throw new Error(`No archived reel in the ledger for post ${o.postId}.`)
  const old = JSON.parse(fs.readFileSync(archivePath(requireArchiveRoot(), `${entry.archivePath}/metadata.json`), 'utf8'))
  const script = JSON.parse(fs.readFileSync(o.draft, 'utf8'))
  if (script.caption !== entry.caption || script.narrationScript !== entry.narrationScript) {
    throw new Error('The draft has a different caption or script from the scheduled post. Only the video can be replaced here.')
  }

  const before = await readPost()
  const problem = replaceProblem(before)
  if (problem) throw new Error(problem)
  console.log(`Post ${o.postId}: ${before.platforms.map((p) => p.platform).join(', ')} at ${before.scheduledFor}`)
  if (o.dryRun) {
    console.log(`[Dry run] Would replace its video with ${o.video} (${durationSeconds}s). Nothing was archived or uploaded.`)
    return
  }

  const thumbnail = path.join(path.dirname(path.resolve(o.video)), 'checks/frame-zero.jpg')
  if (!fs.existsSync(thumbnail)) throw new Error(`Cover not found: ${thumbnail}`)
  const { archive, result } = await publishArchivedSocial(
    { kind: 'reel', files: [o.video, thumbnail], metadata: { script, durationSeconds, publication: old.metadata.publication, replaces: entry.archivePath } },
    async ([video, cover]) => {
      const late = replaceProblem(await readPost())
      if (late) throw new Error(late)
      const hasPlatformCover = before.platforms.some((p) => {
        const opts = p.platformOptions as Record<string, unknown> | undefined
        return (p.platform === 'instagram' || p.platform === 'tiktok') && typeof opts?.thumbnailUrl === 'string'
      })
      const updatedPlatforms = hasPlatformCover
        ? before.platforms.map((p) => {
            const opts = (p.platformOptions ?? {}) as Record<string, unknown>
            const updateCover = (p.platform === 'instagram' || p.platform === 'tiktok') && typeof opts.thumbnailUrl === 'string'
            return {
              platform: String(p.platform),
              accountId: String(p.accountId),
              ...(p.customContent != null ? { customContent: String(p.customContent) } : {}),
              platformOptions: updateCover ? { ...opts, thumbnailUrl: THUMBNAIL } : opts,
            }
          })
        : undefined
      const post = await updateZernioPost(
        o.postId,
        {
          mediaItems: [{ type: 'video', url: VIDEO, thumbnail: THUMBNAIL }],
          ...(updatedPlatforms ? { platforms: updatedPlatforms } : {}),
        },
        { [VIDEO]: video, [THUMBNAIL]: cover },
      )
      return {
        ...old.publication,
        postId: post.id,
        status: post.status,
        scheduledFor: post.scheduledFor ?? before.scheduledFor,
        mediaUrls: post.mediaItems.map((m) => m.url),
        thumbnailUrl: post.mediaItems[0]?.thumbnail,
      }
    },
  )

  Object.assign(entry, { archivePath: archive.relativePath, zernioMediaUrls: result.mediaUrls, thumbnailUrl: result.thumbnailUrl ?? null, durationSeconds })
  fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 2), 'utf8')

  const after = await readPost()
  if (keptSettings(after) !== keptSettings(before)) throw new Error(`The video was replaced, but the post's settings changed too. Check post ${o.postId} before it goes out.`)
  const digest = archive.files[0].sha256
  if (!after.mediaItems?.[0]?.url.includes(digest)) throw new Error(`Post ${o.postId} does not show the new video. Check it before it goes out.`)
  console.log(`✅ Replaced. Still ${after.status} for ${after.scheduledFor}, same captions and accounts.\n   ${after.mediaItems[0].url}\n   Archive: ${archive.relativePath}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const value = (name: string) => {
    const at = args.indexOf(name)
    const v = at >= 0 ? args[at + 1] : undefined
    if (!v || v.startsWith('--')) throw new Error(`Pass ${name} <value>`)
    return v
  }
  Promise.resolve()
    .then(() => replaceReelVideo({ postId: value('--post'), video: value('--custom-video'), draft: value('--content-json'), dryRun: args.includes('--dry-run') }))
    .catch((error) => {
      console.error(`❌ ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}
