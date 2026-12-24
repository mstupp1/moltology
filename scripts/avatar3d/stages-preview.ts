/**
 * Mockup of how characters could grow through the four stages (src/lib/avatar3d/growth.ts): one
 * HTML file that opens without a server, and pictures of it, in tmp/verification/stages.
 *
 *   npx tsx scripts/avatar3d/stages-preview.ts
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { SHELL_FINISHES, SHELL_PALETTES } from '../../src/lib/avatar/traits'
import { textureScript } from '../lib/character-animation/render'

const out = path.resolve('tmp/verification/stages')
fs.mkdirSync(out, { recursive: true })
const root = path.join(os.homedir(), 'AppData/Local/ms-playwright')
const chrome = process.env.CHROME_PATH ?? (fs.existsSync(root) ? fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
  .flatMap((d) => ['chrome-win64', 'chrome-win'].map((w) => path.join(root, d, w, 'chrome.exe'))).find((p) => fs.existsSync(p)) : undefined)

const [textures, bundle] = await Promise.all([
  textureScript(),
  build({
    entryPoints: [path.resolve('scripts/avatar3d/stages-preview-entry.ts')],
    bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, minify: true,
    alias: { '@': path.resolve('src') }, define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' }, logLevel: 'error',
  }),
])
const safe = (js: string) => js.replaceAll('</script', '<\\/script')
const options = (list: readonly (readonly [string, string])[]) => list.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')
const file = path.join(out, 'stages.html')
fs.writeFileSync(file, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stage looks mockup</title>
<style>body{margin:0;height:100dvh;display:flex;flex-direction:column;background:radial-gradient(circle at 50% 38%,#123640,#0a1a20 62%);color:#e6f1f4;font:16px Inter,system-ui,sans-serif}
canvas{flex:1;min-height:0;width:100%}#names{display:flex;padding:8px 0;text-align:center}#names span{flex:1}.bar{display:flex;flex-wrap:wrap;gap:12px;padding:12px;align-items:center;justify-content:center}
select,button{min-height:44px;padding:0 12px;border:0;border-radius:8px;background:#1b333d;color:inherit;font:inherit}#molt{background:#2dd4e6;color:#06222a}#molt:disabled{opacity:.6}label{display:flex;gap:8px;align-items:center}</style>
<canvas></canvas><div id="names"></div><div class="bar">
<button id="molt">Molt to next stage</button><button id="all" hidden>Show all stages</button>
<label>Old shell <select id="ending"><option value="">surprise me</option><option value="claw">claw drops</option><option value="timber">falls over</option><option value="sit">sits down</option><option value="turn">turns its back</option><option value="wilt">wilts</option></select></label>
<label>Species <select id="race"><option value="crab">Crab</option><option value="lobster">Lobster</option></select></label>
<label>Colour <select id="colour">${options(SHELL_PALETTES.map((p) => [p.id, p.label] as const))}</select></label>
<label>Finish <select id="finish">${options(SHELL_FINISHES.map((f) => [f, f] as const)).replace('value="satin"', 'value="satin" selected')}</select></label>
<label>Pose <select id="pose"><option value="rest">rest</option><option value="flex">flex</option><option value="cheer">cheer</option></select></label>
<label>Turn <input id="turn" type="range" min="-180" max="180" value="0"></label></div>
<script>${safe(textures)}</script><script>${safe(bundle.outputFiles[0].text)}</script></html>`)

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
type Shot = [name: string, race: string, colour: string, finish: string, pose: string, turn: number, stages: number[], width: number, height: number]
const all = [0, 1, 2, 3, 4]
const shots: Shot[] = [
  ['crab', 'crab', 'coral', 'satin', 'rest', 0, all, 2400, 620],
  ['crab-back', 'crab', 'coral', 'satin', 'rest', 215, all, 2400, 620],
  ['lobster', 'lobster', 'cobalt', 'satin', 'rest', 0, all, 2400, 680],
  ['lobster-back', 'lobster', 'cobalt', 'satin', 'rest', 215, all, 2400, 680],
  ['crab-other', 'crab', 'jade', 'satin', 'flex', 20, all, 2400, 620],
  ['lobster-other', 'lobster', 'obsidian', 'chrome', 'flex', -20, all, 2400, 680],
  ...[1, 2, 3, 4].flatMap((n): Shot[] => [[`close-crab-${n}`, 'crab', 'coral', 'satin', 'rest', 18, [n], 800, 800], [`close-lobster-${n}`, 'lobster', 'cobalt', 'satin', 'rest', 18, [n], 800, 900]]),
]
const only = process.argv[2]
const queue = shots.filter(([name]) => !only || name.includes(only))
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let shot = queue.shift(); shot; shot = queue.shift()) {
    const [name, race, colour, finish, pose, turn, stages, width, height] = shot
    const tab = await browser.newPage({ viewport: { width, height } })
    tab.on('pageerror', (e) => { console.error(name, e.message); process.exitCode = 1 })
    tab.on('console', (m) => { if (m.type() === 'error') { console.error(name, m.text().slice(0, 900)); process.exitCode = 1 } })
    await tab.goto(`${pathToFileURL(file)}#manual`)
    await tab.addStyleTag({ content: `.bar{display:none!important}${stages.length === 1 ? '#names{display:none!important}' : '#names{font-size:26px;padding:6px 0 18px}'}` })
    // Hiding the controls resizes the canvas, which wipes it: let that happen before drawing.
    await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await tab.evaluate(([who, yaw, zoom]) => {
      window.__stages.show(who as never, zoom as number | undefined)
      window.__stages.turn((yaw as number) * Math.PI / 180)
      for (let i = 0; i < 55; i++) window.__stages.stage.step(1 / 30, i === 54)
    }, [{ race, colour, finish, pose, stages }, turn, stages.length === 1 ? 0.86 : undefined] as const)
    await tab.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 92 })
    await tab.close()
  }
}))
await browser.close()
console.log(file)
