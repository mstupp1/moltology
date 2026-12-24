import { PerspectiveCamera, WebGLRenderer, MathUtils } from 'three'
import { CAMERA_DISTANCE, createOracleScene } from '../../../src/components/ai/SynapticEntityCanvas'
import { createCoreMotion } from '../../../src/components/ai/synaptic-core-motion'
import type { WordBoundaryEvent } from '../tts-engine'
import type { Stage } from './timing'

const amber = '#ffc063'
const paper = '#fff6df'
const tau = Math.PI * 2
const ease = MathUtils.smoothstep

async function loadImage(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

export async function setup(
  stage: Stage,
  fps: number,
  font: string,
  logo: string,
  levels: number[],
  sticker: string,
  openingCast?: string,
  titlePosition: 'top' | 'upper' | 'lower' = 'top',
) {
  document.fonts.add(await new FontFace('Space', 'url(' + font + ')').load())
  const hook = await loadImage(sticker)
  const castImg = openingCast ? await loadImage(openingCast) : null
  const emblem = await loadImage(logo)
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const c = canvas.getContext('2d', { alpha: false })!
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  const renderer = new WebGLRenderer({ alpha: true, antialias: true })
  renderer.setSize(canvas.width, canvas.height)
  const camera = new PerspectiveCamera(52, 1, 0.1, 20)
  camera.position.z = CAMERA_DISTANCE
  const motion = createCoreMotion()
  const { scene, uniforms, update } = createOracleScene(false, motion)
  uniforms.uRadius.value = 1.47
  uniforms.uHaloRadius.value = 1.29
  const words = stage.phrases.flat()
  const sky = c.createRadialGradient(510, 820, 60, 510, 820, 1050)
  sky.addColorStop(0, '#0b3451')
  sky.addColorStop(0.62, '#04182b')
  sky.addColorStop(1, '#01060e')

  function line(group: WordBoundaryEvent[], size: number, y: number, ms: number, ink: string, accent: string) {
    c.font = size + 'px Space'
    const gap = c.measureText(' ').width
    const widths = group.map(w => c.measureText(w.word).width)
    const span = widths.reduce((a, b) => a + b) + gap * (group.length - 1)
    if (span > 810) throw Error('Shorten caption: ' + group.map(w => w.word).join(' '))
    let x = 510 - span / 2
    group.forEach((w, i) => {
      const center = x + widths[i] / 2
      if (ink === 'white') {
        c.strokeStyle = '#01060e'
        c.lineWidth = 10
        c.lineJoin = 'round'
        c.strokeText(w.word, center, y)
      }
      c.fillStyle = w.startMs <= ms && ms < w.endMs ? accent : ink
      c.fillText(w.word, center, y)
      x += widths[i] + gap
    })
  }

  // Keep compound words together and settle line breaks before the first frame.
  const rows: WordBoundaryEvent[][] = [[]]
  c.font = '82px Space'
  for (const word of stage.question) {
    const row = rows.at(-1)!
    if (row.at(-1)?.word.endsWith('-')) {
      const first = row.at(-1)!
      first.word += word.word
      first.endMs = word.endMs
    } else row.push({ ...word })
    if (c.measureText(row.map(w => w.word).join(' ')).width > 748) rows.push([row.pop()!])
  }
  if (rows.length > 4 || rows.some(row => !row.length)) throw Error('Shorten the question for the square crop.')

  function letter(ms: number) {
    const age = ms - stage.question[0].startMs
    c.save()
    c.translate(510, 680 + 22 * (1 - ease(age, 0, 320)))
    c.rotate(-0.016 * (1 - ease(age, 0, 440)))
    c.shadowBlur = 52
    c.shadowColor = '#0009'
    c.fillStyle = paper
    c.beginPath()
    c.roundRect(-446, -268, 892, 536, 14)
    c.fill()
    c.shadowBlur = 0
    c.strokeStyle = '#ba914e'
    c.lineWidth = 2
    c.strokeRect(-430, -252, 860, 504)
    c.translate(-510, -680)
    rows.forEach((r, i) => line(r, 82, 680 + (i - (rows.length - 1) / 2) * 91, ms, '#08223a', '#a3430e'))
    c.restore()

    c.save()
    c.translate(510, 949)
    c.fillStyle = '#10243a'
    c.strokeStyle = amber
    c.lineWidth = 4
    c.beginPath()
    c.arc(0, 0, 51, 0, tau)
    c.fill()
    c.stroke()
    for (let i = 0; i < 12; i++) {
      c.rotate(tau / 12)
      c.fillStyle = amber
      c.fillRect(-1.5, -46, 3, 5)
    }
    c.rotate(ease(ms, stage.question[0].startMs, stage.start) * tau * 2 / 3)
    c.beginPath()
    c.moveTo(-19, 0)
    c.lineTo(0, 0)
    c.lineTo(0, -36)
    c.stroke()
    c.restore()
  }

  const openerCoreY = titlePosition === 'lower' ? 740 : 1310
  const openerCoreSize = titlePosition === 'lower' ? 1120 : 1020
  let y = openerCoreY
  let size = openerCoreSize
  let previous = -1
  let warmth = 0
  return async (index: number, asset?: string) => {
    const t = index / fps
    const ms = t * 1000
    const opening = ms < stage.start
    const reading = ms >= stage.question[0].startMs
    const closing = ms >= stage.outro
    const cue = stage.exhibits.find(e => index >= e.start && index < e.end)
    const projected = cue && cue.mode !== 'full'
    const word = words.findIndex(w => ms >= w.startMs && ms < w.endMs)
    const hit = word >= 0 && previous !== word
    previous = word
    const thinking = ease(ms, stage.start - 720, stage.start) * (1 - ease(ms, stage.start, stage.start + 300))
    const energy = opening ? 0 : levels[index] ?? 0
    warmth = MathUtils.damp(warmth, projected ? 0.55 : closing ? 0.12 : 0.28 * energy, 4, 1 / fps)
    if (cue?.start === index || (hit && word > 0 && words[word - 1].isSentenceEnd)) {
      motion.press(0, cue ? -0.8 : 0.22)
      motion.release()
    }
    motion.point(Math.sin(t * 1.5) * 0.38, projected ? -1 : opening ? 1 : 0)
    update({
      lifecycle: opening ? thinking ? 'thinking' : 'typing' : closing ? 'idle' : 'streaming',
      contentMode: 'prose', typingIntensity: 0, thinkingTension: thinking, pulseEnergy: energy,
      streamVelocity: energy, synapseFlash: hit ? 1 : 0, colorShift: warmth,
      totalCharsStreamed: words.filter(w => w.startMs <= ms).length, lastChunkDelta: '',
    }, 1 / fps, false)
    y = MathUtils.damp(y, !reading ? openerCoreY : opening ? 1300 : projected ? 498 : 764, 12, 1 / fps)
    size = MathUtils.damp(size, !reading ? openerCoreSize : opening ? 660 : projected ? 546 : 1040, 11, 1 / fps)
    c.fillStyle = sky
    c.fillRect(0, 0, 1080, 1920)
    for (let j = 1; j <= 180; j++) {
      c.fillStyle = j % 9 === 0 ? '#ffd28780' : '#a7e4ff4d'
      c.beginPath()
      c.arc((j * 733.7) % 1080 + Math.sin(t + j) * 9, (j * 317.21 + 1920 - t * (2 + j % 8)) % 1920, 0.7 + j % 3, 0, tau)
      c.fill()
    }
    if (cue?.mode !== 'full') {
      // Frame the Core with the camera so flares and ripples can spread across
      // the whole portrait instead of being cropped by a moving square layer.
      camera.setViewOffset(size, size, size / 2 - 510, size / 2 - y, canvas.width, canvas.height)
      uniforms.uPixelRatio.value = size / canvas.width
      renderer.render(scene, camera)
      c.drawImage(renderer.domElement, 0, 0)
    }
    if (cue && asset) {
      const img = await loadImage(asset)
      const inset = cue.mode === 'inset'
      const full = cue.mode === 'full'
      const w = full ? 1080 : 846
      const h = full ? 1920 : inset ? 476 : 488
      const scale = (cue.mode === 'prop' ? Math.min : Math.max)(w / img.width, h / img.height)
      const progress = (index - cue.start) / (cue.end - cue.start)
      c.save()
      c.translate(full ? 540 : 510, full ? 960 : 965)
      if (!full) {
        const k = ease(progress, 0, 0.08) * (1 - ease(progress, 0.92, 1))
        c.globalAlpha = k
        c.scale(0.91 + 0.09 * k, 0.91 + 0.09 * k)
        if (!inset) c.rotate(Math.sin(progress * tau) * 0.1)
      }
      c.beginPath()
      c.roundRect(-w / 2, -h / 2, w, h, inset ? 26 : 0)
      if (inset) {
        c.strokeStyle = amber
        c.lineWidth = 6
        c.stroke()
      }
      c.clip()
      c.scale(scale, scale)
      c.drawImage(img, -img.width / 2, -img.height / 2)
      c.restore()
    }
    if (!reading) {
      if (castImg) {
        const targetH = titlePosition === 'lower' ? 760 : 820
        const scale = Math.min(targetH / castImg.height, 840 / castImg.width)
        const drawW = castImg.width * scale
        const drawH = castImg.height * scale
        const drawY = titlePosition === 'lower' ? 360 : 960
        c.save()
        c.shadowBlur = 40
        c.shadowColor = 'rgba(0,0,0,0.55)'
        c.drawImage(castImg, 510 - drawW / 2, drawY, drawW, drawH)
        c.restore()
      }
      c.drawImage(hook, 0, 0)
    } else if (opening) {
      letter(ms)
      c.font = '34px Space'
      c.fillStyle = '#bde9fa'
      const source = { submission: 'A reader writes', forum: 'From the forum', editorial: 'This week’s question' }
      c.fillText(source[stage.source], 510, 1045)
    }
    if (reading && !projected && cue?.mode !== 'full' && !closing) {
      c.drawImage(emblem, 473, 198, 74, 74)
      c.font = '36px Space'
      c.fillStyle = amber
      c.fillText('Ask the Oracle  ·  ' + String(stage.episode).padStart(2, '0'), 510, 322)
    }
    if (closing) {
      c.drawImage(emblem, 455, 211, 110, 110)
      c.fillStyle = paper
      c.font = '66px Space'
      c.fillText('Ask the Oracle at', 510, 1180)
      c.fillStyle = amber
      c.font = '92px Space'
      c.fillText('moltology.org', 510, 1284)
    } else if (!opening) {
      const group = stage.phrases.find((g, i) => ms >= g[0].startMs &&
        ms < Math.min(stage.phrases[i + 1]?.[0].startMs ?? stage.outro, g.at(-1)!.endMs + 320))
      if (group) line(group, 66, projected ? 1342 : 1180, ms, 'white', amber)
      if (cue?.mode !== 'full') {
        c.fillStyle = '#9cdfff'
        for (let j = -22; j <= 22; j++) {
          const amp = 3 + 33 * energy * Math.cos(j / 15) * (0.6 + 0.4 * Math.sin(t * 18 + j * 2))
          c.fillRect(507 + j * 12, (projected ? 1472 : 1325) - amp, 6, amp * 2)
        }
      }
    }
    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
  }
}
