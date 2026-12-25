import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { ANIMATION_COLOR, ANIMATION_YUV, checkAnimationMaster, SCENE_ENCODE } from './character-animation/encode'
import { captureComposite } from './composite-renderer'
import { WordBoundaryEvent, chunkWordsIntoPhrases } from './tts-engine'
import { loadCharacterImage, CharacterKey } from './character-overlay'

const execFileAsync = promisify(execFile)

export type ColorGradingPreset =
  | 'auto'
  | 'benthic-cyan'
  | 'thermal-melt'
  | 'photonics-matrix'
  | 'calcified-armor'
  | 'ecdysis-transmute'
  | 'none'

export const COLOR_GRADING_FILTERS: Record<string, string> = {
  'benthic-cyan': 'eq=contrast=1.08:brightness=-0.01:saturation=1.08,colorbalance=rs=-0.04:bs=0.08',
  'thermal-melt': 'eq=contrast=1.08:saturation=1.12,colorbalance=rs=0.08:gs=0.01:bs=-0.06',
  'photonics-matrix': 'eq=contrast=1.10:brightness=-0.01:saturation=1.12,unsharp=3:3:0.6:3:3:0.0',
  'calcified-armor': 'eq=contrast=1.10:saturation=0.96,colorbalance=bs=0.04:rs=-0.02,unsharp=3:3:0.6:3:3:0.0',
  'none': '',
}

/**
 * Resolves a specific FFmpeg video filter string for a given color grading preset
 */
export function getColorGradingFilter(preset?: ColorGradingPreset | string): string {
  if (!preset || preset === 'none' || preset === 'auto' || preset === 'ecdysis-transmute') {
    return ''
  }
  return COLOR_GRADING_FILTERS[preset] || ''
}

export interface CompositeReelOptions {
  videoClips: string[] // Array of local video paths
  /** Frame-counted 1080x1920 30fps scene clips from anim:create, including any animated outro. */
  animationScenes?: boolean
  /** Per-scene on-screen durations (e.g. cut on narration beats). Must match videoClips; otherwise scenes split evenly. */
  clipDurations?: number[]
  voiceoverPath: string
  words: WordBoundaryEvent[]
  outputPath: string
  colorGrading?: ColorGradingPreset | ColorGradingPreset[] | string | string[]
  backgroundAudioPath?: string
  backgroundAudioVolume?: number // Volume multiplier (default 0.14)
  backgroundAudioOffsetSeconds?: number // Audio start offset in seconds
  ctaDurationSeconds?: number
  watermarkText?: string
  watermarkOpacity?: number
  watermarkSize?: number
  ctaHeadline?: string
  ctaSubheadline?: string
  ctaUrl?: string
  ctaBadge?: string
  ctaActionText?: string
  ctaTexture?: 'chitin' | 'hex' | 'alloy' | 'carbon' | 'basalt' | 'circuit' | 'none' | string
  customOutroImagePath?: string
  /** Animated outro clip (e.g. Veo image-to-video of the composite card). Takes precedence over the still card. */
  customOutroVideoPath?: string
  /** Vertical center Y (1080x1920) for kinetic body subtitles, or a callback per phrase start time (s). */
  captionY?: number | ((timeSec: number) => number)
  /** Maximum subtitle line width in px (defaults to DEFAULT_CAPTION_MAX_WIDTH = 760). */
  captionMaxWidth?: number
  mascot?:
    | 'lobster_pointing'
    | 'lobster_thumbs_up'
    | 'lobster_action'
    | 'crab_stats'
    | 'lobster_peek'
    | 'lobster_peaceful'
    | 'none'
  tempDir?: string
}

export interface CompositeReelResult {
  outputPath: string
  durationSeconds: number
  fileSizeBytes: number
}

/**
 * Execute FFmpeg command safely
 */
async function runFfmpeg(args: string[]): Promise<void> {
  try {
    await execFileAsync('ffmpeg', args)
  } catch (err: any) {
    throw new Error(`FFmpeg execution failed: ${err.stderr || err.message}`)
  }
}

/**
 * Get video duration in seconds using ffprobe
 */
async function getMediaDuration(mediaPath: string): Promise<number> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    mediaPath,
  ])
  const duration = parseFloat(stdout.trim())
  if (isNaN(duration)) {
    throw new Error(`Could not determine duration for: ${mediaPath}`)
  }
  return duration
}

/**
 * Generate sleek, minimalist brand watermark in the bottom-right safe zone
 * (Direct emblem with subtle cyan glow and faded opacity, no clunky box)
 */
export async function renderHudWatermarkCard(
  outputPath: string,
  optionsOrTitle?:
    | string
    | {
        opacity?: number
        size?: number
        emblemPath?: string
      },
  _legacySubtitle?: string
): Promise<string> {
  const canvas = createCanvas(1080, 1920)
  const ctx = canvas.getContext('2d')

  const opts = typeof optionsOrTitle === 'object' && optionsOrTitle !== null ? optionsOrTitle : {}
  const logoPath = opts.emblemPath || path.resolve(process.cwd(), 'public/images/order_emblem.png')
  if (!fs.existsSync(logoPath)) {
    fs.writeFileSync(outputPath, canvas.toBuffer('image/png'))
    return outputPath
  }

  const logoImg = await loadImage(logoPath)
  const size = opts.size || 110
  const opacity = opts.opacity ?? 0.40

  // Watermark placed cleanly in the bottom-right safe zone (X = 920, Y = 1660)
  const logoX = 1080 - size - 50
  const logoY = 1920 - size - 150

  ctx.save()
  ctx.globalAlpha = opacity
  ctx.shadowColor = 'rgba(0, 255, 255, 0.45)'
  ctx.shadowBlur = 16
  ctx.drawImage(logoImg, logoX, logoY, size, size)
  ctx.restore()

  fs.writeFileSync(outputPath, canvas.toBuffer('image/png'))
  return outputPath
}

// Standard body subtitle center Y (below cast mouths/upper chests and above IG/YT/TT bottom chrome)
export const DEFAULT_CAPTION_Y = 1420
// Lane between Molt Pod studio monitor bottom (y=920) and seated host heads on monitor/clip scenes
export const MONITOR_CAPTION_Y = 1060
// Horizontal width cap (x=160..920 on 1080px frame) keeping clear of right-side engagement buttons
export const DEFAULT_CAPTION_MAX_WIDTH = 760

// Suppress subtitles only at timestamp zero; keep the caption stream and audio in place.
export const CAPTION_ENABLE_EXPRESSION = 'gt(t,0)'

/** Render compact narration phrases without shifting words as the highlight advances. */
export async function renderKineticCaptionCard(
  wordsInPhrase: WordBoundaryEvent[],
  activeWordIndex: number,
  outputPath: string,
  options: { centerY?: number; maxLineWidth?: number } = {}
): Promise<string> {
  const canvas = createCanvas(1080, 1920)
  const ctx = canvas.getContext('2d')
  const centerY = options.centerY ?? DEFAULT_CAPTION_Y
  const maxLineWidth = options.maxLineWidth ?? DEFAULT_CAPTION_MAX_WIDTH
  const fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  const hasSpaceAfter = (index: number) => !/[-—–/]$/.test(wordsInPhrase[index].word)
  let fontSize = 64
  ctx.font = `bold ${fontSize}px ${fontFamily}`
  const measure = () => {
    const spaceWidth = ctx.measureText(' ').width
    const words = wordsInPhrase.map(({ word }, i) => ({
      text: word,
      width: ctx.measureText(word).width,
      spacing: i < wordsInPhrase.length - 1 && hasSpaceAfter(i) ? spaceWidth : 0,
    }))
    return { words, width: words.reduce((sum, word) => sum + word.width + word.spacing, 0) }
  }
  let layout = measure()
  // Reserve room for the outline and shadow inside the safe text width.
  while (layout.width > maxLineWidth - 24 && fontSize > 1) {
    fontSize = Math.max(1, Math.min(fontSize - 1, Math.floor(fontSize * (maxLineWidth - 24) / layout.width)))
    ctx.font = `bold ${fontSize}px ${fontFamily}`
    layout = measure()
  }
  let x = (1080 - layout.width) / 2
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(12, 16, 20, 0.95)'
  for (let i = 0; i < layout.words.length; i++) {
    const word = layout.words[i]
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)'
    ctx.shadowBlur = 6
    ctx.shadowOffsetY = 3
    ctx.strokeText(word.text, x, centerY)
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    ctx.fillStyle = i === activeWordIndex ? '#f59e0b' : '#ffffff'
    ctx.fillText(word.text, x, centerY)
    x += word.width + word.spacing
  }
  fs.writeFileSync(outputPath, canvas.toBuffer('image/png'))
  return outputPath
}

/**
 * Generate Sleek Frame for the Branded CTA Outro Card via Composite Studio (Headless Chrome) with Canvas Fallback
 */
export async function renderCtaOutroFrame(
  outputPath: string,
  headline = 'SUBMIT. SHED. ASCEND.',
  subheadline = 'CALCULATE YOUR MOLT CLEARANCE',
  url = 'moltology.org',
  options: {
    mascot?: 'lobster_pointing' | 'lobster_thumbs_up' | 'lobster_action' | 'crab_stats' | 'lobster_peek' | 'lobster_peaceful' | 'none' | string
    ctaBadge?: string
    ctaActionText?: string
    linkInBioText?: string
    ctaTexture?: 'chitin' | 'hex' | 'alloy' | 'carbon' | 'basalt' | 'circuit' | 'none' | string
    useCanvasOnly?: boolean
  } = {}
): Promise<string> {
  const mascotChoice = (options.mascot ?? 'lobster_pointing') as any

  // 1. Primary: High-DPI Web Composite Studio Capture via Headless Chrome
  if (!options.useCanvasOnly) {
    try {
      const outDir = path.dirname(outputPath)
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true })
      }

      await captureComposite({
        template: 'reel-outro',
        aspectRatio: '9:16',
        mascot: mascotChoice === 'none' ? undefined : mascotChoice,
        scaleFactor: 1, // 1080x1920 native vertical resolution
        data: {
          headline,
          subheadline,
          url,
          actionBadgeText: options.ctaActionText || options.ctaBadge,
          linkInBioText: (options.linkInBioText || 'LINK IN BIO').replace(/(\s*·\s*)?TAP TO AUDIT/gi, '').trim() || 'LINK IN BIO',
          ctaTexture: options.ctaTexture || 'chitin',
        },
        outputPath,
      })

      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 1000) {
        return outputPath
      }
    } catch (e: any) {
      console.warn(`   ⚠️ Headless Chrome Composite Studio capture fallback: ${e.message}`)
    }
  }

  // 2. Resilient Canvas Fallback (Center aligned, matching site styling, large mascot, no zero latency telemetry)
  const canvas = createCanvas(1080, 1920)
  const ctx = canvas.getContext('2d')

  // 1. Homepage Benthic Dark Background (#070b0b base)
  ctx.fillStyle = '#070b0b'
  ctx.fillRect(0, 0, 1080, 1920)

  // 2. Top Ambient Cyan Spotlight
  const topSpotlight = ctx.createRadialGradient(540, 0, 20, 540, 0, 900)
  topSpotlight.addColorStop(0, 'rgba(0, 195, 255, 0.20)')
  topSpotlight.addColorStop(0.5, 'rgba(0, 195, 255, 0.05)')
  topSpotlight.addColorStop(1, 'rgba(7, 11, 11, 0)')
  ctx.fillStyle = topSpotlight
  ctx.fillRect(0, 0, 1080, 1920)

  // Bottom subtle vignette
  const bottomVignette = ctx.createRadialGradient(540, 1920, 10, 540, 1920, 900)
  bottomVignette.addColorStop(0, 'rgba(3, 6, 6, 0.85)')
  bottomVignette.addColorStop(1, 'rgba(7, 11, 11, 0)')
  ctx.fillStyle = bottomVignette
  ctx.fillRect(0, 0, 1080, 1920)

  // 3. Scanline Background Pattern
  const scanlinePath = path.resolve(process.cwd(), 'public/images/scanline_pattern.png')
  if (fs.existsSync(scanlinePath)) {
    try {
      const scanlineImg = await loadImage(scanlinePath)
      const pattern = ctx.createPattern(scanlineImg, 'repeat')
      if (pattern) {
        ctx.save()
        ctx.globalAlpha = 0.28
        ctx.fillStyle = pattern
        ctx.fillRect(0, 0, 1080, 1920)
        ctx.restore()
      }
    } catch {
      // Fallback
    }
  }

  // 4. Center Order Emblem
  const centerX = 540
  const centerY = 470
  const emblemPath = path.resolve(process.cwd(), 'public/images/order_emblem.png')
  if (fs.existsSync(emblemPath)) {
    const emblemImg = await loadImage(emblemPath)
    ctx.save()
    ctx.shadowColor = 'rgba(0, 195, 255, 0.45)'
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 4
    const emblemSize = 190
    ctx.drawImage(emblemImg, centerX - emblemSize / 2, centerY - emblemSize / 2, emblemSize, emblemSize)
    ctx.restore()
  }

  // 5. Two-Line Brand Title (Moltology / THE SYNAPTIC PATH)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Line 1: Moltology
  ctx.font = '900 56px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
  ctx.shadowBlur = 10
  ctx.fillText('Moltology', centerX, 635)

  // Line 2: THE SYNAPTIC PATH (Clean cyan uppercase tracking)
  ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#38bdf8'
  ctx.shadowColor = 'rgba(0, 195, 255, 0.5)'
  ctx.shadowBlur = 10
  ctx.fillText('THE SYNAPTIC PATH', centerX, 685)
  ctx.shadowBlur = 0

  // 6. Main Headline (e.g. SUBMIT. SHED. ASCEND.)
  ctx.font = '900 52px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0, 195, 255, 0.5)'
  ctx.shadowBlur = 20
  ctx.fillText(headline, centerX, 805)
  ctx.shadowBlur = 0

  // 7. Subheadline (e.g. CALCULATE YOUR MOLT CLEARANCE)
  ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#00c3ff'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'
  ctx.shadowBlur = 8
  ctx.fillText(subheadline, centerX, 865)
  ctx.shadowBlur = 0

  // 8. Canonical App-Style CTA Button (Exact from BenthicCTAButton / HudButton with Chitin Texture)
  const btnW = 700
  const btnH = 124
  const btnX = centerX - btnW / 2
  const btnY = 945
  const btnRadius = 6

  // Gradient fill matching HudButton cyan variant: from-[#05222b] via-[#093d4a] to-[#062833]
  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH)
  btnGrad.addColorStop(0, '#05222b')
  btnGrad.addColorStop(0.5, '#093d4a')
  btnGrad.addColorStop(1, '#062833')

  ctx.save()
  ctx.fillStyle = btnGrad
  ctx.beginPath()
  ctx.roundRect(btnX, btnY, btnW, btnH, btnRadius)
  ctx.fill()

  // Glowing cyan border matching HudButton
  ctx.strokeStyle = '#00c3ff'
  ctx.lineWidth = 2
  ctx.shadowColor = 'rgba(0, 195, 255, 0.55)'
  ctx.shadowBlur = 18
  ctx.stroke()
  ctx.restore()

  // Subtle top highlight inset
  ctx.fillStyle = 'rgba(255, 255, 255, 0.20)'
  ctx.fillRect(btnX + 4, btnY + 2, btnW - 8, 1.5)

  // Primary URL Text inside button
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
  ctx.shadowBlur = 8
  ctx.fillText(`${url}  →`, centerX, btnY + 48)

  // Action text / sub-badge inside button
  const actionText = options.ctaActionText || options.ctaBadge || '⚡ TAKE THE 15-STAGE MOLTMAXXING TEST'
  ctx.font = 'bold 16px monospace'
  ctx.fillStyle = '#f59e0b' // Amber
  ctx.shadowBlur = 0
  ctx.fillText(actionText, centerX, btnY + 92)

  // Subtitle directly below button (No zero latency telemetry, No tap to audit)
  const displayLinkInBio = (options.linkInBioText || 'LINK IN BIO').replace(/(\s*·\s*)?TAP TO AUDIT/gi, '').trim() || 'LINK IN BIO'
  ctx.font = 'bold 14px monospace'
  ctx.fillStyle = '#94a3b8' // Slate-400
  ctx.fillText(displayLinkInBio, centerX, btnY + 145)

  // 9. Large Cartoon Crustacean Mascot Integration (Bottom Right)
  if (mascotChoice !== 'none') {
    const charImg = await loadCharacterImage(mascotChoice)

    if (charImg) {
      // Large character size for strong presence and personality
      const charW = 540
      const charH = (charW / charImg.width) * charImg.height
      const charX = 510
      const charY = 1180

      ctx.save()
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)'
      ctx.shadowBlur = 24
      ctx.drawImage(charImg, charX, charY, charW, charH)
      ctx.restore()
    }
  }

  fs.writeFileSync(outputPath, canvas.toBuffer('image/png'))
  return outputPath
}

/**
 * Generate Cybernetic Benthic CTA Outro Video (matches moltology.org design language)
 */
export async function renderCtaOutroVideo(
  outputPath: string,
  durationSeconds = 2.5,
  headline = 'SUBMIT. SHED. ASCEND.',
  subheadline = 'CALCULATE YOUR MOLT CLEARANCE',
  url = 'moltology.org',
  options: {
    mascot?: 'lobster_pointing' | 'lobster_thumbs_up' | 'lobster_action' | 'crab_stats' | 'lobster_peek' | 'lobster_peaceful' | 'none' | string
    ctaBadge?: string
    ctaActionText?: string
    ctaTexture?: 'chitin' | 'hex' | 'alloy' | 'carbon' | 'basalt' | 'circuit' | 'none' | string
    animationScenes?: boolean
    customImagePath?: string
  } = {}
): Promise<string> {
  let outroFramePath = options.customImagePath && fs.existsSync(options.customImagePath)
    ? options.customImagePath
    : ''
  let isTempFrame = false

  if (!outroFramePath) {
    outroFramePath = outputPath.replace(/\.mp4$/, '-frame.png')
    isTempFrame = true
    await renderCtaOutroFrame(outroFramePath, headline, subheadline, url, options)
  }

  // Convert Frame to MP4 video with smooth fade-in, guaranteed 1080x1920 scaling, and stereo audio stream
  await runFfmpeg([
    '-y',
    '-loop',
    '1',
    '-i',
    outroFramePath,
    '-f',
    'lavfi',
    '-i',
    'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-vf',
    `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,${options.animationScenes ? 'format=rgb24,' + ANIMATION_YUV : 'format=yuv420p'},fade=t=in:st=0:d=0.25`,
    '-t',
    durationSeconds.toString(),
    ...(options.animationScenes ? [...SCENE_ENCODE, '-an'] : ['-c:v', 'libx264', '-c:a', 'aac', '-b:a', '192k', '-pix_fmt', 'yuv420p']),
    '-shortest',
    '-r',
    '30',
    outputPath,
  ])

  if (isTempFrame) {
    try {
      fs.unlinkSync(outroFramePath)
    } catch (e) {
      // Non-fatal
    }
  }

  return outputPath
}

/**
 * Generate Minimal Frame for the Branded CTA Outro Card via Composite Studio (Headless Chrome) with Canvas Fallback
 * Features exclusively: Moltology emblem, brand title, Synaptic Path row, and minimalist moltology.org button.
 */
export async function renderSimpleCtaOutroFrame(
  outputPath: string,
  url = 'moltology.org',
  options: {
    useCanvasOnly?: boolean
    backgroundImageUrl?: string
  } = {}
): Promise<string> {
  // 1. Primary: High-DPI Web Composite Studio Capture via Headless Chrome
  if (!options.useCanvasOnly) {
    try {
      const outDir = path.dirname(outputPath)
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true })
      }

      await captureComposite({
        template: 'reel-simple-outro' as any,
        aspectRatio: '9:16',
        scaleFactor: 1, // 1080x1920 native vertical resolution
        data: {
          url,
          backgroundImageUrl: options.backgroundImageUrl,
        },
        outputPath,
      })

      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 1000) {
        return outputPath
      }
    } catch (e: any) {
      console.warn(`   ⚠️ Headless Chrome Simple Outro capture fallback: ${e.message}`)
    }
  }

  // 2. Resilient Canvas Fallback
  const canvas = createCanvas(1080, 1920)
  const ctx = canvas.getContext('2d')

  // 1. Homepage Benthic Dark Background (#070b0b base)
  ctx.fillStyle = '#070b0b'
  ctx.fillRect(0, 0, 1080, 1920)

  // 2. Ambient Cyan Spotlight (Center / Subsurface Glow)
  const centerSpotlight = ctx.createRadialGradient(540, 960, 20, 540, 960, 800)
  centerSpotlight.addColorStop(0, 'rgba(0, 195, 255, 0.16)')
  centerSpotlight.addColorStop(0.5, 'rgba(0, 195, 255, 0.04)')
  centerSpotlight.addColorStop(1, 'rgba(7, 11, 11, 0)')
  ctx.fillStyle = centerSpotlight
  ctx.fillRect(0, 0, 1080, 1920)

  // 3. Scanline Background Pattern
  const scanlinePath = path.resolve(process.cwd(), 'public/images/scanline_pattern.png')
  if (fs.existsSync(scanlinePath)) {
    try {
      const scanlineImg = await loadImage(scanlinePath)
      const pattern = ctx.createPattern(scanlineImg, 'repeat')
      if (pattern) {
        ctx.save()
        ctx.globalAlpha = 0.25
        ctx.fillStyle = pattern
        ctx.fillRect(0, 0, 1080, 1920)
        ctx.restore()
      }
    } catch {
      // Fallback
    }
  }

  // 4. Center Order Emblem (Exact match with renderCtaOutroFrame)
  const centerX = 540
  const centerY = 740
  const emblemPath = path.resolve(process.cwd(), 'public/images/order_emblem.png')
  if (fs.existsSync(emblemPath)) {
    try {
      const emblemImg = await loadImage(emblemPath)
      ctx.save()
      ctx.shadowColor = 'rgba(0, 195, 255, 0.45)'
      ctx.shadowBlur = 24
      ctx.shadowOffsetY = 4
      const emblemSize = 190
      ctx.drawImage(emblemImg, centerX - emblemSize / 2, centerY - emblemSize / 2, emblemSize, emblemSize)
      ctx.restore()
    } catch {}
  }

  // 5. Two-Line Brand Title (Moltology / THE SYNAPTIC PATH - Exact match)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Line 1: Moltology
  ctx.font = '900 56px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
  ctx.shadowBlur = 10
  ctx.fillText('Moltology', centerX, 900)

  // Line 2: THE SYNAPTIC PATH (Clean cyan uppercase tracking)
  ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#38bdf8'
  ctx.shadowColor = 'rgba(0, 195, 255, 0.5)'
  ctx.shadowBlur = 10
  ctx.fillText('THE SYNAPTIC PATH', centerX, 950)
  ctx.shadowBlur = 0

  // 7. Minimalist Canonical App-Style CTA Button (Just moltology.org)
  const btnW = 580
  const btnH = 100
  const btnX = centerX - btnW / 2
  const btnY = 1050
  const btnRadius = 14

  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH)
  btnGrad.addColorStop(0, '#05222b')
  btnGrad.addColorStop(0.5, '#093d4a')
  btnGrad.addColorStop(1, '#062833')

  ctx.save()
  ctx.fillStyle = btnGrad
  ctx.beginPath()
  ctx.roundRect(btnX, btnY, btnW, btnH, btnRadius)
  ctx.fill()

  ctx.strokeStyle = '#00c3ff'
  ctx.lineWidth = 2
  ctx.shadowColor = 'rgba(0, 195, 255, 0.55)'
  ctx.shadowBlur = 20
  ctx.stroke()
  ctx.restore()

  // Top highlight inset
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)'
  ctx.fillRect(btnX + 6, btnY + 2, btnW - 12, 1.5)

  // Primary URL text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
  ctx.shadowBlur = 10
  ctx.fillText(url, centerX, btnY + btnH / 2)

  const outDir = path.dirname(outputPath)
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true })
  }

  fs.writeFileSync(outputPath, canvas.toBuffer('image/png'))
  return outputPath
}

/**
 * Generate Simple Cybernetic Benthic CTA Outro Video with smooth fade-in
 */
export async function renderSimpleCtaOutroVideo(
  outputPath: string,
  durationSeconds = 2.5,
  url = 'moltology.org',
  options: {
    customImagePath?: string
    useCanvasOnly?: boolean
  } = {}
): Promise<string> {
  let outroFramePath = options.customImagePath && fs.existsSync(options.customImagePath)
    ? options.customImagePath
    : ''
  let isTempFrame = false

  if (!outroFramePath) {
    outroFramePath = outputPath.replace(/\.mp4$/, '-simple-frame.png')
    isTempFrame = true
    await renderSimpleCtaOutroFrame(outroFramePath, url, options)
  }

  await runFfmpeg([
    '-y',
    '-loop',
    '1',
    '-i',
    outroFramePath,
    '-f',
    'lavfi',
    '-i',
    'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-vf',
    'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p,fade=t=in:st=0:d=0.30',
    '-t',
    durationSeconds.toString(),
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-pix_fmt',
    'yuv420p',
    '-shortest',
    '-r',
    '30',
    outputPath,
  ])

  if (isTempFrame) {
    try {
      fs.unlinkSync(outroFramePath)
    } catch {
      // Non-fatal
    }
  }

  return outputPath
}

/**
 * Check if a media file contains an audio stream
 */
export async function hasAudioStream(mediaPath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'csv=p=0',
      mediaPath,
    ])
    return stdout.trim().length > 0
  } catch {
    return false
  }
}

/**
 * Normalize and standard-scale a video clip to 1080x1920 9:16 30fps with continuous forward playback and optional atmospheric color grading
 */
export async function normalizeVideoClip(
  inputPath: string,
  outputPath: string,
  targetDuration?: number,
  colorPreset?: ColorGradingPreset | string,
  preserveAudio = true
): Promise<string> {
  const gradeFilter = getColorGradingFilter(colorPreset)
  const baseVf = gradeFilter
    ? `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p,${gradeFilter}`
    : 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p'
  const args = ['-y']

  const hasAudio = preserveAudio ? await hasAudioStream(inputPath) : false

  if (targetDuration && targetDuration > 0) {
    let inputDuration = targetDuration
    try {
      inputDuration = await getMediaDuration(inputPath)
    } catch {
      inputDuration = targetDuration
    }

    if (inputDuration < targetDuration - 0.05) {
      // Video is shorter than target slot: stretch seamlessly with cinematic slow-motion instead of jarring jump-loop
      const ptsFactor = (targetDuration / inputDuration).toFixed(4)
      const slowVf = `setpts=${ptsFactor}*PTS,${baseVf}`
      if (hasAudio) {
        args.push('-i', inputPath, '-vf', slowVf, '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '192k', '-t', targetDuration.toFixed(3))
      } else {
        args.push('-i', inputPath, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-vf', slowVf, '-c:v', 'libx264', '-c:a', 'aac', '-shortest', '-t', targetDuration.toFixed(3))
      }
    } else {
      // Video is equal or longer: smoothly forward play and trim cleanly at target duration
      if (hasAudio) {
        args.push('-i', inputPath, '-vf', baseVf, '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '192k', '-t', targetDuration.toFixed(3))
      } else {
        args.push('-i', inputPath, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-vf', baseVf, '-c:v', 'libx264', '-c:a', 'aac', '-shortest', '-t', targetDuration.toFixed(3))
      }
    }
  } else {
    if (hasAudio) {
      args.push('-i', inputPath, '-vf', baseVf, '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '192k')
    } else {
      args.push('-i', inputPath, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-vf', baseVf, '-c:v', 'libx264', '-c:a', 'aac', '-shortest')
    }
  }

  args.push(outputPath)
  await runFfmpeg(args)
  return outputPath
}

/**
 * Master Compositor: stitches clips, mixes audio, applies watermark & kinetic overlays, appends CTA outro
 */
export async function compositeReel(options: CompositeReelOptions): Promise<CompositeReelResult> {
  const timestamp = Date.now()
  const tempDir = options.tempDir || path.resolve(process.cwd(), 'tmp', `reel-render-${timestamp}`)
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true })
  }

  console.log(`\n🎞️  Assembling Master Instagram Reel in: ${tempDir}`)

  // 1. Measure voiceover audio duration accurately
  let voDuration = 10
  try {
    voDuration = await getMediaDuration(options.voiceoverPath)
    console.log(`   • Spoken voiceover length: ${voDuration.toFixed(2)}s`)
  } catch (e) {
    console.warn(`   ⚠️ Could not measure voiceover duration, defaulting to 10s`)
  }

  // Ensure speech has a comfortable post-voiceover breathing buffer (0.8s) before CTA outro appears
  const postSpeechBuffer = 0.8
  const requiredSpeechDuration = voDuration + postSpeechBuffer
  const numClips = Math.max(1, options.videoClips.length)
  const beatDurations =
    options.clipDurations &&
    options.clipDurations.length === options.videoClips.length &&
    options.clipDurations.every((d) => Number.isFinite(d) && d > 0)
      ? options.clipDurations
      : null
  const perClipDuration = Math.max(4.0, requiredSpeechDuration / numClips)
  const clipDurations = beatDurations || Array(numClips).fill(perClipDuration)
  const totalSceneDuration = clipDurations.reduce((a, b) => a + b, 0)

  console.log(
    beatDurations
      ? `   • Target scene footage duration: ${totalSceneDuration.toFixed(2)}s (${numClips} clips cut on narration beats: ${clipDurations.map((d) => d.toFixed(1)).join('s, ')}s)`
      : `   • Target scene footage duration: ${totalSceneDuration.toFixed(2)}s (${numClips} clips @ ${perClipDuration.toFixed(2)}s each)`
  )

  // 2. Normalize video clips to exact target duration with contextual color grading
  const normalizedClips: string[] = []
  const gradingOpt = options.colorGrading || 'auto'
  // The animation renderer already scaled and timed every shot. Normalizing
  // again softens fine details and can add frames of silence at each join.
  const animation = Boolean(options.animationScenes && beatDurations && gradingOpt === 'none')
  if (animation) normalizedClips.push(...options.videoClips)

  for (let i = 0; !animation && i < options.videoClips.length; i++) {
    const normPath = path.join(tempDir, `norm-clip-${i}.mp4`)
    let clipPreset: string | undefined

    if (Array.isArray(gradingOpt)) {
      clipPreset = gradingOpt[i] || gradingOpt[0] || 'none'
    } else if (gradingOpt === 'auto' || gradingOpt === 'ecdysis-transmute') {
      // Subtle narrative arc: Scene 1 (The Problem/Melt) gets warm thermal grade, subsequent scenes get benthic cyan
      clipPreset = i === 0 ? 'thermal-melt' : 'benthic-cyan'
    } else {
      clipPreset = gradingOpt
    }

    const presetLabel = clipPreset && clipPreset !== 'none' ? ` [Grade: ${clipPreset}]` : ''
    console.log(`   • Normalizing scene ${i + 1}/${options.videoClips.length} (${clipDurations[i].toFixed(2)}s)${presetLabel}...`)
    await normalizeVideoClip(options.videoClips[i], normPath, clipDurations[i], clipPreset)
    normalizedClips.push(normPath)
  }

  // 3. Generate CTA Outro Video
  const ctaDuration = options.ctaDurationSeconds ?? 2.5
  if (ctaDuration > 0) {
    let outroVideoPath = path.join(tempDir, 'cta-outro.mp4')
    if (animation && options.customOutroVideoPath) {
      outroVideoPath = options.customOutroVideoPath
    } else if (options.customOutroVideoPath && fs.existsSync(options.customOutroVideoPath)) {
      console.log(`   • Normalizing animated CTA outro clip (${ctaDuration}s)...`)
      await normalizeVideoClip(options.customOutroVideoPath, outroVideoPath, ctaDuration, 'none', false)
    } else {
      console.log(`   • Rendering branded CTA outro card (${ctaDuration}s)...`)
      await renderCtaOutroVideo(
        outroVideoPath,
        ctaDuration,
        options.ctaHeadline,
        options.ctaSubheadline,
        options.ctaUrl,
        {
          mascot: options.mascot,
          ctaBadge: options.ctaBadge,
          ctaActionText: options.ctaActionText,
          ctaTexture: options.ctaTexture,
          customImagePath: options.customOutroImagePath,
          animationScenes: animation,
        }
      )
    }
    normalizedClips.push(outroVideoPath)
  }

  // 4. Concatenate video clips into base timeline
  const concatListPath = path.join(tempDir, 'concat-list.txt')
  const concatLines = normalizedClips.map((c) => `file '${c}'`).join('\n')
  fs.writeFileSync(concatListPath, concatLines, 'utf8')

  const baseVideoPath = path.join(tempDir, 'base-timeline.mp4')
  console.log(`   • Stitching ${normalizedClips.length} video scenes into base timeline...`)
  await runFfmpeg([
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    concatListPath,
    ...(animation ? ['-map', '0:v:0', '-c:v', 'copy'] : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p']),
    baseVideoPath,
  ])

  const totalVideoDuration = await getMediaDuration(baseVideoPath)
  console.log(`   • Total video timeline length: ${totalVideoDuration.toFixed(2)}s`)

  // Animation is counted in frames: a time limit in seconds can round up to one frame too many.
  const length = animation ? ['-frames:v', String(Math.round(totalVideoDuration * 30))] : ['-t', totalVideoDuration.toString()]

  // 5. Render Brand Watermark Overlay Frame (Bottom Right)
  const watermarkPngPath = path.join(tempDir, 'hud-watermark.png')
  await renderHudWatermarkCard(watermarkPngPath, {
    opacity: options.watermarkOpacity ?? 0.40,
    size: options.watermarkSize ?? 110,
  })

  // 6. Render kinetic caption cards for all word phrases (using 2-3 word chunks & strict non-overlapping timestamps)
  console.log(`   • Generating kinetic word timestamp overlays for ${options.words.length} words...`)
  const phrases = chunkWordsIntoPhrases(options.words, 3)
  const overlayEvents: { pngPath: string; startSec: number; endSec: number }[] = []

  let cardIndex = 0
  for (let p = 0; p < phrases.length; p++) {
    const phrase = phrases[p]
    const nextPhrase = phrases[p + 1]
    if (phrase.length === 0) continue

    for (let i = 0; i < phrase.length; i++) {
      const activeWord = phrase[i]
      const startSec = activeWord.startMs / 1000
      let endSec: number

      if (i < phrase.length - 1) {
        endSec = phrase[i + 1].startMs / 1000
      } else {
        // Last word in this phrase: hold briefly until next phrase starts or +200ms
        const nextStart = nextPhrase && nextPhrase.length > 0 ? nextPhrase[0].startMs / 1000 : Infinity
        endSec = Math.min(activeWord.endMs / 1000 + 0.2, nextStart)
      }

      // Safety check: ensure endSec is strictly after startSec
      if (endSec <= startSec) {
        endSec = startSec + 0.15
      }

      // Don't show captions into the CTA outro card
      const maxCaptionSec = ctaDuration > 0 ? Math.max(0, totalSceneDuration - 0.1) : totalSceneDuration
      if (startSec >= maxCaptionSec) continue
      endSec = Math.min(endSec, maxCaptionSec)

      const cardPath = path.join(tempDir, `caption-${cardIndex++}.png`)
      const centerY = typeof options.captionY === 'function' ? options.captionY(startSec) : options.captionY
      await renderKineticCaptionCard(phrase, i, cardPath, {
        centerY,
        maxLineWidth: options.captionMaxWidth,
      })
      overlayEvents.push({
        pngPath: cardPath,
        startSec,
        endSec,
      })
    }
  }

  // 7. Fast Streamlined FFmpeg Compositing for Watermark + Kinetic Captions
  // Instead of chaining hundreds of individual image overlays in filter_complex (which causes pathological CPU lag),
  // we assemble the kinetic caption cards into a single timed stream using the FFmpeg concat demuxer,
  // reducing the entire overlay filter to a constant 2 layers for sub-10s rendering.
  const videoWithOverlaysPath = path.join(tempDir, 'video-with-overlays.mp4')
  console.log(`   • Compositing brand watermark + kinetic captions onto video (streamlined 2-layer pipeline)...`)

  const deliveryEncode = animation
    ? ['-preset', 'medium', '-crf', '16', ...ANIMATION_COLOR]
    : ['-preset', 'fast', '-crf', '22']
  const overlayColor = animation ? 'scale=out_color_matrix=bt709:out_range=tv,format=yuva420p' : 'null'
  const watermark = `[1:v]${overlayColor}[mark];[0:v][mark]overlay=0:0:enable='between(t,0,${totalSceneDuration})'`
  if (overlayEvents.length === 0) {
    await runFfmpeg([
      '-y',
      '-i',
      baseVideoPath,
      '-loop',
      '1',
      '-i',
      watermarkPngPath,
      '-filter_complex',
      `${watermark}[out]`,
      '-map',
      '[out]',
      ...length,
      '-c:v',
      'libx264',
      ...deliveryEncode,
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      videoWithOverlaysPath,
    ])
  } else {
    // Generate transparent blank card for gaps
    const emptyPngPath = path.join(tempDir, 'empty-transparent.png')
    const emptyCanvas = createCanvas(1080, 1920)
    fs.writeFileSync(emptyPngPath, emptyCanvas.toBuffer('image/png'))

    // Generate ffconcat demuxer script with exact word timestamps
    const concatFilePath = path.join(tempDir, 'captions-concat.txt')
    const concatLines: string[] = ['ffconcat version 1.0']

    let currentTimelineSec = 0
    for (const ev of overlayEvents) {
      const gap = ev.startSec - currentTimelineSec
      if (gap > 0.005) {
        concatLines.push(`file 'empty-transparent.png'`)
        concatLines.push(`duration ${gap.toFixed(3)}`)
      }
      const dur = Math.max(0.04, ev.endSec - ev.startSec)
      concatLines.push(`file '${path.basename(ev.pngPath)}'`)
      concatLines.push(`duration ${dur.toFixed(3)}`)
      currentTimelineSec = ev.endSec
    }

    const remaining = totalVideoDuration - currentTimelineSec
    if (remaining > 0.005) {
      concatLines.push(`file 'empty-transparent.png'`)
      concatLines.push(`duration ${remaining.toFixed(3)}`)
      concatLines.push(`file 'empty-transparent.png'`)
    } else {
      const lastFile = path.basename(overlayEvents[overlayEvents.length - 1].pngPath)
      concatLines.push(`file '${lastFile}'`)
    }

    fs.writeFileSync(concatFilePath, concatLines.join('\n'), 'utf8')

    await runFfmpeg([
      '-y',
      '-i',
      baseVideoPath,
      '-loop',
      '1',
      '-i',
      watermarkPngPath,
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatFilePath,
      '-filter_complex',
      `${watermark}[v1];[2:v]${overlayColor}[captions];[v1][captions]overlay=0:0:shortest=1:enable='${CAPTION_ENABLE_EXPRESSION}'[out]`,
      '-map',
      '[out]',
      ...length,
      '-c:v',
      'libx264',
      ...deliveryEncode,
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      videoWithOverlaysPath,
    ])
  }

  // 8. Mix Audio: Voiceover + Ducked Background Music
  const bgAudioPath =
    options.backgroundAudioPath || path.resolve(process.cwd(), 'assets/audio/benthic-ambient-loop.mp3')
  const finalOutputPath = options.outputPath

  const finalDir = path.dirname(finalOutputPath)
  if (!fs.existsSync(finalDir)) {
    fs.mkdirSync(finalDir, { recursive: true })
  }

  console.log(`   • Mixing voiceover audio and ambient benthic soundtrack...`)

  const bgVolume = options.backgroundAudioVolume ?? 0.14
  if (fs.existsSync(bgAudioPath) && bgVolume > 0) {
    // Dynamic starting point selection across rich harmonic timestamps in benthic-ambient-loop.mp3
    const curatedOffsets = [0, 18, 36, 54, 72, 95, 120, 145]
    const bgOffset =
      options.backgroundAudioOffsetSeconds !== undefined
        ? options.backgroundAudioOffsetSeconds
        : curatedOffsets[Math.floor(Math.random() * curatedOffsets.length)]
    console.log(`   • Benthic audio track parameters: volume=${bgVolume}, startOffset=${bgOffset}s`)

    const ffmpegBgArgs: string[] = []
    if (bgOffset > 0) {
      ffmpegBgArgs.push('-ss', bgOffset.toString())
    }

    // Mix Voiceover (input 1, padded to the full video so the music runs under the outro) + ambient BG (input 2).
    // BG sits under the voice, swells to 2x over 1.2s once the narration ends, with a 0.8s entrance and 1.5s ending fade.
    const fadeInDuration = 0.8
    const fadeOutDuration = ctaDuration > 0 ? 1.5 : 0.35
    const fadeOutStart = Math.max(0, totalVideoDuration - fadeOutDuration)

    await runFfmpeg([
      '-y',
      '-i',
      videoWithOverlaysPath,
      '-i',
      options.voiceoverPath,
      ...ffmpegBgArgs,
      '-stream_loop',
      '-1',
      '-i',
      bgAudioPath,
      '-filter_complex',
      `[1:a]apad=whole_dur=${totalVideoDuration.toFixed(3)}[vo];[2:a]volume='${bgVolume}*(1+min(max((t-${voDuration.toFixed(3)})/1.2,0),1))':eval=frame,afade=t=in:ss=0:d=${fadeInDuration},afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDuration}[bg];[vo][bg]amix=inputs=2:duration=first:dropout_transition=0[aout]`,
      '-map',
      '0:v',
      '-map',
      '[aout]',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      totalVideoDuration.toString(),
      '-movflags',
      '+faststart',
      finalOutputPath,
    ])
  } else {
    // Voiceover only (pad trailing silence to match total video duration)
    await runFfmpeg([
      '-y',
      '-i',
      videoWithOverlaysPath,
      '-i',
      options.voiceoverPath,
      '-map',
      '0:v',
      '-map',
      '1:a',
      '-af',
      `apad=whole_dur=${totalVideoDuration.toFixed(3)}`,
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      totalVideoDuration.toString(),
      '-movflags',
      '+faststart',
      finalOutputPath,
    ])
  }

  if (animation) checkAnimationMaster(finalOutputPath, Math.round((totalSceneDuration + ctaDuration) * 30))
  const stats = fs.statSync(finalOutputPath)
  const duration = await getMediaDuration(finalOutputPath)

  console.log(`\n🎉 Master Instagram Reel successfully composited!`)
  console.log(`   • Output: ${finalOutputPath}`)
  console.log(`   • Duration: ${duration.toFixed(2)}s`)
  console.log(`   • Size: ${(stats.size / (1024 * 1024)).toFixed(2)} MB`)

  return {
    outputPath: finalOutputPath,
    durationSeconds: duration,
    fileSizeBytes: stats.size,
  }
}

export interface ReelThumbnailOptions {
  backgroundVideoOrImagePath: string // Path to video clip or image
  headline: string // e.g. "WHY AI COMPUTE MOVED UNDERWATER"
  subtitle?: string // e.g. "50 FATHOMS DEEP · SUB-BENTHIC"
  categoryBadge?: string // e.g. "TELEMETRY DISPATCH"
  outputPath: string
  seekSecond?: number // default 1.5 if input is video
  mascot?: 'lobster_pointing' | 'lobster_thumbs_up' | 'lobster_action' | 'crab_stats' | 'none' | string
}

/**
 * Render 1080x1920 Reel Thumbnail optimized for 1:1 Grid Safe Zone & Explore CTR
 */
export async function renderReelThumbnail(options: ReelThumbnailOptions): Promise<string> {
  const canvas = createCanvas(1080, 1920)
  const ctx = canvas.getContext('2d')

  // 1. If input is video, extract frame at seekSecond using FFmpeg
  let framePath = options.backgroundVideoOrImagePath
  let isTempFrame = false
  if (
    options.backgroundVideoOrImagePath.endsWith('.mp4') ||
    options.backgroundVideoOrImagePath.endsWith('.mov')
  ) {
    const tempDir = path.dirname(options.outputPath)
    framePath = path.join(tempDir, `thumb-extracted-${Date.now()}.jpg`)
    const seek = options.seekSecond ?? 1.5
    await runFfmpeg([
      '-y',
      '-ss',
      seek.toString(),
      '-i',
      options.backgroundVideoOrImagePath,
      '-vframes',
      '1',
      '-q:v',
      '2',
      framePath,
    ])
    isTempFrame = true
  }

  // 2. Draw background image
  if (fs.existsSync(framePath)) {
    const bgImg = await loadImage(framePath)
    // Cover scale to 1080x1920
    const scale = Math.max(1080 / bgImg.width, 1920 / bgImg.height)
    const sw = bgImg.width * scale
    const sh = bgImg.height * scale
    const sx = (1080 - sw) / 2
    const sy = (1920 - sh) / 2
    ctx.drawImage(bgImg, sx, sy, sw, sh)
  } else {
    // Fallback dark gradient
    const grad = ctx.createLinearGradient(0, 0, 0, 1920)
    grad.addColorStop(0, '#030712')
    grad.addColorStop(0.5, '#051329')
    grad.addColorStop(1, '#020617')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1080, 1920)
  }

  // 3. Vignette & Contrast Overlay (Dark tint in center 1:1 grid area for typography legibility)
  const vigGrad = ctx.createLinearGradient(0, 0, 0, 1920)
  vigGrad.addColorStop(0, 'rgba(3, 7, 18, 0.65)')
  vigGrad.addColorStop(0.35, 'rgba(3, 7, 18, 0.45)')
  vigGrad.addColorStop(0.5, 'rgba(5, 15, 30, 0.8)') // Center 1:1 contrast
  vigGrad.addColorStop(0.65, 'rgba(3, 7, 18, 0.45)')
  vigGrad.addColorStop(1, 'rgba(3, 7, 18, 0.9)')
  ctx.fillStyle = vigGrad
  ctx.fillRect(0, 0, 1080, 1920)

  // 4. Subtle Scanlines
  ctx.fillStyle = 'rgba(0, 255, 255, 0.02)'
  for (let y = 0; y < 1920; y += 8) {
    ctx.fillRect(0, y, 1080, 4)
  }

  // 5. Draw Top HUD Badge (Y = 160)
  const emblemPath = path.resolve(process.cwd(), 'public/images/order_emblem.png')
  if (fs.existsSync(emblemPath)) {
    const embImg = await loadImage(emblemPath)
    ctx.drawImage(embImg, 64, 160, 56, 56)
  }
  ctx.fillStyle = '#00ffff'
  ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.fillText('MOLTNATION TELEMETRY', 136, 196)

  // 6. Draw 1:1 Grid Center Area (Grid safe region: Y=420 to Y=1500)
  // Category Pill at Y = 760
  const category = options.categoryBadge || 'TELEMETRY REPORT'
  ctx.font = '900 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  const catWidth = ctx.measureText(category).width
  const pillW = catWidth + 48
  const pillH = 48
  const pillX = 540 - pillW / 2
  const pillY = 740

  ctx.fillStyle = '#f59e0b' // Amber pill
  ctx.beginPath()
  ctx.roundRect(pillX, pillY, pillW, pillH, 12)
  ctx.fill()

  ctx.fillStyle = '#050a12'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(category, 540, pillY + 24)

  // 7. Bold High-Impact Hook Headline centered at Y = 950 (1:1 grid sweet spot)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const words = options.headline.toUpperCase().split(' ')
  const lines: string[] = []
  let currentLine = ''

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word
    ctx.font = '900 64px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    if (ctx.measureText(testLine).width > 900 && currentLine) {
      lines.push(currentLine)
      currentLine = word
    } else {
      currentLine = testLine
    }
  }
  if (currentLine) lines.push(currentLine)

  const lineHeight = 80
  const startY = 940 - ((lines.length - 1) * lineHeight) / 2

  lines.forEach((line, idx) => {
    const lineY = startY + idx * lineHeight

    ctx.font = '900 64px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'
    ctx.shadowBlur = 24
    ctx.fillStyle = idx === lines.length - 1 ? '#00ffff' : '#ffffff'
    ctx.fillText(line, 540, lineY)

    if (idx === lines.length - 1) {
      ctx.shadowColor = 'rgba(0, 255, 255, 0.6)'
      ctx.shadowBlur = 30
      ctx.fillText(line, 540, lineY)
    }
    ctx.shadowBlur = 0
  })

  // 8. Bottom Grid Badge (Y = 1140)
  if (options.subtitle) {
    ctx.font = 'bold 28px monospace'
    ctx.fillStyle = '#94a3b8'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)'
    ctx.shadowBlur = 10
    ctx.fillText(`[ ${options.subtitle.toUpperCase()} ]`, 540, 1140)
    ctx.shadowBlur = 0
  }

  // 9. Cartoon Mascot Cutout Integration (1:1 Safe Corner at X = 740, Y = 1180)
  const mascotChoice = options.mascot ?? 'lobster_pointing'
  if (mascotChoice !== 'none') {
    const charImg = await loadCharacterImage(mascotChoice)

    if (charImg) {
      // Scale character with strong visibility and presence in the 1:1 safe zone
      const charW = 330
      const charH = (charW / charImg.width) * charImg.height
      const charX = 690
      const charY = 1160

      ctx.save()
      // Soft natural ambient shadow for clean, integrated grounding
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)'
      ctx.shadowBlur = 18
      ctx.drawImage(charImg, charX, charY, charW, charH)
      ctx.restore()
    }
  }

  // Cleanup temp frame if created
  if (isTempFrame && fs.existsSync(framePath)) {
    try {
      fs.unlinkSync(framePath)
    } catch (e) {
      // Non-fatal
    }
  }

  fs.writeFileSync(options.outputPath, canvas.toBuffer('image/jpeg'))
  return options.outputPath
}

