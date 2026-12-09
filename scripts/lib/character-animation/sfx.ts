/**
 * Timed game-show & studio sound effects for `anim:create`: resolves custom audio overrides from
 * `content/animation/sfx/<name>.{wav,mp3}` or synthesizes deterministic 44.1 kHz PCM WAV cues into
 * `tmp/sfx-cache/`, then mixes them cleanly into the joined Fish voiceover via FFmpeg.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const SFX_NAMES = [
  'game-show-sting',
  'applause-short',
  'audience-ooh',
  'audience-laugh',
  'buzzer',
  'ding',
  'match-chime',
  'record-scratch',
  'drumroll-short',
] as const

export type SfxName = (typeof SFX_NAMES)[number]

export interface SfxCue {
  sound: SfxName
  t: number
  volume: number
}

const SAMPLE_RATE = 44100
const DEFAULT_CACHE_DIR = path.resolve(process.cwd(), 'tmp/sfx-cache')
const CUSTOM_SFX_DIR = path.resolve(process.cwd(), 'content/animation/sfx')

function makeRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function encodeWavMono16(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const numSamples = samples.length
  const dataSize = numSamples * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16) // PCM fmt chunk size
  buf.writeUInt16LE(1, 20) // PCM format
  buf.writeUInt16LE(1, 22) // mono
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28) // byte rate
  buf.writeUInt16LE(2, 32) // block align
  buf.writeUInt16LE(16, 34) // bits per sample
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2)
  }
  return buf
}

function addTone(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  freqFrom: number,
  freqTo: number,
  amp: number,
  wave: 'sine' | 'triangle' | 'saw' | 'square' = 'sine',
  decayPower = 1.6,
) {
  const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE))
  const count = Math.floor(durSec * SAMPLE_RATE)
  let phase = 0
  for (let i = 0; i < count && start + i < buf.length; i++) {
    const p = i / Math.max(1, count - 1)
    const freq = freqFrom + (freqTo - freqFrom) * p
    phase += (2 * Math.PI * freq) / SAMPLE_RATE
    const attack = Math.min(1, i / (SAMPLE_RATE * 0.008))
    const decay = Math.pow(Math.max(0, 1 - p), decayPower)
    let val = 0
    const norm = (phase / (2 * Math.PI)) % 1
    if (wave === 'sine') val = Math.sin(phase)
    else if (wave === 'triangle') val = 4 * Math.abs(norm - 0.5) - 1
    else if (wave === 'saw') val = 2 * norm - 1
    else val = norm < 0.5 ? 1 : -1
    buf[start + i] += val * amp * attack * decay
  }
}

function addNoiseBurst(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  amp: number,
  rand: () => number,
  brightness = 0.5,
  decayPower = 2.0,
) {
  const start = Math.max(0, Math.floor(startSec * SAMPLE_RATE))
  const count = Math.floor(durSec * SAMPLE_RATE)
  let prev = 0
  for (let i = 0; i < count && start + i < buf.length; i++) {
    const p = i / Math.max(1, count - 1)
    const white = rand() * 2 - 1
    // Simple 1-pole shaping: high-pass feel when brightness > 0.5, warm low-pass below
    const shaped = brightness >= 0.5 ? white - prev * (brightness - 0.45) : prev * (1 - brightness) + white * brightness
    prev = white
    const attack = Math.min(1, i / (SAMPLE_RATE * 0.004))
    const env = attack * Math.pow(Math.max(0, 1 - p), decayPower)
    buf[start + i] += shaped * amp * env
  }
}

function softLimit(buf: Float32Array, targetPeak = 0.85) {
  let peak = 0
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]))
  if (peak <= 1e-6) return
  const gain = peak > targetPeak ? targetPeak / peak : Math.min(1.5, targetPeak / peak)
  for (let i = 0; i < buf.length; i++) {
    buf[i] = Math.tanh(buf[i] * gain * 1.15) * 0.9
  }
}

/** Synthesizes a clean deterministic 44.1 kHz mono 16-bit PCM WAV buffer for any built-in game-show SFX. */
export function synthesizeSfxWav(name: SfxName): Buffer {
  const durMap: Record<SfxName, number> = {
    ding: 0.85,
    buzzer: 0.58,
    'match-chime': 0.95,
    'game-show-sting': 1.1,
    'applause-short': 1.8,
    'audience-ooh': 1.25,
    'audience-laugh': 1.25,
    'record-scratch': 0.44,
    'drumroll-short': 1.1,
  }
  const buf = new Float32Array(Math.ceil(durMap[name] * SAMPLE_RATE))
  const rand = makeRng(name.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 17))

  switch (name) {
    case 'ding':
      addTone(buf, 0, 0.82, 1318.5, 1318.5, 0.55, 'sine', 2.4)
      addTone(buf, 0, 0.6, 2637.0, 2637.0, 0.25, 'sine', 3.0)
      addTone(buf, 0, 0.35, 3951.0, 3951.0, 0.12, 'triangle', 3.5)
      break
    case 'buzzer':
      addTone(buf, 0, 0.54, 132, 126, 0.42, 'saw', 0.45)
      addTone(buf, 0, 0.54, 196, 189, 0.28, 'square', 0.5)
      addTone(buf, 0, 0.54, 98, 94, 0.22, 'saw', 0.55)
      break
    case 'match-chime':
      // Matches Moltmatch's in-app double claw-clack + harmonic chord arpeggio
      addNoiseBurst(buf, 0.0, 0.055, 0.35, rand, 0.8, 2.8)
      addNoiseBurst(buf, 0.08, 0.055, 0.32, rand, 0.8, 2.8)
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        addTone(buf, 0.1 + idx * 0.055, 0.45, freq, freq, 0.32, 'triangle', 1.8)
      })
      addTone(buf, 0.28, 0.55, 1567.98, 1567.98, 0.16, 'sine', 2.2)
      break
    case 'game-show-sting':
      addTone(buf, 0.0, 0.14, 523.25, 523.25, 0.35, 'saw', 1.4)
      addTone(buf, 0.13, 0.14, 659.25, 659.25, 0.35, 'saw', 1.4)
      addTone(buf, 0.26, 0.16, 783.99, 783.99, 0.38, 'saw', 1.4)
      addTone(buf, 0.41, 0.65, 1046.5, 1046.5, 0.45, 'triangle', 1.5)
      addTone(buf, 0.41, 0.65, 523.25, 523.25, 0.32, 'saw', 1.7)
      addTone(buf, 0.41, 0.65, 783.99, 783.99, 0.25, 'triangle', 1.7)
      break
    case 'applause-short':
      // Crowd shimmer bed + staggered handclap transients
      addNoiseBurst(buf, 0.04, 1.65, 0.18, rand, 0.65, 1.4)
      for (let i = 0; i < 48; i++) {
        const t = 0.02 + Math.pow(rand(), 0.85) * 1.45
        const amp = (0.18 + rand() * 0.24) * (1 - t / 1.9)
        addNoiseBurst(buf, t, 0.032 + rand() * 0.02, amp, rand, 0.72 + rand() * 0.2, 2.8)
      }
      break
    case 'audience-ooh':
      addTone(buf, 0.02, 1.15, 220, 188, 0.28, 'sine', 1.1)
      addTone(buf, 0.04, 1.15, 330, 282, 0.24, 'triangle', 1.2)
      addTone(buf, 0.03, 1.15, 440, 384, 0.18, 'sine', 1.2)
      addNoiseBurst(buf, 0.05, 1.05, 0.12, rand, 0.32, 1.3)
      break
    case 'audience-laugh':
      ;[0.02, 0.24, 0.48, 0.74].forEach((t, idx) => {
        const pitch = 290 - idx * 22
        addTone(buf, t, 0.17, pitch, pitch * 0.84, 0.25, 'triangle', 1.9)
        addTone(buf, t, 0.17, pitch * 1.48, pitch * 1.26, 0.14, 'sine', 1.9)
        addNoiseBurst(buf, t, 0.19, 0.18, rand, 0.58, 2.0)
      })
      break
    case 'record-scratch':
      addTone(buf, 0.0, 0.14, 920, 140, 0.45, 'saw', 1.1)
      addTone(buf, 0.12, 0.14, 160, 560, 0.38, 'saw', 1.2)
      addTone(buf, 0.25, 0.16, 540, 95, 0.42, 'saw', 1.6)
      addNoiseBurst(buf, 0.0, 0.4, 0.24, rand, 0.85, 1.5)
      break
    case 'drumroll-short': {
      let t = 0.02
      let step = 0.072
      while (t < 0.88) {
        addNoiseBurst(buf, t, 0.045, 0.22 + (t / 0.9) * 0.2, rand, 0.78, 2.6)
        addTone(buf, t, 0.04, 190, 140, 0.15, 'triangle', 2.4)
        t += step
        step = Math.max(0.032, step * 0.93)
      }
      addNoiseBurst(buf, 0.89, 0.18, 0.48, rand, 0.82, 2.0)
      addTone(buf, 0.89, 0.18, 523.25, 523.25, 0.32, 'triangle', 1.8)
      break
    }
  }

  softLimit(buf)
  return encodeWavMono16(buf)
}

/**
 * Resolves a sound file on disk: checks `content/animation/sfx/<name>.{wav,mp3}` first, then
 * writes and caches a synthesized WAV under `tmp/sfx-cache/<name>.wav`.
 */
export function resolveSfxFile(name: SfxName, cacheDir = DEFAULT_CACHE_DIR): string {
  for (const ext of ['.wav', '.mp3']) {
    const custom = path.join(CUSTOM_SFX_DIR, `${name}${ext}`)
    if (fs.existsSync(custom)) return custom
  }
  fs.mkdirSync(cacheDir, { recursive: true })
  const out = path.join(cacheDir, `${name}.wav`)
  if (!fs.existsSync(out)) {
    fs.writeFileSync(out, synthesizeSfxWav(name))
  }
  return out
}

/**
 * Mixes timed SFX cues into the spoken soundtrack via FFmpeg without attenuating voice level.
 */
export async function mixSfxIntoAudio(
  voicePath: string,
  cues: SfxCue[],
  outPath: string,
  cacheDir = DEFAULT_CACHE_DIR,
): Promise<string> {
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  if (!cues.length) {
    fs.copyFileSync(voicePath, outPath)
    return outPath
  }
  const inputs = ['-i', voicePath]
  const chain = ['[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono[a0]']
  const labels = ['[a0]']
  cues.forEach((cue, idx) => {
    const file = resolveSfxFile(cue.sound, cacheDir)
    inputs.push('-i', file)
    const delayMs = Math.max(0, Math.round(cue.t * 1000))
    const vol = Math.max(0.05, Math.min(2.0, cue.volume))
    chain.push(
      `[${idx + 1}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,volume=${vol.toFixed(3)},adelay=${delayMs}:all=1[s${idx}]`,
    )
    labels.push(`[s${idx}]`)
  })
  chain.push(`${labels.join('')}amix=inputs=${cues.length + 1}:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]`)

  await execFileAsync(
    'ffmpeg',
    ['-v', 'error', '-y', ...inputs, '-filter_complex', chain.join(';'), '-map', '[out]', '-c:a', 'libmp3lame', '-q:a', '2', outPath],
    { maxBuffer: 1024 * 1024 * 32 },
  )
  return outPath
}
