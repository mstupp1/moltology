/**
 * The arcade's sounds, made in code with Web Audio (no audio files to load), plus short phone
 * vibrations. One mute switch covers both and is remembered on this device.
 *
 * Browsers only let sound start after a press, so the frame calls `unlockArcadeSound()` from its
 * pointer and key handlers; until then `playArcadeSound` does nothing.
 */

export type ArcadeSound =
  | 'kick'
  | 'jump'
  | 'land'
  | 'bounce'
  | 'spring'
  | 'point'
  | 'milestone'
  | 'best'
  | 'crash'
  | 'crack'
  | 'hit'
  | 'fall'
  | 'pearl'
  | 'bonk'
  | 'stomp'
  | 'molt'
  | 'shed'

const MUTE_KEY = 'moltology:arcade:muted'
const MASTER = 0.45

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null
/** Echo off the rocks: a short, dull tail under every effect. */
let echo: GainNode | null = null
let ambience: { gain: GainNode; on: boolean } | null = null
let ambienceWanted = false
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

export function isArcadeMuted(): boolean {
  return typeof window === 'undefined' ? true : readMuted()
}

export function setArcadeMuted(next: boolean) {
  muted = next
  try {
    window.localStorage.setItem(MUTE_KEY, next ? '1' : '0')
  } catch {
    // Storage blocked: the switch lasts for this visit only.
  }
  if (master && ctx) master.gain.setTargetAtTime(next ? 0 : MASTER, ctx.currentTime, 0.03)
  followAmbience()
  for (const fn of listeners) fn()
}

/** For useSyncExternalStore. */
export function subscribeArcadeMuted(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/**
 * Build the sound desk, silent, while the game loads: opening the audio device can take a tenth of a
 * second, which would be a stumble on the very first press.
 */
export function prepareArcadeSound() {
  if (typeof window === 'undefined') return
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = readMuted() ? 0 : MASTER
      // A gentle limiter, so a burst of effects never crackles on a phone speaker.
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -14
      limiter.ratio.value = 6
      limiter.attack.value = 0.003
      limiter.release.value = 0.16
      master.connect(limiter).connect(ctx.destination)
      echo = ctx.createGain()
      echo.gain.value = 0.22
      const delay = ctx.createDelay(0.5)
      delay.delayTime.value = 0.115
      const dull = ctx.createBiquadFilter()
      dull.type = 'lowpass'
      dull.frequency.value = 1500
      const again = ctx.createGain()
      again.gain.value = 0.34
      echo.connect(delay).connect(dull).connect(master)
      dull.connect(again).connect(delay)
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
  } catch {
    ctx = null
  }
}

/** Start (or wake) the audio once the player has pressed something. Safe to call on every press. */
export function unlockArcadeSound() {
  prepareArcadeSound()
  if (!ctx) return
  try {
    if (ctx.state !== 'running') void ctx.resume().then(followAmbience, () => undefined)
    else followAmbience()
  } catch {
    ctx = null
  }
}

/**
 * The water itself: a low, slow rumble with a soft hum in it, under everything else. It runs while a
 * game is ready or in play, and fades with a pause, a crash or the mute button.
 */
export function setArcadeAmbience(on: boolean) {
  ambienceWanted = on
  followAmbience()
}

function followAmbience() {
  if (!ctx || !master || !noise || ctx.state !== 'running') return
  if (!ambience) {
    if (!ambienceWanted) return
    const gain = ctx.createGain()
    gain.gain.value = 0
    const bed = ctx.createBufferSource()
    bed.buffer = noise
    bed.loop = true
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 210
    const swell = ctx.createOscillator()
    swell.frequency.value = 0.09
    const swellBy = ctx.createGain()
    swellBy.gain.value = 90
    swell.connect(swellBy).connect(low.frequency)
    const bedLevel = ctx.createGain()
    bedLevel.gain.value = 0.5
    bed.connect(low).connect(bedLevel).connect(gain)
    for (const [freq, level] of [
      [65.4, 0.1],
      [98.2, 0.05],
      [131.1, 0.025],
    ]) {
      const hum = ctx.createOscillator()
      hum.type = 'sine'
      hum.frequency.value = freq
      const humLevel = ctx.createGain()
      humLevel.gain.value = level
      hum.connect(humLevel).connect(gain)
      hum.start()
    }
    gain.connect(master)
    bed.start()
    swell.start()
    ambience = { gain, on: false }
  }
  const want = ambienceWanted && !readMuted()
  if (want === ambience.on) return
  ambience.on = want
  ambience.gain.gain.cancelScheduledValues(ctx.currentTime)
  ambience.gain.gain.setTargetAtTime(want ? 0.42 : 0, ctx.currentTime, want ? 0.6 : 0.18)
}

/** A pitched blip: `type` wave sliding from `from` to `to` Hz over `dur` seconds. */
function tone(type: OscillatorType, from: number, to: number, dur: number, gain: number, at = 0) {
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
  if (echo) g.connect(echo)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

/** A burst of filtered noise: thuds (lowpass) and cracks (highpass). */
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
  // From a different place each time, so repeats do not sound stamped out.
  src.start(t, Math.random() * 1.2)
  src.stop(t + dur + 0.02)
}

/** Steps of a five-note scale, for sounds that climb as they repeat. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]

/** `climb` counts repeats in a row (pearls, stomps, gaps): each one plays a note higher. */
export function playArcadeSound(sound: ArcadeSound, climb = 0) {
  if (!ctx || readMuted() || ctx.state !== 'running') return
  const up = 2 ** (SCALE[Math.min(climb, SCALE.length - 1)] / 12)
  // Movement sounds repeat constantly, so each lands a hair off the last.
  const vary = 0.96 + Math.random() * 0.08
  switch (sound) {
    case 'kick':
      // A soft bloop and a little swish of water.
      tone('sine', 280 * vary, 520 * vary, 0.11, 0.22)
      hiss('bandpass', 900, 0.08, 0.05)
      break
    case 'jump':
      tone('sine', 240 * vary, 620 * vary, 0.14, 0.2)
      hiss('bandpass', 1100, 0.07, 0.035)
      break
    case 'land':
      tone('sine', 150 * vary, 70, 0.09, 0.22)
      hiss('lowpass', 500, 0.07, 0.08)
      break
    case 'bounce':
      tone('triangle', 210 * vary, 470 * vary, 0.13, 0.2)
      tone('sine', 420 * vary, 940 * vary, 0.1, 0.06, 0.01)
      break
    case 'spring':
      tone('triangle', 180, 980, 0.32, 0.22)
      tone('sine', 360, 1500, 0.28, 0.07, 0.03)
      break
    case 'point':
      tone('sine', 660 * up, 660 * up, 0.1, 0.12)
      tone('sine', 990 * up, 990 * up, 0.18, 0.1, 0.07)
      break
    case 'milestone':
      ;[660, 880, 1320].forEach((f, i) => tone('triangle', f, f, 0.16, 0.12, i * 0.08))
      break
    case 'best':
      ;[523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.2, 0.13, i * 0.07))
      break
    case 'crash':
      tone('sine', 130, 45, 0.35, 0.35)
      hiss('lowpass', 900, 0.32, 0.22)
      break
    case 'crack':
      hiss('highpass', 2200, 0.09, 0.16)
      tone('square', 1200, 400, 0.04, 0.04)
      break
    case 'hit':
      tone('sawtooth', 320, 140, 0.16, 0.08)
      hiss('lowpass', 700, 0.12, 0.14)
      break
    case 'fall':
      tone('sine', 640, 110, 0.7, 0.16)
      break
    case 'pearl':
      // A glassy plink with a bubble under it.
      tone('sine', 1047 * up, 1030 * up, 0.14, 0.09)
      tone('sine', 1571 * up, 1560 * up, 0.1, 0.04, 0.02)
      tone('sine', 300, 700, 0.06, 0.05)
      break
    case 'bonk':
      tone('square', 180, 120, 0.07, 0.07)
      hiss('lowpass', 600, 0.08, 0.12)
      break
    case 'stomp':
      // A soft squelch.
      tone('sine', 420 * up, 90, 0.12, 0.22)
      tone('triangle', 523 * up, 523 * up, 0.1, 0.07, 0.05)
      hiss('bandpass', 1400, 0.07, 0.08)
      break
    case 'molt':
      // The old shell cracks, then a bright swell as the new one fills out.
      hiss('highpass', 2600, 0.08, 0.12)
      hiss('highpass', 2000, 0.07, 0.1, 0.06)
      tone('triangle', 330, 990, 0.45, 0.14, 0.1)
      tone('sine', 495, 1485, 0.4, 0.06, 0.14)
      break
    case 'shed':
      tone('triangle', 700, 220, 0.35, 0.14)
      hiss('highpass', 1800, 0.1, 0.1)
      break
  }
}

/** A short vibration on phones that have one (Android; iOS ignores it). Off while muted. */
export function arcadeBuzz(pattern: number | number[]) {
  if (typeof navigator === 'undefined' || readMuted() || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(pattern)
  } catch {
    // Some browsers throw when vibration is blocked; nothing to do.
  }
}
