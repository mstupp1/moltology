// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, describe, expect, it } from 'vitest'
import { lessonProblems, type Lesson } from './lesson'
import { renderHookSticker, writeHookProofs } from './hook-sticker'

const example: Lesson = JSON.parse(fs.readFileSync('content/animation/examples/daily-shedding-routine.json', 'utf8'))
const sticker = { path: 'art.png', lines: ['Gift cards are', 'homework.'], minLetterHeightPx: 120 }
function opener(lines: string[]) {
  const hookHeadline = lines.join(' ')
  return {
    ...example, hookHeadline, hookSticker: { ...sticker, lines },
    scenes: [{ ...example.scenes[0], line: hookHeadline }, ...example.scenes.slice(1)],
  }
}

describe('portrait hook copy', () => {
  it.each(['short', 'sketch', 'reaction'] as const)('requires a sticker for finished %s videos only', format => {
    const lesson = { ...example, format }
    expect(lessonProblems(lesson, { requireHookSticker: true }).join(' ')).toContain('Add a hookTitle (or hookSticker)')
    expect(lessonProblems(lesson).join(' ')).not.toContain('hookSticker')
    expect(lessonProblems({ ...lesson, aspect: '16:9' }, { requireHookSticker: true }).join(' ')).not.toContain('hookSticker')
  })

  it('matches the exact opening line and rejects crowded or unfamiliar copy', () => {
    const lesson = opener(sticker.lines)
    expect(lessonProblems(lesson)).toEqual([])
    expect(lessonProblems({ ...lesson, hookSticker: { ...sticker, lines: ['Gift cards', 'are work.'] } }).join(' ')).toContain('match hookHeadline')
    expect(lessonProblems(opener(['Are', 'gift cards', 'homework?'])).join(' ')).toContain('1–2 lines')
    expect(lessonProblems(opener(['Gift cards are homework.'])).join(' ')).toContain('16 characters')
    expect(lessonProblems(opener(['Gift cards?'])).join(' ')).toContain('3–6')
    expect(lessonProblems(opener(['Did you put my', 'gift card here?'])).join(' ')).toContain('3–6')
    expect(lessonProblems(opener(['Who took', 'Kit’s gift?'])).join(' ')).toContain('cast member')
    expect(lessonProblems(opener(['I faked', 'a molt.'])).join(' ')).toContain('plain language')
    expect(lessonProblems(opener(['Both gifts', 'are homework.']))).toEqual([])
  })

  it('allows independent 2–6 word title cards when hookMode is title-card', () => {
    const decoupled: Lesson = {
      ...example,
      hookMode: 'title-card',
      hookDuration: 1.5,
      hookHeadline: 'Gift cards.',
      hookSticker: { ...sticker, lines: ['Gift cards.'] },
      scenes: [{ ...example.scenes[0], line: 'Never give one to a crab.' }, ...example.scenes.slice(1)],
    }
    expect(lessonProblems(decoupled, { requireHookSticker: true })).toEqual([])
    expect(lessonProblems({ ...decoupled, hookHeadline: 'Juno lied.', hookSticker: { ...sticker, lines: ['Juno lied.'] } }).join(' ')).toContain('cast member')
  })

  it('accepts hookTitle instead of hookSticker and rejects setting both', () => {
    const lesson: Lesson = {
      ...opener(sticker.lines),
      hookSticker: undefined,
      hookTitle: { style: 'poster', lines: sticker.lines, highlight: 'homework.', behindCast: true },
    }
    expect(lessonProblems(lesson, { requireHookSticker: true })).toEqual([])
    expect(lessonProblems({ ...lesson, hookSticker: sticker }, { requireHookSticker: true }).join(' ')).toContain('not both')
  })
})

describe('hook artwork', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'molt-hook-'))
  const out = path.join(dir, 'overlay.png')
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
  async function fixture(width: number, height: number, color = '#fff') {
    fs.mkdirSync(dir, { recursive: true })
    // Padded diamond with known ink bounds. No production art or voice required.
    const svg = `<svg width="${width + 100}" height="${height + 100}" xmlns="http://www.w3.org/2000/svg"><path fill="${color}" d="M50 ${50 + height / 2} L${50 + width / 2} 50 L${width + 50} ${50 + height / 2} L${50 + width / 2} ${50 + height}Z"/></svg>`
    await sharp(Buffer.from(svg)).png().toFile(path.join(dir, sticker.path))
  }

  it('removes padding and keeps the whole sticker in the safe box at the smallest permitted type size', async () => {
    await fixture(1040, 520)
    await renderHookSticker(sticker, dir, out)
    const { data, info } = await sharp(out).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })
    expect([info.width, info.height]).toEqual([1080, 1920])
    expect(data[680 * 1080 + 510]).toBe(255)
    expect(data[680 * 1080 + 119]).toBe(0)
    expect(data[680 * 1080 + 900]).toBe(0)
    expect(data.findIndex(a => a > 0)).toBeGreaterThanOrEqual(460 * 1080)
    expect(data.findLastIndex(a => a > 0)).toBeLessThan(900 * 1080)
    await sharp(out).flatten().jpeg().toFile(path.join(dir, 'frame-zero.jpg'))
    await writeHookProofs(dir)
    for (const height of [160, 150, 120]) {
      expect(await sharp(path.join(dir, `hook-120x${height}.png`)).metadata()).toMatchObject({ width: 120, height })
    }
  })

  it('rejects low resolution, narrow compositions, small type, blank and opaque art', async () => {
    await fixture(520, 260)
    await expect(renderHookSticker(sticker, dir, out)).rejects.toThrow('without upscaling')
    await fixture(1040, 1040)
    await expect(renderHookSticker(sticker, dir, out)).rejects.toThrow('wide sticker')
    await fixture(1040, 520)
    await expect(renderHookSticker({ ...sticker, minLetterHeightPx: 119 }, dir, out)).rejects.toThrow('89px')
    await fixture(1040, 520, 'none')
    await expect(renderHookSticker(sticker, dir, out)).rejects.toThrow('silhouette')
    await sharp({ create: { width: 1040, height: 520, channels: 3, background: '#fff' } }).png().toFile(path.join(dir, sticker.path))
    await expect(renderHookSticker(sticker, dir, out)).rejects.toThrow('transparent PNG')
  })
})
