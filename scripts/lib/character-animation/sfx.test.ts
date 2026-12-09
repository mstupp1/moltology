import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { estimateWords, narrationOf, sceneWindows, type Lesson } from './lesson'
import { resolveLessonSfxCues } from './lesson'
import { mixSfxIntoAudio, resolveSfxFile, SFX_NAMES, synthesizeSfxWav } from './sfx'

describe('character animation game-show SFX', () => {
  it('synthesizes valid non-empty RIFF/WAVE PCM files for every SFX_NAMES cue', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-sfx-'))
    try {
      for (const name of SFX_NAMES) {
        const wav = synthesizeSfxWav(name)
        expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF')
        expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE')
        expect(wav.length).toBeGreaterThan(10000)

        let maxAbs = 0
        for (let offset = 44; offset + 1 < wav.length; offset += 2) {
          maxAbs = Math.max(maxAbs, Math.abs(wav.readInt16LE(offset)))
        }
        expect(maxAbs).toBeGreaterThan(1000)

        const file = resolveSfxFile(name, dir)
        expect(fs.existsSync(file)).toBe(true)
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('resolves timed SFX cues onto scene start, end, word timestamps, and mixes cleanly via FFmpeg', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-sfx-mix-'))
    try {
      const lesson: Lesson = JSON.parse(
        fs.readFileSync(path.resolve('content/animation/examples/moltmatch-ep01-2am-buzzing-phone.json'), 'utf8'),
      )
      const words = estimateWords(narrationOf(lesson))
      const windows = sceneWindows(lesson, words, 26)
      const cues = resolveLessonSfxCues(lesson, words, windows)
      expect(cues.length).toBeGreaterThanOrEqual(6)
      expect(cues[0].sound).toBe('applause-short')
      expect(cues[0].t).toBe(0)
      expect(cues.some((c) => c.sound === 'audience-ooh' && c.t > windows[3].start)).toBe(true)
      expect(cues.some((c) => c.sound === 'match-chime' && c.t >= windows[4].start)).toBe(true)

      const voice = path.join(dir, 'voice.mp3')
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=mono:sample_rate=44100', '-t', '2.5', '-c:a', 'libmp3lame', voice])

      const out = path.join(dir, 'mixed.mp3')
      await mixSfxIntoAudio(voice, [{ sound: 'ding', t: 0.2, volume: 0.6 }, { sound: 'match-chime', t: 1.0, volume: 0.7 }], out, dir)
      expect(fs.existsSync(out)).toBe(true)
      expect(fs.statSync(out).size).toBeGreaterThan(5000)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
