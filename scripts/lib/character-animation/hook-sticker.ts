import path from 'node:path'
import sharp from 'sharp'
import type { Lesson } from './lesson'

// The opening shot leaves this area clear of faces, controls and the centered square crop.
const BOX = { left: 120, top: 460, width: 780, height: 440 }
const MIN_WIDTH = 720
const MIN_LETTER_HEIGHT = 90 // 10 px in a 120 px profile tile

/** Fit the ink rather than the export canvas. Ignore faint shadow pixels when measuring the silhouette. */
export async function renderHookSticker(sticker: NonNullable<Lesson['hookSticker']>, lessonDir: string, outPath: string) {
  const file = path.resolve(lessonDir, sticker.path)
  const image = sharp(file)
  const { format, hasAlpha, width, height } = await image.metadata()
  if (format !== 'png' || !hasAlpha) throw new Error('hookSticker must be a transparent PNG')
  const alpha = await image.extractChannel('alpha').raw().toBuffer()
  let left = width, right = -1, top = height, bottom = -1
  let ink = 0
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < 64) continue
    const x = i % width, y = Math.floor(i / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
    ink++
  }
  const w = right - left + 1, h = bottom - top + 1
  if (!ink || ink > w * h * 0.99) throw new Error('hookSticker needs a visible die-cut silhouette on transparency')
  const scale = Math.min(BOX.width / w, BOX.height / h)
  const drawWidth = Math.round(w * scale), drawHeight = Math.round(h * scale)
  if (scale > 1 || drawWidth < MIN_WIDTH) {
    throw new Error(`hookSticker artwork is ${w}×${h}. Use a high-resolution, wide sticker (~2:1) that fills at least ${MIN_WIDTH}px without upscaling.`)
  }
  const letterHeight = Math.floor(sticker.minLetterHeightPx * drawHeight / h)
  if (letterHeight < MIN_LETTER_HEIGHT || sticker.minLetterHeightPx * sticker.lines.length > h) {
    throw new Error(`Check hookSticker.minLetterHeightPx. Smallest letter body would be ${letterHeight}px. Require at least ${MIN_LETTER_HEIGHT}px per line within ${drawHeight}px. Shorten the copy or enlarge the lettering.`)
  }
  const x = BOX.left + Math.floor((BOX.width - drawWidth) / 2)
  const y = BOX.top + Math.floor((BOX.height - drawHeight) / 2)
  await sharp(file).extract({ left, top, width: w, height: h })
    .resize(drawWidth, drawHeight)
    .extend({ left: x, top: y, right: 1080 - x - drawWidth, bottom: 1920 - y - drawHeight, background: '#00000000' })
    .png().toFile(outPath)
  return outPath
}

/** Use the encoded opening frame so the proof includes the real cast, lighting and platform crop. */
export async function writeHookProofs(checks: string) {
  const frame = sharp(path.join(checks, 'frame-zero.jpg'))
  for (const height of [160, 150, 120]) {
    await frame.clone().resize(120, height, { fit: 'cover', position: 'center' })
      .png().toFile(path.join(checks, `hook-120x${height}.png`))
  }
}
