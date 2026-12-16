// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { loopIndex } from './dance-floor'
import { createCanvas } from '@napi-rs/canvas'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { danceArtBrief, danceArtFiles } from './dance-art'
import { danceSpec } from './dance'

const spec = danceSpec.parse(JSON.parse(fs.readFileSync('content/animation/examples/claw-club-dad.json', 'utf8')))
const club = { path: 'club.png', provider: 'ChatGPT ImageGen' as const, prompt: 'Underwater city' }

describe('Claw Club scenic art', () => {
  it('briefs each active location once with the episode joke and musical mood', () => {
    const briefs = danceArtBrief({
      ...spec,
      cutaways: [spec.cutaways[0], { ...spec.cutaways[1], location: 'marquee' }],
    })
    expect(briefs.map((b) => b.location)).toEqual(['club', 'marquee'])
    for (const brief of briefs)
      for (const part of [spec.headline, spec.genre, 'Christmas']) expect(brief.prompt).toContain(part)
  })
  it('keeps procedural sets available and rejects unused art or missing provenance', async () => {
    expect(await danceArtFiles(spec, 'episode.json')).toBeUndefined()
    expect(danceSpec.safeParse({ ...spec, art: { club: { ...club, prompt: '' } } }).success).toBe(false)
    await expect(danceArtFiles({ ...spec, cutaways: [], art: { rooftop: club } }, 'episode.json')).rejects.toThrow(
      /Unused/,
    )
  })
  it('reverses the muted clip on beat eight and restarts it on the drop', () => {
    expect([0, 4, 8, 12, 16, 24, 32].map((beat) => loopIndex(beat, 96))).toEqual([0, 48, 95, 48, 0, 95, 0])
    expect(loopIndex(7.8, 96)).toBe(loopIndex(8.2, 96))
  })
  it('extracts a deterministic sequence from local Omni footage', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'club-clip-'))
    try {
      const motion = { path: 'lights.mp4', model: 'gemini-omni-1.2-flash', prompt: 'Pulse the lights' }
      fs.writeFileSync(path.join(dir, club.path), createCanvas(1024, 1024).toBuffer('image/png'))
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=320x180:rate=24:duration=1',
        path.join(dir, motion.path),
      ])
      const episode = danceSpec.parse({ ...spec, art: { club: { ...club, motion } } })
      const frames = (await danceArtFiles(episode, path.join(dir, 'dance.json')))?.club
      expect(frames).toHaveLength(24)
      expect(frames?.[0]).toMatch(/^data:image\/jpeg;base64,/)
      expect(frames?.[0]).not.toBe(frames?.[23])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
  it('loads only requested walls relative to the episode and checks dimensions', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'club-art-'))
    try {
      const load = () => danceArtFiles({ ...spec, art: { club } }, path.join(dir, 'dance.json'))
      await expect(load()).rejects.toThrow(/ENOENT/)
      for (const [w, h] of [
        [512, 512],
        [1024, 1400],
        [1024, 1024],
      ]) {
        const canvas = createCanvas(w, h)
        canvas.getContext('2d').fillRect(0, 0, w, h)
        fs.writeFileSync(path.join(dir, club.path), canvas.toBuffer('image/png'))
        if (w !== h || w < 1024) await expect(load()).rejects.toThrow(/square art/)
        else expect(await load()).toEqual({ club: expect.stringMatching(/^data:image\/png;base64,/) })
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
