import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderBrollPlaceholderCard, renderForumMonitorCard } from './compose'

function readPngSize(file: string): { signature: string; width: number; height: number } {
  const buf = fs.readFileSync(file)
  return {
    signature: buf.subarray(0, 8).toString('hex'),
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

describe('character animation compose cards', () => {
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
