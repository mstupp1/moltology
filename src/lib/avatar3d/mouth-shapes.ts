/**
 * Cartoon mouth shapes for speech: the classic animator's chart (Preston Blair, as used by
 * Hanna-Barbera and most TV cartoons since), in the nine-letter form Rhubarb Lip Sync writes, plus
 * four sounds that chart folds into its "teeth together" shape but a close-up gives away.
 * Each shape is a few numbers for the 3D mouth: how far the dark oval opens, how wide it is, how
 * much of each row of teeth shows and where the tongue sits.
 */

/**
 * X rest (the character's own drawn mouth) · A lips pressed (M, B, P) · B teeth together, lips
 * apart (most consonants: K, S, T, EE) · C open (EH, AE) · D wide open (AA) · E rounded (AO, ER)
 * · F small pucker (OO, W) · G top teeth on the lower lip (F, V) · H tongue up (L).
 * Ours: I wide smile (EE, IH, Y) · J teeth together, lips pushed out (SH, CH, J) · R soft pucker
 * with the top teeth just showing (R, ER) · T tongue tip under the top teeth (TH).
 */
export const MOUTH_SHAPES = ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'R', 'T'] as const
export type MouthShape = (typeof MOUTH_SHAPES)[number]

export interface MouthParams {
  /** How far the oval opens (0 shut, 1 the full height). */
  open: number
  /** Width of the oval against the plain open mouth. */
  width: number
  /** How much of the top and bottom rows of teeth show (0 hidden, 1 a full row). */
  teethUp: number
  teethLo: number
  /** How far the top teeth come down over the lower lip (G). */
  bite: number
  /** 0 the tongue lies on the floor of the mouth, 1 it touches the top teeth (H). */
  tongueUp: number
  /** How much the drawn mouth narrows when the lips press together (A). */
  press: number
  /** 1 while speaking a shape: speech mouths are drawn a size up from a reaction's. */
  speech: number
  /** 0 an oval, 1 an open smile: a flatter top edge and both edges curving up at the corners. */
  grin: number
}

export const MOUTH_PARAMS: Record<MouthShape, MouthParams> = {
  X: { open: 0, width: 1, teethUp: 0, teethLo: 0, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  // Pressed lips are a thin dark line, not the resting smile: a mid-word close must not read as a grin.
  A: { open: 0.075, width: 0.82, teethUp: 0, teethLo: 0, bite: 0, tongueUp: 0, press: 1, speech: 0, grin: 0 },
  B: { open: 0.3, width: 1.08, teethUp: 1, teethLo: 1, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  C: { open: 0.58, width: 1.02, teethUp: 0.9, teethLo: 0.35, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  D: { open: 1, width: 1.06, teethUp: 0.75, teethLo: 0, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  E: { open: 0.66, width: 0.66, teethUp: 0, teethLo: 0, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  F: { open: 0.38, width: 0.42, teethUp: 0, teethLo: 0, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  G: { open: 0.34, width: 0.98, teethUp: 1, teethLo: 0, bite: 1, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  H: { open: 0.72, width: 0.98, teethUp: 0.7, teethLo: 0, bite: 0, tongueUp: 1, press: 0, speech: 0, grin: 0 },
  I: { open: 0.4, width: 1.22, teethUp: 1, teethLo: 0.35, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  J: { open: 0.44, width: 0.7, teethUp: 1, teethLo: 1, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  R: { open: 0.46, width: 0.6, teethUp: 0.5, teethLo: 0, bite: 0, tongueUp: 0, press: 0, speech: 0, grin: 0 },
  T: { open: 0.5, width: 0.98, teethUp: 0.85, teethLo: 0, bite: 0, tongueUp: 0.9, press: 0, speech: 0, grin: 0 },
}

const KEYS = Object.keys(MOUTH_PARAMS.X) as (keyof MouthParams)[]

/** Copy of a shape's numbers, to blend from. */
export function mouthParams(shape: MouthShape = 'X'): MouthParams {
  return { ...MOUTH_PARAMS[shape] }
}

/** Move `now` toward `target` by k (0 stays, 1 lands). */
export function blendMouth(now: MouthParams, target: MouthParams, k: number): MouthParams {
  for (const key of KEYS) now[key] += (target[key] - now[key]) * k
  return now
}

export const isMouthShape = (value: unknown): value is MouthShape => typeof value === 'string' && (MOUTH_SHAPES as readonly string[]).includes(value)

/** Between words in a phrase the mouth relaxes slightly open rather than snapping shut. */
export const MOUTH_RELAXED: MouthParams = { open: 0.14, width: 0.98, teethUp: 0.35, teethLo: 0, bite: 0, tongueUp: 0, press: 0, speech: 1, grin: 0 }

const mix = (a: MouthParams, b: MouthParams, k: number) => blendMouth({ ...a }, b, k)
/** How different two mouths look: mostly how open, then how wide. */
const distance = (a: MouthParams, b: MouthParams) => Math.abs(a.open - b.open) + 0.6 * Math.abs(a.width - b.width)

/** Shapes said with the lips pushed forward; the sounds beside them are caught in the same pucker. */
const ROUNDED = 'EFJR'
/** Shapes loose enough to be pulled narrower by a rounded neighbour ("too": the T is already round). */
const LOOSE = 'BCDHIT'
/** Vowels, which open and close with the voice while they are held. */
const VOWELS = 'CDEFIR'

/**
 * The drawn mouth for every frame of a speech track (one MOUTH_SHAPES letter a frame), or null where
 * the character is not speaking and its own face takes over. This is the animator's pass over the
 * shape chart:
 * - size: stressed words open bigger and little words smaller (`size` per frame, 0..1, 0.5 plain);
 * - in-betweens: a big change (wide open to shut, a pucker to a grin) gets one halfway frame when
 *   the new shape holds long enough to land after it; small changes and lip closes snap, so the
 *   mouth stays crisp like a drawn one;
 * - neighbours: lips round early and unround late, so a loose sound beside a pucker narrows toward it;
 * - held vowels: a long one swells and sinks with the voice (`level` per frame) instead of freezing;
 * - pauses: a short gap inside a phrase relaxes the lips slightly apart; at the end of a line the
 *   last shape holds a beat, then eases shut over a few frames.
 */
export function speechMouthTrack(letters: string, options: { fps: number; size?: number[]; level?: number[] }): (MouthParams | null)[] {
  const { fps, size, level } = options
  const out: (MouthParams | null)[] = new Array(letters.length).fill(null)
  const runs: { shape: MouthShape; from: number; to: number }[] = []
  for (let f = 0; f < letters.length; f++) {
    const shape = isMouthShape(letters[f]) ? (letters[f] as MouthShape) : 'X'
    const last = runs[runs.length - 1]
    if (last && last.shape === shape) last.to = f + 1
    else runs.push({ shape, from: f, to: f + 1 })
  }
  const relaxFor = Math.round(fps * 0.35)
  const hold = Math.max(1, Math.round(fps / 15))
  const ease = [0.45, 0.75, 0.92]
  let prev: MouthParams | null = null
  runs.forEach((run, i) => {
    const length = run.to - run.from
    if (run.shape === 'X') {
      const before = prev
      const speechAfter = runs.slice(i + 1).some((r) => r.shape !== 'X')
      if (!before) return
      if (speechAfter && length <= relaxFor) {
        for (let f = run.from; f < run.to; f++) out[f] = f === run.from ? mix(before, MOUTH_RELAXED, 0.6) : { ...MOUTH_RELAXED }
        prev = out[run.to - 1]
        return
      }
      // End of a line or a real pause: hold, then ease shut, then the face is the character's own.
      const shut = { ...MOUTH_PARAMS.X, speech: before.speech }
      for (let k = 0; k < hold + ease.length && run.from + k < run.to; k++) {
        out[run.from + k] = k < hold ? { ...before } : mix(before, shut, ease[k - hold])
      }
      prev = null
      return
    }
    // How round the sounds on either side are; the one coming up pulls harder than the one just said.
    const round = (r: { shape: MouthShape } | undefined) => (r && ROUNDED.includes(r.shape) ? MOUTH_PARAMS[r.shape].width : null)
    const ahead = LOOSE.includes(run.shape) ? round(runs[i + 1]) : null
    const behind = LOOSE.includes(run.shape) ? round(runs[i - 1]) : null
    for (let f = run.from; f < run.to; f++) {
      const want = { ...MOUTH_PARAMS[run.shape], speech: 1, grin: 0 }
      // Only the two or three frames next to the rounded sound feel it, so a long vowel keeps its shape.
      const pull = (width: number | null, away: number, most: number) => {
        if (width !== null && away < 3) want.width += (width - want.width) * most * (1 - away / 3)
      }
      pull(behind, f - run.from, 0.35)
      pull(ahead, run.to - 1 - f, 0.55)
      const s = size?.[f] ?? 0.5
      // Pressed lips stay one thin line whatever the stress.
      if (run.shape !== 'A') want.open = Math.min(1.3, want.open * (0.62 + 0.76 * s))
      if (level && length >= 4 && VOWELS.includes(run.shape)) want.open *= 0.72 + 0.34 * Math.min(1, level[f] ?? 0.8)
      // The first frame of a big change is halfway there, when the new shape holds long enough to
      // land after it (a lip close needs its frames shut, so it only eases in when it holds 3).
      const landsAfter = length >= (run.shape === 'A' ? 3 : 2)
      out[f] = f === run.from && prev && landsAfter && distance(prev, want) > 0.45 ? mix(prev, want, 0.6) : want
      prev = out[f]
    }
  })
  return out
}
