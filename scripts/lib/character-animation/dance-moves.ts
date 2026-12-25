/**
 * Claw Club's moves: eight counts each, written count by count as where the arms, feet and body are
 * when the beat lands. dance.ts works out when each part has to set off so it arrives on the beat.
 * Left and right are the dancer's own; +x is the viewer's right, which is the dancer's left.
 */
import type { FaceName } from '../../../src/lib/avatar3d/faces'
import type { ArmShape, Groove, Reaction } from '../../../src/lib/avatar3d/motion'

export interface Count {
  /** Left and right arm shapes (ARMS in motion.ts). */
  arms?: [ArmShape, ArmShape] | null
  /** Shapes on the "and" after this count, for double-time arms. Dropped on fast tracks. */
  and?: [ArmShape, ArmShape]
  /** How far off its mark the dancer has stepped, across and toward the viewer. */
  step?: [number, number]
  /** Which way the body faces, in radians. */
  yaw?: number
  duck?: boolean
  /** In the air after this count, landing on the next one. */
  jump?: boolean
  react?: Reaction
  face?: FaceName
}

export interface Move {
  /** What it looks like, for the brief and the docs. */
  about: string
  /** The pulse under it, and how big. */
  groove: { style: Groove; amount: number }
  /** `n` runs 0..7; `who` is the dancer (0 lead, 1 left, 2 right) for moves that are not in unison. */
  count: (n: number, who: number) => Count
}

/** 1, -1, 1, -1: the side a count is on. */
const sideOf = (n: number) => (n % 2 ? -1 : 1)
/** The same shape on the side being danced to, its partner on the other. */
const lead = (n: number, on: ArmShape, off: ArmShape): [ArmShape, ArmShape] => (n % 2 ? [off, on] : [on, off])

export const MOVES = {
  shuffle: {
    about: 'Side steps with a punch on each, then claps on the backbeat',
    groove: { style: 'bounce', amount: 1 },
    count: (n) => ({ step: [sideOf(n) * 0.17, 0], yaw: sideOf(n) * 0.26, arms: n < 4 ? lead(n, 'punch', 'hip') : n % 2 ? ['clap', 'clap'] : ['guard', 'guard'] }),
  },
  disco: {
    about: 'Point to the sky, then across to the opposite hip, four counts a side',
    groove: { style: 'sway', amount: 1 },
    count: (n) => {
      const right = n >= 4
      const hand: ArmShape = n % 2 ? 'across' : 'sky'
      const s = right ? -1 : 1
      return { arms: right ? ['hip', hand] : [hand, 'hip'], yaw: s * (n % 2 ? -0.12 : 0.34), step: [s * (n % 2 ? 0 : 0.12), 0] }
    },
  },
  floss: {
    about: 'Straight arms swung to one side then the other, double time, hips going the opposite way',
    groove: { style: 'sway', amount: 1.15 },
    count: (n) => ({ arms: lead(n, 'swingOut', 'swingIn'), and: lead(n + 1, 'swingOut', 'swingIn'), yaw: 0, step: [0, 0] }),
  },
  pump: {
    about: 'A march downstage and back, alternating claws punched overhead',
    groove: { style: 'stomp', amount: 1 },
    count: (n) => ({ arms: lead(n, 'up', 'guard'), step: [sideOf(n) * 0.08, [0.16, 0.3, 0.4, 0.4, 0.3, 0.2, 0.1, 0][n]], yaw: sideOf(n) * 0.16 }),
  },
  wave: {
    about: 'Arms rise from wings to overhead and fall again, passed along the line a count apart',
    groove: { style: 'sway', amount: 0.9 },
    count: (n, who) => {
      const at = (n + 8 - [1, 0, 2][who]) % 4
      const shape = (['low', 'wing', 'vee', 'wing'] as const)[at]
      return { arms: [shape, shape], yaw: 0, step: [0, at === 2 ? 0.12 : 0] }
    },
  },
  jumps: {
    about: 'Crouch on one, jump on two, land on three, clap on four',
    groove: { style: 'bounce', amount: 0.55 },
    count: (n) => {
      const four = n % 4
      return {
        yaw: 0,
        step: [0, 0],
        duck: four === 0,
        jump: four === 1,
        arms: ([['chest', 'chest'], ['up', 'up'], ['guard', 'guard'], ['clap', 'clap']] as const)[four] as [ArmShape, ArmShape],
        ...(four === 1 ? { face: 'delighted' as const } : {}),
      }
    },
  },
  robot: {
    about: 'Square arms ticking round like a clock, dead straight face, no bounce at all',
    groove: { style: 'bounce', amount: 0.12 },
    count: (n) => ({
      arms: ([['box', 'hang'], ['box', 'hang'], ['hang', 'box'], ['hang', 'box'], ['box', 'box'], ['hang', 'hang'], ['box', 'hang'], ['hang', 'box']] as [ArmShape, ArmShape][])[n],
      yaw: [0.42, 0.42, -0.42, -0.42, 0, 0, 0.42, -0.42][n],
      step: [0, 0],
      ...(n === 0 ? { face: 'deadpan' as const } : {}),
    }),
  },
  vogue: {
    about: 'A new picture on every beat, held hard',
    groove: { style: 'sway', amount: 0.7 },
    count: (n, who) => {
      const at = (n + who * 2) % 8
      return {
        arms: ([['sky', 'hip'], ['box', 'chest'], ['up', 'up'], ['hip', 'hip'], ['hip', 'sky'], ['chest', 'box'], ['vee', 'vee'], ['chest', 'chest']] as [ArmShape, ArmShape][])[at],
        yaw: [0.4, 0.15, 0, -0.35, -0.4, -0.15, 0, 0.3][at],
        step: [sideOf(n) * 0.08, 0],
        ...(n === 0 ? { face: 'sly' as const } : {}),
      }
    },
  },
  stomp: {
    about: 'Heavy knees and a nodding head, fists low, building to both claws up',
    groove: { style: 'stomp', amount: 1.25 },
    count: (n) => ({ arms: n === 7 ? ['vee', 'vee'] : lead(n, 'guard', 'low'), step: [sideOf(n) * 0.1, 0], yaw: sideOf(n) * 0.14, ...(n === 0 ? { face: 'focused' as const } : {}) }),
  },
  twirl: {
    about: 'A jumping spin over four counts, then wings, clap, wings, clap',
    groove: { style: 'bounce', amount: 0.9 },
    count: (n) =>
      n === 0
        ? { react: 'twirl', arms: null, yaw: 0, step: [0, 0] }
        : n < 4
          ? {}
          : { arms: n % 2 ? ['clap', 'clap'] : ['wing', 'wing'], yaw: n % 2 ? 0 : (n === 4 ? 0.2 : -0.2), step: [n % 2 ? 0 : n === 4 ? 0.12 : -0.12, 0] },
  },
} as const satisfies Record<string, Move>
export type MoveName = keyof typeof MOVES
export const moveNames = Object.keys(MOVES) as [MoveName, ...MoveName[]]

/** What a dancer does with an eight-count: a move, watching the others, or standing out of it altogether. */
export type Part = MoveName | 'watch' | 'out'

export const routines = ['reluctant', 'copycat', 'unison', 'battle'] as const
export type Routine = (typeof routines)[number]

/**
 * Six eight-counts for the crew, and who sits out what. `delay` is how many counts each dancer runs
 * behind the one before. The drop is on the third eight and the jumps on the fifth.
 */
export const ROUTINES: Record<Routine, { moves: MoveName[]; delay: number; parts?: (block: number, who: number, move: MoveName) => Part }> = {
  // The lead refuses for sixteen counts, then takes over on the drop.
  reluctant: { moves: ['shuffle', 'disco', 'pump', 'twirl', 'jumps', 'vogue'], delay: 0, parts: (block, who, move) => (who === 0 && block < 2 ? 'out' : move) },
  // Everyone does the same steps, each two counts late.
  copycat: { moves: ['shuffle', 'twirl', 'disco', 'floss', 'jumps', 'vogue'], delay: 2 },
  // A tight crew number from the first beat.
  unison: { moves: ['stomp', 'shuffle', 'floss', 'twirl', 'jumps', 'disco'], delay: 0 },
  // The crew throws down, the lead answers, one side then the other shows off, and they end together.
  battle: {
    moves: ['stomp', 'floss', 'robot', 'disco', 'jumps', 'vogue'],
    delay: 0,
    parts: (block, who, move) => {
      const turn = [[1, 2], [0], [1], [0, 2]][block]
      return !turn || turn.includes(who) ? move : 'watch'
    },
  },
}
