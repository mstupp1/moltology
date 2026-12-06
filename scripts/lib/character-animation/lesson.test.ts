import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildTimeline, castLook, castOf, estimateWords, groundingReport, lessonProblems, narrationOf, reelDraftFrom, sceneWindows, talkFromWords, type Lesson } from './lesson'
import { segmentsOf } from './voices'
import { talkFromSamples } from './talk'

const example: Lesson = JSON.parse(fs.readFileSync(path.resolve('content/animation/examples/daily-shedding-routine.json'), 'utf8'))
const dialogue: Lesson = JSON.parse(fs.readFileSync(path.resolve('content/animation/examples/nightly-molt-audit.json'), 'utf8'))
const sketch: Lesson = JSON.parse(fs.readFileSync(path.resolve('content/animation/examples/walking-forward.json'), 'utf8'))

describe('animated lessons', () => {
  it('accepts the example lesson and resolves its host from the cast', () => {
    expect(lessonProblems(example)).toEqual([])
    const look = castLook(example.host)
    expect(look.race).toBe('crab')
    expect(look.temperament).toBe('lively')
  })

  it('dresses a cast member for one lesson over their own gear, including simultaneous head and face slots', () => {
    const look = castLook('bo', undefined, {
      carapace: { visualKey: 'turkey-suit', rarity: 'legendary' },
      head: { visualKey: 'turkey-hat', rarity: 'uncommon' },
      face: { visualKey: 'wire-reading-glasses', rarity: 'uncommon' },
    })
    expect(look.equipment?.carapace?.visualKey).toBe('turkey-suit')
    expect(look.equipment?.head?.visualKey).toBe('turkey-hat')
    expect(look.equipment?.face?.visualKey).toBe('wire-reading-glasses')
    expect(castLook('bo').equipment?.head?.visualKey).toBe('creator-beanie')
    expect(castLook('nell').equipment?.face?.visualKey).toBe('creator-headset')
    expect(() => castLook('bo', undefined, { head: { visualKey: 'turkey-suit', rarity: 'legendary' } })).toThrow(/does not fit/)
  })

  it('flags lessons that would make a bad short', () => {
    const bad = { ...example, hookHeadline: 'Something else entirely.', scenes: example.scenes.slice(0, 5) }
    const problems = lessonProblems(bad)
    expect(problems).toContain('a short has six to ten scenes')
    expect(problems).toContain('scene 1 must be exactly the hookHeadline (put the rest of the line in scene 2)')
    const wrongWord = { ...example, scenes: example.scenes.map((s, i) => (i === 0 ? { ...s, react: [{ kind: 'snap' as const, word: 40 }] } : s)) }
    expect(lessonProblems(wrongWord).some((p) => p.includes('reaction word 40'))).toBe(true)
  })

  it('times scenes from where their first word is spoken', () => {
    const words = estimateWords(narrationOf(example))
    const windows = sceneWindows(example, words, 30)
    expect(windows).toHaveLength(6)
    expect(windows[0].start).toBe(0)
    expect(windows[1].firstWord).toBe(6)
    for (let i = 1; i < windows.length; i++) {
      expect(windows[i].start).toBeLessThan(words[windows[i].firstWord].startMs / 1000)
      expect(windows[i - 1].end).toBe(windows[i].start)
    }
    expect(() => sceneWindows(example, words.slice(1), 30)).toThrow(/re-run the voice step/)
  })

  it('builds cues on the voice timings and a speech level per frame', () => {
    const words = estimateWords(narrationOf(example))
    const fps = 30
    const frames = Math.ceil(((words.at(-1)!.endMs) / 1000 + 0.8) * fps)
    const talk = talkFromWords(words, fps, frames)
    expect(talk.some((v) => v > 0.5)).toBe(true)
    expect(talk[0]).toBe(0)
    const { timeline, hookEnd } = buildTimeline(example, { [example.host]: castLook(example.host) }, words, [talk], { width: 540, height: 960, fps, hookLift: 0.5 })
    expect(timeline.frames).toBe(frames)
    expect(timeline.look.pose).toBe('point')
    // The hook opens on a cut with the camera aimed high, then lets the character back up after it.
    expect(timeline.cues[0]).toMatchObject({ t: 0, camera: { cut: true, lift: 0.5 } })
    // The lift holds through the first scene and goes on a cut, never a slide.
    expect(timeline.cues.some((c) => c.t > 0 && c.t <= hookEnd && c.camera)).toBe(false)
    const second = timeline.cues.find((c) => c.t > 0 && c.camera)
    expect(second?.camera).toMatchObject({ lift: 0, cut: true })
    // The snap on "first" in scene three lands as that word is spoken.
    const first = words.findIndex((w) => w.word === 'first.')
    expect(timeline.cues.some((c) => c.react?.kind === 'snap' && c.t === words[first].startMs / 1000)).toBe(true)
    expect(timeline.cues.map((c) => c.t)).toEqual([...timeline.cues.map((c) => c.t)].sort((a, b) => a - b))
  })

  it('turns faces into cues: at the scene start (landing at once on a cut) or on a word', () => {
    const words = estimateWords(narrationOf(example))
    const scenes = example.scenes.map((s, i) => (i === 1 ? { ...s, move: 'cut' as const, face: 'deadpan' as const } : i === 2 ? { ...s, face: [{ face: 'shocked' as const, word: 2 }] } : s))
    const lesson = { ...example, scenes }
    expect(lessonProblems(lesson)).toEqual([])
    const { timeline, windows } = buildTimeline(lesson, { [example.host]: castLook(example.host) }, words, [[]], { width: 540, height: 960, fps: 30 })
    expect(timeline.cues.find((c) => c.face === 'deadpan')).toMatchObject({ t: windows[1].start, snap: true })
    const shocked = timeline.cues.find((c) => c.face === 'shocked')!
    expect(shocked.t).toBeCloseTo(words[windows[2].firstWord + 2].startMs / 1000 - 0.1, 5)
    expect(shocked.snap).toBeUndefined()
    const bad = { ...example, scenes: example.scenes.map((s, i) => (i === 1 ? { ...s, face: 'grumpy' as never, react: [{ kind: 'stare' as const }] } : s)) }
    expect(lessonProblems(bad).some((p) => p.includes('face "grumpy"'))).toBe(true)
    expect(lessonProblems(bad).some((p) => p.includes('reaction'))).toBe(false)
  })

  it('walks a character on from off stage, round the back of whoever is in the way, and off again', () => {
    const lesson = {
      ...example,
      cast: [
        { id: example.host, at: 'left' as const, from: 'off-left' as const },
        { id: 'kit', at: 'right' as const },
      ],
      scenes: example.scenes.map((s, i) => (i === 0 ? { ...s, walk: { to: 'left' as const } } : i === 3 ? { ...s, walk: { to: 'off-right' as const, word: 1 } } : s)),
    }
    expect(lessonProblems(lesson)).toEqual([])
    const words = estimateWords(narrationOf(lesson))
    const looks = { [example.host]: castLook(example.host), kit: castLook('kit') }
    const { timeline, windows } = buildTimeline(lesson, looks, words, [[], []], { width: 540, height: 960, fps: 30 })
    expect(timeline.cast?.[0].x).toBeLessThan(-3)
    const walks = timeline.cues.filter((c) => c.walk)
    expect(walks[0]).toMatchObject({ t: 0, who: 0, walk: { x: -1.05 } })
    expect(walks[0].walk!.arc).toBeUndefined()
    // The exit crosses Kit's mark, so it bows upstage behind them.
    expect(walks[1].walk!.x).toBeGreaterThan(3)
    expect(walks[1].walk!.arc).toBeLessThan(0)
    // Walks face forward unless asked to scuttle sideways.
    expect(walks[0].walk!.sideways).toBeUndefined()
    const crabWalk = { ...lesson, scenes: lesson.scenes.map((s, i) => (i === 0 ? { ...s, walk: { to: 'left' as const, style: 'sideways' as const } } : s)) }
    expect(buildTimeline(crabWalk, looks, words, [[], []], { width: 540, height: 960, fps: 30 }).timeline.cues.find((c) => c.walk)!.walk!.sideways).toBe(true)
    expect(walks[1].t).toBeCloseTo(words[windows[3].firstWord + 1].startMs / 1000, 5)
    const stuck = { ...lesson, scenes: example.scenes }
    expect(lessonProblems(stuck)).toContain(`${example.host} starts off stage but never walks on`)
  })

  it('crash zooms and punches in on a word with a jolt', () => {
    const scenes = example.scenes.map((s, i) => (i === 1 ? { ...s, move: 'crash' as const } : i === 2 ? { ...s, punch: { word: 1 } } : s))
    const lesson = { ...example, scenes }
    expect(lessonProblems(lesson)).toEqual([])
    const words = estimateWords(narrationOf(lesson))
    const { timeline, windows } = buildTimeline(lesson, { [example.host]: castLook(example.host) }, words, [[]], { width: 540, height: 960, fps: 30 })
    const t1 = windows[1].start
    const open = timeline.cues.find((c) => c.t === t1 && c.camera?.cut)!
    const land = timeline.cues.find((c) => c.t > t1 && c.t < t1 + 0.05 && c.camera)!
    expect(open.camera!.zoom).toBeLessThan(land.camera!.zoom)
    expect(timeline.cues.some((c) => c.shake && c.t > t1 && c.t < t1 + 0.3)).toBe(true)
    const punch = timeline.cues.find((c) => c.camera?.rate === 18)!
    expect(punch.t).toBeCloseTo(words[windows[2].firstWord + 1].startMs / 1000 - 0.08, 5)
    expect(timeline.handheld).toBe(1)
  })

  it('writes a reel draft that reel:create accepts', () => {
    const draft = reelDraftFrom(example)
    expect(draft.scenePrompts).toHaveLength(6)
    expect(draft.narrationScript).toBe(narrationOf(example))
    expect(String(draft.narrationScript).startsWith(example.hookHeadline)).toBe(true)
  })

  it('reads a speech level from audio samples', () => {
    const rate = 16000
    const fps = 30
    // Half a second of silence, then half a second of a loud tone.
    const samples = new Int16Array(rate)
    for (let i = rate / 2; i < rate; i++) samples[i] = Math.round(Math.sin(i / 5) * 12000)
    const talk = talkFromSamples(samples, fps, rate)
    expect(talk).toHaveLength(30)
    expect(Math.max(...talk.slice(0, 14))).toBe(0)
    expect(talk[29]).toBeGreaterThan(0.8)
  })

  it('accepts the dialogue example and puts the host first', () => {
    expect(lessonProblems(dialogue)).toEqual([])
    expect(castOf(dialogue).map((c) => c.id)).toEqual(['juno', 'kit'])
    const bad = { ...dialogue, scenes: dialogue.scenes.map((s, i) => (i === 0 ? { ...s, speaker: 'nobody' } : s)) }
    expect(lessonProblems(bad)).toContain('scene 1 speaker "nobody" is not in the cast')
  })

  it('voices runs of lines by one speaker as one take, in their own voice', () => {
    const segments = segmentsOf(dialogue, 'BOOK RECORD REGULAR')
    expect(segments.map((s) => s.speaker)).toEqual(['kit', 'juno', 'kit', 'juno', 'kit', 'juno'])
    expect(segments[0].scenes).toEqual([0, 1]) // hook and the next line: one take
    expect(segments[3].scenes).toEqual([4, 5])
    expect(segments[0].voice).toBe('Friendly Young Female')
    expect(segments[1].voice).toBe('BOOK RECORD REGULAR')
    const narrated = { ...dialogue, scenes: dialogue.scenes.map((s) => ({ ...s, speaker: 'narrator' })) }
    expect(segmentsOf(narrated, 'Laura')).toEqual([expect.objectContaining({ speaker: 'narrator', voice: 'Laura' })])
  })

  it('stages a dialogue: two-shots take in everyone, cuts go to the speaker, listeners turn to them', () => {
    const words = estimateWords(narrationOf(dialogue))
    const looks = Object.fromEntries(castOf(dialogue).map((c) => [c.id, castLook(c.id)]))
    const { timeline, windows } = buildTimeline(dialogue, looks, words, [[], []], { width: 540, height: 960, fps: 30 })
    expect(timeline.cast?.map((c) => c.x)).toEqual([1.05, -1.05])
    expect(timeline.set).toBe('codex-study')
    const cameraAt = (t: number) => timeline.cues.find((c) => c.t === t && c.camera)!.camera!
    expect(cameraAt(windows[0].start).pan).toBe(0) // two-shot of both
    expect(cameraAt(windows[1].start).pan).toBe(-1.05) // the junior, still speaking
    expect(cameraAt(windows[2].start).pan).toBe(1.05) // the host speaking
    // While the host speaks in scene 3, the junior (cast index 1) looks toward it, to the viewer's right.
    const junior = timeline.cues.find((c) => c.t === windows[2].start && c.who === 1 && c.look)!
    expect(junior.look!.x).toBeGreaterThan(0)
    expect(timeline.cues.find((c) => c.t === windows[2].start && c.who === 1 && c.yaw !== undefined)!.yaw).toBeGreaterThan(0)
  })

  it('folds a longer dialogue into the six scene prompts reel:create stores', () => {
    const draft = reelDraftFrom(dialogue)
    expect(draft.scenePrompts).toHaveLength(6)
    expect((draft.scenePrompts as string[]).join(' ')).toContain('Both face camera')
  })

  it('adds acting from the voice timing: speaker gestures, listener nods, the same every time', () => {
    const looks = Object.fromEntries(castOf(dialogue).map((c) => [c.id, castLook(c.id)]))
    const words = estimateWords(narrationOf(dialogue))
    const plan = () => buildTimeline(dialogue, looks, words, [[], []], { width: 540, height: 960, fps: 30 }).timeline
    const gestures = plan().cues.filter((c) => c.gesture)
    expect(gestures.length).toBeGreaterThan(8)
    expect(gestures.every((c) => c.auto)).toBe(true)
    // Listeners nod; speakers do more than nod.
    expect(new Set(gestures.map((c) => c.gesture!.kind)).size).toBeGreaterThanOrEqual(3)
    expect(gestures.some((c) => c.gesture!.kind === 'nod')).toBe(true)
    expect(plan().cues.filter((c) => c.gesture)).toEqual(gestures)
    // Nothing automatic lands on top of a hand-written reaction.
    for (const g of gestures) {
      const near = plan().cues.filter((c) => c.react && (c.who ?? 0) === (g.who ?? 0) && Math.abs(c.t - g.t) < 0.5)
      expect(near, `gesture at ${g.t}`).toEqual([])
    }
    // acting: none turns it off; a hand-placed gesture replaces the automatic ones in its scene.
    const still = buildTimeline({ ...dialogue, acting: 'none' }, looks, words, [[], []], { width: 540, height: 960, fps: 30 }).timeline
    expect(still.cues.filter((c) => c.gesture)).toEqual([])
    const placed = { ...dialogue, acting: 'none' as const, scenes: dialogue.scenes.map((s, i) => (i === 2 ? { ...s, gesture: [{ kind: 'open' as const, word: 1 }] } : s)) }
    expect(lessonProblems(placed)).toEqual([])
    const one = buildTimeline(placed, looks, words, [[], []], { width: 540, height: 960, fps: 30 }).timeline.cues.filter((c) => c.gesture)
    expect(one).toHaveLength(1)
    expect(one[0].auto).toBeUndefined()
  })

  it('passes mouth shape tracks through to the timeline, trimmed to its length', () => {
    const looks = Object.fromEntries(castOf(dialogue).map((c) => [c.id, castLook(c.id)]))
    const words = estimateWords(narrationOf(dialogue))
    const { timeline } = buildTimeline(dialogue, looks, words, [[], []], { width: 540, height: 960, fps: 30, mouthBy: ['XAB'.repeat(5000), 'D'] })
    expect(timeline.mouthBy?.[0]).toHaveLength(timeline.frames)
    expect(timeline.mouthBy?.[1]).toBe('D')
  })

  it('validates comedy sketch lessons with 3 characters and hard-cut draft metadata', () => {
    expect(lessonProblems(sketch)).toEqual([])
    expect(castOf(sketch).map((c) => c.id)).toEqual(['vera', 'sol', 'moss'])
    const draft = reelDraftFrom(sketch)
    expect(draft.format).toBe('animated-sketch')
    expect(draft.cast).toEqual(['vera', 'sol', 'moss'])
    expect(draft.loudness).toBe(4)
    expect(draft.queueId).toBe('6b00c2052c18af30956c81c9')
    expect(draft.scenePrompts).toHaveLength(6)

    // Sketch allows 4 scenes and shorter word counts, while short keeps 6-scene / 40-word minimums
    const shortSketch: Lesson = {
      ...sketch,
      scenes: sketch.scenes.slice(0, 4),
    }
    expect(lessonProblems(shortSketch)).toEqual([])
    const tooFewForShort: Lesson = { ...shortSketch, format: 'short' }
    expect(lessonProblems(tooFewForShort)).toContain('a short has six to ten scenes')
    expect(lessonProblems({ ...sketch, scenes: sketch.scenes.slice(0, 3) })).toContain('a sketch has four to ten scenes')

    const looks = Object.fromEntries(castOf(sketch).map((c) => [c.id, castLook(c.id)]))
    const words = estimateWords(narrationOf(sketch))
    const { timeline } = buildTimeline(sketch, looks, words, [[], [], []], { width: 540, height: 960, fps: 30, tail: 0.3 })
    expect(timeline.cast?.map((c) => ({ x: c.x, z: c.z ?? 0 }))).toEqual([
      { x: 1.15, z: 0.15 },
      { x: -1.15, z: 0.15 },
      { x: 0, z: -0.85 },
    ])
  })

  it('validates Molt Pod reaction episodes, enforces clip guardrails, and preserves exact clip windows', () => {
    const reaction: Lesson = {
      id: 'molt-pod-test-reaction',
      title: 'Test Reaction',
      topic: 'Reaction test',
      series: 'Molt Pod Reacts',
      episode: 1,
      format: 'reaction',
      loudness: 4,
      set: 'podcast-studio',
      queueId: '6b0a417a494a7f556edd91b9',
      host: 'juno',
      cast: [
        { id: 'juno', at: 'left' },
        { id: 'vera', at: 'right' },
      ],
      hookHeadline: 'He heats his eyelids to keep scrolling.',
      scenes: [
        {
          speaker: 'juno',
          line: 'He heats his eyelids to keep scrolling.',
          shot: 'two',
          pose: 'ready',
          look: 'camera',
          description: 'Hook over the desk.',
        },
        {
          line: '',
          shot: 'two',
          description: 'First YouTube clip in the studio monitor.',
          sourceClip: {
            path: 'tmp/molt-pod-ep01/clip-1.mp4',
            start: 0,
            duration: 6.5,
            attribution: 'Bryan Johnson · Your Phone Screen Is Making You Blind',
            url: 'https://www.youtube.com/watch?v=coU8aHzTvpk',
            publishedAt: '2026-11-17',
          },
        },
        {
          speaker: 'vera',
          line: 'One hundred and thirteen degrees. That is basically slow-poaching your face.',
          shot: 'close',
          move: 'cut',
          pose: 'ready',
          look: 'left',
          description: 'Vera deadpans.',
        },
        {
          speaker: 'juno',
          line: 'To be fair, he says screens are ruining everyone tear film. Surely he quits phones next.',
          shot: 'close',
          move: 'cut',
          pose: 'shrug',
          look: 'right',
          description: 'Juno checks.',
        },
        {
          line: '',
          shot: 'two',
          description: 'Second clip in monitor.',
          sourceClip: {
            path: 'tmp/molt-pod-ep01/clip-2.mp4',
            start: 0,
            duration: 3.5,
            attribution: 'Bryan Johnson · Your Phone Screen Is Making You Blind',
          },
        },
        {
          speaker: 'vera',
          line: 'I have eyestalks and no eyelids. Even I leave my phone in another room tonight instead of buying a heated eye mask.',
          shot: 'close',
          move: 'push-in',
          pose: 'rest',
          look: 'camera',
          description: 'Vera closes the bit.',
        },
      ],
      caption: 'Heated eye masks to avoid putting the phone down.',
      hashtags: ['#MoltPod', '#Moltology'],
      firstComment: 'More crustacean logic: https://moltology.org',
      youtubeTitle: 'Billionaire heated eye mask routine #shorts',
      youtubeDescription: 'Juno and Vera react to Bryan Johnson.',
    }

    expect(lessonProblems(reaction)).toEqual([])
    expect(narrationOf(reaction)).not.toContain('  ')

    // Reject oversized single clip, oversized total clip, missing attribution, scene 1 clip, non-empty clip line, and public/ path.
    const tooLongClip: Lesson = {
      ...reaction,
      scenes: reaction.scenes.map((s, i) => (i === 1 ? { ...s, sourceClip: { ...s.sourceClip!, duration: 10.5 } } : s)),
    }
    expect(lessonProblems(tooLongClip).some((p) => p.includes('between 1.5s and 9.5s'))).toBe(true)

    const tooMuchTotal: Lesson = {
      ...reaction,
      scenes: reaction.scenes.map((s) => (s.sourceClip ? { ...s, sourceClip: { ...s.sourceClip, duration: 9.0 } } : s)),
    }
    expect(lessonProblems(tooMuchTotal).some((p) => p.includes('total sourceClip duration'))).toBe(true)

    const publicPath: Lesson = {
      ...reaction,
      scenes: reaction.scenes.map((s, i) => (i === 1 ? { ...s, sourceClip: { ...s.sourceClip!, path: 'public/clip.mp4' } } : s)),
    }
    expect(lessonProblems(publicPath).some((p) => p.includes('outside public/ and src/'))).toBe(true)

    const badLineOnClip: Lesson = {
      ...reaction,
      scenes: reaction.scenes.map((s, i) => (i === 1 ? { ...s, line: 'Should be empty' } : s)),
    }
    expect(lessonProblems(badLineOnClip).some((p) => p.includes('line must be empty'))).toBe(true)

    const clipFirst: Lesson = {
      ...reaction,
      scenes: [{ ...reaction.scenes[1], line: '' }, ...reaction.scenes.slice(1)],
    }
    expect(lessonProblems(clipFirst)).toContain('scene 1 cannot be a sourceClip (put the spoken hookHeadline first)')

    // Segment splitting around speakers and clips (even if same speaker flanks a clip)
    const segments = segmentsOf(reaction, 'BOOK RECORD REGULAR')
    expect(segments.map((s) => s.kind)).toEqual(['speech', 'clip', 'speech', 'speech', 'clip', 'speech'])
    const sameFlank: Lesson = {
      ...reaction,
      scenes: reaction.scenes.map((s, i) => (i === 2 ? { ...s, speaker: 'juno' } : s)),
    }
    expect(segmentsOf(sameFlank, 'BOOK RECORD REGULAR').map((s) => s.kind)).toEqual([
      'speech',
      'clip',
      'speech',
      'clip',
      'speech',
    ])

    // Exact clipWindows without LEAD drift + monitor framing & look up
    const words = estimateWords(narrationOf(reaction))
    const clipWindows = {
      1: { start: words[6].endMs / 1000 + 0.2, end: words[6].endMs / 1000 + 6.7 },
      4: { start: words[31].endMs / 1000 + 0.2, end: words[31].endMs / 1000 + 3.7 },
    }
    const looks = Object.fromEntries(castOf(reaction).map((c) => [c.id, castLook(c.id)]))
    const { timeline, windows } = buildTimeline(reaction, looks, words, [[], []], {
      width: 540,
      height: 960,
      fps: 30,
      tail: 0.35,
      hookLift: 0.9,
      clipWindows,
    })
    expect(windows[1].start).toBe(clipWindows[1].start)
    expect(windows[1].end).toBe(clipWindows[1].end)
    expect(windows[2].start).toBe(clipWindows[1].end)

    const clipCamera = timeline.cues.find((c) => c.t === windows[1].start && c.camera)!.camera!
    expect(clipCamera.cut).toBe(true)
    expect(clipCamera.lift).toBeGreaterThan(0.8)
    const afterClipCamera = timeline.cues.find((c) => c.t === windows[2].start && c.camera)!.camera!
    expect(afterClipCamera.cut).toBe(true)
    const clipLook = timeline.cues.find((c) => c.t === windows[1].start && c.who === 0 && c.look)!.look!
    expect(clipLook.y).toBeGreaterThan(1)
    expect(timeline.cues.some((c) => c.gesture && c.t >= windows[1].start && c.t <= windows[1].end)).toBe(false)

    const draft = reelDraftFrom(reaction)
    expect(draft.format).toBe('molt-pod-reaction')
    expect(draft.queueId).toBe('6b0a417a494a7f556edd91b9')
    expect(draft.sourceClips).toHaveLength(2)
  })

  it('validates monitorImage scenes, enforces placement/path guards, and keeps speech + monitor framing active', () => {
    const podWithExhibit: Lesson = {
      id: 'molt-pod-monitor-image-test',
      title: 'Monitor Exhibit Test',
      topic: 'Forty-seven open tabs',
      series: 'Molt Pod',
      episode: 1,
      format: 'short',
      set: 'podcast-studio',
      host: 'juno',
      cast: [
        { id: 'juno', at: 'left' },
        { id: 'vera', at: 'right' },
      ],
      hookHeadline: 'Why forty-seven tabs feel productive.',
      scenes: [
        { speaker: 'juno', line: 'Why forty-seven tabs feel productive.', shot: 'two', description: 'Opening hook at desk.' },
        { speaker: 'vera', line: 'Look at Exhibit A on the screen right now.', shot: 'two', monitorImage: { path: 'tmp/molt-pod-exhibit/exhibit-a.png', label: 'Exhibit A · 47 Open Tabs' }, description: 'Exhibit on monitor.' },
        { speaker: 'juno', line: 'Every single tab is a tiny apology.', shot: 'close', description: 'Juno reacts.' },
        { speaker: 'vera', line: 'Close forty-five of them before lunch.', shot: 'close', description: 'Vera responds.' },
        { speaker: 'juno', line: 'Pick one tab to finish before opening another.', shot: 'two', description: 'Payoff.' },
        { speaker: 'vera', line: 'Read more at moltology.org.', shot: 'two', description: 'Close.' },
      ],
      caption: 'Forty-seven tabs.',
      hashtags: ['#MoltPod'],
      firstComment: 'https://moltology.org',
      youtubeTitle: 'Why 47 tabs feel productive #shorts',
      youtubeDescription: 'Molt Pod clip.',
    }

    expect(lessonProblems(podWithExhibit)).toEqual([])

    // Also allowed on sketch and reaction formats
    expect(
      lessonProblems({
        ...sketch,
        scenes: sketch.scenes.map((s, i) => (i === 1 ? { ...s, monitorImage: { path: 'tmp/exhibit.png' } } : s)),
      }),
    ).toEqual([])

    // Rejects monitorImage on scene 1, combined with sourceClip, inside public/ or src/, or >90-char label
    const onScene1: Lesson = {
      ...podWithExhibit,
      scenes: podWithExhibit.scenes.map((s, i) => (i === 0 ? { ...s, monitorImage: { path: 'tmp/exhibit.png' } } : s)),
    }
    expect(lessonProblems(onScene1)).toContain('scene 1 cannot have a monitorImage (the hookHeadline occupies the monitor zone)')

    const withPublicPath: Lesson = {
      ...podWithExhibit,
      scenes: podWithExhibit.scenes.map((s, i) => (i === 1 ? { ...s, monitorImage: { path: 'public/exhibit.png' } } : s)),
    }
    expect(lessonProblems(withPublicPath).some((p) => p.includes('outside public/ and src/'))).toBe(true)

    const withSrcPath: Lesson = {
      ...podWithExhibit,
      scenes: podWithExhibit.scenes.map((s, i) => (i === 1 ? { ...s, monitorImage: { path: './src/exhibit.png' } } : s)),
    }
    expect(lessonProblems(withSrcPath).some((p) => p.includes('outside public/ and src/'))).toBe(true)

    const withLongLabel: Lesson = {
      ...podWithExhibit,
      scenes: podWithExhibit.scenes.map((s, i) => (i === 1 ? { ...s, monitorImage: { path: 'tmp/exhibit.png', label: 'x'.repeat(91) } } : s)),
    }
    expect(lessonProblems(withLongLabel).some((p) => p.includes('at most 90 characters'))).toBe(true)

    const withBoth: Lesson = {
      ...podWithExhibit,
      format: 'reaction',
      scenes: podWithExhibit.scenes.map((s, i) =>
        i === 1
          ? {
              ...s,
              line: '',
              sourceClip: { path: 'tmp/clip.mp4', start: 0, duration: 4, attribution: 'Clip' },
              monitorImage: { path: 'tmp/exhibit.png' },
            }
          : s,
      ),
    }
    expect(lessonProblems(withBoth)).toContain('scene 2 cannot have both sourceClip and monitorImage')

    // buildTimeline cuts cleanly into and out of monitorImage, lifts the camera for the monitor, zooms two-shot to 0.56, and keeps speech acting active
    const words = estimateWords(narrationOf(podWithExhibit))
    const looks = Object.fromEntries(castOf(podWithExhibit).map((c) => [c.id, castLook(c.id)]))
    const { timeline, windows } = buildTimeline(podWithExhibit, looks, words, [[], []], {
      width: 540,
      height: 960,
      fps: 30,
      hookLift: 0.9,
    })
    const camMonitor = timeline.cues.find((c) => c.t === windows[1].start && c.camera)!.camera!
    expect(camMonitor.cut).toBe(true)
    expect(camMonitor.lift).toBeGreaterThan(0.9)
    expect(camMonitor.zoom).toBe(0.56)
    const camAfter = timeline.cues.find((c) => c.t === windows[2].start && c.camera)!.camera!
    expect(camAfter.cut).toBe(true)
    // Cast still speaks and gets acting cues during a monitorImage scene
    expect(timeline.cues.some((c) => c.gesture && c.t >= windows[1].start && c.t <= windows[1].end)).toBe(true)
  })

  it('anchors portrait two-shots low, emits per-scene plate cues, uses scene lighting, and validates grounding', () => {
    const looks = Object.fromEntries(castOf(dialogue).map((c) => [c.id, castLook(c.id)]))
    const words = estimateWords(narrationOf(dialogue))
    const { timeline, windows } = buildTimeline(dialogue, looks, words, [[], []], {
      width: 540,
      height: 960,
      fps: 30,
      hookLift: 0.9,
    })
    expect(timeline.lighting).toBe('scene')
    // Non-hook portrait two-shots on standing sets anchor at lift 0.52 and zoom 0.56.
    const twoCam = timeline.cues.find((c) => c.t === windows[7].start && c.camera)!.camera!
    expect(twoCam.lift).toBe(0.52)
    expect(twoCam.zoom).toBe(0.56)

    // Podcast studio keeps its dedicated 0.65 two-shot lift.
    const pod = { ...dialogue, set: 'podcast-studio' as const }
    const podTimeline = buildTimeline(pod, looks, words, [[], []], { width: 540, height: 960, fps: 30, hookLift: 0.9 }).timeline
    const podTwoCam = podTimeline.cues.find((c) => c.t === windows[7].start && c.camera)!.camera!
    expect(podTwoCam.lift).toBe(0.65)
    expect(podTwoCam.zoom).toBe(0.56)

    // Landscape 16:9 keeps two-shots at lift 0, zoom 0.5.
    const wideTimeline = buildTimeline(dialogue, looks, words, [[], []], { width: 1920, height: 1080, fps: 30, hookLift: 0 }).timeline
    const wideTwoCam = wideTimeline.cues.find((c) => c.t === windows[7].start && c.camera)!.camera!
    expect(wideTwoCam.lift).toBe(0)
    expect(wideTwoCam.zoom).toBe(0.5)

    // Per-scene backdrop switches emit plate cues.
    const cutaways: Lesson = {
      ...dialogue,
      scenes: dialogue.scenes.map((s, i) => (i === 2 ? { ...s, backdrop: './cutaway.png' } : s)),
    }
    const cutawayTimeline = buildTimeline(cutaways, looks, words, [[], []], { width: 540, height: 960, fps: 30, hookLift: 0.9 }).timeline
    const plateCues = cutawayTimeline.cues.filter((c) => c.plate !== undefined)
    expect(plateCues.find((c) => c.t === windows[0].start)?.plate).toBe('default')
    expect(plateCues.find((c) => c.t === windows[2].start)?.plate).toBe('scene-2')
    expect(plateCues.find((c) => c.t === windows[3].start)?.plate).toBe('default')

    // Grounding check passes cleanly for both dialogue and 3-character sketch.
    const diagReport = groundingReport(dialogue, looks, timeline, windows)
    expect(diagReport.warnings).toEqual([])
    expect(diagReport.scenes.length).toBeGreaterThan(0)
    for (const s of diagReport.scenes) {
      expect(s.footYFrac).toBeGreaterThanOrEqual(0.67)
      expect(s.plateYFrac).toBeGreaterThanOrEqual(0.64)
    }

    const sketchLooks = Object.fromEntries(castOf(sketch).map((c) => [c.id, castLook(c.id)]))
    const sketchWords = estimateWords(narrationOf(sketch))
    const sketchBuilt = buildTimeline(sketch, sketchLooks, sketchWords, [[], [], []], { width: 540, height: 960, fps: 30, hookLift: 0.9 })
    expect(groundingReport(sketch, sketchLooks, sketchBuilt.timeline, sketchBuilt.windows).warnings).toEqual([])

    // Removing lift from a portrait two-shot triggers a grounding warning.
    const floatingTimeline = {
      ...timeline,
      cues: timeline.cues.map((c) => (c.t === windows[7].start && c.camera ? { ...c, camera: { ...c.camera, lift: 0, zoom: 0.5 } } : c)),
    }
    const badReport = groundingReport(dialogue, looks, floatingTimeline, windows)
    expect(badReport.warnings.length).toBeGreaterThan(0)
    expect(badReport.warnings[0]).toContain('scene 8 (two)')
  })

  it('validates setVariant and seasonalTreatment, and forwards seasonal metadata and wardrobe to draft.json', () => {
    const badVariant: Lesson = { ...dialogue, setVariant: 'Christmas_2026!' }
    expect(lessonProblems(badVariant).some((p) => p.includes('setVariant'))).toBe(true)

    const withTag = { ...dialogue, tag: 'Holiday Test' } as Lesson
    expect(lessonProblems(withTag)).toContain('remove "tag" — floating top-left corner pills are not allowed')
    expect(lessonProblems({ ...withTag, format: 'clip' })).toContain('remove "tag" — floating top-left corner pills are not allowed')

    const badTreatment: Lesson = { ...dialogue, seasonalTreatment: 'loud' as never }
    expect(lessonProblems(badTreatment).some((p) => p.includes('seasonalTreatment'))).toBe(true)

    const festive: Lesson = {
      ...dialogue,
      set: 'podcast-studio',
      setVariant: 'christmas',
      holidayOrEvent: 'Christmas restrained (Dec 5)',
      seasonalTreatment: 'restrained',
      cast: [
        {
          id: 'juno',
          at: 'left',
          equipment: {
            head: { visualKey: 'santa-hat', rarity: 'uncommon' },
            face: { visualKey: 'wire-reading-glasses', rarity: 'uncommon' },
            carapace: { visualKey: 'snowflake-sweater', rarity: 'epic' },
          },
        },
        {
          id: 'nell',
          at: 'right',
          equipment: {
            head: { visualKey: 'snow-pom-beanie', rarity: 'common' },
            // Same as nell's default creator-headset in cast.json: should not be listed as temporary wardrobe
            face: { visualKey: 'creator-headset', rarity: 'common' },
          },
        },
      ],
      scenes: dialogue.scenes.map((s) => ({
        ...s,
        ...(s.speaker === 'kit' ? { speaker: 'nell' } : {}),
        ...(s.act?.kit ? { act: { ...Object.fromEntries(Object.entries(s.act).filter(([k]) => k !== 'kit')), nell: s.act.kit } } : {}),
      })),
    }
    expect(lessonProblems(festive)).toEqual([])
    const draft = reelDraftFrom(festive)
    expect(draft.setVariant).toBe('christmas')
    expect(draft.holidayOrEvent).toBe('Christmas restrained (Dec 5)')
    expect(draft.seasonalTreatment).toBe('restrained')
    expect(draft.wardrobe).toEqual(['santa-hat', 'snow-pom-beanie', 'snowflake-sweater', 'wire-reading-glasses'])
  })

  it('defaults deterministic 3D draft disclosure flags to false and supports overrides', () => {
    const defaultDraft = reelDraftFrom(dialogue)
    expect(defaultDraft.isAiGenerated).toBe(false)
    expect(defaultDraft.containsSyntheticMedia).toBe(false)

    const igOnly = reelDraftFrom({ ...dialogue, isAiGenerated: true, containsSyntheticMedia: false })
    expect(igOnly.isAiGenerated).toBe(true)
    expect(igOnly.containsSyntheticMedia).toBe(false)

    const bothTrue = reelDraftFrom({ ...dialogue, isAiGenerated: true })
    expect(bothTrue.isAiGenerated).toBe(true)
    expect(bothTrue.containsSyntheticMedia).toBe(true)

    expect(lessonProblems({ ...dialogue, isAiGenerated: 'yes' as never })).toContain('isAiGenerated must be a boolean')
    expect(lessonProblems({ ...dialogue, containsSyntheticMedia: 1 as never })).toContain(
      'containsSyntheticMedia must be a boolean',
    )
  })
})
