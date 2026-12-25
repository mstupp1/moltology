/**
 * When each word and each sound in a voice take is really said. The voice service only times whole
 * phrases, so its word times are an even split by letter count: up to half a second off, which puts
 * captions, gestures and stressed-word nods on the wrong word. This lines the script's phones
 * (phonemes.ts) up with the audio itself: a search over every way of cutting the take into those
 * phones, scored by how well each cut fits (hiss for S, a dip for T, low hum for M, loud and open for
 * vowels), by the shapes Rhubarb heard, and by how long each sound usually lasts. It runs offline in
 * well under a second, needs no model, and gives the same answer every time.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { WordBoundaryEvent } from '../tts-engine'
import type { MouthCue } from './lipsync'
import { PHONES, phonesOf, type Phone, type PhoneClass } from './phonemes'

const execFileAsync = promisify(execFile)
const RATE = 16000
/** Steps of the search, in seconds. */
const HOP = 0.01
const FFT = 512

export interface TimedPhone extends Phone {
  start: number
  end: number
  /** Index of the word it belongs to. */
  word: number
}

export interface Alignment {
  phones: TimedPhone[]
  words: { start: number; end: number }[]
  /** Average misfit per step: about 0.5 on a good take, over 1 when the audio is not this script. */
  cost: number
}

/** What the search listens to, per 10 ms step. */
export interface Features {
  /** Loudness, 0 (the take's quiet) to 1 (its loudest). */
  loud: number[]
  /** Share of the sound above 3 kHz (hiss) and below 500 Hz (hum). */
  hiss: number[]
  hum: number[]
  /** How much the sound changes at the start of this step, 0..1. */
  change: number[]
}

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const step = (-2 * Math.PI) / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(step * k)
        const s = Math.sin(step * k)
        const a = i + k
        const b = a + len / 2
        const x = re[b] * c - im[b] * s
        const y = re[b] * s + im[b] * c
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
    }
  }
}

export function featuresOf(samples: Int16Array, rate = RATE): Features {
  const hop = Math.round(rate * HOP)
  const steps = Math.floor(samples.length / hop)
  const window = Float64Array.from({ length: 400 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 399))
  const db: number[] = []
  const hiss: number[] = []
  const hum: number[] = []
  const bands: number[][] = []
  const re = new Float64Array(FFT)
  const im = new Float64Array(FFT)
  // Twelve bands, evenly spaced to the ear, for hearing where one sound turns into the next.
  const edges = Array.from({ length: 13 }, (_, i) => Math.round(((700 * (10 ** ((i * 2840) / 12 / 2595) - 1)) / rate) * FFT))
  for (let t = 0; t < steps; t++) {
    re.fill(0)
    im.fill(0)
    const from = t * hop + hop / 2 - 200
    for (let i = 0; i < 400; i++) re[i] = ((samples[from + i] ?? 0) / 32768) * window[i]
    fft(re, im)
    let total = 1e-9
    let high = 0
    let low = 0
    const band = new Array<number>(12).fill(1e-7)
    for (let k = 1; k < FFT / 2; k++) {
      const p = re[k] ** 2 + im[k] ** 2
      const hz = (k * rate) / FFT
      total += p
      if (hz > 3000) high += p
      if (hz < 500) low += p
      const b = edges.findIndex((e, i) => i > 0 && k < e) - 1
      if (b >= 0) band[b] += p
    }
    db.push(10 * Math.log10(total))
    hiss.push(high / total)
    hum.push(low / total)
    bands.push(band.map((v) => Math.log10(v)))
  }
  const sorted = [...db].sort((a, b) => a - b)
  const top = sorted[Math.floor(sorted.length * 0.95)] ?? 0
  // A clean voice take falls to digital silence; 45 dB under the loud parts is already quiet.
  const floor = Math.max(sorted[Math.floor(sorted.length * 0.03)] ?? 0, top - 45)
  const loud = db.map((v) => Math.min(1, Math.max(0, (v - floor) / Math.max(top - floor, 6))))
  const flux = bands.map((_, t) => {
    const a = bands[Math.max(0, t - 2)]
    const b = bands[Math.min(steps - 1, t + 1)]
    return Math.sqrt(a.reduce((s, v, i) => s + (b[i] - v) ** 2, 0) / 12)
  })
  const most = Math.max(1e-6, [...flux].sort((a, b) => a - b)[Math.floor(steps * 0.95)] ?? 1)
  return { loud, hiss, hum, change: flux.map((v) => Math.min(1, v / most)) }
}

/** How badly a step of audio fits each kind of sound (0 a good fit). */
const MISFIT: Record<PhoneClass | 'quiet' | 'fade', (loud: number, hiss: number, hum: number) => number> = {
  quiet: (loud) => Math.max(0, loud - 0.12) * 5,
  // At a comma or a full stop the voice trails off, so the tail of the fade still counts as the pause.
  fade: (loud) => Math.max(0, loud - 0.3) * 5,
  vowel: (loud, hiss) => 1.9 * Math.max(0, 0.85 - loud) + 2.2 * hiss,
  fricative: (loud, hiss) => 2 * Math.max(0, 0.75 - hiss) + (loud < 0.15 ? 1 : 0),
  breath: (loud, hiss) => 0.35 + 1.1 * Math.max(0, loud - 0.65) * (1 - hiss) + (loud < 0.08 ? 0.5 : 0),
  stop: (loud, hiss) => 0.2 + 1.7 * Math.max(0, loud - 0.35) * (1 - 0.7 * hiss),
  nasal: (loud, hiss, hum) => 0.25 + 1.1 * Math.max(0, 0.75 - hum) + 1.2 * Math.max(0, 0.5 - loud) + hiss,
  liquid: (loud, hiss) => 0.35 + 1.3 * Math.max(0, 0.6 - loud) + 1.6 * hiss,
}

/** The shapes Rhubarb may write for each of ours (it has nine letters, we draw thirteen). */
const HEARD: Record<string, string> = { A: 'A', B: 'BC', C: 'CDB', D: 'DCE', E: 'EFCD', F: 'FE', G: 'G', H: 'HCB', I: 'BC', J: 'BF', R: 'EBCF', T: 'BCH' }

/**
 * Line up a script with its take. `guess` is where the voice service thinks each word starts: it is
 * right to within a few tenths of a second, so straying further than that has to earn it. Null when
 * there is nothing to line up or it cannot fit.
 */
export function alignPhones(words: string[], features: Features, heard: MouthCue[] = [], guess: { startMs: number }[] = []): Alignment | null {
  const steps = features.loud.length
  const said = words.map((w) => phonesOf(w))
  // The search runs over every phone with a pause allowed before each word and at the end.
  const slots: { phone: Phone | null; word: number; typical: number; last?: boolean; first?: boolean; breath?: boolean }[] = []
  const ends = /[.,!?;:\u2026\u2014-]["')\]]*$/
  said.forEach((phones, word) => {
    if (!phones.length) return
    // A comma or a full stop usually brings a pause; between other words one has to be plain to hear.
    slots.push({ phone: null, word: -1, typical: 0, breath: word > 0 && ends.test(words[word - 1]) })
    phones.forEach((phone, i) => {
      const spec = PHONES[phone.name]
      if (!spec) return
      // Stressed vowels run long, and so does the end of a phrase.
      const last = ends.test(words[word]) && i >= phones.length - 2
      slots.push({ phone, word, last, first: i === 0, typical: spec.seconds * (phone.stress === 1 ? 1.15 : 1) * (last ? 1.4 : 1) })
    })
  })
  slots.push({ phone: null, word: -1, typical: 0 })
  const spoken = slots.filter((s) => s.phone)
  if (!spoken.length || steps < spoken.length * 2) return null
  const voiced = features.loud.filter((v) => v > 0.15).length * HOP
  const pace = Math.min(1.8, Math.max(0.55, voiced / spoken.reduce((s, x) => s + x.typical, 0)))

  const shapeAt = new Array<string>(steps).fill('')
  for (const cue of heard) for (let t = Math.max(0, Math.round(cue.start / HOP)); t < Math.min(steps, Math.round(cue.end / HOP)); t++) shapeAt[t] = cue.value

  // Running totals of the misfit of each kind of sound, so any stretch costs one subtraction.
  const totals = new Map<string, Float64Array>()
  const totalFor = (phone: Phone | null, breath = false) => {
    const key = phone?.name ?? (breath ? 'breath' : '')
    let sum = totals.get(key)
    if (sum) return sum
    sum = new Float64Array(steps + 1)
    const spec = phone ? PHONES[phone.name] : null
    const kind = spec?.kind ?? (breath ? 'fade' : 'quiet')
    const fits = spec ? HEARD[spec.shape] + (spec.into ? HEARD[spec.into] : '') : 'X'
    for (let t = 0; t < steps; t++) {
      let cost = MISFIT[kind](features.loud[t], features.hiss[t], features.hum[t])
      const shape = shapeAt[t]
      if (shape && !fits.includes(shape)) {
        // Rhubarb is surest about lips meeting, teeth on the lip and silence.
        cost += spec ? ('AGX'.includes(shape) || 'AG'.includes(spec.shape) ? 0.75 : 0.35) : 0.3
      }
      sum[t + 1] = sum[t] + cost
    }
    totals.set(key, sum)
    return sum
  }

  const none = Number.POSITIVE_INFINITY
  let best = new Float64Array(steps + 1).fill(none)
  best[0] = 0
  const from: Int32Array[] = []
  for (const slot of slots) {
    const sum = totalFor(slot.phone, slot.breath)
    const next = new Float64Array(steps + 1).fill(none)
    const back = new Int32Array(steps + 1).fill(-1)
    if (!slot.phone) {
      // A pause: any length, including none. Very short ones have to be worth it.
      const start = slot.breath ? 0.1 : 0.8
      const none0 = slot.breath ? 0.9 : 0
      let open = none
      let openAt = -1
      for (let t = 0; t <= steps; t++) {
        if (best[t] + none0 < next[t]) {
          next[t] = best[t] + none0
          back[t] = t
        }
        if (open + sum[t] + start < next[t]) {
          next[t] = open + sum[t] + start
          back[t] = openAt
        }
        if (best[t] - sum[t] < open) {
          open = best[t] - sum[t]
          openAt = t
        }
      }
    } else {
      const typical = (slot.typical * pace) / HOP
      // The last sounds before a pause can be drawn right out ("Bo..."), so running long costs little there.
      // A T or K cannot be: past a moment the closed mouth is the pause itself.
      const { kind } = PHONES[slot.phone.name]
      const vowel = kind === 'vowel'
      const longest = kind === 'stop' ? 16 : Math.min(90, Math.ceil(typical * (slot.last ? 8 : 4.5)))
      const long = slot.last ? (vowel ? 0.35 : 0.8) : vowel ? 1.1 : 1.8
      const lengths = Array.from({ length: longest + 1 }, (_, d) => (d > typical ? long : 1.5) * Math.log(Math.max(d, 0.5) / typical) ** 2)
      const expected = slot.first ? guess[slot.word]?.startMs : undefined
      for (let t = 0; t < steps; t++) {
        if (best[t] === none) continue
        const stray = expected === undefined ? 0 : Math.max(0, Math.abs(t * HOP - 0.05 - expected / 1000) - 0.12)
        const start = best[t] - sum[t] - 0.9 * features.change[t] + 25 * Math.min(stray, 0.6)
        for (let d = 2; d <= longest && t + d <= steps; d++) {
          const cost = start + sum[t + d] + lengths[d]
          if (cost < next[t + d]) {
            next[t + d] = cost
            back[t + d] = t
          }
        }
      }
    }
    from.push(back)
    best = next
  }
  if (!Number.isFinite(best[steps])) return null

  const phones: TimedPhone[] = []
  for (let i = slots.length - 1, t = steps; i >= 0; i--) {
    const start = from[i][t]
    const { phone, word } = slots[i]
    if (phone) phones.unshift({ ...phone, word, start: start * HOP, end: t * HOP })
    t = start
  }
  const spans = words.map((_, w) => {
    const own = phones.filter((p) => p.word === w)
    return own.length ? { start: own[0].start, end: own[own.length - 1].end } : null
  })
  // A word with nothing to say ("—") sits in the gap after the one before it.
  let at = 0
  const timed = spans.map((s) => {
    const span = s ?? { start: at, end: at }
    at = span.end
    return span
  })
  return { phones, words: timed, cost: best[steps] / steps }
}

/** Above this the audio probably is not this script (a skipped or added phrase): keep the old times. */
export const COST_LIMIT = 1.25

export async function samplesOf(audioPath: string): Promise<Int16Array> {
  const { stdout } = await execFileAsync('ffmpeg', ['-v', 'error', '-i', audioPath, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 1024 * 1024 * 512 })
  const buffer = stdout as unknown as Buffer
  const bytes = Math.floor(buffer.byteLength / 2) * 2
  return new Int16Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + bytes))
}

/** The same words with the times they are really said, in the same milliseconds the voice service uses. */
export function retimeWords(words: WordBoundaryEvent[], alignment: Alignment): WordBoundaryEvent[] {
  return words.map((w, i) => {
    const startMs = Math.round(alignment.words[i].start * 1000)
    const endMs = Math.max(startMs + 1, Math.round(alignment.words[i].end * 1000))
    return { ...w, startMs, endMs, durationMs: endMs - startMs }
  })
}
