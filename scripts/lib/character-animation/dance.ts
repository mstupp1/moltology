import { PICTURE_STYLES, type AnimationTimeline, type CameraCue, type TimelineCue } from '../../../src/lib/avatar3d/scripted'
import { castLook, type CastSpot } from './lesson'
import { locations, type DanceFloor } from './dance-floor'
import { QUEUE_IDS } from '../zernio-client'
import { z } from 'zod'
import { MOVES, moveNames, ROUTINES, routines, type Count, type Part } from './dance-moves'

const text = z.string().trim().min(1)
export const danceSpec = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  episode: z.number().int().positive(),
  routine: z.enum(routines),
  /** Six moves in place of the routine's own (dance-moves.ts). */
  moves: z.array(z.enum(moveNames)).length(6).refine((m) => m[4] === 'jumps', 'The fifth move is the jumps').optional(),
  /** Look of the finished picture. */
  style: z.enum(PICTURE_STYLES).optional(),
  cutaways: z
    .array(
      z.object({
        beat: z.union([z.literal(12), z.literal(28)]),
        location: z.enum(locations),
        action: z.enum(['cover', 'paparazzi', 'strut']),
      }),
    )
    .max(2)
    .refine((cuts) => new Set(cuts.map((c) => c.beat)).size === cuts.length, 'Duplicate cutaway')
    .default([]),
  art: z
    .partialRecord(
      z.enum(locations),
      z.object({
        path: text.regex(/\.(png|jpe?g|webp)$/i),
        provider: z.enum(['ChatGPT ImageGen', 'Antigravity']),
        prompt: text,
        motion: z.object({ path: text.regex(/\.mp4$/i), model: text.regex(/^gemini-omni-/), prompt: text }).optional(),
      }),
    )
    .optional(),
  genre: text,
  prompt: text,
  headline: text.max(30),
  title: text,
  holidayOrEvent: text.optional(),
  themeSource: z.string().url().optional(),
  bpm: z.number().min(100).max(180),
  hue: z.number().min(0).max(360),
  offset: z.number().min(0).max(15),
  cast: z.array(z.object({ id: text, face: text.optional(), head: text.optional() })).length(3),
  caption: text,
  firstComment: text,
  youtubeDescription: text,
  shots: z.array(text).length(6),
})
export type Dance = z.infer<typeof danceSpec>

/** A pose change first arrives this far through its length, and a turn has all but finished by here. */
const ARRIVE = 0.53
const TURNED = 0.62

/** Six eight-counts of 48 beats, every hit landing on its beat. */
export function danceTimeline(spec: Dance, width: number): AnimationTimeline & { dance: DanceFloor } {
  const beat = 60 / spec.bpm
  const end = 48 * beat
  const cast = spec.cast.map(({ id, head, face }, i) => {
    const equipment: CastSpot['equipment'] = {}
    if (head) equipment.head = { visualKey: head, rarity: 'rare' }
    if (face) equipment.face = { visualKey: face, rarity: 'rare' }
    return { look: castLook(id, undefined, equipment), x: [0, -1.42, 1.42][i], z: i ? -1.25 : 0 }
  })
  const cues: TimelineCue[] = []
  const scenes: DanceFloor['scenes'] = [{ beat: 0, location: 'club' }]
  for (const cut of [...spec.cutaways].sort((a, b) => a.beat - b.beat)) {
    scenes.push({ beat: cut.beat, location: cut.location }, { beat: cut.beat + 4, location: 'club' })
  }
  const routine = ROUTINES[spec.routine]
  const moves = spec.moves ?? routine.moves
  /** Late starters pick the routine up where the others have got to, so a canon ends together. */
  const partAt = (who: number, n: number): { part: Part; count: number } => {
    const step = n - who * routine.delay
    if (step < 0) return { part: 'watch', count: 0 }
    const block = Math.floor(step / 8)
    return { part: routine.parts?.(block, who, moves[block]) ?? moves[block], count: step % 8 }
  }

  // Shots run in twos and fours, and every one keeps moving: fast off the cut, then a slow creep.
  const shots: { count: number; camera: CameraCue & { subject: number }; from: { zoom: number } & NonNullable<NonNullable<CameraCue['dolly']>['from']> }[] = []
  function shot(
    count: number,
    subject: number,
    fromZoom: number,
    zoom: number,
    tilt: number,
    lift = 0,
    extra: { azimuth?: number; fov?: number; roll?: number; from?: NonNullable<NonNullable<CameraCue['dolly']>['from']> } = {},
  ) {
    const { from, ...lens } = extra
    shots.push({
      count,
      camera: { subject, zoom, tilt, lift, pan: cast[subject].x, targetZ: subject ? cast[subject].z * 0.6 : 0, azimuth: 0, fov: 26, roll: 0, ...lens },
      from: { zoom: fromZoom, ...from },
    })
  }
  const reluctant = spec.routine === 'reluctant'
  const solo = partAt(0, 8).part !== 'out'
  shot(0, 0, 1.16, 1.55, 0.03, 0.14, { azimuth: -0.14, fov: 34 })
  // The crew's own shots swing out to their side, so the lead never stands in the way.
  shot(2, 1, 1.32, 1.62, 0.02, 0.06, { azimuth: -0.34, from: { azimuth: -0.52 } })
  shot(4, 2, 1.62, 1.36, 0.02, 0.06, { azimuth: 0.34, from: { azimuth: 0.52 } })
  shot(6, 0, 0.76, 0.68, 0.14, 0.7, { from: { tilt: 0.36 } })
  shot(8, 0, reluctant ? 1.7 : 0.82, reluctant ? 2.1 : 0.7, 0.02, reluctant ? 0.05 : 0.4)
  shot(10, solo ? 0 : 1, 0.66, solo ? 0.72 : 1.3, solo ? 0.2 : 0, solo ? 0.36 : 0.06, { azimuth: solo ? 0.16 : -0.3, from: { azimuth: -0.3 } })
  if (spec.cutaways.some((c) => c.beat === 12 && c.action === 'strut')) shot(12, 0, 0.56, 0.7, 0.09)
  else shot(12, 0, 1.15, 1.5, -0.06, 0, { azimuth: -0.12, from: { azimuth: 0.26 } })
  shot(14, 0, 1.9, 2.68, 0.03)
  // The drop: down from the ceiling and in, then round the crew.
  shot(16, 0, 0.56, 0.74, 0.03, 0.68, { azimuth: 0.14, fov: 38, from: { tilt: 0.5, azimuth: -0.24 } })
  shot(20, 0, 1, 1.28, -0.1, 0, { azimuth: 0.2, fov: 40, from: { azimuth: -0.3 } })
  shot(22, 0, 1.82, 2.05, 0.22, -0.92)
  shot(24, 0, 0.64, 0.72, 0.12, 0.68, { azimuth: -0.2, from: { azimuth: 0.3 } })
  if (spec.cutaways.some((c) => c.beat === 28 && c.location === 'rooftop')) shot(28, 0, 0.58, 0.7, 0.05, 0.64)
  else shot(28, 1, 1.9, 2.3, 0.03, 0, { azimuth: -0.36, from: { azimuth: -0.2 } })
  shot(30, 2, 1.9, 2.3, 0.03, 0, { azimuth: 0.36, from: { azimuth: 0.2 } })
  shot(32, 0, 0.66, 0.72, 0.02, 0.7, { fov: 36 })
  shot(36, 0, 1.02, 1.28, -0.1, 0.1, { fov: 42 })
  shot(38, 0, 0.72, 0.66, 0.34, 0.48, { azimuth: 0.24, from: { azimuth: -0.1 } })
  shot(40, 0, 0.84, 1.1, 0.05, 0, { azimuth: -0.16, from: { azimuth: 0.2 } })
  shot(42, 1, 2.25, 2.5, 0.04, 0, { azimuth: -0.36 })
  shot(43, 2, 2.25, 2.5, 0.04, 0, { azimuth: 0.36 })
  shot(44, 0, 0.8, 0.7, 0.1, 0.68, { from: { azimuth: 0.34 } })
  shot(47, reluctant ? 0 : 2, 2, 2.5, 0.03)
  shots.forEach(({ count, camera, from: { zoom: fromZoom, ...from } }, i) => {
    const seconds = ((shots[i + 1]?.count ?? 48) - count) * beat
    cues.push({ t: count * beat, camera: { ...camera, cut: true, dolly: { fromZoom, seconds, ease: 'out', ...(Object.keys(from).length ? { from } : {}) } } })
  })
  // Hits the whole crew makes shake the picture a little.
  for (const count of [16, 34, 38, 47]) cues.push({ t: count * beat, shake: count === 16 ? 0.9 : 0.5 })

  if (reluctant)
    cues.push(
      { t: 0, pose: 'rest', snap: true, face: 'deadpan', react: { kind: 'stare' } },
      { t: 8 * beat, gesture: { kind: 'headshake' } },
      ...(spec.cutaways.some((c) => c.beat === 12)
        ? []
        : [
            { t: 10 * beat, react: { kind: 'eyeroll' as const } },
            { t: 12.5 * beat, face: 'skeptical' as const, react: { kind: 'doubletake' as const } },
            { t: 15 * beat, duck: true },
          ]),
    )

  for (const [who, dancer] of cast.entries()) {
    const cue = (t: number, dir: Omit<TimelineCue, 't' | 'who'>) => cues.push({ t: Math.max(0, t), who, ...dir })
    let doing: Part | null = null
    let arms: string | null = null
    let away = true
    for (let n = 0; n < 48; n++) {
      const t = n * beat
      const cut = spec.cutaways.find((c) => n >= c.beat && n < c.beat + 4)
      // Drop the regular steps for a four-beat vignette. Hit a still pose on each camera cut.
      if (cut) {
        const offset = n - cut.beat
        if (offset === 0) cue(t, { groove: null, arms: null })
        if (offset === 0 || offset === 2) {
          const angle = (who === 2 ? -1 : 1) * (offset ? -0.38 : 0.38)
          const base = { snap: true, yaw: angle, look: { x: 0, y: 0 }, duck: false }
          if (cut.action === 'strut') {
            cue(t, { ...base, pose: 'strut', walk: { x: dancer.x, z: dancer.z + (offset ? 0 : 0.48), seconds: beat * 1.85, sideways: true }, face: 'skeptical' })
          } else if (cut.action === 'paparazzi') {
            cue(t, { ...base, pose: offset ? 'victory' : 'flex', face: offset ? 'delighted' : 'deadpan' })
          } else {
            cue(t, { ...base, pose: offset ? 'point' : 'think', face: 'skeptical' })
          }
        }
        if (offset === 3 && reluctant && !who && n === 15) cue(t, { duck: true })
        doing = arms = null
        away = true
        continue
      }
      const { part, count } = partAt(who, n)
      if (part === 'out') continue
      if (n === 47) {
        // The last picture: everyone freezes on the same beat, each in their own shape.
        const last = who === (reluctant ? 0 : 2)
        cue(t - beat * 0.45, { pose: last ? 'victory' : 'ready', poseSeconds: beat * 0.85, arms: { left: last ? 'vee' : who === 1 ? 'sky' : 'hip', right: last ? 'vee' : who === 1 ? 'hip' : 'sky', seconds: beat * 0.85 }, yaw: last ? 0 : who === 1 ? 0.3 : who ? -0.3 : 0, turnSeconds: beat * 0.6, face: 'delighted', look: { x: 0, y: 0 }, duck: false, groove: { amount: 0.15 } })
        cue(t - beat * 0.6, { walk: { x: dancer.x, z: dancer.z, seconds: beat * 0.6, sideways: true } })
        continue
      }
      const cold = n === 0 || spec.cutaways.some((c) => n === c.beat + 4)
      if (part !== doing) {
        // Into a new move: its pulse, and a neutral stance for the arms to work from.
        const groove = part === 'watch' ? { style: 'sway' as const, amount: 0.55 } : MOVES[part].groove
        cue(t, { groove, pose: 'ready', duck: false, ...(cold ? { snap: true } : { poseSeconds: beat }) })
        if (part === 'watch') {
          const star = [0, 1, 2].find((d) => d !== who && !['watch', 'out'].includes(partAt(d, n).part)) ?? 0
          const over = Math.sign(cast[star].x - dancer.x)
          cue(t, { arms: { left: 'hip', right: 'hip', seconds: beat }, yaw: over * 0.34, face: who ? 'skeptical' : 'smug', look: { x: over * 1.4, y: 0, partner: star } })
          arms = 'hip,hip'
        } else cue(t, { face: 'delighted', look: null })
        doing = part
      }
      if (part === 'watch') continue
      const now = MOVES[part].count(count, who) as Count
      // Feet and body get there with the beat; arms set off early enough to hit on it.
      if (now.step) {
        const [dx, dz] = now.step
        if (dx || dz || away) {
          const lead = n === 0 ? 0 : 0.7
          cue(t - lead * beat, { walk: { x: dancer.x + dx, z: dancer.z + dz, seconds: 0.7 * beat, sideways: true } })
        }
        away = Boolean(dx || dz)
      }
      if (now.yaw !== undefined) cue(t - (cold ? 0 : TURNED * 0.6 * beat), { yaw: now.yaw, ...(cold ? { snap: true } : { turnSeconds: beat * 0.6 }) })
      const sweep = Math.min(0.42, beat * 0.85)
      const armCue = (shape: [string, string] | null, at: number, seconds: number) => {
        const key = shape ? shape.join() : null
        if (key === arms && key !== 'clap,clap') return
        cue(at - ARRIVE * seconds, { arms: shape ? { left: shape[0], right: shape[1], seconds } as TimelineCue['arms'] : null })
        arms = key
      }
      const double = now.and && spec.bpm <= 150
      if (now.arms !== undefined) armCue(now.arms, t, double ? beat * 0.5 : sweep)
      if (now.and && double) armCue(now.and, t + beat / 2, beat * 0.5)
      if (now.duck !== undefined) cue(t - 0.08, { duck: now.duck })
      // Off the floor just after the count, back on it exactly on the next.
      if (now.jump) cue(t + beat * 0.06, { duck: false, jump: { seconds: beat * 0.94, height: Math.min(0.42, 0.9 * beat) } })
      if (now.react) cue(t - 0.06, { react: { kind: now.react, side: who === 2 ? -1 : 1 } })
      if (now.face) cue(t, { face: now.face })
    }
  }
  return {
    width,
    height: (width * 16) / 9,
    fps: 30,
    frames: Math.round(end * 30),
    look: cast[0].look,
    cast,
    cues: cues.sort((a, b) => a.t - b.t),
    talk: [],
    bpm: spec.bpm,
    style: spec.style,
    lighting: 'cinematic',
    dance: { scenes, bpm: spec.bpm, headline: spec.headline, hue: spec.hue },
  }
}

export function danceDraft(spec: Dance) {
  const youtubeTags = Array.from(
    new Set([
      'claw club',
      spec.genre.toLowerCase(),
      '3d animation',
      'music video',
      ...(spec.holidayOrEvent ? [spec.holidayOrEvent.toLowerCase()] : []),
      'moltology',
    ]),
  )
  return {
    series: 'Claw Club',
    episode: spec.episode,
    format: 'instrumental-dance',
    queueId: QUEUE_IDS.CLAW_CLUB,
    cast: spec.cast.map((c) => c.id),
    title: spec.title,
    holidayOrEvent: spec.holidayOrEvent,
    themeSource: spec.themeSource,
    wardrobe: spec.cast.flatMap((c) => [c.head, c.face].filter(Boolean)),
    topic: spec.genre + ' · ' + spec.title,
    hookHeadline: spec.headline,
    narrationScript: 'Instrumental only. ' + spec.genre,
    scenePrompts: spec.shots,
    caption: spec.caption,
    firstComment: spec.firstComment,
    youtubeTitle: spec.title,
    youtubeDescription: spec.youtubeDescription,
    youtubeTags,
    youtubeCategoryId: '10',
    hashtags: [],
    isAiGenerated: false,
    containsSyntheticMedia: true,
  }
}
