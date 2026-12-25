/**
 * Reads a planned lesson the way a director reads a shot list: how long each shot holds, whether
 * the camera, the faces and the listeners are doing anything, and where the picture goes flat.
 * Advice, not a gate: `anim:create` prints it with and without `--check`.
 */
import type { AnimationTimeline, CameraCue } from '../../../src/lib/avatar3d/scripted'
import { castOf, facesOf, findCastNamesInText, NARRATOR, speakerOf, wordsOf, type Lesson, type sceneWindows } from './lesson'

export interface ReportShot {
  start: number
  seconds: number
  scene: number
  /** Whose shot it is, or `all`. */
  on: string
  size: 'wide' | 'full' | 'medium' | 'close' | 'face'
  moving: boolean
}
export interface DirectionReport {
  shots: ReportShot[]
  averageSeconds: number
  notes: string[]
}

const sizeOf = (zoom: number): ReportShot['size'] => (zoom < 0.8 ? 'wide' : zoom < 1.2 ? 'full' : zoom < 1.7 ? 'medium' : zoom < 2.3 ? 'close' : 'face')
/** The longest a locked-off shot holds before a phone viewer's thumb moves. */
const STILL_LIMIT = 4

export function directionReport(lesson: Lesson, timeline: AnimationTimeline, windows: ReturnType<typeof sceneWindows>): DirectionReport {
  const end = timeline.frames / timeline.fps
  const cast = castOf(lesson)
  const cameras = timeline.cues.filter((c): c is typeof c & { camera: CameraCue } => Boolean(c.camera) && c.t < end)
  const sceneAt = (t: number) => Math.max(0, windows.findLastIndex((w) => w.start <= t + 1e-3))
  const busyScene = (i: number) => {
    const s = lesson.scenes[i]
    return Boolean(s.sourceClip || s.monitorImage || s.forumCard || s.monitorVideo || s.brollVideo)
  }
  // A cut, a glide to a new framing and a whip all start a shot; the ram of a crash or a punch belongs to its own.
  const starts = cameras.filter((c, k) => k === 0 || c.camera.cut || (c.camera.rate ?? 0) < 10)
  const shots = starts.map((c, k): ReportShot => {
    const until = starts[k + 1]?.t ?? end
    const landed = (cameras.findLast((x) => x.t >= c.t && x.t < until) ?? c).camera
    const scene = sceneAt(c.t)
    const wide = landed.zoom < 0.8
    return {
      start: c.t,
      seconds: until - c.t,
      scene,
      on: wide && cast.length > 1 ? 'all' : (cast[landed.subject ?? 0]?.id ?? 'all'),
      size: sizeOf(landed.zoom),
      moving: Boolean(c.camera.dolly && c.camera.dolly.seconds > 0.5) || landed !== c.camera,
    }
  })
  const notes: string[] = []
  const at = (t: number) => `${t.toFixed(1)}s`

  for (const s of shots) {
    if (!s.moving && s.seconds > STILL_LIMIT && !busyScene(s.scene)) notes.push(`${at(s.start)} (scene ${s.scene + 1}): one still shot for ${s.seconds.toFixed(1)}s. Add a cut on a word, or move: drift, orbit or push-in`)
  }
  for (let k = 1; k < shots.length; k++) {
    const [a, b] = [shots[k - 1], shots[k]]
    if (a.on === b.on && a.size === b.size && a.scene !== b.scene && !busyScene(b.scene) && !busyScene(a.scene)) notes.push(`${at(b.start)} (scene ${b.scene + 1}): cuts from ${a.on} ${a.size} to the same shot. Change the size or the angle, or cut to someone else`)
  }
  const sizes = new Set(shots.map((s) => s.size))
  if (shots.length >= 4 && sizes.size < 3) notes.push(`only ${sizes.size} shot size${sizes.size === 1 ? '' : 's'} (${[...sizes].join(', ')}). Save a close shot for the turn or the punchline`)

  const loud = lesson.scenes.filter((s) => ['crash', 'whip', 'dolly-zoom'].includes(s.move ?? '') || s.punch).length
  if (loud > Math.max(2, Math.ceil(lesson.scenes.length / 3))) notes.push(`${loud} of ${lesson.scenes.length} scenes use a crash, whip, dolly-zoom or punch. Two in a short is plenty, or none of them lands`)

  // Faces: everyone who talks should change expression along the way.
  for (const { id } of cast) {
    const own = lesson.scenes.map((s) => (((speakerOf(lesson, s) === NARRATOR ? lesson.host : speakerOf(lesson, s)) === id ? s.face : s.act?.[id]?.face)))
    const faces = new Set(own.flatMap((f) => facesOf(f).map((x) => x.face)))
    const lines = lesson.scenes.filter((s) => speakerOf(lesson, s) === id && !s.sourceClip).length
    if (lines >= 2 && faces.size < 2) notes.push(`${id} has ${lines} lines and ${faces.size ? 'one face' : 'no directed face'}. Change it where the thought changes (face takes a word)`)
  }
  // Listeners: comedy is in the reaction.
  if (cast.length > 1) {
    const heard = lesson.scenes.filter((s) => !s.sourceClip && speakerOf(lesson, s) !== NARRATOR)
    const reacted = heard.filter((s) => Object.entries(s.act ?? {}).some(([id, a]) => id !== speakerOf(lesson, s) && (a.face || a.react?.length || a.gesture?.length || a.pose)))
    if (heard.length >= 3 && reacted.length < heard.length / 3) notes.push(`listeners are directed in ${reacted.length} of ${heard.length} scenes. Give them a face or a reaction in act, on the word that causes it`)
    const seen = new Set(shots.map((s) => s.on))
    for (const { id } of cast) if (!seen.has(id) && !seen.has('all')) notes.push(`${id} is never in a shot`)
  }
  const last = lesson.scenes.at(-1)
  if (last && lesson.format !== 'clip' && !busyScene(lesson.scenes.length - 1) && !last.react?.length && !last.face && !last.punch && !Object.values(last.act ?? {}).some((a) => a.face || a.react?.length)) notes.push('the last scene has no face or reaction to end on')
  if (lesson.format !== 'clip') {
    if (!lesson.allowCastNames && !lesson.hookTitle && !lesson.hookSticker) {
      const hits: string[] = []
      lesson.scenes.forEach((s, i) => {
        if (s.sourceClip || !s.line?.trim()) return
        const found = findCastNamesInText(s.line)
        if (found.length) hits.push(`scene ${i + 1} (${found.join(', ')})`)
      })
      const captionHits = findCastNamesInText(lesson.caption ?? '')
      if (captionHits.length) hits.push(`caption (${captionHits.join(', ')})`)
      const titleHits = findCastNamesInText(lesson.youtubeTitle ?? '')
      if (titleHits.length) hits.push(`youtubeTitle (${titleHits.join(', ')})`)
      if (hits.length) {
        notes.push(`cast names appear in viewer-facing copy: ${hits.join(', ')}. Drop character names (or set allowCastNames: true if a gag genuinely requires one).`)
      }
    }
    const emptyBridgeRe = /\b(?:wait(?:\.|,|!)?\s+(?:till\s+you\s+)?hear|hold\s+on(?:\.|,|!)?\s+let\s+(?:him|her|them)\s+finish|listen\s+to\s+what\s+(?:he|she|they))\b/i
    lesson.scenes.forEach((s, i) => {
      if (s.sourceClip || !s.line?.trim()) return
      if (emptyBridgeRe.test(s.line)) {
        notes.push(`scene ${i + 1}: empty clip bridge ("Wait. Hear..." / "Hold on..."). Cut filler and state the twist or escalation directly.`)
      }
    })
    const spokenLines = lesson.scenes.filter((s) => !s.sourceClip && s.line?.trim()).map((s) => s.line.trim())
    const tailText = spokenLines.slice(-2).join(' ')
    if ((tailText.match(/\bteam\s+[a-z]/gi) ?? []).length >= 2) {
      notes.push('ending uses a formulaic "Team X / Team Y" spoken poll sign-off. Let the hosts disagree naturally into the hard cut instead.')
    }
    if (
      lesson.format === 'reaction' &&
      lesson.hookMode !== 'title-card' &&
      lesson.scenes[1]?.sourceClip &&
      wordsOf(lesson.scenes[0]?.line ?? '').length <= 6
    ) {
      notes.push('reaction jumps from a short spoken hook straight into clip 1. Use hookMode: "title-card" so Scene 1 can speak a crisp 1-sentence plain-English setup under the 2–5 word title card.')
    }
    const lastSpoken = spokenLines.at(-1) ?? ''
    if (lesson.format === 'sketch' && /(?:^|[.!?]\s*)respect[.!]?(?:\s|$)/i.test(lastSpoken)) {
      notes.push('final sketch line uses the overused "Respect." closer. Write a fresher punchline.')
    }
  }
  return { shots, averageSeconds: shots.length ? end / shots.length : 0, notes }
}
