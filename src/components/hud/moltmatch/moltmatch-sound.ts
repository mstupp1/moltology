/**
 * Web Audio sound effects + subtle haptics for Moltmatch.
 * Follows the zero-asset synth pattern from src/lib/arcade/sound.ts.
 */

export type MoltmatchSound = 'like' | 'pass' | 'super' | 'spring' | 'flip' | 'match'

const MUTE_KEY = 'moltology:moltmatch:muted'
const MASTER = 0.42

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null
let muted: boolean | null = null
const listeners = new Set<() => void>()

function readMuted(): boolean {
  if (muted !== null) return muted
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    muted = false
  }
  return muted
}

export function isMoltmatchMuted(): boolean {
  return typeof window === 'undefined' ? true : readMuted()
}

export function setMoltmatchMuted(next: boolean): void {
  muted = next
  try {
    window.localStorage.setItem(MUTE_KEY, next ? '1' : '0')
  } catch {
    // Storage blocked: mute lasts for this visit only.
  }
  if (master) master.gain.value = next ? 0 : MASTER
  for (const fn of listeners) fn()
}

export function subscribeMoltmatchMuted(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function unlockMoltmatchSound(): void {
  if (typeof window === 'undefined') return
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = readMuted() ? 0 : MASTER
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
  }
}

function tone(
  type: OscillatorType,
  from: number,
  to: number,
  dur: number,
  gain: number,
  at = 0,
) {
  if (!ctx || !master) return
  const t = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, t)
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(master)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

function hiss(filter: BiquadFilterType, freq: number, dur: number, gain: number, at = 0) {
  if (!ctx || !master || !noise) return
  const t = ctx.currentTime + at
  const src = ctx.createBufferSource()
  src.buffer = noise
  const f = ctx.createBiquadFilter()
  f.type = filter
  f.frequency.value = freq
  const g = ctx.createGain()
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master)
  src.start(t)
  src.stop(t + dur + 0.02)
}

export function playMoltmatchSound(sound: MoltmatchSound): void {
  if (!ctx || readMuted() || ctx.state !== 'running') return
  switch (sound) {
    case 'like':
      tone('sine', 420, 780, 0.12, 0.18)
      tone('triangle', 660, 990, 0.14, 0.12, 0.04)
      hiss('bandpass', 1400, 0.06, 0.05)
      break
    case 'pass':
      tone('sine', 340, 140, 0.16, 0.16)
      hiss('lowpass', 650, 0.12, 0.08)
      break
    case 'super':
      ;[523, 659, 987, 1318].forEach((freq, idx) =>
        tone('triangle', freq, freq * 1.03, 0.16, 0.13, idx * 0.045),
      )
      hiss('highpass', 2000, 0.06, 0.05, 0.02)
      break
    case 'spring':
      tone('sine', 240, 360, 0.08, 0.1)
      break
    case 'flip':
      hiss('highpass', 2200, 0.045, 0.06)
      tone('triangle', 520, 440, 0.06, 0.07)
      break
    case 'match':
      // Double claw-clack followed by a warm harmonic swell
      hiss('highpass', 2600, 0.06, 0.12, 0)
      hiss('highpass', 2400, 0.06, 0.11, 0.08)
      ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) =>
        tone('triangle', freq, freq, 0.34, 0.15, 0.1 + idx * 0.055),
      )
      tone('sine', 1567.98, 1567.98, 0.4, 0.07, 0.28)
      break
  }
}

export function moltmatchBuzz(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || readMuted() || typeof navigator.vibrate !== 'function') {
    return
  }
  try {
    navigator.vibrate(pattern)
  } catch {
    // Ignore when blocked
  }
}
