import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { danceDraft, danceSpec, danceTimeline } from './dance'
import { lessonScore, restFilter, scoreBrief } from './lyria'
import type { Lesson } from './lesson'

const example = (name: string) => JSON.parse(fs.readFileSync('content/animation/examples/' + name + '.json', 'utf8'))
const show: Lesson = example('moltmatch-ep01-2am-buzzing-phone')
const windows = show.scenes.map((_, i) => ({ start: i * 4, end: i * 4 + 4 }))

describe('instrumental scoring', () => {
  it('uses measured scene boundaries and preserves the verdict rest', () => {
    const prompt = scoreBrief(show, windows, 28)
    expect(prompt).toContain('[16.00-20.00s] Rest. Number three scares me.')
    expect(restFilter(show, windows)).toEqual(["volume='clip(max((16-t)/0.09,(t-20)/0.09),0,1)':eval=frame"])
    expect(scoreBrief({ ...show, score: false }, windows, 28)).toBeUndefined()
    expect(scoreBrief({ ...show, series: 'Crab Logic' }, windows, 28)).toBeUndefined()
    expect(scoreBrief({ ...show, series: 'Crab Logic', score: 'Toy piano' }, windows, 28)).toContain('Toy piano')
    expect(scoreBrief({ ...show, format: 'reaction', score: 'Toy piano' }, windows, 28)).toBeUndefined()
  })
  it('reuses a paid response and cuts the bed during a marked scene', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyria-test-'))
    const tone = path.join(dir, 'tone.mp3')
    try {
      execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', tone])
      const audio = { type: 'audio', data: fs.readFileSync(tone).toString('base64') }
      const post = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ steps: [{ type: 'model_output', content: [audio] }] }),
      })
      vi.stubEnv('GEMINI_API_KEY', 'test')
      vi.stubGlobal('fetch', post)
      const times = show.scenes.map((_, i) => ({ start: i * 0.4, end: (i + 1) * 0.4 }))
      const file = await lessonScore(show, times, 2.8, dir, tone)
      expect(file).toBe(path.join(dir, 'score.wav'))
      expect(await lessonScore(show, times, 2.8, dir, tone)).toBe(file)
      expect(post).toHaveBeenCalledTimes(1)
      const samples = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        file!,
        '-ar',
        '8000',
        '-ac',
        '1',
        '-f',
        's16le',
        '-',
      ])
      expect(samples.subarray(16000, 20000).some(Boolean)).toBe(true)
      expect(samples.subarray(27000, 31000).some(Boolean)).toBe(false)
      expect(samples.subarray(36000, 40000).some(Boolean)).toBe(true)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
  it('falls back on provider errors without making a second charge', async () => {
    const post = vi.fn().mockResolvedValue({ ok: false, status: 429 })
    vi.stubEnv('GEMINI_API_KEY', 'test')
    vi.stubGlobal('fetch', post)
    try {
      expect(await lessonScore(show, windows, 28, 'tmp/no-score-test', 'voice.mp3')).toBeUndefined()
      expect(post).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })
})

describe('Claw Club', () => {
  const spec = danceSpec.parse(example('claw-club-dad'))
  it('reserves the lead for the drop and keeps the backup dancers moving', () => {
    const timeline = danceTimeline(spec, 1080)
    expect(danceDraft(spec)).toMatchObject({ holidayOrEvent: 'Christmas', wardrobe: ['dark-sunglasses', 'santa-hat'] })
    expect(timeline.frames).toBe(675)
    // Steps set off a little early so the feet land on the beat.
    const lands = (who: number) => { const c = timeline.cues.find((q) => q.who === who && q.walk)!; return c.t + c.walk!.seconds }
    expect(lands(0)).toBeCloseTo(7.5)
    expect(timeline.cues.find((c) => c.who === 1 && c.walk)?.t).toBe(0)
    expect(timeline.talk).toEqual([])
    expect(danceDraft(spec)).toMatchObject({
      queueId: '6b220a2e375622287eccc272',
      containsSyntheticMedia: true,
      youtubeCategoryId: '10',
      youtubeTags: expect.arrayContaining(['claw club', spec.genre.toLowerCase(), '3d animation', 'music video', 'moltology']),
    })
  })
  it('replaces steps with four-beat cutaways and returns to the club', () => {
    const { dance, cues } = danceTimeline(spec, 360)
    expect(dance.scenes.map(s => [s.beat, s.location])).toEqual([
      [0, 'club'], [12, 'marquee'], [16, 'club'], [28, 'rooftop'], [32, 'club'],
    ])
    const portraits = cues.filter(c => c.snap && c.t === 28 * 60 / spec.bpm)
    expect(portraits.map(c => c.pose)).toEqual(['flex', 'flex', 'flex'])
    expect(danceSpec.safeParse({ ...spec, cutaways: [spec.cutaways[0], spec.cutaways[0]] }).success).toBe(false)
    const simple = danceSpec.parse({ ...spec, cutaways: undefined })
    expect(danceTimeline(simple, 360).dance.scenes).toEqual([{ beat: 0, location: 'club' }])
  })

  it('cuts on beats, covers every dancer and lands before the finish', () => {
    for (const episode of [spec, danceSpec.parse(example('claw-club-lag'))]) {
      const { cues, frames, fps } = danceTimeline(episode, 360)
      const shots = cues.filter((c) => c.camera)
      expect(shots.length).toBeGreaterThanOrEqual(20)
      for (const shot of shots) {
        const count = (shot.t * episode.bpm) / 60
        expect(count).toBeCloseTo(Math.round(count))
      }
      expect(new Set(shots.filter((c) => c.camera!.zoom > 2.4).map((c) => c.camera!.subject))).toEqual(
        new Set([0, 1, 2]),
      )
      const jumps = cues.filter((c) => c.jump)
      expect(jumps).toHaveLength(6)
      for (const jump of jumps) expect(jump.t + jump.jump!.seconds).toBeLessThan(frames / fps)
    }
  })
  it('staggers a copycat routine and recalculates timing for a faster track', () => {
    const timeline = danceTimeline({ ...spec, routine: 'copycat', bpm: 160 }, 360)
    expect(timeline.frames).toBe(540)
    const first = timeline.cues.find((c) => c.who === 2 && c.walk)!
    expect(first.t + first.walk!.seconds).toBeCloseTo(1.5)
    expect(danceSpec.safeParse({ ...spec, bpm: 0 }).success).toBe(false)
  })
})
