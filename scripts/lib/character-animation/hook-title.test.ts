// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser } from 'playwright-core'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { resolveChromeExecutable } from '../chrome-executable'
import {
  HOOK_TITLE_STYLES,
  hookTitleProblems,
  renderHookTitle,
  type HookTitle,
} from './hook-title'

const SAMPLES: { headline: string; title: HookTitle }[] = [
  {
    headline: 'I hung ten stockings.',
    title: { style: 'poster', lines: ['I hung ten', 'stockings.'], highlight: 'stockings.', accent: 'amber', position: 'upper', behindCast: true },
  },
  {
    headline: 'I won Secret Santa.',
    title: { style: 'highlight-bars', lines: ['I won', 'Secret Santa.'], highlight: 'Secret Santa.', accent: 'crimson', position: 'lower' },
  },
  {
    headline: 'Can I go yet?',
    title: { style: 'editorial', lines: ['Can I', 'go yet?'], highlight: 'go yet?', kicker: 'Reader letter', accent: 'gold', position: 'top' },
  },
  {
    headline: 'Ban the Elf now.',
    title: { style: 'podcast-chyron', lines: ['Ban the', 'Elf now.'], highlight: 'Elf now.', kicker: 'Hot take', accent: 'amber', position: 'top' },
  },
  {
    headline: 'Too many group texts.',
    title: { style: 'notification', lines: ['Too many', 'group texts.'], highlight: 'group texts.', kicker: '47 unread', accent: 'cyan', position: 'top' },
  },
  {
    headline: 'Zero cookies in here.',
    title: { style: 'stamp', lines: ['Zero cookies', 'in here.'], highlight: 'Zero cookies', kicker: 'Field note', accent: 'amber', position: 'top' },
  },
]

describe('hookTitleProblems', () => {
  it('accepts valid 6-style titles matching hookHeadline', () => {
    for (const s of SAMPLES) {
      expect(hookTitleProblems(s.title, s.headline)).toEqual([])
    }
  })

  it('rejects mismatched lines, missing highlights, invalid behindCast, cast names and jargon', () => {
    expect(hookTitleProblems({ style: 'poster', lines: ['Wrong', 'words.'] }, 'Right words here.').join(' ')).toContain('match hookHeadline')
    expect(hookTitleProblems({ style: 'poster', lines: ['Gift cards', 'are work.'], highlight: 'tax' }, 'Gift cards are work.').join(' ')).toContain('must appear')
    expect(hookTitleProblems({ style: 'notification', lines: ['Too many', 'group texts.'], behindCast: true }, 'Too many group texts.').join(' ')).toContain('behindCast')
    expect(hookTitleProblems({ style: 'poster', lines: ['Gift cards', 'are work.'], kicker: 'Juno says' }, 'Gift cards are work.', { castNames: new Set(['juno']) }).join(' ')).toContain('cast member')
    expect(hookTitleProblems({ style: 'poster', lines: ['Gift cards', 'are work.'], kicker: 'Moltology tip' }, 'Gift cards are work.', { jargonPattern: /moltology/i }).join(' ')).toContain('plain language')
    expect(hookTitleProblems({ style: 'poster', lines: ['Too', 'many', 'lines', 'here'] }, 'Too many lines here').join(' ')).toContain('1–3 lines')
  })

  it('allows 2-word headlines when hookMode is title-card', () => {
    expect(hookTitleProblems({ style: 'stamp', lines: ['Gift cards.'] }, 'Gift cards.', { hookMode: 'title-card' })).toEqual([])
    expect(hookTitleProblems({ style: 'stamp', lines: ['Gift cards.'] }, 'Gift cards.').join(' ')).toContain('3–6')
  })
})

describe('renderHookTitle', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-hook-title-'))
  let browser: Browser | null = null

  afterAll(async () => {
    await browser?.close().catch(() => undefined)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('renders all 6 curated styles at 1080x1920 >=88px inside IG safe zones', async () => {
    expect(SAMPLES.map((s) => s.title.style).sort()).toEqual([...HOOK_TITLE_STYLES].sort())
    browser = await chromium.launch({
      executablePath: resolveChromeExecutable(),
      headless: true,
      args: ['--hide-scrollbars'],
    })
    for (const sample of SAMPLES) {
      const outPath = path.join(dir, `${sample.title.style}.png`)
      const result = await renderHookTitle(sample.title, outPath, { browser })
      expect(result.fontSizePx).toBeGreaterThanOrEqual(88)
      const { data, info } = await sharp(outPath).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })
      expect([info.width, info.height]).toEqual([1080, 1920])
      expect(result.bounds.width).toBeGreaterThan(200)
      expect(result.bounds.height).toBeGreaterThan(100)
      let playCornerInk = 0
      let bottomInk = 0
      for (let y = 0; y <= 410; y++) {
        for (let x = 870; x < 1080; x++) {
          if (data[y * 1080 + x] > 16) playCornerInk++
        }
      }
      for (let y = 1530; y < 1920; y++) {
        for (let x = 0; x < 1080; x++) {
          if (data[y * 1080 + x] > 16) bottomInk++
        }
      }
      expect(playCornerInk, `${sample.title.style} top-right IG Play icon clearance`).toBe(0)
      expect(bottomInk, `${sample.title.style} bottom chrome clearance`).toBe(0)
    }
  }, 30000)
})
