import type { AnimationTimeline, TimelineCue } from '../../../src/lib/avatar3d/scripted'
import { castLook, type CastSpot } from './lesson'
import type { DanceFloor } from './dance-floor'
import { z } from 'zod'

const text = z.string().trim().min(1)
export const danceSpec = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  episode: z.number().int().positive(),
  routine: z.enum(['reluctant', 'copycat']),
  genre: text,
  prompt: text,
  headline: text.max(30),
  title: text,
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
  for (const [count, zoom, tilt] of [
    [0, 1, 0.05],
    [4, 0.49, 0.22],
    [8, 0.52, 0.15],
    [12, 1.28, 0.04],
    [16, 0.49, 0.23],
    [24, 0.84, -0.04],
    [32, 0.49, 0.25],
    [40, 0.92, 0.06],
    [44, 0.49, 0.2],
  ]) {
    cues.push({
      t: count * beat,
      camera: { zoom, tilt, pan: 0, cut: true, dolly: { fromZoom: zoom * 0.93, seconds: beat * 4 } },
    })
  }
  if (spec.routine === 'reluctant')
    cues.push(
      { t: 0, pose: 'rest', snap: true, react: { kind: 'stare' } },
      { t: 8 * beat, gesture: { kind: 'headshake' } },
      { t: 12 * beat, react: { kind: 'doubletake' } },
    )
  for (const [who, dancer] of cast.entries()) {
    const delay = spec.routine === 'copycat' ? who * 2 : 0
    const start = spec.routine === 'reluctant' && !who ? 16 : delay
    for (let n = start; n < 48; n++) {
      const step = n - delay
      const side = (step + (spec.routine === 'copycat' ? 0 : who)) % 2 ? -1 : 1
      const t = n * beat
      const turn = step % 16 === 8
      if (turn) cues.push({ t, who, react: { kind: 'twirl', side } })
      if (step % 16 >= 8 && step % 16 < 12) continue
      cues.push({
        t,
        who,
        yaw: side * 0.32,
        walk: { x: dancer.x + side * 0.17, seconds: beat * 0.91, sideways: true },
        pose: (['flex', 'ready', 'cheer', 'strut', 'victory', 'ready', 'wave', 'strut'] as const)[step % 8],
        gesture: { kind: step % 4 < 2 ? 'jab' : 'beat', side },
      })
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
    dance: { bpm: spec.bpm, headline: spec.headline, hue: spec.hue },
  }
}

export function danceDraft(spec: Dance) {
  return {
    series: 'Claw Club',
    episode: spec.episode,
    format: 'instrumental-dance',
    queueId: '6b10f0a6904f9044c99cc13c',
    cast: spec.cast.map((c) => c.id),
    title: spec.title,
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
