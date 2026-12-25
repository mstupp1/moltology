import { describe, expect, it } from 'vitest'
import { alignPhones, COST_LIMIT, featuresOf, retimeWords } from './align'
import { numberWords, PHONES, phonesOf } from './phonemes'

const names = (word: string) => phonesOf(word).map((p) => p.name)

/** A made-up take: hiss for S and SH, quiet for stops and pauses, a buzz for everything else. */
function take(sounds: [kind: 'quiet' | 'hiss' | 'voice', seconds: number][]) {
  const out: number[] = []
  let seed = 7
  for (const [kind, seconds] of sounds) {
    for (let i = 0; i < seconds * 16000; i++) {
      const t = i / 16000
      seed = (seed * 16807) % 2147483647
      const noise = seed / 1073741823 - 1
      const last = out.length ? out[out.length - 1] : 0
      out.push(kind === 'quiet' ? noise * 12 : kind === 'hiss' ? (noise * 5200 - last * 0.7) : 7000 * (Math.sin(2 * Math.PI * 160 * t) + 0.6 * Math.sin(2 * Math.PI * 640 * t) + 0.4 * Math.sin(2 * Math.PI * 1200 * t)))
    }
  }
  return Int16Array.from(out, (v) => Math.max(-32000, Math.min(32000, v)))
}

describe('sounds of the script', () => {
  it('says words, plurals, contractions, numbers and in-world names', () => {
    expect(names('chimney')).toEqual(['CH', 'IH', 'M', 'N', 'IY'])
    expect(names("don't")).toEqual(['D', 'OW', 'N', 'T'])
    expect(names('Christmas!')[0]).toBe('K')
    expect(numberWords(2026, true)).toEqual(['twenty', 'twenty', 'six'])
    expect(numberWords(1250)).toEqual(['one', 'thousand', 'two', 'hundred', 'fifty'])
    // Every word gets sounds, known or not, and only sounds the mouth has a shape for.
    for (const word of ['Moltology', 'Juno', 'carcinization', 'zzyzx', '42', 'B-tier']) {
      expect(names(word).length, word).toBeGreaterThan(1)
      for (const name of names(word)) expect(PHONES[name], `${word} ${name}`).toBeDefined()
    }
  })
})

describe('lining the script up with the voice', () => {
  it('finds the words where they are said, not where an even split puts them', () => {
    // "see" ... a long pause ... "sauce"
    const samples = take([['quiet', 0.2], ['hiss', 0.14], ['voice', 0.22], ['quiet', 0.7], ['hiss', 0.14], ['voice', 0.2], ['hiss', 0.16], ['quiet', 0.2]])
    const fit = alignPhones(['See,', 'sauce.'], featuresOf(samples), [], [{ startMs: 100 }, { startMs: 800 }])!
    expect(fit.cost).toBeLessThan(COST_LIMIT)
    expect(fit.words[0].start).toBeCloseTo(0.2, 1)
    expect(Math.abs(fit.words[0].end - 0.56)).toBeLessThan(0.12)
    expect(Math.abs(fit.words[1].start - 1.26)).toBeLessThan(0.08)
    const words = retimeWords([{ word: 'See,', startMs: 100, endMs: 700, durationMs: 600 }, { word: 'sauce.', startMs: 800, endMs: 1500, durationMs: 700 }] as never, fit)
    expect(words[1].word).toBe('sauce.')
    expect(Math.abs(words[1].startMs - 1260)).toBeLessThan(80)
  })
})
