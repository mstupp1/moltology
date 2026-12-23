/**
 * Builds the molt prototype into one HTML file that opens without a server or an account, and
 * photographs it. Everything lands in tmp/verification/molt.
 *
 *   npx tsx scripts/avatar3d/molt-preview.ts                key frames, desktop and mobile
 *   npx tsx scripts/avatar3d/molt-preview.ts --video        every frame of all five endings, for a video
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { MOLT_BEATS } from '../../src/lib/avatar3d/molt'
import { HUSK_ENDINGS, type HuskEnding } from '../../src/lib/avatar3d/molt-endings'
import { textureScript } from '../lib/character-animation/render'

const out = path.resolve('tmp/verification/molt')
const video = process.argv.includes('--video')

function browserPath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const root = path.join(os.homedir(), 'AppData/Local/ms-playwright')
  if (!fs.existsSync(root)) return undefined
  return fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    .flatMap((d) => ['chrome-win64', 'chrome-win'].map((w) => path.join(root, d, w, 'chrome.exe'))).find((p) => fs.existsSync(p))
}

async function page(): Promise<string> {
  const [textures, bundle] = await Promise.all([
    textureScript(),
    build({
      entryPoints: [path.resolve('scripts/avatar3d/molt-preview-entry.ts')],
      bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, minify: true,
      alias: { '@': path.resolve('src') },
      define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
      logLevel: 'error',
    }),
  ])
  const safe = (js: string) => js.replaceAll('</script', '<\\/script')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Molt prototype</title>
<style>body{margin:0;height:100dvh;display:flex;flex-direction:column;background:radial-gradient(circle at 50% 38%,#123640,#0a1a20 62%);color:#e6f1f4;font:14px Inter,system-ui,sans-serif}
canvas{flex:1;min-height:0;width:100%}.bar{display:flex;flex-wrap:wrap;gap:8px;padding:12px;align-items:center;justify-content:center}
button,select{min-height:44px;padding:0 14px;border:0;border-radius:8px;background:#1b333d;color:inherit;font:inherit}#molt{background:#2dd4e6;color:#06222a}label{display:flex;gap:6px;align-items:center}</style>
<canvas></canvas><div class="bar"><button id="molt">Molt</button><button id="clear">Put the shell away</button>
<select id="race" aria-label="Species"><option value="crab">Crab</option><option value="lobster">Lobster</option></select>
<select id="colour" aria-label="Shell colour"><option value="coral">Coral</option><option value="cobalt">Cobalt</option><option value="obsidian">Obsidian</option><option value="gold">Molten Gold</option></select>
<select id="ending" aria-label="What the shell does"><option value="">Shell: random</option><option value="claw">Shell: claw drops</option><option value="timber">Shell: falls over</option><option value="sit">Shell: sits down</option><option value="turn">Shell: turns its back</option><option value="wilt">Shell: wilts</option></select>
<label><input type="checkbox" id="gear">Starter gear</label></div>
<script>${safe(textures)}</script><script>${safe(bundle.outputFiles[0].text)}</script></html>`
}

fs.mkdirSync(out, { recursive: true })
const file = path.join(out, 'molt.html')
fs.writeFileSync(file, await page())
const browser = await chromium.launch({ executablePath: browserPath(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })

async function shoot(name: string, width: number, height: number, race: string, colour: string, gear: boolean, times: number[], ending: HuskEnding = 'claw') {
  const tab = await browser.newPage({ viewport: { width, height } })
  tab.on('pageerror', (e) => { console.error(name, e.message); process.exitCode = 1 })
  tab.on('console', (m) => { if (m.type() === 'error') { console.error(name, m.text().slice(0, 600)); process.exitCode = 1 } })
  await tab.goto(`${pathToFileURL(file)}#manual`)
  if (video) await tab.addStyleTag({ content: '.bar{display:none!important}' })
  await tab.evaluate(([r, c, g, e]) => {
    const { stage, show } = window.__molt
    show(r as 'crab', c as string, g as boolean)
    for (let i = 0; i < 30; i++) stage.step(1 / 30, i === 29)
    stage.molt(e as HuskEnding)
  }, [race, colour, gear, ending] as const)
  if (video) {
    const track = await tab.evaluate((e) => window.__molt.track(e), ending)
    fs.writeFileSync(path.join(out, `track-${ending}.pcm`), Buffer.from(Int16Array.from(track).buffer))
    console.log(`sound peaks at ${(track.reduce((m, x) => Math.max(m, Math.abs(x)), 0) / 32767).toFixed(2)} of full scale`)
  }
  let at = 0
  for (const [i, t] of times.entries()) {
    const steps = Math.round((t - at) * 30)
    await tab.evaluate((n) => { for (let k = 0; k < n; k++) window.__molt.stage.step(1 / 30, k === n - 1) }, steps)
    at += steps / 30
    await tab.screenshot({ path: path.join(out, video ? `frames/${ending}/${String(i).padStart(5, '0')}.jpg` : `${name}-${t.toFixed(1)}.jpg`), type: 'jpeg', quality: 88 })
  }
  await tab.close()
}

/** What the performance leaves behind: put away, interrupted by a new look, and with motion reduced. */
async function aftermath() {
  const tab = await browser.newPage({ viewport: { width: 800, height: 600 } })
  tab.on('pageerror', (e) => { console.error('aftermath', e.message); process.exitCode = 1 })
  const snap = (name: string) => tab.screenshot({ path: path.join(out, `after-${name}.jpg`), type: 'jpeg', quality: 88 })
  const step = (n: number) => tab.evaluate((k) => { for (let i = 0; i < k; i++) window.__molt.stage.step(1 / 30, i === k - 1) }, n)
  await tab.goto(`${pathToFileURL(file)}#manual`)
  await tab.evaluate(() => window.__molt.stage.molt())
  await step(400)
  await tab.evaluate(() => window.__molt.stage.clearMolt())
  await step(15)
  await snap('walking')
  await step(75)
  await snap('home')
  await tab.evaluate(() => window.__molt.stage.molt())
  await step(120)
  await tab.evaluate(() => window.__molt.show('lobster', 'gold', false))
  await step(60)
  await snap('interrupted')
  await tab.emulateMedia({ reducedMotion: 'reduce' })
  await tab.reload()
  await tab.evaluate(() => window.__molt.stage.molt())
  await step(2)
  await snap('reduced')
  await tab.close()
}

const started = Date.now()
if (video) {
  // Each ending on its own page, two at a time.
  const film = async (endings: readonly HuskEnding[]) => {
    for (const ending of endings) {
      const dir = path.join(out, 'frames', ending)
      fs.rmSync(dir, { recursive: true, force: true })
      fs.mkdirSync(dir, { recursive: true })
      await shoot(`video-${ending}`, 960, 720, 'crab', 'coral', false, Array.from({ length: Math.floor(MOLT_BEATS.end * 30) }, (_, i) => (i + 1) / 30), ending)
    }
  }
  await Promise.all([film(HUSK_ENDINGS.slice(0, 2)), film(HUSK_ENDINGS.slice(2, 4)), film(HUSK_ENDINGS.slice(4))])
} else {
  const start = [1, 1.8, 2.4, 2.8, 3.1, 3.5, 3.7, 3.9, 4.3]
  const shake = [4.8, 5, 5.2, 5.4, 5.6, 5.8, 6, 6.3]
  const after = [3.9, 4.3, 4.5, 4.7, 4.9, 5.2, 5.6, 6.1, 9.6]
  const each = (race: 'crab' | 'lobster', colour: string) => HUSK_ENDINGS.map((ending) => () => shoot(`${race}-${ending}`, 800, 600, race, colour, false, after, ending))
  const jobs = [
    () => shoot('crab', 800, 600, 'crab', 'coral', false, [...start, ...shake]),
    () => shoot('lobster', 800, 600, 'lobster', 'cobalt', true, [...start, ...shake]),
    aftermath,
    () => shoot('mobile', 390, 760, 'crab', 'coral', false, [1.8, 3.1, 3.8, 5.4, 7.2, 9.6], 'sit'),
    ...each('crab', 'coral'),
    ...each('lobster', 'cobalt'),
  ]
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job() }))
}
await browser.close()
console.log(`${file} (${((Date.now() - started) / 1000).toFixed(1)}s of capture)`)
