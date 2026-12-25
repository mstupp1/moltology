/**
 * How a character moves when nobody is posing it: the idle (breathing, shifting its weight,
 * glancing about, the odd claw snap), set by its temperament, and the short reactions it plays
 * when it is poked, handed new gear or saved.
 */
import type { AvatarTemperament } from '../avatar/traits'

export interface Mood {
  /** Breaths per second, as an angular rate, and how deep they are. */
  breathRate: number
  breathDepth: number
  /** Side to side shift of the weight, in units, and its rate. */
  sway: number
  swayRate: number
  /** Up and down bounce, in units, and its rate. */
  bounce: number
  bounceRate: number
  /** Sideways head tilt, in radians. */
  tilt: number
  /** How far the eyes wander, in degrees, how often, and how long each glance is held. */
  glance: number
  glanceEvery: number
  glanceHold: number
  /** Seconds between blinks, roughly. */
  blinkEvery: number
  /** Seconds between idle claw snaps (0 for never). */
  snapEvery: number
  /** Antenna and tail movement, as multiples of the calm amount. */
  antennae: number
  tail: number
  /**
   * The short middle legs: how much they ripple (a multiple of the calm amount), seconds between
   * one leg lifting for a tap (0 for never), and how far they are drawn in under the body (radians).
   */
  legs: number
  fidgetEvery: number
  tuck: number
  /** Standing posture: chest lean forward (radians), arms held out from the body (radians), hips sunk (fraction of leg). */
  lean: number
  arms: number
  sink: number
  /** How strongly the eyes and head follow the pointer (0 to 1). */
  follow: number
}

export const MOODS: Record<AvatarTemperament, Mood> = {
  calm: { breathRate: 1.5, breathDepth: 1, sway: 0.012, swayRate: 0.45, bounce: 0, bounceRate: 0, tilt: 0.012, glance: 9, glanceEvery: 5.5, glanceHold: 1.1, blinkEvery: 4.2, snapEvery: 0, antennae: 1, tail: 1, legs: 1, fidgetEvery: 6.5, tuck: 0, lean: 0, arms: 0, sink: 0, follow: 0.85 },
  lively: { breathRate: 2.6, breathDepth: 1.3, sway: 0.02, swayRate: 1.1, bounce: 0.014, bounceRate: 5.2, tilt: 0.03, glance: 15, glanceEvery: 2.2, glanceHold: 0.6, blinkEvery: 2.8, snapEvery: 6.5, antennae: 2.2, tail: 2.4, legs: 1.6, fidgetEvery: 3.2, tuck: 0, lean: -0.02, arms: 0.05, sink: 0, follow: 1 },
  shy: { breathRate: 1.9, breathDepth: 0.8, sway: 0.008, swayRate: 0.6, bounce: 0, bounceRate: 0, tilt: 0.02, glance: 13, glanceEvery: 3.1, glanceHold: 0.45, blinkEvery: 2.2, snapEvery: 0, antennae: 0.7, tail: 0.5, legs: 0.6, fidgetEvery: 5, tuck: 0.14, lean: 0.085, arms: -0.1, sink: 0.035, follow: 0.45 },
  proud: { breathRate: 1.2, breathDepth: 1.5, sway: 0.016, swayRate: 0.3, bounce: 0, bounceRate: 0, tilt: 0.008, glance: 6, glanceEvery: 7, glanceHold: 1.6, blinkEvery: 5.5, snapEvery: 0, antennae: 0.8, tail: 0.8, legs: 0.7, fidgetEvery: 9, tuck: -0.05, lean: -0.075, arms: 0.09, sink: -0.01, follow: 0.6 },
  goofy: { breathRate: 2, breathDepth: 1.1, sway: 0.034, swayRate: 0.9, bounce: 0.006, bounceRate: 3.6, tilt: 0.085, glance: 20, glanceEvery: 2.8, glanceHold: 0.9, blinkEvery: 3.4, snapEvery: 4.2, antennae: 2.6, tail: 3, legs: 2, fidgetEvery: 2.6, tuck: 0, lean: 0.01, arms: 0.04, sink: 0.01, follow: 1 },
}

/**
 * Short reactions played over the pose. The first four are the app's (tapping the character,
 * gear, saving); the rest are acting beats for scripted animation: a double take, a jaw drop, a
 * deflating sigh, a laugh, a recoil, a claw to the face, a flat stare into the camera, an eye roll,
 * a gasp, a slow side eye, a nosy lean toward the lens and a full-body cringe.
 */
export const REACTIONS = ['poke', 'snap', 'equip', 'celebrate', 'twirl', 'doubletake', 'jawdrop', 'sigh', 'laugh', 'recoil', 'facepalm', 'stare', 'eyeroll', 'gasp', 'sideeye', 'leanin', 'cringe'] as const
export type Reaction = (typeof REACTIONS)[number]

/** How long each reaction runs, in seconds. */
export const REACTION_SECONDS: Record<Reaction, number> = {
  poke: 0.75,
  snap: 0.6,
  equip: 0.9,
  celebrate: 1.7,
  twirl: 1.55,
  doubletake: 1.15,
  jawdrop: 1.6,
  sigh: 1.9,
  laugh: 1.5,
  recoil: 0.95,
  facepalm: 1.9,
  stare: 2.2,
  eyeroll: 1.3,
  gasp: 1.4,
  sideeye: 2,
  leanin: 1.8,
  cringe: 1.6,
}

/**
 * How much of a reaction is played at p in 0..1, for the ones that rise, hold and let go: up
 * over `rise`, held, then eased out over the last `fall` of it.
 */
export function holdCurve(p: number, rise: number, fall: number): number {
  if (p <= 0 || p >= 1) return 0
  const s = (x: number) => x * x * (3 - 2 * x)
  if (p < rise) return s(p / rise)
  if (p > 1 - fall) return s((1 - p) / fall)
  return 1
}

/** Talking gestures for scripted animation (character.ts plays them over the pose). */
export const GESTURES = ['beat', 'open', 'offer', 'tilt', 'nod', 'shift', 'point', 'jab', 'headshake', 'stop', 'clap', 'wave', 'shrug', 'me', 'chin', 'dismiss', 'whisper', 'pump'] as const
export type Gesture = (typeof GESTURES)[number]

/** How long each gesture runs, in seconds. */
export const GESTURE_SECONDS: Record<Gesture, number> = {
  beat: 0.6,
  open: 1.1,
  offer: 1.2,
  tilt: 1.3,
  nod: 0.8,
  shift: 1.6,
  point: 1.3,
  jab: 0.9,
  headshake: 1,
  stop: 1.2,
  clap: 0.9,
  wave: 1.5,
  shrug: 1.2,
  me: 1.1,
  chin: 1.8,
  dismiss: 0.9,
  whisper: 1.9,
  pump: 0.8,
}

/** How far into a gesture it reaches full stretch, as a share of its length. */
export const GESTURE_HIT = 0.32

/**
 * The shape of a gesture over p in 0..1: a slight pull back the other way, a quick rise to the
 * full gesture a third of the way in, then a slow settle back to the pose with no hard stop.
 */
export function gestureCurve(p: number): number {
  if (p <= 0 || p >= 1) return 0
  if (p < 0.1) return -0.12 * Math.sin((p / 0.1) * Math.PI)
  if (p < 0.32) {
    const q = (p - 0.1) / 0.22
    return 1 - (1 - q) ** 3
  }
  const q = (p - 0.32) / 0.68
  return 0.5 + 0.5 * Math.cos(q * Math.PI)
}

/** A steady number in 0..1 for a whole number, so idle timing varies without being random. */
export function jitter(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/**
 * A leg lifting to tap the ground over p in 0..1, as a share of its full lift: up, a quick tap
 * down, half way back up, then down to rest.
 */
export function legTap(p: number): number {
  const ease = (from: number, to: number, a: number, b: number) => {
    const q = (p - a) / (b - a)
    return from + (to - from) * (0.5 - 0.5 * Math.cos(q * Math.PI))
  }
  if (p <= 0 || p >= 1) return 0
  if (p < 0.35) return ease(0, 1, 0, 0.35)
  if (p < 0.47) return ease(1, 0.12, 0.35, 0.47)
  if (p < 0.62) return ease(0.12, 0.45, 0.47, 0.62)
  return ease(0.45, 0, 0.62, 1)
}

/**
 * Arm shapes for choreography: which way the upper arm and the forearm point, for an arm on side
 * +1 (x out from the body, y up, z toward the viewer). The other arm mirrors it.
 */
export const ARMS = {
  low: { upper: [0.45, -0.88, 0.1], lower: [0.3, -0.85, 0.4] },
  hip: { upper: [0.86, -0.5, 0.05], lower: [-0.1, -0.75, 0.65] },
  chest: { upper: [0.66, -0.6, 0.45], lower: [-0.35, 0.3, 0.88] },
  clap: { upper: [0.55, -0.4, 0.75], lower: [-0.16, 0.24, 1] },
  punch: { upper: [0.42, -0.12, 0.92], lower: [0.12, 0.08, 1] },
  guard: { upper: [0.78, -0.55, 0.35], lower: [0.2, 0.82, 0.55] },
  box: { upper: [0.98, -0.06, 0.25], lower: [0.12, 1, 0.2] },
  hang: { upper: [0.98, -0.02, 0.25], lower: [0.1, -0.96, 0.3] },
  wing: { upper: [0.98, 0.04, 0.25], lower: [0.95, 0.05, 0.32] },
  vee: { upper: [0.82, 0.55, 0.15], lower: [0.55, 0.85, 0.12] },
  up: { upper: [0.62, 0.78, 0.15], lower: [0.2, 1, 0.12] },
  // The disco pair: one points at the ceiling out to the side, the other across to the opposite hip.
  sky: { upper: [0.78, 0.55, 0.25], lower: [0.72, 0.72, 0.2] },
  across: { upper: [0.4, -0.62, 0.72], lower: [-0.66, -0.42, 0.62] },
  // Both arms thrown to one side, straight, at hip height: the floss.
  swingOut: { upper: [0.88, -0.5, 0.05], lower: [0.86, -0.48, 0.15] },
  swingIn: { upper: [0.1, -0.76, 0.68], lower: [-0.62, -0.52, 0.62] },
} as const satisfies Record<string, { upper: [number, number, number]; lower: [number, number, number] }>
export type ArmShape = keyof typeof ARMS

/** A dancer's pulse (character.ts plays it under every pose while music is on). */
export const GROOVES = ['bounce', 'sway', 'stomp'] as const
export type Groove = (typeof GROOVES)[number]

/**
 * Where the body is in its groove at a point in the beat (whole numbers are beats): how far it has
 * sunk (1 lowest, on the beat) and which hip is out (-1..1, changing over between beats and held on
 * them, so the weight arrives with the music instead of sliding past it).
 */
export function groovePulse(beat: number): { down: number; hip: number } {
  const down = (0.5 + 0.5 * Math.cos(beat * 2 * Math.PI)) ** 1.5
  const hip = Math.tanh(1.9 * Math.cos(beat * Math.PI)) / Math.tanh(1.9)
  return { down, hip }
}

/** 0 → 1 → 0 over p in 0..1. */
export const arc = (p: number) => Math.sin(Math.min(Math.max(p, 0), 1) * Math.PI)
/** A hop: up and down again `count` times over p in 0..1. */
export const hops = (p: number, count: number) => Math.abs(Math.sin(Math.min(Math.max(p, 0), 1) * Math.PI * count))

/** One jump's shape, all in leg lengths: how high the hips are, how high the feet are, how far the toes point down (0..1) and how far the chest leans in (0..1). */
export interface Jump {
  body: number
  feet: number
  toe: number
  lean: number
}

const smooth = (x: number) => {
  const c = Math.min(Math.max(x, 0), 1)
  return c * c * (3 - 2 * c)
}

/**
 * A jump over q in 0..1, the way a body really does one: it sinks into a crouch, drives up
 * through the knees and rolls off the toes, tucks its feet in the air, lands toes first and
 * soaks the landing up in the knees before standing tall again. `height` is the rise of the
 * hips at the top and `squat` how deep the crouch goes, both in leg lengths.
 */
export function jump(q: number, height: number, squat = 0.16): Jump {
  const out: Jump = { body: 0, feet: 0, toe: 0, lean: 0 }
  if (q <= 0 || q >= 1) return out
  // The hips rise this far over standing before the feet leave the ground (legs straight, on the toes).
  const reach = 0.05
  if (q < 0.22) {
    const s = smooth(q / 0.22)
    out.body = -squat * s
    out.lean = s
  } else if (q < 0.32) {
    const s = (q - 0.22) / 0.1
    out.body = -squat + (squat + reach) * s * s * (2 - s)
    out.toe = smooth(s)
    out.lean = 1 - s
  } else if (q < 0.7) {
    const t = (q - 0.32) / 0.38
    out.body = reach + height * 4 * t * (1 - t)
    // In the air the feet tuck up under the body, and come down again for the landing.
    out.feet = out.body - reach + 0.6 * squat * Math.sin(t * Math.PI) ** 1.5
    out.toe = 1 - 0.7 * smooth(t * 1.2)
  } else {
    const t = (q - 0.7) / 0.3
    out.toe = 0.3 * (1 - smooth(t * 4))
    // Toes first, then the knees give and spring back up with a little overshoot.
    if (t < 0.28) out.body = reach - (reach + squat * 0.8) * smooth(t / 0.28)
    else out.body = -squat * 0.8 * (1 - smooth((t - 0.28) / 0.72)) * (1 + 0.15 * Math.sin(((t - 0.28) / 0.72) * Math.PI))
    out.lean = Math.max(0, -out.body / squat)
  }
  return out
}

/**
 * Joyous fast-spin jump over p in 0..1: snaps into a quick crouch, launches off the toes with
 * extended airborne hang-time, and lands softly into bent knees before settling tall.
 */
export function twirlJump(p: number, height: number, squat = 0.19): Jump {
  if (p <= 0 || p >= 0.88) return { body: 0, feet: 0, toe: 0, lean: 0 }
  let q: number
  if (p < 0.09) q = (p / 0.09) * 0.22
  else if (p < 0.16) q = 0.22 + ((p - 0.09) / 0.07) * 0.1
  else if (p < 0.66) q = 0.32 + ((p - 0.16) / 0.5) * 0.38
  else q = 0.7 + ((p - 0.66) / 0.22) * 0.3
  return jump(q, height, squat)
}
