/**
 * The molt's sounds (prototype), made on the spot like the spin's (spin-sound.ts): shell cracking,
 * the wet struggle, the pop, the landing. `scheduleMoltSound` works on any audio context, so a
 * preview render can write the same track to a file.
 */
export type MoltSound = 'creak' | 'crack' | 'squelch' | 'snap' | 'pop' | 'splat' | 'shake' | 'drip' | 'clack' | 'thud'

const buffers = new WeakMap<BaseAudioContext, AudioBuffer>()
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  let buffer = buffers.get(ctx)
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    buffers.set(ctx, buffer)
  }
  return buffer
}

export function scheduleMoltSound(ctx: BaseAudioContext, out: AudioNode, sound: MoltSound, at: number, amount = 1): void {
  const envelope = (t: number, attack: number, dur: number, gain: number) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * amount), t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    g.connect(out)
    return g
  }
  const hiss = (delay: number, type: BiquadFilterType, q: number, hz: [number, number], attack: number, dur: number, gain: number) => {
    const t = at + delay
    const source = ctx.createBufferSource()
    source.buffer = noiseOf(ctx)
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(hz[0], t)
    filter.frequency.exponentialRampToValueAtTime(hz[1], t + dur)
    source.connect(filter).connect(envelope(t, attack, dur, gain))
    source.start(t, (delay * 7.3) % 0.9)
    source.stop(t + dur + 0.02)
  }
  const tone = (delay: number, type: OscillatorType, hz: [number, number], attack: number, dur: number, gain: number) => {
    const t = at + delay
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(hz[0], t)
    osc.frequency.exponentialRampToValueAtTime(hz[1], t + dur)
    osc.connect(envelope(t, attack, dur, gain))
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }
  /** Wet: a resonant band wobbling through the noise, with a bubble under it. */
  const wet = (delay: number, dur: number, gain: number, low = 260) => {
    hiss(delay, 'bandpass', 7, [low, low * 4.2], dur * 0.4, dur, gain)
    hiss(delay + dur * 0.35, 'bandpass', 9, [low * 3.4, low * 1.2], dur * 0.2, dur * 0.7, gain * 0.8)
    tone(delay + dur * 0.2, 'sine', [low * 0.7, low * 1.7], dur * 0.3, dur * 0.6, gain * 0.35)
  }
  switch (sound) {
    case 'creak':
      for (let i = 0; i < 9; i++) hiss(i * 0.045 + (i % 3) * 0.012, 'bandpass', 14, [520 + i * 60, 430 + i * 50], 0.003, 0.03, 0.35)
      break
    case 'crack':
      // A body blow, then splinters running away from it.
      tone(0, 'sine', [150, 48], 0.004, 0.17, 0.75)
      hiss(0, 'highpass', 0.7, [1500, 900], 0.002, 0.06, 0.75)
      ;[0.03, 0.055, 0.075, 0.12, 0.14, 0.2, 0.27].forEach((d, i) => hiss(d, 'bandpass', 5, [2600 - i * 210, 1300], 0.001, 0.028, 0.6 - i * 0.06))
      break
    case 'squelch':
      wet(0, 0.34, 0.85)
      wet(0.16, 0.2, 0.5, 420)
      break
    case 'snap':
      tone(0, 'triangle', [420, 1500], 0.002, 0.05, 0.3)
      hiss(0, 'highpass', 1, [2400, 3800], 0.001, 0.03, 0.3)
      break
    case 'pop':
      tone(0, 'sine', [95, 620], 0.004, 0.11, 0.95)
      hiss(0, 'lowpass', 1, [3200, 300], 0.002, 0.24, 0.9)
      wet(0.03, 0.26, 0.6, 340)
      ;[0.05, 0.1, 0.17, 0.26].forEach((d) => hiss(d, 'bandpass', 5, [2300, 1400], 0.001, 0.03, 0.4))
      break
    case 'splat':
      tone(0, 'sine', [130, 42], 0.004, 0.2, 0.85)
      hiss(0, 'lowpass', 1.5, [1900, 240], 0.004, 0.22, 0.95)
      wet(0.05, 0.22, 0.5, 300)
      break
    case 'shake':
      // One heavy wet swing.
      hiss(0, 'bandpass', 1.6, [420, 1500], 0.11, 0.26, 0.42)
      wet(0.1, 0.14, 0.22, 380)
      break
    case 'drip':
      tone(0, 'sine', [520, 1250], 0.004, 0.07, 0.24)
      break
    case 'thud':
      // Hollow: a drum with nobody in it.
      tone(0, 'sine', [170, 62], 0.003, 0.3, 0.85)
      tone(0, 'triangle', [340, 150], 0.002, 0.12, 0.3)
      hiss(0, 'lowpass', 1, [900, 200], 0.002, 0.14, 0.6)
      ;[0.06, 0.11, 0.19].forEach((d) => hiss(d, 'bandpass', 6, [1500, 900], 0.001, 0.03, 0.35))
      break
    case 'clack':
      hiss(0, 'bandpass', 6, [900, 620], 0.001, 0.06, 0.8)
      tone(0, 'triangle', [310, 190], 0.002, 0.09, 0.4)
      hiss(0.13, 'bandpass', 6, [1050, 700], 0.001, 0.04, 0.35)
      break
  }
}

let live: { ctx: AudioContext; out: GainNode } | null = null

/** Browsers only allow sound after a press, so the button that starts the molt calls this. */
export function unlockMoltSound(): void {
  if (typeof window === 'undefined' || !window.AudioContext) return
  try {
    if (!live) {
      const ctx = new AudioContext()
      const out = ctx.createGain()
      out.gain.value = 0.42
      out.connect(ctx.destination)
      live = { ctx, out }
    }
    if (live.ctx.state === 'suspended') void live.ctx.resume()
  } catch {
    live = null
  }
}

export function playMoltSound(sound: MoltSound, amount?: number): void {
  if (!live || live.ctx.state !== 'running') return
  scheduleMoltSound(live.ctx, live.out, sound, live.ctx.currentTime + 0.005, amount)
}
