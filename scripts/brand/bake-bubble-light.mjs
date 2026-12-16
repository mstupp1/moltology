/**
 * Run with node scripts/brand/bake-bubble-light.mjs. Bake the surface reflections
 * once so a rising bubble needs only one transparent sprite, even in a light shaft.
 */
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const size = 384
const bell = (x, width) => Math.exp(-((x / width) ** 2))
const smoothstep = (t) => {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function glass(light, { bead = false, centered = false } = {}) {
  const pixels = Buffer.alloc(size * size * 4)
  const angOff = centered ? 0.08 : 0.44
  const fx = centered ? -0.1 : -0.46
  const fy = centered ? -0.62 : -0.42
  const bx = centered ? 0.04 : 0.24

  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5 - size / 2) / (size * 0.45)
    const y = (Math.floor(i / size) + 0.5 - size / 2) / (size * 0.45)
    const r = Math.hypot(x, y)
    if (r >= 1) continue

    const edge = smoothstep((1 - r) / (bead ? 0.14 : 0.085))
    const angle = Math.atan2(x, -y)

    // Thin vertical-biased Fresnel rim strongest at sunlit top and caustic bottom.
    const rimBand = bell(r - 0.925, bead ? 0.11 : 0.036)
    const verticalBias = 0.26 + 0.64 * Math.max(0, -y) ** 1.2 + 0.38 * Math.max(0, y) ** 1.25
    const rim = rimBand * verticalBias

    const skylight = bell(angle + angOff * 0.6, 0.92) * bell(r - 0.85, 0.17)
    const glint = bell(angle + angOff, 0.36) * bell(r - 0.78, bead ? 0.17 : 0.064)
    const fleck = bell(x - fx, bead ? 0.085 : 0.056) * bell(y - fy, bead ? 0.085 : 0.056)
    const bounce = bell(x - bx, 0.5) * bell(r - 0.8, 0.12) * Math.max(0, y) ** 1.15
    const body = 0.065 * r ** 4

    const white = light * edge * (rim * 0.48 + skylight * 0.48 + glint * 1.35 + fleck * 1.55)
    const teal = light * edge * (rim * 0.54 + bounce * 1.1 + skylight * 0.28 + body)
    const total = white + teal
    if (total <= 0.002) continue

    pixels[4 * i] = Math.min(255, (white * 232 + teal * 28) / total)
    pixels[4 * i + 1] = Math.min(255, (white * 253 + teal * 204) / total)
    pixels[4 * i + 2] = Math.min(255, (white * 255 + teal * 224) / total)
    pixels[4 * i + 3] = 255 * Math.min(bead ? 0.94 : 0.88, total * 0.78)
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
}

for (const [name, width, light, opts] of [
  ['glass', 144, 0.88, { centered: false }],
  ['glass-lit', 144, 1.18, { centered: true }],
  ['glass-shade', 144, 0.56, { centered: false }],
  ['glass-soft', 96, 0.68, { centered: false }],
  ['bead', 32, 1.02, { bead: true, centered: true }],
]) {
  const sprite = glass(light, opts).resize(width)
  if (name === 'glass-soft') sprite.blur(2.4)
  const path = fileURLToPath(new URL(`../../public/images/bubbles/${name}.webp`, import.meta.url))
  const result = await sprite.webp({ quality: 88, effort: 6 }).toFile(path)
  console.log(`${name}  ${(result.size / 1024).toFixed(1)} KB`)
}
