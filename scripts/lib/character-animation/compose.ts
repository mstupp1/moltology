/**
 * Turns rendered character frames into the finished short: backdrop under the character, the
 * spoken-hook headline over the opening, one clip per scene, then the shared reel compositor
 * for subtitles, music, watermark and outro (the same finish as every other reel).
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas'
import type { WordBoundaryEvent } from '../tts-engine'
import { ANIMATION_YUV, SCENE_ENCODE } from './encode'
import type { ForumCard, ForumCardEntry } from './lesson'

const execFileAsync = promisify(execFile)
export let OUT_W = 1080
export let OUT_H = 1920

/** Switch every clip, backdrop and card to another frame size (16:9 clips for long-form). */
export function setFrameSize(width: number, height: number) {
  OUT_W = width
  OUT_H = height
}
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

async function ffmpeg(args: string[]): Promise<void> {
  try {
    await execFileAsync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 1024 * 1024 * 64 })
  } catch (err: any) {
    throw new Error(`ffmpeg failed: ${err.stderr || err.message}`)
  }
}

/**
 * The default set when a lesson has no painted backdrop: deep water, a soft pool of light where
 * the character stands and a darker edge, in the site's colours. Painted ImageGen backdrops
 * replace it for real episodes.
 */
const BACKDROP_TONES: Record<string, { sky: [string, string, string]; shaft: string; pool: string }> = {
  'open-water': { sky: ['#0b3a4f', '#08263a', '#040d18'], shaft: '160,235,255', pool: '90,170,190' },
  'codex-study': { sky: ['#3b2618', '#22150d', '#0c0705'], shaft: '255,205,140', pool: '210,150,90' },
  'reef-office': { sky: ['#0f4c55', '#0a3038', '#041419'], shaft: '170,245,240', pool: '110,200,190' },
  'podcast-studio': { sky: ['#2a1d16', '#1a120d', '#0a0706'], shaft: '255,190,120', pool: '220,150,90' },
  'reef-breakroom': { sky: ['#17363e', '#0e2329', '#061115'], shaft: '185,235,230', pool: '130,190,185' },
  'surface-window': { sky: ['#12465c', '#0b2c3d', '#04121c'], shaft: '215,245,255', pool: '130,205,220' },
  'abyssal-court': { sky: ['#2e221a', '#1b1410', '#090705'], shaft: '255,205,145', pool: '205,155,100' },
  'moltmatch-stage': { sky: ['#161530', '#0c1026', '#050712'], shaft: '255,175,130', pool: '240,145,115' },
}

/** Acoustic foam panels and a glowing sign shape on the back wall, for the podcast studio. */
function studioWall(ctx: SKRSContext2D) {
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      const x = 120 + col * 300
      const y = 300 + row * 190
      ctx.fillStyle = (col + row) % 2 ? 'rgba(60,40,32,0.9)' : 'rgba(48,32,26,0.9)'
      ctx.fillRect(x, y, 240, 160)
      ctx.fillStyle = 'rgba(0,0,0,0.18)'
      for (let k = 1; k < 6; k++) ctx.fillRect(x + k * 40, y, 3, 160)
    }
  }
  // A lit pill sign high on the wall, blank: painted art supplies the real one.
  const glow = ctx.createRadialGradient(540, 200, 10, 540, 200, 220)
  glow.addColorStop(0, 'rgba(245,185,58,0.35)')
  glow.addColorStop(1, 'rgba(245,185,58,0)')
  ctx.fillStyle = glow
  ctx.fillRect(300, 60, 480, 300)
  ctx.fillStyle = 'rgba(245,185,58,0.85)'
  ctx.beginPath()
  ctx.roundRect(430, 175, 220, 50, 25)
  ctx.fill()
}

/** Shelves of books along the back wall, for the Codex study. */
function shelves(ctx: SKRSContext2D) {
  const spines = ['#7a2e2a', '#2f4f6e', '#6b5a2a', '#3d5c3a', '#5a3a62', '#8a6a3a']
  for (const [x0, w] of [[40, 360], [680, 360]] as const) {
    for (let row = 0; row < 4; row++) {
      const y = 330 + row * 190
      ctx.fillStyle = 'rgba(30,18,10,0.9)'
      ctx.fillRect(x0, y + 150, w, 16)
      let x = x0 + 10
      let k = row * 3 + x0
      while (x < x0 + w - 30) {
        const bw = 18 + ((k * 37) % 22)
        const bh = 100 + ((k * 53) % 45)
        ctx.fillStyle = spines[k % spines.length]
        ctx.globalAlpha = 0.55
        ctx.fillRect(x, y + 150 - bh, bw, bh)
        x += bw + 3
        k++
      }
      ctx.globalAlpha = 1
    }
  }
}

/** A tall window of bright water, for the reef office. */
function window_(ctx: SKRSContext2D) {
  const g = ctx.createLinearGradient(0, 260, 0, 1100)
  g.addColorStop(0, 'rgba(120,230,235,0.32)')
  g.addColorStop(1, 'rgba(120,230,235,0.06)')
  ctx.fillStyle = g
  ctx.fillRect(330, 260, 420, 840)
  ctx.fillStyle = 'rgba(6,30,36,0.85)'
  ctx.fillRect(530, 260, 20, 840)
  ctx.fillRect(330, 660, 420, 18)
}

/** Velvet curtains, warm stage marquee arches and bokeh bulbs for the MoltMatch game-show stage. */
function moltmatchWall(ctx: SKRSContext2D) {
  // Left and right stage velvet drapes
  for (const [x0, w] of [[0, 170], [OUT_W - 170, 170]] as const) {
    const drape = ctx.createLinearGradient(x0, 0, x0 + w, 0)
    drape.addColorStop(0, 'rgba(92,16,38,0.55)')
    drape.addColorStop(0.5, 'rgba(130,24,52,0.42)')
    drape.addColorStop(1, 'rgba(60,10,28,0.62)')
    ctx.fillStyle = drape
    ctx.fillRect(x0, 0, w, OUT_H * 0.68)
  }
  // Warm golden marquee arch glow in upper stage
  const arch = ctx.createRadialGradient(OUT_W / 2, OUT_H * 0.32, 40, OUT_W / 2, OUT_H * 0.32, OUT_W * 0.56)
  arch.addColorStop(0, 'rgba(255,180,95,0.18)')
  arch.addColorStop(0.65, 'rgba(255,90,110,0.08)')
  arch.addColorStop(1, 'rgba(10,14,32,0)')
  ctx.fillStyle = arch
  ctx.fillRect(0, 0, OUT_W, OUT_H * 0.72)

  ctx.strokeStyle = 'rgba(245,185,58,0.28)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(OUT_W / 2, OUT_H * 0.44, OUT_W * 0.42, Math.PI, 0)
  ctx.stroke()

  // Soft stage bokeh bulbs along the arch
  for (let i = 0; i <= 12; i++) {
    const ang = Math.PI + (i / 12) * Math.PI
    const bx = OUT_W / 2 + Math.cos(ang) * OUT_W * 0.42
    const by = OUT_H * 0.44 + Math.sin(ang) * OUT_W * 0.42
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,214,120,0.45)' : 'rgba(255,112,132,0.38)'
    ctx.beginPath()
    ctx.arc(bx, by, 7, 0, Math.PI * 2)
    ctx.fill()
  }
}

export async function defaultBackdrop(outPath: string, set?: string): Promise<string> {
  const tone = BACKDROP_TONES[set ?? 'open-water'] ?? BACKDROP_TONES['open-water']
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, OUT_H)
  sky.addColorStop(0, tone.sky[0])
  sky.addColorStop(0.45, tone.sky[1])
  sky.addColorStop(1, tone.sky[2])
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, OUT_W, OUT_H)
  if (set === 'codex-study') shelves(ctx)
  if (set === 'reef-office') window_(ctx)
  if (set === 'podcast-studio') studioWall(ctx)
  if (set === 'moltmatch-stage') moltmatchWall(ctx)
  // Light falling from above, in three soft shafts.
  for (const [x, w, a] of [[300, 260, 0.07], [620, 180, 0.05], [820, 220, 0.04]] as const) {
    const g = ctx.createLinearGradient(0, 0, 0, OUT_H * 0.85)
    g.addColorStop(0, `rgba(${tone.shaft},${a})`)
    g.addColorStop(1, `rgba(${tone.shaft},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(x - w * 0.3, 0)
    ctx.lineTo(x + w * 0.3, 0)
    ctx.lineTo(x + w - 60, OUT_H * 0.85)
    ctx.lineTo(x - w + 60, OUT_H * 0.85)
    ctx.closePath()
    ctx.fill()
  }
  // A pale sandy floor glow where the character stands.
  const pool = ctx.createRadialGradient(OUT_W / 2, OUT_H * 0.8, 40, OUT_W / 2, OUT_H * 0.8, OUT_W * 0.75)
  pool.addColorStop(0, `rgba(${tone.pool},0.32)`)
  pool.addColorStop(1, `rgba(${tone.pool},0)`)
  ctx.fillStyle = pool
  ctx.fillRect(0, 0, OUT_W, OUT_H)
  const edge = ctx.createRadialGradient(OUT_W / 2, OUT_H / 2, OUT_H * 0.3, OUT_W / 2, OUT_H / 2, OUT_H * 0.75)
  edge.addColorStop(0, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(0,0,0,0.55)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, OUT_W, OUT_H)
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}

/** Wraps words into lines no wider than `max` at the current font. */
function wrap(ctx: SKRSContext2D, words: string[], max: number): string[][] {
  const lines: string[][] = [[]]
  for (const word of words) {
    const line = lines[lines.length - 1]
    const trial = [...line, word].join(' ')
    if (line.length && ctx.measureText(trial).width > max) lines.push([word])
    else line.push(word)
  }
  return lines
}

/**
 * The spoken-hook headline as one transparent card per spoken word: the words said so far turn
 * amber. Layout follows the reel rules: 80px or larger, inside x 120-900, y 460-900.
 */
export function renderHeadlineCards(headline: string, outDir: string): string[] {
  const words = headline.trim().split(/\s+/)
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  let size = 104
  let lines: string[][] = []
  for (; size >= 80; size -= 4) {
    ctx.font = `800 ${size}px ${FONT}`
    lines = wrap(ctx, words, 760)
    if (lines.length * size * 1.12 <= 440) break
  }
  const lineHeight = size * 1.12
  const top = 460 + (440 - lines.length * lineHeight) / 2 + lineHeight / 2
  const cards: string[] = []
  fs.mkdirSync(outDir, { recursive: true })
  for (let active = 0; active <= words.length; active++) {
    ctx.clearRect(0, 0, OUT_W, OUT_H)
    ctx.font = `800 ${size}px ${FONT}`
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    let k = 0
    lines.forEach((line, row) => {
      const y = top + row * lineHeight
      const width = ctx.measureText(line.join(' ')).width
      let x = (OUT_W - width) / 2
      for (const word of line) {
        ctx.shadowColor = 'rgba(0,0,0,0.6)'
        ctx.shadowBlur = 14
        ctx.shadowOffsetY = 4
        ctx.lineWidth = 10
        ctx.strokeStyle = 'rgba(8,12,18,0.92)'
        ctx.strokeText(word, x, y)
        ctx.shadowBlur = 0
        ctx.shadowOffsetY = 0
        ctx.fillStyle = k < active ? '#f59e0b' : '#ffffff'
        ctx.fillText(word, x, y)
        x += ctx.measureText(`${word} `).width
        k++
      }
    })
    const file = path.join(outDir, `headline-${active}.png`)
    fs.writeFileSync(file, canvas.toBuffer('image/png'))
    cards.push(file)
  }
  return cards
}

/** A centred line of text near the top of the frame, for the outro. */
export function renderOutroText(lines: string[], outPath: string): string {
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  lines.forEach((text, i) => {
    const size = i === 0 ? 76 : 96
    ctx.font = `800 ${size}px ${FONT}`
    const y = 500 + i * 130
    ctx.lineWidth = 10
    ctx.strokeStyle = 'rgba(8,12,18,0.92)'
    ctx.strokeText(text, OUT_W / 2, y)
    ctx.fillStyle = i === lines.length - 1 ? '#f59e0b' : '#ffffff'
    ctx.fillText(text, OUT_W / 2, y)
  })
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}

/** Draws the shared dark-slate + amber Molt Pod monitor chassis and optional footer label. */
function drawMonitorChassis(ctx: SKRSContext2D, labelText?: string, drawViewport?: () => void) {
  const mx = 44
  const my = 288
  const mw = 992
  const mh = 632

  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.72)'
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 12
  ctx.fillStyle = 'rgba(10,14,22,0.96)'
  ctx.beginPath()
  ctx.roundRect(mx, my, mw, mh, 24)
  ctx.fill()
  ctx.restore()

  ctx.strokeStyle = 'rgba(245,158,11,0.68)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(mx, my, mw, mh, 24)
  ctx.stroke()

  if (drawViewport) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(60, 304, 960, 540)
    ctx.clip()
    drawViewport()
    ctx.restore()
  }

  // Crisp inner screen recess for the 960x540 16:9 viewport at (60, 304).
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(59, 303, 962, 542)

  // Attribution / exhibit label bar in the lower lip (y 852..912).
  if (labelText?.trim()) {
    const label = labelText.trim()
    let fontSize = 26
    for (; fontSize >= 20; fontSize -= 2) {
      ctx.font = `600 ${fontSize}px ${FONT}`
      if (ctx.measureText(label).width <= 888) break
    }
    ctx.fillStyle = '#f59e0b'
    ctx.beginPath()
    ctx.arc(80, 882, 6, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = 'rgba(241,245,249,0.94)'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 98, 883, 898)
  }
}

/**
 * Molt Pod studio monitor chassis (1080x1920 transparent PNG): dark slate frame with amber border
 * at x=44..1036, y=288..920, leaving a 960x540 16:9 viewport at (60, 304) and a crisp attribution
 * footer bar below it.
 */
export function renderMonitorCard(attribution: string, outPath: string, prefixSource = true): string {
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  const trimmed = attribution.trim()
  const label = trimmed ? (prefixSource ? `Source: ${trimmed}` : trimmed) : undefined
  drawMonitorChassis(ctx, label)
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}

/**
 * Renders a 16:9 exhibit image (native image gen graphic, chart, etc.) cover-cropped inside the
 * Molt Pod studio monitor chassis (960x540 at (60, 304)) with an optional caption bar below.
 */
export async function renderMonitorImageCard(imagePath: string, label: string | undefined, outPath: string): Promise<string> {
  const image = await loadImage(fs.readFileSync(imagePath))
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  const vw = 960
  const vh = 540
  const vx = 60
  const vy = 304
  const scale = Math.max(vw / image.width, vh / image.height)
  const dw = image.width * scale
  const dh = image.height * scale
  drawMonitorChassis(ctx, label, () => {
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, vx + (vw - dw) / 2, vy + (vh - dh) / 2, dw, dh)
  })
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}

function truncateInline(ctx: SKRSContext2D, text: string, maxWidth: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean || ctx.measureText(clean).width <= maxWidth) return clean
  let out = clean
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1)
  }
  return `${out.trimEnd()}…`
}

/**
 * Wraps text into lines within `maxWidth` and at most `maxLines`, breaking overly long tokens
 * safely and appending `…` if truncated so text never bleeds outside the viewport.
 */
export function wrapClamped(ctx: SKRSContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  if (maxLines <= 0) return []
  const paragraphs = text
    .trim()
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const allLines: string[] = []
  let truncated = false

  for (const para of paragraphs) {
    const words = para.split(' ').filter(Boolean)
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate
        continue
      }
      if (current) {
        allLines.push(current)
        current = ''
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word
      } else {
        // Hard-break a single long token (URL, handle, unbroken string) across lines.
        let chunk = ''
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            allLines.push(chunk)
            chunk = ch
          } else {
            chunk += ch
          }
        }
        current = chunk
      }
    }
    if (current) allLines.push(current)
  }

  if (allLines.length === 0) return []
  if (allLines.length <= maxLines) return allLines

  truncated = true
  const clipped = allLines.slice(0, maxLines)
  if (truncated) {
    let last = clipped[maxLines - 1].trimEnd()
    while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd()
    }
    clipped[maxLines - 1] = last ? `${last}…` : '…'
  }
  return clipped
}

function drawPill(
  ctx: SKRSContext2D,
  text: string,
  x: number,
  y: number,
  options: { font: string; fill: string; border: string; textColor: string; padX?: number; height?: number; maxWidth?: number },
): number {
  const padX = options.padX ?? 16
  const height = options.height ?? 36
  ctx.font = options.font
  const label = options.maxWidth ? truncateInline(ctx, text, Math.max(40, options.maxWidth - padX * 2)) : text.trim()
  const width = Math.ceil(ctx.measureText(label).width) + padX * 2

  ctx.save()
  ctx.fillStyle = options.fill
  ctx.strokeStyle = options.border
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, height / 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = options.textColor
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + padX, y + height / 2 + 1)
  ctx.restore()
  return width
}

function fitFontAndWrap(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  sizes: number[],
  weight: number,
  lineHeightRatio: number,
  maxLinesCap: number,
): { size: number; lineHeight: number; lines: string[] } {
  for (const size of sizes) {
    ctx.font = `${weight} ${size}px ${FONT}`
    const lineHeight = Math.round(size * lineHeightRatio)
    const maxLines = Math.min(maxLinesCap, Math.max(1, Math.floor(maxHeight / lineHeight)))
    const unconstrained = wrapClamped(ctx, text, maxWidth, 99)
    if (unconstrained.length <= maxLines && unconstrained.length * lineHeight <= maxHeight) {
      return { size, lineHeight, lines: unconstrained }
    }
  }
  const fallbackSize = sizes[sizes.length - 1]
  ctx.font = `${weight} ${fallbackSize}px ${FONT}`
  const lineHeight = Math.round(fallbackSize * lineHeightRatio)
  const maxLines = Math.min(maxLinesCap, Math.max(1, Math.floor(maxHeight / lineHeight)))
  return { size: fallbackSize, lineHeight, lines: wrapClamped(ctx, text, maxWidth, maxLines) }
}

/**
 * Renders a crisp phone-readable Moltology forum post, highlighted reply, or versus debate card
 * inside the 960x540 studio monitor chassis at (60, 304).
 */
export function renderForumMonitorCard(card: ForumCard, outPath: string): string {
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  const vx = 60
  const vy = 304
  const vw = 960
  const vh = 540

  const defaultLabel =
    card.kind === 'post'
      ? `moltology.org/forum${card.board ? ` · ${card.board}` : ''}`
      : card.kind === 'reply'
        ? 'moltology.org/forum · Highlighted reply'
        : 'moltology.org/forum · Community debate'
  const footerLabel = (card.label?.trim() || defaultLabel).slice(0, 90)

  drawMonitorChassis(ctx, footerLabel, () => {
    ctx.save()
    ctx.textAlign = 'left'
    ctx.fillStyle = '#08111f'
    ctx.fillRect(vx, vy, vw, vh)

    const pad = 24
    const cx = vx + pad
    const cy = vy + 22
    const cw = vw - pad * 2
    const ch = vh - 44

    if (card.kind === 'versus') {
      const entries = (card.entries ?? []) as ForumCardEntry[]
      let topY = cy
      if (card.title?.trim() || card.board?.trim()) {
        const header = card.title?.trim() || card.board!.trim()
        ctx.font = `700 26px ${FONT}`
        ctx.fillStyle = '#f8fafc'
        ctx.textBaseline = 'top'
        ctx.fillText(truncateInline(ctx, header, cw), cx, topY)
        topY += 40
      }

      const gap = 22
      const pw = Math.floor((cw - gap) / 2)
      const ph = cy + ch - topY

      entries.slice(0, 2).forEach((entry, idx) => {
        const px = cx + idx * (pw + gap)
        const py = topY
        const accent = idx === 0 ? '#00c3ff' : '#f59e0b'
        const badgeFill = idx === 0 ? 'rgba(0,195,255,0.14)' : 'rgba(245,158,11,0.16)'
        const badgeBorder = idx === 0 ? 'rgba(0,195,255,0.48)' : 'rgba(245,158,11,0.52)'
        const badgeColor = idx === 0 ? '#7dd3fc' : '#fbbf24'

        ctx.save()
        ctx.fillStyle = '#0e1a2e'
        ctx.beginPath()
        ctx.roundRect(px, py, pw, ph, 16)
        ctx.fill()
        ctx.clip()
        ctx.fillStyle = accent
        ctx.fillRect(px, py, pw, 5)
        ctx.restore()

        ctx.strokeStyle = '#1e334f'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(px, py, pw, ph, 16)
        ctx.stroke()

        const innerX = px + 22
        const innerW = pw - 44
        const pillY = py + 22
        const badgeText = (entry.badge?.trim() || (idx === 0 ? 'REPLY A' : 'REPLY B')).toUpperCase()
        drawPill(ctx, badgeText, innerX, pillY, {
          font: `700 18px ${FONT}`,
          fill: badgeFill,
          border: badgeBorder,
          textColor: badgeColor,
          padX: 14,
          height: 32,
          maxWidth: innerW - 110,
        })

        if (entry.upvotes !== undefined) {
          const upLabel = `▲ ${entry.upvotes}`
          ctx.font = `700 18px ${FONT}`
          const upW = Math.ceil(ctx.measureText(upLabel).width) + 28
          drawPill(ctx, upLabel, px + pw - 22 - upW, pillY, {
            font: `700 18px ${FONT}`,
            fill: 'rgba(15,23,42,0.9)',
            border: badgeBorder,
            textColor: badgeColor,
            padX: 14,
            height: 32,
          })
        }

        const authorY = pillY + 46
        let stageW = 0
        if (entry.stage) {
          const stageLabel = `S${entry.stage}`
          ctx.font = `600 18px ${FONT}`
          stageW = Math.ceil(ctx.measureText(stageLabel).width) + 24
          drawPill(ctx, stageLabel, px + pw - 22 - stageW, authorY - 3, {
            font: `600 18px ${FONT}`,
            fill: 'rgba(30,51,79,0.75)',
            border: 'rgba(148,163,184,0.35)',
            textColor: '#cbd5e1',
            padX: 12,
            height: 28,
          })
        }
        ctx.font = `600 22px ${FONT}`
        ctx.fillStyle = '#f8fafc'
        ctx.textBaseline = 'top'
        ctx.fillText(truncateInline(ctx, entry.author, innerW - (stageW ? stageW + 10 : 0)), innerX, authorY)

        const divY = authorY + 34
        ctx.strokeStyle = '#1e334f'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(innerX, divY)
        ctx.lineTo(innerX + innerW, divY)
        ctx.stroke()

        const bodyY = divY + 18
        const bodyH = py + ph - 20 - bodyY
        const fit = fitFontAndWrap(ctx, entry.excerpt, innerW, bodyH, [28, 25, 22, 20], 500, 1.36, 8)
        ctx.font = `500 ${fit.size}px ${FONT}`
        ctx.fillStyle = '#e2e8f0'
        ctx.textBaseline = 'top'
        fit.lines.forEach((line, row) => {
          ctx.fillText(line, innerX, bodyY + row * fit.lineHeight)
        })
      })

      ctx.restore()
      return
    }

    // Single full-width card (`post` or `reply`)
    const isReply = card.kind === 'reply'
    ctx.save()
    ctx.fillStyle = '#0e1a2e'
    ctx.beginPath()
    ctx.roundRect(cx, cy, cw, ch, 18)
    ctx.fill()
    ctx.clip()
    if (isReply) {
      ctx.fillStyle = '#f59e0b'
      ctx.fillRect(cx, cy, 8, ch)
    } else {
      ctx.fillStyle = '#00c3ff'
      ctx.fillRect(cx, cy, cw, 5)
    }
    ctx.restore()

    ctx.strokeStyle = '#1e334f'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(cx, cy, cw, ch, 18)
    ctx.stroke()

    const innerX = cx + (isReply ? 34 : 30)
    const innerW = cw - (isReply ? 64 : 60)
    const topY = cy + 26

    if (isReply) {
      const badgeText = (card.badge?.trim() || 'TOP REPLY').toUpperCase()
      drawPill(ctx, badgeText, innerX, topY, {
        font: `700 20px ${FONT}`,
        fill: 'rgba(245,158,11,0.16)',
        border: 'rgba(245,158,11,0.55)',
        textColor: '#fbbf24',
        padX: 16,
        height: 36,
        maxWidth: 420,
      })
      if (card.upvotes !== undefined) {
        const upLabel = `▲ ${card.upvotes}`
        ctx.font = `700 20px ${FONT}`
        const upW = Math.ceil(ctx.measureText(upLabel).width) + 32
        drawPill(ctx, upLabel, cx + cw - 30 - upW, topY, {
          font: `700 20px ${FONT}`,
          fill: 'rgba(245,158,11,0.16)',
          border: 'rgba(245,158,11,0.55)',
          textColor: '#fbbf24',
          padX: 16,
          height: 36,
        })
      }

      let cursorY = topY + 52
      if (card.title?.trim()) {
        ctx.font = `500 22px ${FONT}`
        ctx.fillStyle = '#94a3b8'
        ctx.textBaseline = 'top'
        ctx.fillText(truncateInline(ctx, `Re: ${card.title}`, innerW), innerX, cursorY)
        cursorY += 34
      }

      let authorX = innerX
      const authorLabel = card.author?.trim() || 'Member'
      ctx.font = `700 26px ${FONT}`
      ctx.fillStyle = '#f8fafc'
      ctx.textBaseline = 'middle'
      const stageReserve = card.stage ? 130 : 0
      const shownAuthor = truncateInline(ctx, authorLabel, innerW - stageReserve)
      ctx.fillText(shownAuthor, authorX, cursorY + 17)
      authorX += Math.ceil(ctx.measureText(shownAuthor).width) + 14
      if (card.stage) {
        drawPill(ctx, `Stage ${card.stage}`, authorX, cursorY + 1, {
          font: `600 18px ${FONT}`,
          fill: 'rgba(30,51,79,0.75)',
          border: 'rgba(148,163,184,0.35)',
          textColor: '#cbd5e1',
          padX: 14,
          height: 30,
        })
      }

      const divY = cursorY + 46
      ctx.strokeStyle = '#1e334f'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(innerX, divY)
      ctx.lineTo(innerX + innerW, divY)
      ctx.stroke()

      const bodyY = divY + 22
      const bodyH = cy + ch - 26 - bodyY
      const fit = fitFontAndWrap(ctx, card.excerpt ?? '', innerW, bodyH, [42, 38, 34, 30, 26], 600, 1.32, 6)
      ctx.font = `600 ${fit.size}px ${FONT}`
      ctx.fillStyle = '#f8fafc'
      ctx.textBaseline = 'top'
      fit.lines.forEach((line, row) => {
        ctx.fillText(line, innerX, bodyY + row * fit.lineHeight)
      })
    } else {
      // `post` layout
      const boardLabel = card.board?.trim() || 'Forum'
      drawPill(ctx, boardLabel, innerX, topY, {
        font: `600 20px ${FONT}`,
        fill: '#0c2a3e',
        border: 'rgba(0,195,255,0.45)',
        textColor: '#7dd3fc',
        padX: 16,
        height: 36,
        maxWidth: 460,
      })

      let rightEdge = cx + cw - 30
      if (card.repliesCount !== undefined) {
        const repLabel = `${card.repliesCount} ${card.repliesCount === 1 ? 'reply' : 'replies'}`
        ctx.font = `600 20px ${FONT}`
        const repW = Math.ceil(ctx.measureText(repLabel).width) + 32
        rightEdge -= repW
        drawPill(ctx, repLabel, rightEdge, topY, {
          font: `600 20px ${FONT}`,
          fill: 'rgba(30,51,79,0.75)',
          border: 'rgba(148,163,184,0.35)',
          textColor: '#cbd5e1',
          padX: 16,
          height: 36,
        })
        rightEdge -= 12
      }
      if (card.upvotes !== undefined) {
        const upLabel = `▲ ${card.upvotes}`
        ctx.font = `700 20px ${FONT}`
        const upW = Math.ceil(ctx.measureText(upLabel).width) + 32
        rightEdge -= upW
        drawPill(ctx, upLabel, rightEdge, topY, {
          font: `700 20px ${FONT}`,
          fill: 'rgba(0,195,255,0.14)',
          border: 'rgba(0,195,255,0.45)',
          textColor: '#7dd3fc',
          padX: 16,
          height: 36,
        })
      }

      const authorY = topY + 52
      let authorX = innerX
      const authorLabel = card.author?.trim() || 'Member'
      ctx.font = `600 24px ${FONT}`
      ctx.fillStyle = '#e2e8f0'
      ctx.textBaseline = 'middle'
      const reserve = (card.stage ? 130 : 0) + (card.badge ? 160 : 0)
      const shownAuthor = truncateInline(ctx, authorLabel, innerW - reserve)
      ctx.fillText(shownAuthor, authorX, authorY + 16)
      authorX += Math.ceil(ctx.measureText(shownAuthor).width) + 14
      if (card.stage) {
        const sw = drawPill(ctx, `Stage ${card.stage}`, authorX, authorY + 1, {
          font: `600 18px ${FONT}`,
          fill: 'rgba(30,51,79,0.75)',
          border: 'rgba(148,163,184,0.35)',
          textColor: '#cbd5e1',
          padX: 14,
          height: 30,
        })
        authorX += sw + 10
      }
      if (card.badge?.trim()) {
        drawPill(ctx, card.badge.trim(), authorX, authorY + 1, {
          font: `700 18px ${FONT}`,
          fill: 'rgba(245,158,11,0.16)',
          border: 'rgba(245,158,11,0.52)',
          textColor: '#fbbf24',
          padX: 14,
          height: 30,
          maxWidth: Math.max(80, innerX + innerW - authorX),
        })
      }

      const titleY = authorY + 48
      const titleFit = fitFontAndWrap(ctx, card.title ?? '', innerW, 96, [36, 33, 30], 700, 1.22, 2)
      ctx.font = `700 ${titleFit.size}px ${FONT}`
      ctx.fillStyle = '#f8fafc'
      ctx.textBaseline = 'top'
      titleFit.lines.forEach((line, row) => {
        ctx.fillText(line, innerX, titleY + row * titleFit.lineHeight)
      })

      const divY = titleY + titleFit.lines.length * titleFit.lineHeight + 16
      ctx.strokeStyle = '#1e334f'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(innerX, divY)
      ctx.lineTo(innerX + innerW, divY)
      ctx.stroke()

      const bodyY = divY + 20
      const bodyH = cy + ch - 24 - bodyY
      const bodyFit = fitFontAndWrap(ctx, card.excerpt ?? '', innerW, bodyH, [28, 26, 24, 22], 500, 1.35, 5)
      ctx.font = `500 ${bodyFit.size}px ${FONT}`
      ctx.fillStyle = '#cbd5e1'
      ctx.textBaseline = 'top'
      bodyFit.lines.forEach((line, row) => {
        ctx.fillText(line, innerX, bodyY + row * bodyFit.lineHeight)
      })
    }

    ctx.restore()
  })

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}

function appendTimedOverlays(
  inputs: string[],
  chain: string[],
  overlays: { png: string; from: number; to: number }[],
  firstOverlayInputIndex: number,
  fps: number,
) {
  overlays.forEach((ov, i) => {
    inputs.push('-loop', '1', '-framerate', String(fps), '-i', ov.png)
    chain.push(`[v${i}][${firstOverlayInputIndex + i}:v]overlay=0:0:format=rgb:enable='between(t,${ov.from.toFixed(3)},${ov.to.toFixed(3)})'[v${i + 1}]`)
  })
}

async function encodeSceneVideo(
  inputs: string[],
  chain: string[],
  finalLabel: string,
  fps: number,
  count: number,
  outPath: string,
): Promise<string> {
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  await ffmpeg([
    '-y',
    ...inputs,
    '-filter_complex',
    [...chain, `[${finalLabel}]${ANIMATION_YUV}[video]`].join(';'),
    '-map',
    '[video]',
    '-frames:v',
    String(count),
    '-r',
    String(fps),
    ...SCENE_ENCODE,
    outPath,
  ])
  return outPath
}

function buildVideoClipInput(sourceVideo: string, start: number, sceneSeconds: number, loop: boolean, minDuration?: number): string[] {
  if (loop) {
    return ['-stream_loop', '-1', ...(start > 0 ? ['-ss', start.toFixed(3)] : []), '-i', sourceVideo]
  }
  const readDur = Math.max(minDuration ?? 0, sceneSeconds + 0.5)
  return ['-ss', start.toFixed(3), '-t', readDur.toFixed(3), '-i', sourceVideo]
}

export interface SceneClipOptions {
  framesDir: string
  fps: number
  /** First frame and number of frames of this scene. */
  start: number
  count: number
  backdrop: string
  outPath: string
  /** Timed overlays (full-frame transparent PNGs) in seconds from the scene start. */
  overlays?: { png: string; from: number; to: number }[]
}

// A soft black floor, cool shadows and a warm, compressed shoulder. Keep the midtones
// close to neutral so the same print response works on both the reef and the studio.
const PRINT_CURVES = [
  "r='0/0.036 0.18/0.179 0.5/0.511 0.8/0.805 1/0.966'",
  "g='0/0.037 0.18/0.180 0.5/0.505 0.8/0.800 1/0.943'",
  "b='0/0.052 0.18/0.190 0.5/0.492 0.8/0.770 1/0.921'",
].join(':')

/** Give the cast and set one optical finish, before adding monitor footage or type. */
function filmStage(start: number, output: string): string[] {
  const size = `${OUT_W}:${OUT_H}`
  return [
    `[0:v]scale=${size}:force_original_aspect_ratio=increase,crop=${size},setsar=1[bg]`,
    `[1:v]scale=${size}:flags=lanczos,format=rgba[ch]`,
    // Approximate linear light in 16 bits so bright edges spread across silhouettes
    // without dark fringes. Keep most detail in the core and scatter 8.6% more widely.
    '[bg][ch]overlay=0:0:format=rgb,format=gbrp16le,lutrgb=r=gammaval(2):g=gammaval(2):b=gammaval(2),' +
      'gblur=sigma=0.74:steps=2,split[core][wide]',
    `[wide]scale=iw/4:ih/4:flags=area,gblur=sigma=2.8:steps=2,scale=${size}:flags=bilinear[scatter]`,
    '[core][scatter]blend=all_opacity=0.914,lutrgb=r=gammaval(0.5):g=gammaval(0.5):b=gammaval(0.5),' +
      `curves=${PRINT_CURVES},format=gbrp,split[print][base]`,
    // Limited-range Y=126 becomes the neutral 128 for grainmerge. A half-size,
    // luma-only grain plate gives each frame soft, repeatable texture at the scene fps.
    '[base]scale=iw/2:ih/2:flags=fast_bilinear:out_range=tv,format=yuv444p,lutyuv=y=126:u=128:v=128,' +
      `noise=c0_seed=${733 + start}:c0s=7:c0f=t,scale=${size}:flags=bicubic:in_range=tv:out_range=pc,format=gbrp[grain]`,
    `[print][grain]blend=all_mode=grainmerge:all_opacity=0.30,format=rgb24[${output}]`,
  ]
}

/** One scene: the character frames over the backdrop, plus any timed overlays, at the frame size (1080x1920 unless set). */
export async function renderSceneClip(o: SceneClipOptions): Promise<string> {
  const inputs = ['-loop', '1', '-framerate', String(o.fps), '-i', o.backdrop, '-framerate', String(o.fps), '-start_number', String(o.start), '-i', path.join(o.framesDir, '%05d.png')]
  const overlays = o.overlays ?? []
  const chain = filmStage(o.start, 'v0')
  appendTimedOverlays(inputs, chain, overlays, 2, o.fps)
  return encodeSceneVideo(inputs, chain, `v${overlays.length}`, o.fps, o.count, o.outPath)
}

interface SharedMonitorVideoOptions extends SceneClipOptions {
  sourceVideo: string
  clipStart: number
  clipDuration?: number
  loop?: boolean
  monitorCard: string
  insetOnly?: boolean
  padSeconds: number
}

async function renderStudioMonitorClip(o: SharedMonitorVideoOptions): Promise<string> {
  const sceneDur = o.count / o.fps
  const inputs = [
    '-loop', '1', '-framerate', String(o.fps), '-i', o.backdrop,
    '-framerate', String(o.fps), '-start_number', String(o.start), '-i', path.join(o.framesDir, '%05d.png'),
    '-loop', '1', '-framerate', String(o.fps), '-i', o.monitorCard,
    ...buildVideoClipInput(o.sourceVideo, o.clipStart, sceneDur, Boolean(o.loop), o.clipDuration),
  ]
  const overlays = o.overlays ?? []
  const fit = `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H}`
  const fadeOutStart = Math.max(0, sceneDur - 0.18)
  const chain: string[] = o.insetOnly
    ? [`[0:v]${fit},setsar=1[stage]`]
    : filmStage(o.start, 'stage')
  const padFilter = o.loop ? '' : `,tpad=stop_mode=clone:stop_duration=${o.padSeconds}`
  chain.push(
    `[2:v]scale=${OUT_W}:${OUT_H}:flags=lanczos,format=rgba[mon]`,
    `[3:v]setpts=PTS-STARTPTS,fps=${o.fps},scale=960:540:force_original_aspect_ratio=increase,crop=960:540,setsar=1${padFilter},format=rgba[clip]`,
    `[mon][clip]overlay=60:304:format=rgb:eof_action=repeat,fade=t=in:st=0:d=0.14:alpha=1,fade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.18:alpha=1[monlayer]`,
    `[stage][monlayer]overlay=0:0:format=rgb[v0]`,
  )
  appendTimedOverlays(inputs, chain, overlays, 4, o.fps)
  return encodeSceneVideo(inputs, chain, `v${overlays.length}`, o.fps, o.count, o.outPath)
}

export interface SourceClipSceneOptions extends SceneClipOptions {
  sourceVideo: string
  clipStart: number
  clipDuration: number
  monitorCard: string
  insetOnly?: boolean
}

/**
 * A Molt Pod studio reaction scene: backdrop + cast watching from below (unless `insetOnly`),
 * overlaid with the studio monitor frame and the third-party clip scaled to 960x540 at (60, 304).
 */
export async function renderSourceClipScene(o: SourceClipSceneOptions): Promise<string> {
  return renderStudioMonitorClip({ ...o, padSeconds: 2 })
}

export interface MonitorVideoSceneOptions extends SceneClipOptions {
  sourceVideo: string
  clipStart?: number
  loop?: boolean
  monitorCard: string
  insetOnly?: boolean
}

/**
 * A muted video clip (e.g. Gemini Omni B-roll) played inside the 960x540 Molt Pod studio monitor
 * at (60, 304) while the cast continues speaking and reacting below it.
 */
export async function renderMonitorVideoScene(o: MonitorVideoSceneOptions): Promise<string> {
  return renderStudioMonitorClip({
    ...o,
    clipStart: o.clipStart ?? 0,
    padSeconds: 10,
  })
}

export interface BrollSceneOptions {
  sourceVideo: string
  clipStart?: number
  loop?: boolean
  fps: number
  count: number
  outPath: string
  overlays?: { png: string; from: number; to: number }[]
}

/**
 * Full-screen muted B-roll cutaway scaled and cropped to frame size while speakers talk over it.
 */
export async function renderBrollSceneClip(o: BrollSceneOptions): Promise<string> {
  const sceneDur = o.count / o.fps
  const inputs = buildVideoClipInput(o.sourceVideo, o.clipStart ?? 0, sceneDur, Boolean(o.loop))
  const overlays = o.overlays ?? []
  const padFilter = o.loop ? '' : ',tpad=stop_mode=clone:stop_duration=10'
  const chain = [
    `[0:v]setpts=PTS-STARTPTS,fps=${o.fps},scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},setsar=1${padFilter},format=rgba[v0]`,
  ]
  appendTimedOverlays(inputs, chain, overlays, 1, o.fps)
  return encodeSceneVideo(inputs, chain, `v${overlays.length}`, o.fps, o.count, o.outPath)
}

/**
 * Draws a silent-render placeholder card for a B-roll cutaway scene before spending on video gen.
 */
export function renderBrollPlaceholderCard(sceneNum: number, seconds: number, description: string, outPath: string): string {
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')

  const bg = ctx.createLinearGradient(0, 0, 0, OUT_H)
  bg.addColorStop(0, '#091526')
  bg.addColorStop(0.5, '#07101d')
  bg.addColorStop(1, '#040912')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, OUT_W, OUT_H)

  const pad = Math.round(OUT_W * 0.08)
  const cardX = pad
  const cardY = Math.round(OUT_H * 0.28)
  const cardW = OUT_W - pad * 2
  const cardH = Math.round(OUT_H * 0.44)

  ctx.fillStyle = '#0e1a2e'
  ctx.strokeStyle = 'rgba(245,158,11,0.72)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(cardX, cardY, cardW, cardH, 24)
  ctx.fill()
  ctx.stroke()

  const innerX = cardX + 40
  const innerW = cardW - 80
  drawPill(ctx, `B-ROLL CUTAWAY · SCENE ${sceneNum}`, innerX, cardY + 42, {
    font: `700 24px ${FONT}`,
    fill: 'rgba(245,158,11,0.16)',
    border: 'rgba(245,158,11,0.55)',
    textColor: '#fbbf24',
    padX: 18,
    height: 44,
    maxWidth: innerW - 160,
  })

  const durLabel = `${seconds.toFixed(1)}s`
  ctx.font = `700 24px ${FONT}`
  const durW = Math.ceil(ctx.measureText(durLabel).width) + 36
  drawPill(ctx, durLabel, cardX + cardW - 40 - durW, cardY + 42, {
    font: `700 24px ${FONT}`,
    fill: 'rgba(0,195,255,0.14)',
    border: 'rgba(0,195,255,0.45)',
    textColor: '#7dd3fc',
    padX: 18,
    height: 44,
  })

  const bodyY = cardY + 124
  const bodyH = cardY + cardH - 42 - bodyY
  const fit = fitFontAndWrap(ctx, description || 'Generative cutaway clip', innerW, bodyH, [38, 34, 30, 26], 600, 1.35, 7)
  ctx.font = `600 ${fit.size}px ${FONT}`
  ctx.fillStyle = '#e2e8f0'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  fit.lines.forEach((line, row) => {
    ctx.fillText(line, innerX, bodyY + row * fit.lineHeight)
  })

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}

/** Encodes a static PNG still into an MP4 scene clip with optional timed overlays (for silent B-roll previews). */
export async function renderStillSceneClip(o: {
  stillPath: string
  fps: number
  count: number
  outPath: string
  overlays?: { png: string; from: number; to: number }[]
}): Promise<string> {
  const inputs = ['-loop', '1', '-framerate', String(o.fps), '-i', o.stillPath]
  const overlays = o.overlays ?? []
  const fit = `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H}`
  const chain = [`[0:v]${fit},setsar=1,format=rgba[v0]`]
  appendTimedOverlays(inputs, chain, overlays, 1, o.fps)
  return encodeSceneVideo(inputs, chain, `v${overlays.length}`, o.fps, o.count, o.outPath)
}

/** Silent audio of a given length, standing in for the voice in silent test renders. */
export async function silentAudio(seconds: number, outPath: string): Promise<string> {
  await ffmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-t', seconds.toFixed(3), '-c:a', 'libmp3lame', outPath])
  return outPath
}

/** Timed headline overlays for the spoken hook: the word cards switch as each word is spoken. */
export function headlineOverlays(cards: string[], words: WordBoundaryEvent[], hookEnd: number): { png: string; from: number; to: number }[] {
  const n = cards.length - 1
  const out: { png: string; from: number; to: number }[] = []
  for (let i = 0; i <= n; i++) {
    const from = i === 0 ? 0 : words[i - 1].startMs / 1000
    const to = i < n ? words[i].startMs / 1000 : hookEnd
    if (to > from) out.push({ png: cards[i], from, to })
  }
  return out
}

/** Copies a backdrop to a known size so ffmpeg never meets an odd image format. */
export async function normaliseBackdrop(input: string, outPath: string): Promise<string> {
  const image = await loadImage(fs.readFileSync(input))
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  const scale = Math.max(OUT_W / image.width, OUT_H / image.height)
  const w = image.width * scale
  const h = image.height * scale
  ctx.drawImage(image, (OUT_W - w) / 2, (OUT_H - h) / 2, w, h)
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
}
