/**
 * Faces a character can pull while it moves, for scripted animation: every expression the
 * creator offers plus a few made for acting (deadpan, skeptical, delighted, furious, scared...). A character is built
 * wearing its own expression; a face blends the lids, brows and antennae (and, while it is not
 * talking, the mouth) to another one and back, in about a quarter of a second.
 */
import type { Expression } from '../avatar/parts'
import { EXPRESSIONS, type LidPose } from './species'

/** Faces made for acting rather than for the creator. */
export const ACTING_FACES = ['deadpan', 'skeptical', 'delighted', 'furious', 'scared', 'disgusted', 'pleading', 'sly'] as const

/** Every face a cue can ask for; `own` goes back to the character's own expression. */
export const FACES = ['own', ...(Object.keys(EXPRESSIONS) as Expression[]), ...ACTING_FACES] as const
export type FaceName = (typeof FACES)[number]

export const isFace = (value: unknown): value is FaceName => typeof value === 'string' && (FACES as readonly string[]).includes(value)

/** The line the lips settle on between words. Rise and skew are signed
 * offsets in mouth space. A missing cue preserves the member's own mouth. */
export interface LipPose {
  width: number
  rise: number
  skew: number
}

export interface FaceSpec {
  lips?: LipPose
  pupil?: number
  lids: LidPose & { right?: Partial<LidPose> }
  /** Antennae: positive droops them back, negative perks them up and forward (radians). */
  antennae: number
  /** Mouth held open while the character is not talking (0 shut), and how round it is (0 a grin, 1 an O). */
  mouth: number
  round: number
  /** Upper lids lifted off a sleepy look, as when pleased (0..1). */
  bright: number
}

const ACTING: Record<(typeof ACTING_FACES)[number], LidPose & { right?: Partial<LidPose> }> = {
  // Heavy lids, flat brows: the unimpressed stare a punchline lands on.
  deadpan: { up: 10, lo: 46, browLift: -0.004 },
  // One brow up, the other down, the eyes narrowed: "really?"
  skeptical: { up: 18, lo: 50, roll: 4, browTilt: 6, browLift: -0.004, right: { up: 30, roll: -4, browTilt: -12, browLift: 0.026 } },
  // Happy eyes: lids up, cheeks pushing the lower lids into a smile.
  delighted: { up: 46, lo: 34, browLift: 0.014 },
  // Brows slammed down over narrowed eyes: a step past angry.
  furious: { up: 16, lo: 40, roll: 24, browTilt: 30, browLift: -0.014 },
  // Eyes stretched open under brows pulled up in the middle.
  scared: { up: 74, lo: 82, roll: -12, browTilt: -22, browLift: 0.026 },
  // One eye screwed up more than the other, brows down: something smells.
  disgusted: { up: 10, lo: 26, roll: 10, browTilt: 14, browLift: -0.008, right: { up: 22, lo: 40, browTilt: -4, browLift: 0.012 } },
  // Big wet eyes and worried brows: "please?"
  pleading: { up: 58, lo: 78, roll: -14, browTilt: -26, browLift: 0.02 },
  // Half shut, one brow hitched: a plan is forming.
  sly: { up: 6, lo: 38, browTilt: 10, browLift: -0.006, right: { up: 14, browTilt: -10, browLift: 0.022 } },
}

/** What else a face does beyond the lids, by face. Faces not listed keep the antennae and mouth as they are. */
const EXTRAS: Partial<Record<FaceName, Partial<Omit<FaceSpec, 'lids'>>>> = {
  open: { antennae: -0.06 },
  focused: { antennae: -0.08, lips: { width: 0.78, rise: -0.008, skew: 0 } },
  chill: { antennae: 0.1 },
  angry: { antennae: -0.12, lips: { width: 0.95, rise: -0.032, skew: 0.004 } },
  worried: { antennae: 0.16, lips: { width: 0.71, rise: -0.025, skew: 0.012 } },
  sad: { antennae: 0.32, lips: { width: 0.84, rise: -0.042, skew: 0 } },
  smug: { lips: { width: 0.84, rise: 0.022, skew: 0.027 } },
  shocked: { antennae: -0.3, mouth: 0.38, round: 1 },
  cheerful_squint: { antennae: -0.1, bright: 0.3 },
  deadpan: { antennae: 0.06, lips: { width: 0.84, rise: 0, skew: 0 } },
  skeptical: { antennae: 0.04, lips: { width: 0.75, rise: -0.003, skew: -0.018 } },
  delighted: { antennae: -0.18, mouth: 0.52, round: 0, bright: 0.6, pupil: 1.12 },
  furious: { antennae: -0.2, pupil: 0.8, lips: { width: 1.02, rise: -0.036, skew: 0 } },
  scared: { antennae: 0.24, mouth: 0.2, round: 0.35, pupil: 0.55, lips: { width: 0.8, rise: -0.03, skew: 0.006 } },
  disgusted: { antennae: 0.2, lips: { width: 0.8, rise: -0.03, skew: -0.026 } },
  pleading: { antennae: 0.12, pupil: 1.24, lips: { width: 0.62, rise: -0.018, skew: 0 } },
  sly: { antennae: -0.04, lips: { width: 0.92, rise: 0.028, skew: -0.024 } },
}

/** The full face for a name; `own` is the character's built expression. */
export function faceSpec(name: FaceName, own: Expression): FaceSpec {
  const key = name === 'own' ? own : name
  const lids = key in EXPRESSIONS ? EXPRESSIONS[key as Expression] : ACTING[key as (typeof ACTING_FACES)[number]]
  return { lids, pupil: key === 'shocked' ? 0.6 : 1, antennae: 0, mouth: 0, round: 0, bright: 0, ...(name === 'own' ? {} : EXTRAS[name]) }
}

/** One side's lids and brows as plain numbers, so faces can blend. */
export interface SideFace {
  up: number
  lo: number
  roll: number
  browTilt: number
  browLift: number
}

export function sideOf(spec: FaceSpec, tag: 'L' | 'R'): SideFace {
  const p = tag === 'R' ? { ...spec.lids, ...spec.lids.right } : spec.lids
  return { up: p.up, lo: p.lo, roll: p.roll ?? 0, browTilt: p.browTilt ?? 0, browLift: p.browLift ?? 0 }
}
