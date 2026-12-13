// @vitest-environment node
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { renderBrollPlaceholderCard, renderForumMonitorCard, renderStillSceneClip } from './compose'
import { checkCachedFrames } from './render'
import { compositeReel } from '../reel-compositor'

function readPngSize(file: string): { signature: string; width: number; height: number } {
  const buf = fs.readFileSync(file)
  return {
    signature: buf.subarray(0, 8).toString('hex'),
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

describe('character animation compose cards', () => {
  it('rejects preview frames and incomplete sequences on reuse', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-cache-'))
    try {
      const preview = { width: 540, height: 960, frames: 1 }
      fs.writeFileSync(path.join(dir, '00000.png'), createCanvas(540, 960).toBuffer('image/png'))
      expect(() => checkCachedFrames(dir, preview)).not.toThrow()
      expect(() => checkCachedFrames(dir, { ...preview, width: 1080, height: 1920 })).toThrow(/1080x1920/)
      expect(() => checkCachedFrames(dir, { ...preview, frames: 2 })).toThrow(/00001.png/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('keeps exact frame counts and HD video color through scene joins, captions, and the outro', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-master-'))
    try {
      const stillPath = path.join(dir, 'still.png')
      const voiceoverPath = path.join(dir, 'voice.wav')
      const outputPath = path.join(dir, 'master.mp4')
      fs.writeFileSync(stillPath, createCanvas(108, 192).toBuffer('image/png'))
      execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc', '-t', '0.4', voiceoverPath])
      const clip = await renderStillSceneClip({ stillPath, outPath: path.join(dir, 'clip.mp4'), fps: 30, count: 7 })
      await compositeReel({
        videoClips: [clip, clip], clipDurations: [7 / 30, 7 / 30], animationScenes: true, colorGrading: 'none',
        voiceoverPath, backgroundAudioVolume: 0, outputPath, tempDir: dir,
        words: [{ word: 'Test', startMs: 50, endMs: 300, durationMs: 250 }],
        customOutroVideoPath: clip, ctaDurationSeconds: 7 / 30,
      })
      expect(fs.existsSync(path.join(dir, 'norm-clip-0.mp4'))).toBe(false)
      const probe = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', outputPath], { encoding: 'utf8' })
      const { streams } = JSON.parse(probe)
      expect(streams[0]).toMatchObject({
        codec_name: 'h264', width: 1080, height: 1920, nb_frames: '21', r_frame_rate: '30/1', pix_fmt: 'yuv420p',
        color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709', color_range: 'tv',
      })
      expect(streams[1].codec_name).toBe('aac')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }, 30000)

  it('renders post, reply, versus ForumCards and B-roll placeholder cards as 1080x1920 PNGs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-compose-cards-'))
    try {
      const postOut = path.join(dir, 'post.png')
      renderForumMonitorCard(
        {
          kind: 'post',
          board: 'Moltmaxxing & Biometrics',
          title: "Why can't I start the actual report even after organizing everything?",
          author: 'Stage 1 Initiate',
          stage: 1,
          excerpt: 'I built a color-coded folder, renamed the doc four times, and checked https://moltology.org/superlongunbrokentokenexamplewithoutanyspaces for twenty minutes.',
          upvotes: 34,
          repliesCount: 9,
        },
        postOut,
      )

      const replyOut = path.join(dir, 'reply.png')
      renderForumMonitorCard(
        {
          kind: 'reply',
          title: "Why can't I start the actual report?",
          author: '@maris_slate',
          stage: 4,
          excerpt: 'Give yourself five ugly minutes inside the blank page before touching a single folder name.',
          upvotes: 52,
          badge: 'Top reply',
        },
        replyOut,
      )

      const versusOut = path.join(dir, 'versus.png')
      renderForumMonitorCard(
        {
          kind: 'versus',
          board: 'Moltmaxxing & Biometrics',
          title: 'Strict 5 AM alarm vs sleep-first consistency',
          entries: [
            {
              author: '@otto_basalt',
              stage: 4,
              excerpt: 'Pick one fixed wake anchor and guard the first forty minutes before checking any pings.',
              upvotes: 41,
              badge: 'Reply A',
            },
            {
              author: '@moss_tern',
              stage: 4,
              excerpt: 'Fix bedtime before wake time. An exhausted 5 AM start just creates a three-hour slump by noon.',
              upvotes: 48,
              badge: 'Reply B',
            },
          ],
        },
        versusOut,
      )

      const brollOut = path.join(dir, 'broll.png')
      renderBrollPlaceholderCard(
        4,
        4.1,
        'Full-screen cutaway showing someone alphabetizing neon sticky notes beside a completely blank laptop screen.',
        brollOut,
      )

      for (const file of [postOut, replyOut, versusOut, brollOut]) {
        expect(fs.existsSync(file)).toBe(true)
        expect(fs.statSync(file).size).toBeGreaterThan(10_000)
        expect(readPngSize(file)).toEqual({
          signature: '89504e470d0a1a0a',
          width: 1080,
          height: 1920,
        })
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
