import { describe, expect, it } from 'vitest'
import { buildOracleDraft, plan, showSchema, type Show } from './timing'
import { FISH_VOICE_CATALOG, FISH_VOICE_ROTATION_LIST, resolveFishConfig } from '../tts-providers/fish-audio'

const sample = showSchema.parse({
  hookSticker: { lines: ['Set the', 'clock,'], path: 'hook.png', minLetterHeightPx: 300 },
  title: 'One more minute', topic: 'Leaving', episode: 2, source: 'editorial', loudness: 3,
  creativeBrief: { callback: 'The clock', stopper: 'Running late' }, scenePrompts: Array(6).fill('Shot'),
  caption: 'Question', youtubeTitle: 'Question', youtubeDescription: 'Answer', hashtags: [],
})
const words = 'Set the clock, then leave the house.'.split(' ').map((word, i) =>
  ({ word, startMs: i * 300, durationMs: 275, endMs: i * 300 + 275 }))
const cue = { file: 'clock.mp4', mode: 'inset' as const, on: 'the clock', seconds: 0.6 }
const prepare = (...exhibits: Show['exhibits']) =>
  plan({ ...sample, exhibits }, words.slice(0, 5), words, 1020, 3500, 6450)

describe('Ask the Oracle', () => {
  it('keeps the series voice out of rotation and distinct from the Academy voice', () => {
    expect(resolveFishConfig({ voice: 'OracleCore', outputDir: '' }).referenceId).toBe('3d9fca75027f4a86a677dd7044996a87')
    expect(FISH_VOICE_CATALOG.Oracle).not.toBe(FISH_VOICE_CATALOG.OracleCore)
    expect(FISH_VOICE_ROTATION_LIST).not.toContain('OracleCore')
  })

  it('starts exhibits at the spoken cue and keeps every word on the answer clock', () => {
    const stage = prepare({ ...cue, file: 'door.svg', mode: 'prop', on: 'house' }, cue)
    expect(stage.exhibits.map(c => [c.start, c.end])).toEqual([[40, 58], [85, 103]])
    expect(stage.hook.map(w => w.word)).toEqual(['Set', 'the', 'clock,'])
    expect(stage.question[0].word).toBe('then')
    expect(stage.start).toBe(1020)
    expect(stage.phrases.flat().map(w => w.word)).toEqual(words.map(w => w.word))
    expect(stage.phrases[0][0].startMs).toBe(1020)
    expect(words[0].startMs).toBe(0)
    expect(stage.frames).toBe(194)
  })

  it('requires the short illustrated first line before the question', () => {
    expect(() => showSchema.parse({ ...sample, hookSticker: undefined })).toThrow()
    expect(() => showSchema.parse({ ...sample, hookTitle: { style: 'editorial', lines: ['Set the', 'clock,'] } })).toThrow('exactly one')
    const withTitle = showSchema.parse({ ...sample, hookSticker: undefined, openingCast: 'moss.png', hookTitle: { style: 'editorial', lines: ['Set the', 'clock,'], highlight: 'clock,', kicker: 'Reader letter', accent: 'gold', position: 'top' } })
    expect(plan(withTitle, words.slice(0, 5), words, 1020, 3500, 6450).hook.map(w => w.word)).toEqual(['Set', 'the', 'clock,'])
    expect(() => plan(sample, words.slice(1), words, 1020, 3500, 6450)).toThrow('opening title/sticker')
  })

  it('accepts a clean Core take, full cuts, transparent and vector art', () => {
    expect(prepare().exhibits).toEqual([])
    for (const file of ['shot.mp4', 'art.png', 'art.svg']) {
      expect(showSchema.parse({ ...sample, exhibits: [{ ...cue, file, mode: 'full' }] }).exhibits[0].file).toBe(file)
    }
  })

  it('rejects missing or ambiguous anchors, collisions, and a clip over the outro', () => {
    for (const on of ['the', 'watch']) expect(() => prepare({ ...cue, on })).toThrow('unique')
    expect(() => prepare(cue, { ...cue, on: 'clock' })).toThrow('overlapping')
    expect(() => prepare({ ...cue, seconds: 4 })).toThrow('inside the answer')
  })

  it('defaults AI disclosures to false even with mp4 exhibits and supports explicit overrides', () => {
    const reply = { question: 'Can I go yet?', answer: 'Leave on the good note.', model: 'test-oracle' }
    const withExhibit = showSchema.parse({ ...sample, exhibits: [{ ...cue, file: 'witness.mp4', mode: 'inset' }] })
    expect(buildOracleDraft(withExhibit, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle')).toMatchObject({
      format: 'oracle-mailbag',
      queueId: 'queue-oracle',
      youtubeCategoryId: '27',
      youtubeTags: ['ask the oracle', 'advice', 'moltology'],
      isAiGenerated: false,
      containsSyntheticMedia: false,
    })

    const withTags = showSchema.parse({ ...sample, hashtags: ['#Holiday', '#Advice'], youtubeTags: ['custom tag'] })
    expect(buildOracleDraft(withTags, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle').youtubeTags).toEqual(['custom tag'])
    const withHashTags = showSchema.parse({ ...sample, hashtags: ['#Holiday', '#Advice'] })
    expect(buildOracleDraft(withHashTags, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle').youtubeTags).toEqual([
      'ask the oracle',
      'Holiday',
      'Advice',
      'moltology',
    ])

    const optInBoth = showSchema.parse({ ...sample, isAiGenerated: true })
    expect(buildOracleDraft(optInBoth, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle')).toMatchObject({
      isAiGenerated: true,
      containsSyntheticMedia: true,
    })

    const igOnly = showSchema.parse({ ...sample, isAiGenerated: true, containsSyntheticMedia: false })
    expect(buildOracleDraft(igOnly, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle')).toMatchObject({
      isAiGenerated: true,
      containsSyntheticMedia: false,
    })

    expect(() => showSchema.parse({ ...sample, isAiGenerated: 'yes' })).toThrow()
    expect(() => showSchema.parse({ ...sample, containsSyntheticMedia: 1 })).toThrow()
  })

  it('defaults cast to Synaptic Oracle and merges unique featured 3D cast IDs when provided', () => {
    const reply = { question: 'Can I go yet?', answer: 'Leave on the good note.', model: 'test-oracle' }
    expect(buildOracleDraft(sample, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle').cast).toEqual([
      'Synaptic Oracle',
    ])

    const withCast = showSchema.parse({ ...sample, cast: ['moss', 'Synaptic Oracle', 'nell', 'moss'] })
    expect(buildOracleDraft(withCast, reply, 'Set the clock,', 'Set the clock, Can I go yet?', 'queue-oracle').cast).toEqual([
      'Synaptic Oracle',
      'moss',
      'nell',
    ])
  })
})
