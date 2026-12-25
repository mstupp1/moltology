import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cameraAt, CAMERA_MOVES, SHOTS, timelinePlayer, type TimelineStage } from '../../../src/lib/avatar3d/scripted'
import { lensPoint, scatter } from './accumulate'
import { directionReport } from './direction'
import { buildTimeline, castLook, castOf, coverLine, estimateWords, lessonProblems, narrationOf, type Lesson, type LessonScene } from './lesson'

const dialogue: Lesson = JSON.parse(fs.readFileSync('content/animation/examples/nightly-molt-audit.json', 'utf8'))
const [a, b] = castOf(dialogue).map((c) => c.id)
const LONG = 'I kept the whole shell in a box under my bed, because nobody told me that I was allowed to throw it away.'
const lessonOf = (scenes: Partial<LessonScene>[], extra: Partial<Lesson> = {}): Lesson => ({
  ...dialogue,
  hookHeadline: 'Hello there.',
  ...extra,
  scenes: [{ line: 'Hello there.', speaker: a, shot: 'two', description: 'x' }, ...scenes.map((s) => ({ line: 'That is a very small box.', speaker: b, shot: 'medium' as const, description: 'x', ...s }))],
})
const plan = (lesson: Lesson) => {
  const looks = Object.fromEntries(castOf(lesson).map((c) => [c.id, castLook(c.id)]))
  return buildTimeline(lesson, looks, estimateWords(narrationOf(lesson)), [[], []], { width: 1080, height: 1920, fps: 30 })
}
const camerasIn = (lesson: Lesson, scene: number) => {
  const { timeline, windows } = plan(lesson)
  return timeline.cues.filter((c) => c.camera && c.t >= windows[scene].start - 1e-6 && c.t < windows[scene].end - 1e-6)
}

describe('camera moves', () => {
  it('ends every move on the framing the shot asked for', () => {
    for (const move of CAMERA_MOVES) {
      const cue = camerasIn(lessonOf([{ move }]), 1).at(-1)!
      const end = cameraAt(cue.camera!, 99)
      expect(end.zoom, move).toBeGreaterThan(SHOTS.medium.zoom * 0.95)
      expect(end.zoom, move).toBeLessThan(SHOTS.medium.zoom * 1.06)
      expect(Math.abs(end.pan), move).toBeGreaterThan(0.9)
    }
  })

  it('whips over from the last shot without a break, and holds still through a dolly zoom', () => {
    const first = camerasIn(lessonOf([{ move: 'cut' }, { move: 'whip', speaker: a }]), 1)[0].camera!
    const whip = camerasIn(lessonOf([{ move: 'cut' }, { move: 'whip', speaker: a }]), 2)[0].camera!
    expect(cameraAt(whip, 0)).toMatchObject({ pan: first.pan, zoom: first.zoom })
    expect(Math.sign(whip.pan)).toBe(-Math.sign(first.pan))
    const dolly = camerasIn(lessonOf([{ move: 'dolly-zoom' }]), 1)[0].camera!
    expect(cameraAt(dolly, 99).fov! - cameraAt(dolly, 0).fov!).toBeGreaterThan(20)
  })

  it('looks over the shoulder of whoever is listening, from their side', () => {
    const left = camerasIn(lessonOf([{ shot: 'over-shoulder', speaker: a }]), 1)[0].camera!
    const right = camerasIn(lessonOf([{ shot: 'over-shoulder', speaker: b }]), 1)[0].camera!
    expect(Math.sign(left.azimuth!)).toBe(-Math.sign(right.azimuth!))
    const at = castOf(dialogue).find((c) => c.id === a)!.at
    expect(Math.sign(left.azimuth!)).toBe(at === 'left' ? 1 : -1)
  })
})

describe('covering a line', () => {
  it('stays on someone until they walk, then finds them where they end up', () => {
    const [before, after] = camerasIn(lessonOf([{ shot: 'close', walk: { to: 'center', word: 4 }, cuts: [{ word: 4, shot: 'medium' }] }]), 1).map((c) => c.camera!)
    const still = camerasIn(lessonOf([{ shot: 'close' }]), 1)[0].camera!
    expect(before.pan).toBeCloseTo(still.pan)
    expect(after.pan).toBeCloseTo(0)
  })

  it('leaves short lines alone and cuts long ones at a pause, never on a flash of a shot', () => {
    expect(coverLine(estimateWords('Too short to cut.'), 0, 1.6, 1, 'x', 1.35)).toEqual([])
    const words = estimateWords(LONG)
    const end = words.at(-1)!.endMs / 1000 + 0.2
    for (let scene = 0; scene < 8; scene++) {
      const cuts = coverLine(words, 0, end, scene, 'x', 1.35)
      expect(cuts.length).toBeGreaterThan(0)
      const edges = [0, ...cuts.map((c) => c.t), end]
      for (let k = 1; k < edges.length; k++) expect(edges[k] - edges[k - 1]).toBeGreaterThan(1)
      // Whoever is talking always gets the camera back.
      expect(cuts.at(-1)!.cut.focus).toBeUndefined()
    }
  })

  it('can be turned off, or written by hand', () => {
    expect(camerasIn(lessonOf([{ line: LONG }]), 1).length).toBeGreaterThan(1)
    expect(camerasIn(lessonOf([{ line: LONG }], { coverage: 'none' }), 1)).toHaveLength(1)
    expect(camerasIn(lessonOf([{ line: LONG, cuts: [] }]), 1)).toHaveLength(1)
    const own = camerasIn(lessonOf([{ line: LONG, cuts: [{ word: 4, shot: 'close', focus: a }, { word: 9 }] }]), 1)
    expect(own).toHaveLength(3)
    expect(own[1].camera!.subject).toBe(castOf(dialogue).findIndex((c) => c.id === a))
    const bad = lessonProblems(lessonOf([{ cuts: [{ word: 40 }, { word: 2, shot: 'sideways' as never }] }]))
    expect(bad.join('\n')).toMatch(/cut word 40/)
    expect(bad.join('\n')).toMatch(/cut shot "sideways"/)
  })

  it('reports flat stretches and undirected listeners', () => {
    const flat = lessonOf([{ line: LONG }, { line: LONG, speaker: b }], { coverage: 'none' })
    const { timeline, windows } = plan(flat)
    const { notes, shots } = directionReport(flat, timeline, windows)
    expect(shots).toHaveLength(3)
    expect(notes.join('\n')).toMatch(/one still shot/)
    expect(notes.join('\n')).toMatch(/to the same shot/)
    expect(notes.join('\n')).toMatch(/no directed face/)
  })

  it('flags script-craft leaks: cast names on drafts, empty clip bridges, Team X/Y closers, short reaction openers, and Respect buttons', () => {
    const draftWithNames = lessonOf([{ line: 'Relax, Vera, just pick one task.' }], {
      caption: 'Juno talks habits.',
      youtubeTitle: 'Sol tries focus #shorts',
    })
    const { timeline: t0, windows: w0 } = plan(draftWithNames)
    const nameNotes = directionReport(draftWithNames, t0, w0).notes.join('\n')
    expect(nameNotes).toContain('cast names appear in viewer-facing copy')
    expect(nameNotes).toContain('scene 2 (vera)')
    expect(nameNotes).toContain('caption (juno)')
    expect(nameNotes).toContain('youtubeTitle (sol)')

    const reaction: Lesson = {
      ...dialogue,
      format: 'reaction',
      hookHeadline: 'Wear a wire to dinner?',
      scenes: [
        { speaker: a, line: 'Wear a wire to dinner?', shot: 'two', description: 'hook' },
        {
          line: '',
          shot: 'two',
          description: 'clip 1',
          sourceClip: { path: 'tmp/clip.mp4', start: 0, duration: 4, attribution: 'Channel · Title' },
        },
        { speaker: b, line: 'Wait. Hear what he plans next.', shot: 'close', description: 'bridge' },
        { speaker: a, line: 'Team Wiretap. Bring the receipts.', shot: 'close', description: 'side a' },
        { speaker: b, line: 'Team No Tape. Pass the gravy.', shot: 'close', description: 'side b' },
      ],
    }
    const looks = Object.fromEntries(castOf(reaction).map((c) => [c.id, castLook(c.id)]))
    const words = estimateWords(narrationOf(reaction))
    const built = buildTimeline(reaction, looks, words, [[], []], {
      width: 1080,
      height: 1920,
      fps: 30,
      clipWindows: { 1: { start: 2, end: 6 } },
    })
    const rxNotes = directionReport(reaction, built.timeline, built.windows).notes.join('\n')
    expect(rxNotes).toContain('scene 3: empty clip bridge')
    expect(rxNotes).toContain('formulaic "Team X / Team Y" spoken poll sign-off')
    expect(rxNotes).toContain('Use hookMode: "title-card"')

    const withTitleCard = { ...reaction, hookMode: 'title-card' as const }
    const rxTitleNotes = directionReport(withTitleCard, built.timeline, built.windows).notes.join('\n')
    expect(rxTitleNotes).not.toContain('Use hookMode: "title-card"')

    const respectSketch = lessonOf([{ line: 'Wild move. Respect.' }], { format: 'sketch' })
    const { timeline: t1, windows: w1 } = plan(respectSketch)
    expect(directionReport(respectSketch, t1, w1).notes.join('\n')).toContain('overused "Respect." closer')
  })
})

describe('film exposure', () => {
  it('spreads samples over the pixel and the lens', () => {
    const lens = Array.from({ length: 8 }, (_, k) => lensPoint(k, 8))
    expect(new Set(lens.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size).toBe(8)
    for (const p of lens) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(1)
    const mean = Array.from({ length: 64 }, (_, k) => scatter(k)).reduce((s, p) => s + p.x + p.y, 0) / 128
    expect(mean).toBeCloseTo(0.5, 1)
  })

  it('never blurs a cut into the shot before it, and passes the same time as a plain frame', () => {
    const seen: { zoom?: number; pan?: number }[] = []
    let clock = 0
    const stage = { setCast() {}, setLook() {}, setProps() {}, member: () => null, setCamera: (c: object) => { now = c }, setMemberYaw() {}, setMemberPosition() {}, setCameraLife() {}, setSpin() {}, step: (dt: number) => { clock += dt } } as unknown as TimelineStage
    let now = {}
    const camera = (zoom: number) => ({ zoom, tilt: 0, pan: 0, cut: true, dolly: { fromZoom: zoom * 0.9, seconds: 1 } })
    const player = timelinePlayer(stage, { width: 9, height: 16, fps: 30, frames: 30, look: castLook('juno'), talk: [], cues: [{ t: 0, camera: camera(1) }, { t: 10 / 30, camera: camera(2) }] })
    for (let f = 0; f <= 10; f++) player.seek(f, { samples: 6, shutter: 0.5, before() {}, after: () => { if (f === 10) seen.push(now) } })
    expect(seen).toHaveLength(6)
    for (const c of seen) expect(c.zoom).toBeGreaterThan(1.7)
    expect(clock).toBeCloseTo(11 / 30)
  })
})
