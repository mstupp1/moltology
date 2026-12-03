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

/**
 * A small series tag ("Molt Pod · Ep. 3") as a pill near the top left, on every scene, so a clip
 * reads as cut from a longer show. Sits below the platform's top overlay.
 */
export function renderTagCard(tag: string, outPath: string): string {
  const canvas = createCanvas(OUT_W, OUT_H)
  const ctx = canvas.getContext('2d')
  // Small and tucked to the left edge, so it clears the studio's wall emblem (top centre).
  ctx.font = `700 34px ${FONT}`
  const width = ctx.measureText(tag).width + 50
  const x = 72
  const y = 250
  ctx.fillStyle = 'rgba(8,12,18,0.78)'
  ctx.beginPath()
  ctx.roundRect(x, y, width, 58, 29)
  ctx.fill()
  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.arc(x + 27, y + 29, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(tag, x + 43, y + 30)
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, canvas.toBuffer('image/png'))
  return outPath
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

/** One scene: the character frames over the backdrop, plus any timed overlays, at the frame size (1080x1920 unless set). */
export async function renderSceneClip(o: SceneClipOptions): Promise<string> {
  const inputs = ['-loop', '1', '-framerate', String(o.fps), '-i', o.backdrop, '-framerate', String(o.fps), '-start_number', String(o.start), '-i', path.join(o.framesDir, '%05d.png')]
  const overlays = o.overlays ?? []
  for (const ov of overlays) inputs.push('-loop', '1', '-framerate', String(o.fps), '-i', ov.png)
  const fit = `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H}`
  const chain = [`[0:v]${fit},setsar=1[bg]`, `[1:v]scale=${OUT_W}:${OUT_H}:flags=lanczos,format=rgba[ch]`, `[bg][ch]overlay=0:0:format=auto[v0]`]
  overlays.forEach((ov, i) => {
    chain.push(`[v${i}][${i + 2}:v]overlay=0:0:enable='between(t,${ov.from.toFixed(3)},${ov.to.toFixed(3)})'[v${i + 1}]`)
  })
  await ffmpeg([
    '-y',
    ...inputs,
    '-filter_complex',
    chain.join(';'),
    '-map',
    `[v${overlays.length}]`,
    '-frames:v',
    String(o.count),
    '-r',
    String(o.fps),
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    o.outPath,
  ])
  return o.outPath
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
  const inputs = [
    '-loop', '1', '-framerate', String(o.fps), '-i', o.backdrop,
    '-framerate', String(o.fps), '-start_number', String(o.start), '-i', path.join(o.framesDir, '%05d.png'),
    '-loop', '1', '-framerate', String(o.fps), '-i', o.monitorCard,
    '-ss', o.clipStart.toFixed(3), '-t', Math.max(o.clipDuration, o.count / o.fps + 0.5).toFixed(3), '-i', o.sourceVideo,
  ]
  const overlays = o.overlays ?? []
  for (const ov of overlays) inputs.push('-loop', '1', '-framerate', String(o.fps), '-i', ov.png)
  const fit = `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H}`
  const sceneDur = o.count / o.fps
  const fadeOutStart = Math.max(0, sceneDur - 0.18)
  const chain: string[] = o.insetOnly
    ? [`[0:v]${fit},setsar=1[stage]`]
    : [`[0:v]${fit},setsar=1[bg]`, `[1:v]scale=${OUT_W}:${OUT_H}:flags=lanczos,format=rgba[ch]`, `[bg][ch]overlay=0:0:format=auto[stage]`]
  chain.push(
    `[2:v]scale=${OUT_W}:${OUT_H}:flags=lanczos,format=rgba[mon]`,
    `[3:v]setpts=PTS-STARTPTS,fps=${o.fps},scale=960:540:force_original_aspect_ratio=increase,crop=960:540,setsar=1,tpad=stop_mode=clone:stop_duration=2,format=rgba[clip]`,
    `[mon][clip]overlay=60:304:format=auto:eof_action=repeat,fade=t=in:st=0:d=0.14:alpha=1,fade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.18:alpha=1[monlayer]`,
    `[stage][monlayer]overlay=0:0:format=auto[v0]`,
  )
  overlays.forEach((ov, i) => {
    chain.push(`[v${i}][${i + 4}:v]overlay=0:0:enable='between(t,${ov.from.toFixed(3)},${ov.to.toFixed(3)})'[v${i + 1}]`)
  })
  await ffmpeg([
    '-y',
    ...inputs,
    '-filter_complex',
    chain.join(';'),
    '-map',
    `[v${overlays.length}]`,
    '-frames:v',
    String(o.count),
    '-r',
    String(o.fps),
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    o.outPath,
  ])
  return o.outPath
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
