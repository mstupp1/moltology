/**
 * Pre-renders missing 3D member portraits (including simulated members, who never open a browser)
 * into `avatars/v<STILL_VERSION>/<hash>.webp` (256px) and `<hash>-512.webp` (512px) on Neon S3,
 * and writes each matching `still` hash into `profiles.avatarConfig`.
 *
 * Refuses to write to PROD_DATABASE_URL unless `--allow-prod` is explicitly passed.
 *
 *   npm run avatars:stills                     # backfill missing stills against DATABASE_URL (dev)
 *   npm run avatars:stills -- --simulated-only # only simulated members
 *   npm run avatars:stills -- --check          # exit 1 if any profile lacks a current still
 *   npm run avatars:stills -- --dry-run        # render to tmp/avatar-stills/v<N>/ without uploading/DB writes
 *   npm run avatars:stills -- --force          # re-render & re-upload even if already on S3
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { ListObjectsV2Command } from '@aws-sdk/client-s3'
import { eq, isNotNull, sql } from 'drizzle-orm'
import { build } from 'esbuild'
import sharp from 'sharp'
import { chromium } from 'playwright-core'
import { getDb } from '../src/db'
import { profiles } from '../src/db/schema'
import { LARGE_STILL_PX, largeStillKey, STILL_VERSION, STORED_STILL_PX, storedStillKey } from '../src/lib/avatar-still'
import type { EquippedAppearance } from '../src/lib/character-appearance'
import { characterStage, parseLobsterAvatarConfig, type LobsterAvatarConfig } from '../src/lib/lobster-avatar'
import { shownLookHash } from '../src/lib/server/avatar-still'
import { DEFAULT_BUCKET, getS3Client, IMMUTABLE_ASSET_CACHE_CONTROL, uploadObject } from '../src/lib/s3-client'
import { resolveChromeExecutable } from './lib/chrome-executable'
import { textureScript } from './lib/character-animation/render'

const UPLOAD_CONCURRENCY = 16

function dbIdentity(urlStr: string | undefined): string | null {
  if (!urlStr) return null
  try {
    const url = new URL(urlStr)
    return `${url.hostname.toLowerCase().replace('-pooler.', '.')}${url.pathname}`
  } catch {
    return null
  }
}

function parseArgs(argv: string[]) {
  return {
    simulatedOnly: argv.includes('--simulated-only'),
    check: argv.includes('--check'),
    dryRun: argv.includes('--dry-run'),
    force: argv.includes('--force'),
    allowProd: argv.includes('--allow-prod'),
  }
}

async function listExisting(prefix: string): Promise<Set<string>> {
  const client = getS3Client()
  const existing = new Set<string>()
  let token: string | undefined
  do {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: DEFAULT_BUCKET,
        Prefix: prefix,
        ContinuationToken: token,
        MaxKeys: 1000,
      }),
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key) existing.add(obj.Key)
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (token)
  return existing
}

async function bundleStills(): Promise<string> {
  const entry = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'avatar3d/stills-entry.ts')
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    write: false,
    minify: true,
    alias: { '@': path.resolve(process.cwd(), 'src') },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'error',
  })
  return `${await textureScript()}\n${result.outputFiles[0].text}`
}

async function runPool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++
      await fn(items[idx]!)
    }
  })
  await Promise.all(workers)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const targetId = dbIdentity(process.env.DATABASE_URL)
  const prodId = dbIdentity(process.env.PROD_DATABASE_URL)
  if (!args.check && !args.dryRun && prodId && targetId === prodId && !args.allowProd) {
    throw new Error('Refusing to write avatar stills to PROD_DATABASE_URL without --allow-prod.')
  }

  console.log(`[avatars:stills] Target DB: ${targetId ?? 'unknown'} (v${STILL_VERSION})`)
  const db = getDb()
  const rows = await db
    .select({
      id: profiles.id,
      handle: profiles.handle,
      isSimulated: profiles.isSimulated,
      stage: profiles.stage,
      equipmentVersion: profiles.equipmentVersion,
      equippedAppearance: profiles.equippedAppearance,
      avatarConfig: profiles.avatarConfig,
    })
    .from(profiles)
    .where(isNotNull(profiles.avatarConfig))

  const prefix = `avatars/v${STILL_VERSION}/`
  const existing = args.force || args.dryRun ? new Set<string>() : await listExisting(prefix)

  const toRender = new Map<string, LobsterAvatarConfig>()
  const toUpdateDb: { id: string; hash: string }[] = []

  for (const row of rows) {
    if (args.simulatedOnly && !row.isSimulated) continue
    const saved = parseLobsterAvatarConfig(row.avatarConfig)
    if (!saved) continue
    const hash = shownLookHash(saved, row)
    if (!hash) continue
    const smallKey = storedStillKey(hash)
    const largeKey = largeStillKey(hash)
    if (args.force || !existing.has(smallKey) || !existing.has(largeKey)) {
      if (!toRender.has(hash)) {
        toRender.set(hash, {
          ...saved,
          accessory: undefined,
          claws: undefined,
          stage: characterStage(row.stage),
          equipment: row.equipmentVersion === 1 ? ((row.equippedAppearance ?? {}) as EquippedAppearance) : {},
        })
      }
    }
    if (saved.still !== hash) {
      toUpdateDb.push({ id: row.id, hash })
    }
  }

  console.log(
    `[avatars:stills] Profiles with config: ${rows.length}, unique looks to render: ${toRender.size}, DB rows to update: ${toUpdateDb.length}`,
  )

  if (args.check) {
    if (toRender.size || toUpdateDb.length) {
      console.error(`[avatars:stills] Missing ${toRender.size} rendered look(s) and ${toUpdateDb.length} DB still pointer(s).`)
      process.exitCode = 1
    } else {
      console.log('[avatars:stills] All profile portraits are up to date.')
    }
    return
  }

  if (!toRender.size && !toUpdateDb.length) {
    console.log('[avatars:stills] Nothing to do.')
    return
  }

  const started = Date.now()
  const outDir = path.resolve(`tmp/avatar-stills/v${STILL_VERSION}`)
  if (args.dryRun) fs.mkdirSync(outDir, { recursive: true })

  const uploads: { key: string; body: Buffer }[] = []
  let totalBytes = 0

  if (toRender.size) {
    const bundle = await bundleStills()
    const software = process.platform === 'linux'
    const browser = await chromium.launch({
      executablePath: resolveChromeExecutable(),
      headless: true,
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--hide-scrollbars',
        ...(software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
      ],
    })
    try {
      const page = await browser.newPage({ viewport: { width: LARGE_STILL_PX, height: LARGE_STILL_PX }, deviceScaleFactor: 1 })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.setContent('<!doctype html><html><body style="margin:0;background:transparent"></body></html>')
      await page.addScriptTag({ content: bundle })

      let done = 0
      for (const [hash, config] of toRender.entries()) {
        const dataUrl = await page.evaluate(
          ([cfg, px]) => window.__stills.portrait(cfg, px),
          [config, LARGE_STILL_PX] as const,
        )
        if (errors.length) throw new Error(`3D stage failed on ${hash}: ${errors.join('; ')}`)
        if (!dataUrl) continue
        const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
        const [largeWebp, smallWebp] = await Promise.all([
          sharp(png).webp({ quality: 85, alphaQuality: 92, effort: 6 }).toBuffer(),
          sharp(png)
            .resize(STORED_STILL_PX, STORED_STILL_PX, { kernel: 'lanczos3' })
            .webp({ quality: 84, alphaQuality: 92, effort: 6 })
            .toBuffer(),
        ])
        totalBytes += largeWebp.length + smallWebp.length
        if (args.dryRun) {
          fs.writeFileSync(path.join(outDir, `${hash}-512.webp`), largeWebp)
          fs.writeFileSync(path.join(outDir, `${hash}.webp`), smallWebp)
        } else {
          uploads.push({ key: largeStillKey(hash), body: largeWebp })
          uploads.push({ key: storedStillKey(hash), body: smallWebp })
        }
        done++
        if (done % 10 === 0 || done === toRender.size) {
          console.log(`[avatars:stills] Rendered ${done}/${toRender.size}`)
        }
      }
      await page.close()
    } finally {
      await Promise.race([browser.close().catch(() => undefined), new Promise((r) => setTimeout(r, 8000))])
    }
  }

  if (!args.dryRun) {
    if (uploads.length) {
      console.log(`[avatars:stills] Uploading ${uploads.length} WebP portraits to ${DEFAULT_BUCKET}...`)
      await runPool(uploads, UPLOAD_CONCURRENCY, async ({ key, body }) => {
        await uploadObject({
          key,
          body,
          contentType: 'image/webp',
          cacheControl: IMMUTABLE_ASSET_CACHE_CONTROL,
        })
      })
    }
    for (const { id, hash } of toUpdateDb) {
      await db
        .update(profiles)
        .set({ avatarConfig: sql`jsonb_set(${profiles.avatarConfig}, '{still}', to_jsonb(${hash}::text))` })
        .where(eq(profiles.id, id))
    }
  }

  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  console.log(
    `[avatars:stills] Done: ${toRender.size} look(s) rendered (${Math.round(totalBytes / 1024)} KB), ${args.dryRun ? 0 : toUpdateDb.length} DB row(s) updated in ${elapsed}s`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[avatars:stills] Failed:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
