/**
 * Pre-renders every 3D gear icon (base pieces + rarity variants) into transparent WebP images
 * under `gear-icons/v<STILL_VERSION>/<appearanceKey>.webp` on Neon S3, so /character/shop and
 * Customize load instant CDN images instead of booting client-side WebGL for every card.
 *
 *   npm run gear:icons                       # render & upload any missing icons for STILL_VERSION
 *   npm run gear:icons -- --check            # exit 1 if any icon is missing on S3
 *   npm run gear:icons -- --dry-run          # write WebPs to tmp/gear-icons/v<N>/ without uploading
 *   npm run gear:icons -- --force            # re-render & re-upload every icon
 *   npm run gear:icons -- --keys a,b         # limit to specific appearance keys
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { ListObjectsV2Command } from '@aws-sdk/client-s3'
import { build } from 'esbuild'
import sharp from 'sharp'
import { chromium } from 'playwright-core'
import { ALL_EQUIPMENT_CATALOG } from '../src/lib/equipment-seed-data'
import { getEquipmentVisual } from '../src/lib/avatar/equipment'
import { GEAR_ICON_PX, gearIconKey, STILL_VERSION } from '../src/lib/avatar-still'
import { DEFAULT_BUCKET, getS3Client, IMMUTABLE_ASSET_CACHE_CONTROL, uploadObject } from '../src/lib/s3-client'
import { resolveChromeExecutable } from './lib/chrome-executable'
import { textureScript } from './lib/character-animation/render'

const RENDER_PX = 512
const UPLOAD_CONCURRENCY = 16

function parseArgs(argv: string[]) {
  const check = argv.includes('--check')
  const dryRun = argv.includes('--dry-run')
  const force = argv.includes('--force')
  const keysIdx = argv.indexOf('--keys')
  const keys =
    keysIdx >= 0 && argv[keysIdx + 1]
      ? argv[keysIdx + 1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : null
  return { check, dryRun, force, keys }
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
  const allKeys = Array.from(
    new Set(
      ALL_EQUIPMENT_CATALOG.flatMap((row) => {
        const visual = getEquipmentVisual(row.appearanceKey ?? row.slug)
        return visual ? [visual.key] : []
      }),
    ),
  )
  const targetKeys = args.keys
    ? args.keys.flatMap((k) => {
        const visual = getEquipmentVisual(k)
        return visual ? [visual.key] : []
      })
    : allKeys

  const prefix = `gear-icons/v${STILL_VERSION}/`
  const existing = args.force || args.dryRun ? new Set<string>() : await listExisting(prefix)
  const missing = args.force ? targetKeys : targetKeys.filter((k) => !existing.has(gearIconKey(k)))

  console.log(`[gear:icons] v${STILL_VERSION}: ${targetKeys.length} total, ${existing.size} in S3, ${missing.length} to render`)

  if (args.check) {
    if (missing.length) {
      console.error(`[gear:icons] Missing ${missing.length} icon(s):`, missing.slice(0, 20).join(', '))
      process.exitCode = 1
    } else {
      console.log('[gear:icons] All gear icons are present on S3.')
    }
    return
  }

  if (!missing.length) {
    console.log('[gear:icons] Nothing to do.')
    return
  }

  const outDir = path.resolve(`tmp/gear-icons/v${STILL_VERSION}`)
  if (args.dryRun) fs.mkdirSync(outDir, { recursive: true })

  const started = Date.now()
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

  const uploads: { key: string; body: Buffer }[] = []
  let totalBytes = 0

  try {
    const page = await browser.newPage({ viewport: { width: RENDER_PX, height: RENDER_PX }, deviceScaleFactor: 1 })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setContent('<!doctype html><html><body style="margin:0;background:transparent"></body></html>')
    await page.addScriptTag({ content: bundle })

    for (const [i, key] of missing.entries()) {
      const dataUrl = await page.evaluate(
        ([k, px]) => window.__stills.gear(k, px),
        [key, RENDER_PX] as const,
      )
      if (errors.length) throw new Error(`3D stage failed on ${key}: ${errors.join('; ')}`)
      if (!dataUrl) {
        console.warn(`[gear:icons] Skipped ${key} (no 3D build)`)
        continue
      }
      const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
      const webp = await sharp(png)
        .resize(GEAR_ICON_PX, GEAR_ICON_PX, { kernel: 'lanczos3' })
        .webp({ quality: 84, alphaQuality: 92, effort: 6 })
        .toBuffer()
      totalBytes += webp.length
      const objectKey = gearIconKey(key)
      if (args.dryRun) {
        fs.writeFileSync(path.join(outDir, `${key}.webp`), webp)
      } else {
        uploads.push({ key: objectKey, body: webp })
      }
      if ((i + 1) % 25 === 0 || i === missing.length - 1) {
        console.log(`[gear:icons] Rendered ${i + 1}/${missing.length} (${Math.round(totalBytes / 1024)} KB so far)`)
      }
    }
    await page.close()
  } finally {
    await Promise.race([browser.close().catch(() => undefined), new Promise((r) => setTimeout(r, 8000))])
  }

  if (!args.dryRun && uploads.length) {
    console.log(`[gear:icons] Uploading ${uploads.length} WebP icons to ${DEFAULT_BUCKET}...`)
    await runPool(uploads, UPLOAD_CONCURRENCY, async ({ key, body }) => {
      await uploadObject({
        key,
        body,
        contentType: 'image/webp',
        cacheControl: IMMUTABLE_ASSET_CACHE_CONTROL,
      })
    })
  }

  const count = args.dryRun ? missing.length : uploads.length
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  const avgKB = count ? (totalBytes / count / 1024).toFixed(1) : '0'
  console.log(`[gear:icons] Done: ${count} icons, avg ${avgKB} KB, total ${(totalBytes / 1024).toFixed(0)} KB in ${elapsed}s${args.dryRun ? ` -> ${outDir}` : ''}`)
}

main().catch((err) => {
  console.error('[gear:icons] Failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
