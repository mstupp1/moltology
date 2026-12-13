/**
 * Run with node scripts/brand/bake-bubble-light.mjs. Bake the surface reflections
 * once so a rising bubble needs only one transparent sprite, even in a light shaft.
 */
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const size = 384
const bell = (x, width) => Math.exp(-((x / width) ** 2))

function glass(light, bead) {
  const pixels = Buffer.alloc(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5 - size / 2) / (size * 0.45)
    const y = (Math.floor(i / size) + 0.5 - size / 2) / (size * 0.45)
    const r = Math.hypot(x, y)
    if (r > 1) continue

    // A dark refracted edge just inside the silver rim keeps the silhouette
    // legible against the sky. Broaden the reflections for sub-16px bubbles.
    const angle = Math.atan2(x, -y)
    const rim = bell(r - 0.948, bead ? 0.104 : 0.037)
    const shade = bell(r - 0.81, 0.13)
    const skylight = bell(angle + 0.38, 0.95) * bell(r - 0.87, 0.18)
    const glint = bell(angle + 0.58, 0.42) * bell(r - 0.79, bead ? 0.18 : 0.068)
    const fleck = bell(x + 0.6, 0.055) * bell(y + 0.31, 0.061)
    const bounce = bell(x - 0.22, 0.52) * bell(r - 0.83, 0.092) * Math.max(0, y)
    const white = light * (rim * (0.48 - y * 0.24) + skylight * 0.55 + glint * 1.6 + fleck * 1.8)
    const blue = light * (bounce * 1.4 + rim * 0.37 + 0.11 * r ** 3)
    const dark = 0.025 + shade * 0.34
    const alpha = white + blue + dark
    pixels[4 * i] = (white * 255 + blue * 57 + dark * 3) / alpha
    pixels[4 * i + 1] = (white * 255 + blue * 216 + dark * 29) / alpha
    pixels[4 * i + 2] = (white * 255 + blue * 255 + dark * 56) / alpha
    pixels[4 * i + 3] = 255 * Math.min(1, alpha)
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
}

for (const [name, width, light] of [
  ['glass', 144, 0.92],
  ['glass-lit', 144, 1.45],
  ['glass-shade', 144, 0.57],
  ['glass-soft', 96, 0.73],
  ['bead', 32, 1.1],
]) {
  const sprite = glass(light, name === 'bead').resize(width)
  if (name === 'glass-soft') sprite.blur(2.2)
  const path = fileURLToPath(new URL(`../../public/images/bubbles/${name}.webp`, import.meta.url))
  const result = await sprite.webp({ quality: 88, effort: 6 }).toFile(path)
  console.log(`${name}  ${(result.size / 1024).toFixed(1)} KB`)
}
