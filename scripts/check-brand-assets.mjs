#!/usr/bin/env node
/** Check reproducibility, legacy backups, offline references and icon formats. */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import tailwind from '../tailwind.config.js'
import { ICON_LAYOUT, PART_NAMES, brandRevision, makePalettes, parsePart } from './build-brand-assets.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const KIT = path.join(ROOT, 'content/brand/synaptic-path')
const read = (file) => fs.readFile(path.join(ROOT, file), 'utf8')
const colors = tailwind.theme.extend.colors
const palettes = makePalettes(colors)
const generated = JSON.parse(await read('src/components/ui/brand-geometry.json'))
const parts = {}
for (const name of PART_NAMES) parts[name] = parsePart(await fs.readFile(path.join(KIT, 'parts', `${name}.svg`), 'utf8'))
assert.deepEqual({ icon: parts.icon }, generated.parts, 'SVG parts changed: run npm run brand:build')
assert.deepEqual(JSON.parse(await fs.readFile(path.join(KIT, 'palettes.json'), 'utf8')), palettes, 'HUD colors changed: run npm run brand:build')
const version = brandRevision(parts, palettes, colors)
assert.equal(generated.version, version)
const metadata = JSON.parse(await read('src/components/ui/brand-assets.json'))
assert.equal(metadata.version, version)
assert.deepEqual(metadata.layout, ICON_LAYOUT)

const backups = JSON.parse(await fs.readFile(path.join(KIT, 'legacy/manifest.json'), 'utf8'))
for (const file of backups.files) {
  const bytes = await fs.readFile(path.join(KIT, 'legacy', file.backup))
  assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, `Legacy backup changed: ${file.backup}`)
}

for (const layout of ['horizontal', 'stacked']) for (const subtitle of ['foundation', 'benthic', 'none']) for (const [palette, colors] of Object.entries(palettes)) {
  const name = `${layout}-${subtitle}-${palette}.svg`
  const svg = await fs.readFile(path.join(KIT, 'lockups', name), 'utf8')
  assert(!/<(?:image|script|text|foreignObject)\b|\bhref=/i.test(svg), `Non-vector dependency: ${name}`)
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
  assert.equal(ids.length, new Set(ids).size, `Duplicate IDs: ${name}`)
  for (const role of subtitle === 'none' ? ['icon', 'primary'] : ['icon', 'primary', 'secondary']) {
    assert(svg.includes(`id="brand-${role}"`))
    assert(svg.includes(`fill="${colors[role]}"`), `Unexpected palette: ${name}`)
  }
  const image = await loadImage(Buffer.from(svg))
  assert(image.width > 0 && image.height > 0)
}

async function pixels(file, expectedSize) {
  const image = await loadImage(await fs.readFile(path.join(ROOT, file)))
  assert.equal(image.width, expectedSize, file)
  assert.equal(image.height, expectedSize, file)
  const canvas = createCanvas(expectedSize, expectedSize)
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas.getContext('2d').getImageData(0, 0, expectedSize, expectedSize).data
}

const icon = await pixels('public/images/order_emblem.png', 512)
assert.equal(icon[3], 0, 'Emblem canvas must remain transparent')
assert(icon.some((value, i) => i % 4 === 3 && value > 0), 'Emblem is empty')
const paintedRows = new Set()
for (let i = 0; i < icon.length; i += 4) if (icon[i+3] > 128) paintedRows.add(Math.floor(i/4/512))
const uiHeight = Math.max(...paintedRows) - Math.min(...paintedRows) + 1
assert(uiHeight >= 512*0.95 && uiHeight <= 512*0.97, 'UI emblem framing is too loose or clips the artwork')
await pixels('public/images/order_emblem.webp', 512)
// Tiles use Surface 3. iOS and maskable icons use full squares.
const hex = (value) => value.match(/\w{2}/g).map((pair) => parseInt(pair, 16))
const tileRgb = hex(colors.surface[3])
const redRgb = hex(colors.crimson.aggro)
function checkEmblemFit(file, size, { minHeight, maxHeight, maxRadius }, isEmblemPixel) {
  let minY = size, maxY = -1
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y*size+x)*4
    if (!isEmblemPixel(i)) continue
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
    if (maxRadius) assert(Math.hypot(x+0.5-size/2, y+0.5-size/2) < size*maxRadius, `${file}: emblem exceeds the allowed radius`)
  }
  const height = (maxY-minY+1)/size
  assert(height >= minHeight && height <= maxHeight, `${file}: emblem fills ${(height*100).toFixed(0)}% of the canvas height`)
}

function checkTile(file, data, size, fit) {
  const at = (x, y) => data.subarray((y*size+x)*4, (y*size+x)*4+4)
  const near = (px, rgb, tolerance = 6) => px[3] === 255 && rgb.every((value, i) => Math.abs(px[i]-value) <= tolerance)
  if (fit.rounded) assert(at(0, 0)[3] < 64 && at(size-1, size-1)[3] < 64, `${file}: tile corners must be rounded and transparent`)
  else for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255, `${file}: tile must be opaque`)
  const edge = fit.circular ? 1 : 0 // Sample inside the circle's antialiased boundary.
  const farEdge = size - 1 - edge
  const mid = size >> 1
  for (const [x, y] of [[edge, mid], [mid, edge], [farEdge, mid], [mid, farEdge]]) {
    assert(near(at(x, y), tileRgb), `${file}: expected Surface 3 near the canvas edge`)
  }
  checkEmblemFit(file, size, fit, (i) => data[i+3] >= 128 && data[i]-data[i+1] >= (redRgb[0]-redRgb[1])/2)
}
const tileFit = { rounded: true, minHeight: 0.76, maxHeight: 0.84 }
const faviconFit = { rounded: true, circular: true, minHeight: 0.72, maxHeight: 0.8 }
const launcherFit = { minHeight: 0.7, maxHeight: 0.73, maxRadius: 0.37 }
checkTile('favicon.png', await pixels('public/favicon.png', 64), 64, faviconFit)
assert.match(await read('public/favicon.svg'), new RegExp(`<rect [^>]*rx="256" fill="${colors.surface[3]}"/>`), 'favicon.svg must draw a Surface 3 circle')
for (const [file, size, fit] of [
  ['icon-192.png', 192, tileFit],
  ['icon-512.png', 512, tileFit],
  ['apple-touch-icon.png', 180, { minHeight: 0.8, maxHeight: 0.86 }],
  ['icon-maskable-512.png', 512, launcherFit],
]) checkTile(file, await pixels(`public/images/pwa/${file}`, size), size, fit)
const monochromeFile = 'public/images/pwa/icon-monochrome-512.png'
const monochrome = await pixels(monochromeFile, 512)
checkEmblemFit(monochromeFile, 512, launcherFit, (i) => monochrome[i+3] > 0)
for (let i = 0; i < monochrome.length; i += 4) {
  if (monochrome[i+3] >= 128) assert(monochrome[i] > 250 && monochrome[i+1] > 250 && monochrome[i+2] > 250, 'Monochrome icon must use a single color')
}
const badge = await pixels('public/images/pwa/badge-96.png', 96)
assert.equal(badge[3], 0, 'Notification badge must have a transparent canvas')
for (let i = 0; i < badge.length; i += 4) if (badge[i+3] > 128) assert(badge[i] > 250 && badge[i+1] > 250 && badge[i+2] > 250)

const ico = await fs.readFile(path.join(ROOT, 'public/favicon.ico'))
assert.equal(ico.readUInt16LE(2), 1)
assert.equal(ico.readUInt16LE(4), 3)
for (const [i, size] of [16, 32, 48].entries()) {
  const position = 6+i*16
  assert.equal(ico[position], size)
  const bytes = ico.readUInt32LE(position+8), offset = ico.readUInt32LE(position+12)
  const image = await loadImage(ico.subarray(offset, offset+bytes))
  assert.equal(image.width, size)
  const canvas = createCanvas(size, size)
  canvas.getContext('2d').drawImage(image, 0, 0)
  checkTile(`favicon.ico ${size}px`, canvas.getContext('2d').getImageData(0, 0, size, size).data, size, { ...faviconFit, minHeight: 11/16, maxHeight: 0.82 })
}
const manifest = JSON.parse(await read('public/manifest.webmanifest'))
assert.deepEqual(manifest.icons.map(({ sizes, type, purpose }) => [sizes, type, purpose]), [
  ['192x192', 'image/png', 'any'],
  ['512x512', 'image/png', 'any'],
  ['512x512', 'image/png', 'maskable'],
  ['512x512', 'image/png', 'monochrome'],
])
assert.equal(manifest.icons.find(({ purpose }) => purpose === 'monochrome').src, `/images/pwa/icon-monochrome-512.png?v=${version}`)
for (const icon of manifest.icons) {
  assert(icon.src.endsWith(`?v=${version}`), 'Manifest icon version is stale')
  await fs.access(path.join(ROOT, 'public', icon.src.split('?')[0]))
}
const sw = await read('public/sw.js')
assert(new RegExp(`moltology-hub-v\\d+-brand-${version}`).test(sw), 'Service worker brand revision is stale')
const precache = sw.match(/const PRECACHE_URLS = \[([\s\S]+?)\]/)?.[1]
assert(precache)
for (const [, url] of precache.matchAll(/'([^']+)'/g)) await fs.access(path.join(ROOT, 'public', url))
console.log('Brand kit verified: 54 SVG lockups, token colors, 8 original backups, transparent emblem/badge, Surface 3 favicon and app tiles, ICO, and offline references.')
