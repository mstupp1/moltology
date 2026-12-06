/**
 * Zero-asset Web Audio synth for the 3D character's fast-spin whoosh, joyful jump lift, and
 * twinkling star chimes. Follows the synth pattern in `src/lib/arcade/sound.ts`.
 */

const MASTER = 0.36
const SPARKLE_NOTES = [1046.5, 1318.5, 1568, 1975.5, 2093] as const

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null
let spinCount = 0

export function unlockSpinSound(): void {
  if (typeof window === 'undefined') return
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = MASTER
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
    master = null
    noise = null
  }
}

function sweepNoise(
  q: number,
  fromHz: number,
  peakHz: number,
  endHz: number,
  startAt: number,
  peakAt: number,
  dur: number,
  gain: number,
): void {
  if (!ctx || !master || !noise) return
  const t = ctx.currentTime + startAt
  const src = ctx.createBufferSource()
  src.buffer = noise
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.setValueAtTime(q, t)
  filter.frequency.setValueAtTime(fromHz, t)
  filter.frequency.exponentialRampToValueAtTime(peakHz, t + peakAt)
  filter.frequency.exponentialRampToValueAtTime(endHz, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + peakAt * 0.85)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(filter).connect(g).connect(master)
  src.start(t)
  src.stop(t + dur + 0.03)
}

function glideTone(
  type: OscillatorType,
  fromHz: number,
  toHz: number,
  dur: number,
  gain: number,
  at = 0,
): void {
  if (!ctx || !master) return
  const t = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(fromHz, t)
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.014)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(master)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

export function playSpinWhoosh(intensity = 1): void {
  if (typeof window === 'undefined') return
  const scale = Math.min(1.35, Math.max(0.75, intensity))
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([12, 26, 16])
    }
  } catch {
    // Ignore blocked vibration.
  }
  try {
    if (!ctx || !master || ctx.state !== 'running') return
    const shiftSemis = [0, 2, 4, 5][spinCount++ % 4]!
    const pitchMul = Math.pow(2, shiftSemis / 12)

    // 1. Sweeping airy whoosh
    sweepNoise(2.1, 300, 1750 * Math.min(1.15, scale), 480, 0, 0.14, 0.44, 0.24 * Math.min(1.2, scale))
    // 2. Upper wind shimmer
    sweepNoise(3.4, 680, 2500 * Math.min(1.15, scale), 900, 0.04, 0.13, 0.34, 0.14 * Math.min(1.2, scale))
    // 3. Joyful springy jump lift
    glideTone('sine', 280, 660, 0.24, 0.16, 0.03)
    glideTone('triangle', 420, 990, 0.22, 0.09, 0.05)
    // 4. Twinkling star sparkle arpeggio
    for (let i = 0; i < SPARKLE_NOTES.length; i++) {
      const f = SPARKLE_NOTES[i]! * pitchMul
      glideTone('sine', f, f * 1.015, 0.18, 0.075, 0.12 + i * 0.052)
    }
  } catch {
    // Ignore audio scheduling errors in restricted contexts.
  }
}
