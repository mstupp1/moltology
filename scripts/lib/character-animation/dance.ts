import type { AnimationTimeline, TimelineCue } from '../../../src/lib/avatar3d/scripted'
import { castLook, type CastSpot } from './lesson'
import { locations, type DanceFloor } from './dance-floor'
import { QUEUE_IDS } from '../zernio-client'
import { z } from 'zod'

const text = z.string().trim().min(1)
export const danceSpec = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  episode: z.number().int().positive(),
  routine: z.enum(['reluctant', 'copycat']),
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

/** Six eight-counts. The lead sits out the first two, then steals the drop. */
export function danceTimeline(spec: Dance, width: number): AnimationTimeline & { dance: DanceFloor } {
  const beat = 60 / spec.bpm
  const cast = spec.cast.map(({ id, head, face }, i) => {
    const equipment: CastSpot['equipment'] = {}
    if (head) equipment.head = { visualKey: head, rarity: 'rare' }
    if (face) equipment.face = { visualKey: face, rarity: 'rare' }
    return { look: castLook(id, undefined, equipment), x: [0, -1.38, 1.38][i], z: i ? -1.25 : 0 }
  })
  const cues: TimelineCue[] = []
  const scenes: DanceFloor['scenes'] = [{ beat: 0, location: 'club' }]
  for (const cut of [...spec.cutaways].sort((a, b) => a.beat - b.beat)) {
    scenes.push({ beat: cut.beat, location: cut.location }, { beat: cut.beat + 4, location: 'club' })
  }
  // Hold the wide through the big moves. Cut from one face to the next on the answer beats.
  function shot(
    count: number,
    subject: number,
    fromZoom: number,
    zoom: number,
    tilt: number,
    lift = 0,
    extra: { azimuth?: number; fov?: number; roll?: number } = {},
  ) {
    cues.push({
      t: count * beat,
      camera: {
        subject,
        zoom,
        tilt,
        lift,
        pan: cast[subject].x,
        azimuth: extra.azimuth ?? 0,
        fov: extra.fov ?? 26,
        roll: extra.roll ?? 0,
        cut: true,
        dolly: { fromZoom, seconds: beat * 1.8 },
      },
    })
  }
  const reluctant = spec.routine === 'reluctant'
  shot(0, 0, 1.16, 1.55, 0.03, 0.14, { azimuth: -0.14, fov: 34 })
  shot(2, 1, 1.42, 1.85, 0.06, 0.07)
  shot(4, 2, 1.85, 1.48, 0.05, 0.07)
  shot(6, 0, 0.56, 0.48, 0.24)
  shot(8, 0, reluctant ? 1.7 : 0.67, reluctant ? 2.1 : 0.51, 0.02)
  shot(10, 0, 0.5, 0.53, 0.32)
  if (spec.cutaways.some((c) => c.beat === 12 && c.action === 'strut')) shot(12, 0, 0.48, 0.61, 0.09)
  else shot(12, 0, 1.15, 1.65, -0.06)
  shot(14, 0, 1.9, 2.68, 0.03)
  shot(16, 0, 0.65, 0.5, 0.16)
  shot(20, 0, 1.14, 1.44, -0.1)
  shot(22, 0, 1.82, 2.15, 0.26, -0.92)
  shot(24, 0, 0.47, 0.53, 0.28)
  if (spec.cutaways.some((c) => c.beat === 28 && c.location === 'rooftop')) shot(28, 0, 0.46, 0.57, 0.05)
  else shot(28, 1, 2.1, 2.85, 0.03)
  shot(30, 2, 2.1, 2.85, 0.03)
  shot(32, 0, 0.5, 0.54, 0.13)
  shot(36, 0, 1.1, 1.5, -0.08)
  shot(38, 0, 0.5, 0.46, 0.38)
  shot(40, 0, 0.84, 1.15, 0.06)
  shot(42, 1, 2.6, 2.9, 0.04)
  shot(43, 2, 2.6, 2.9, 0.04)
  shot(44, 0, 0.57, 0.49, 0.2)
  shot(47, reluctant ? 0 : 2, 2.1, 2.6, 0.03)
  if (reluctant)
    cues.push(
      { t: 0, pose: 'rest', snap: true, face: 'deadpan', react: { kind: 'stare' } },
      { t: 8 * beat, gesture: { kind: 'headshake' } },
      ...(spec.cutaways.some((c) => c.beat === 12)
        ? []
        : [
            { t: 12 * beat, face: 'skeptical' as const, react: { kind: 'doubletake' as const } },
            { t: 15 * beat, duck: true },
          ]),
    )
  for (const [who, dancer] of cast.entries()) {
    const delay = reluctant ? 0 : who * 2
    const start = reluctant && !who ? (spec.cutaways.some((c) => c.beat === 12) ? 12 : 16) : delay
    for (let n = start; n < 48; n++) {
      const step = n - delay
      const side = (step + (reluctant ? who : 0)) % 2 ? -1 : 1
      const t = n * beat
      const move = (dir: Omit<TimelineCue, 't' | 'who'>) => cues.push({ t, who, ...dir })
      const travel = (dx: number, dz = 0, beats = 0.91) => ({
        x: dancer.x + dx,
        z: dancer.z + dz,
        seconds: beat * beats,
        sideways: true,
      })
      // Drop the regular steps for a four-beat vignette. Hit a still pose on each camera cut.
      const cut = spec.cutaways.find((c) => n >= c.beat && n < c.beat + 4)
      if (cut) {
        const offset = n - cut.beat
        if (offset === 0 || offset === 2) {
          const angle = (who === 2 ? -1 : 1) * (offset ? -0.38 : 0.38)
          const base = { snap: true, yaw: angle, look: { x: 0, y: 0 }, duck: false }
          if (cut.action === 'strut') {
            move({ ...base, pose: 'strut', walk: travel(0, offset ? 0 : 0.48, 1.85), face: 'skeptical' })
          } else if (cut.action === 'paparazzi') {
            move({ ...base, pose: offset ? 'victory' : 'flex', face: offset ? 'delighted' : 'deadpan' })
          } else {
            move({ ...base, pose: offset ? 'point' : 'think', face: 'skeptical' })
          }
        }
        if (offset === 3 && reluctant && !who && n === 15) move({ duck: true })
        continue
      }
      if (spec.cutaways.some((c) => n === c.beat + 4)) move({ face: 'delighted', look: null })
      if (n === 47 && who === (reluctant ? 0 : 2)) {
        move({ pose: 'victory', yaw: 0, face: 'delighted', look: { x: 0, y: 0 }, walk: travel(0) })
        continue
      }
      if (step === 0 || step === 16) move({ face: 'delighted', duck: false })
      // Side shuffle, two claps and a turn. The delayed trio repeats the lead's exact steps.
      if (step < 8) {
        move({
          walk: travel(side * 0.16),
          yaw: side * 0.29,
          pose: step % 2 ? 'strut' : 'ready',
          gesture: { kind: step >= 4 ? 'clap' : 'jab', side },
        })
      } else if (step === 8 || step === 24) {
        move({ react: { kind: 'twirl', side }, walk: travel(0, 0, 2) })
      } else if (step >= 12 && step < 16) {
        move({ yaw: side * 0.55, pose: 'flex', gesture: { kind: 'tilt', side } })
      } else if (step >= 16 && step < 20) {
        // March downstage and back, punching alternating claws overhead.
        move({
          walk: travel(side * 0.1, [0.2, 0.38, 0.18, 0][step - 16]),
          yaw: side * 0.24,
          pose: step % 2 ? 'victory' : 'cheer',
          gesture: { kind: 'beat', side },
        })
      } else if (step >= 20 && step < 24) {
        move({ pose: 'point', yaw: side * 0.63, walk: travel(side * 0.2), gesture: { kind: 'point', side } })
      } else if (step >= 28 && step < 32) {
        move({ yaw: side * 0.42, pose: 'wave', gesture: { kind: 'wave', side } })
      } else if (step >= 32 && step < 40) {
        // Squat on the pickup, jump on the downbeat, settle before the next pickup.
        if (step % 4 === 0) move({ duck: true, pose: 'ready', yaw: 0 })
        if (step % 4 === 1) move({ duck: false, jump: { seconds: beat * 1.35, height: 0.38 }, pose: 'cheer' })
        if (step % 4 === 3) move({ gesture: { kind: 'clap' } })
      } else if (step >= 40) {
        move({
          pose: step >= 44 ? 'victory' : 'flex',
          yaw: side * 0.27,
          walk: travel(side * 0.12),
          gesture: { kind: step >= 44 ? 'open' : 'jab', side },
        })
      }
    }
  }
  return {
    width,
    height: (width * 16) / 9,
    fps: 30,
    frames: Math.round(48 * beat * 30),
    look: cast[0].look,
    cast,
    cues: cues.sort((a, b) => a.t - b.t),
    talk: [],
    lighting: 'cinematic',
    dance: { scenes, bpm: spec.bpm, headline: spec.headline, hue: spec.hue },
  }
}

export function danceDraft(spec: Dance) {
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
    hashtags: [],
    isAiGenerated: false,
    containsSyntheticMedia: true,
  }
}
