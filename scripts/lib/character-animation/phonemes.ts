/**
 * What each word sounds like: its phones (ARPAbet, the CMU Pronouncing Dictionary's alphabet), the
 * cartoon mouth shape each phone is said with, and how long it usually lasts. The dictionary covers
 * ordinary English; our own words (chitin, carapace, Molty) are spelt out here, numbers are read
 * out, and anything else falls back to spelling rules.
 */
import { dictionary } from 'cmu-pronouncing-dictionary'
import type { MouthShape } from '../../../src/lib/avatar3d/mouth-shapes'

/** In-world and new words the dictionary does not have, or says differently. */
const OWN: Record<string, string> = {
  chitin: 'K AY1 T IH0 N',
  chitinous: 'K AY1 T IH0 N AH0 S',
  carapace: 'K EH1 R AH0 P EY2 S',
  carapaces: 'K EH1 R AH0 P EY2 S IH0 Z',
  exuvia: 'IH0 G Z UW1 V IY0 AH0',
  benthic: 'B EH1 N TH IH0 K',
  abyssal: 'AH0 B IH1 S AH0 L',
  molt: 'M OW1 L T',
  molts: 'M OW1 L T S',
  molted: 'M OW1 L T IH0 D',
  molting: 'M OW1 L T IH0 NG',
  molty: 'M OW1 L T IY0',
  molter: 'M OW1 L T ER0',
  moltology: 'M OW0 L T AA1 L AH0 JH IY0',
  moltologist: 'M OW0 L T AA1 L AH0 JH IH0 S T',
  pincer: 'P IH1 N S ER0',
  pincers: 'P IH1 N S ER0 Z',
  crustacean: 'K R AH0 S T EY1 SH AH0 N',
  crustaceans: 'K R AH0 S T EY1 SH AH0 N Z',
  decapod: 'D EH1 K AH0 P AA2 D',
  thorax: 'TH AO1 R AE2 K S',
  juno: 'JH UW1 N OW0',
  synaptic: 'S AH0 N AE1 P T IH0 K',
  ai: 'EY1 AY1',
  app: 'AE1 P',
  apps: 'AE1 P S',
  wifi: 'W AY1 F AY2',
  emoji: 'IH0 M OW1 JH IY0',
  selfie: 'S EH1 L F IY0',
  podcast: 'P AA1 D K AE2 S T',
  google: 'G UW1 G AH0 L',
  tiktok: 'T IH1 K T AA2 K',
  youtube: 'Y UW1 T UW2 B',
  hmm: 'HH AH1 M',
  uh: 'AH1',
  um: 'AH1 M',
  ugh: 'AH1 G',
  huh: 'HH AH1',
}

export type PhoneClass = 'vowel' | 'stop' | 'fricative' | 'breath' | 'nasal' | 'liquid'

export interface PhoneSpec {
  shape: MouthShape
  /** A second shape a gliding vowel ends on ("I" opens wide and closes to a smile). */
  into?: MouthShape
  kind: PhoneClass
  /** Typical length in seconds at an ordinary talking pace. */
  seconds: number
}

/** Every ARPAbet phone. The shape letters are explained in mouth-shapes.ts. */
export const PHONES: Record<string, PhoneSpec> = {
  AA: { shape: 'D', kind: 'vowel', seconds: 0.12 },
  AE: { shape: 'C', kind: 'vowel', seconds: 0.12 },
  AH: { shape: 'C', kind: 'vowel', seconds: 0.075 },
  AO: { shape: 'E', kind: 'vowel', seconds: 0.12 },
  AW: { shape: 'D', into: 'F', kind: 'vowel', seconds: 0.15 },
  AY: { shape: 'D', into: 'I', kind: 'vowel', seconds: 0.15 },
  EH: { shape: 'C', kind: 'vowel', seconds: 0.09 },
  ER: { shape: 'R', kind: 'vowel', seconds: 0.1 },
  EY: { shape: 'C', into: 'I', kind: 'vowel', seconds: 0.13 },
  IH: { shape: 'I', kind: 'vowel', seconds: 0.07 },
  IY: { shape: 'I', kind: 'vowel', seconds: 0.1 },
  OW: { shape: 'E', into: 'F', kind: 'vowel', seconds: 0.14 },
  OY: { shape: 'E', into: 'I', kind: 'vowel', seconds: 0.17 },
  UH: { shape: 'F', kind: 'vowel', seconds: 0.07 },
  UW: { shape: 'F', kind: 'vowel', seconds: 0.1 },
  P: { shape: 'A', kind: 'stop', seconds: 0.085 },
  B: { shape: 'A', kind: 'stop', seconds: 0.07 },
  M: { shape: 'A', kind: 'nasal', seconds: 0.07 },
  F: { shape: 'G', kind: 'breath', seconds: 0.1 },
  V: { shape: 'G', kind: 'breath', seconds: 0.06 },
  TH: { shape: 'T', kind: 'breath', seconds: 0.08 },
  DH: { shape: 'T', kind: 'liquid', seconds: 0.045 },
  T: { shape: 'B', kind: 'stop', seconds: 0.065 },
  D: { shape: 'B', kind: 'stop', seconds: 0.055 },
  N: { shape: 'B', kind: 'nasal', seconds: 0.06 },
  S: { shape: 'B', kind: 'fricative', seconds: 0.11 },
  Z: { shape: 'B', kind: 'fricative', seconds: 0.085 },
  K: { shape: 'B', kind: 'stop', seconds: 0.085 },
  G: { shape: 'B', kind: 'stop', seconds: 0.065 },
  NG: { shape: 'B', kind: 'nasal', seconds: 0.07 },
  SH: { shape: 'J', kind: 'fricative', seconds: 0.11 },
  ZH: { shape: 'J', kind: 'fricative', seconds: 0.08 },
  CH: { shape: 'J', kind: 'fricative', seconds: 0.12 },
  JH: { shape: 'J', kind: 'fricative', seconds: 0.09 },
  L: { shape: 'H', kind: 'liquid', seconds: 0.065 },
  R: { shape: 'R', kind: 'liquid', seconds: 0.065 },
  W: { shape: 'F', kind: 'liquid', seconds: 0.065 },
  Y: { shape: 'I', kind: 'liquid', seconds: 0.05 },
  HH: { shape: 'C', kind: 'breath', seconds: 0.055 },
}

export interface Phone {
  name: string
  /** 1 on a stressed vowel, 2 on a half-stressed one, 0 otherwise. */
  stress: 0 | 1 | 2
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')

/** A whole number in words ("2026" as a year reads "twenty twenty six"). */
export function numberWords(n: number, year = false): string[] {
  if (n < 20) return [ONES[n]]
  if (n < 100) return [TENS[Math.floor(n / 10)], ...(n % 10 ? [ONES[n % 10]] : [])]
  if (year && n >= 1100 && n < 2100 && n % 1000 >= 10) {
    const low = n % 100
    return [...numberWords(Math.floor(n / 100)), ...(low === 0 ? ['hundred'] : low < 10 ? ['oh', ONES[low]] : numberWords(low))]
  }
  if (n < 1000) return [ONES[Math.floor(n / 100)], 'hundred', ...(n % 100 ? numberWords(n % 100) : [])]
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']] as const) {
    if (n >= size) return [...numberWords(Math.floor(n / size)), name, ...(n % size ? numberWords(n % size) : [])]
  }
  return []
}

/** Spelling to phones, longest match first, for words no dictionary knows. */
const LETTERS: [RegExp, string][] = [
  [/^tion/, 'SH AH0 N'], [/^sion/, 'ZH AH0 N'], [/^ture/, 'CH ER0'], [/^igh/, 'AY1'], [/^eigh/, 'EY1'], [/^ough/, 'AO1'],
  [/^tch/, 'CH'], [/^sch/, 'S K'], [/^ch/, 'CH'], [/^sh/, 'SH'], [/^th/, 'TH'], [/^ph/, 'F'], [/^wh/, 'W'], [/^wr/, 'R'], [/^kn/, 'N'],
  [/^ck/, 'K'], [/^qu/, 'K W'], [/^ng/, 'NG'], [/^dge/, 'JH'],
  [/^oo/, 'UW1'], [/^ee/, 'IY1'], [/^ea/, 'IY1'], [/^ai/, 'EY1'], [/^ay/, 'EY1'], [/^oa/, 'OW1'], [/^ow/, 'OW1'], [/^ou/, 'AW1'], [/^oi/, 'OY1'], [/^oy/, 'OY1'],
  [/^au/, 'AO1'], [/^aw/, 'AO1'], [/^ew/, 'UW1'], [/^ue/, 'UW1'], [/^ie/, 'IY1'], [/^ar/, 'AA1 R'], [/^or/, 'AO1 R'], [/^(er|ir|ur)/, 'ER0'],
  [/^a(?=[^aeiou]e$)/, 'EY1'], [/^i(?=[^aeiou]e$)/, 'AY1'], [/^o(?=[^aeiou]e$)/, 'OW1'], [/^u(?=[^aeiou]e$)/, 'UW1'],
  [/^e$/, ''], [/^y$/, 'IY0'], [/^o$/, 'OW0'], [/^a$/, 'AH0'],
  [/^a/, 'AE1'], [/^e/, 'EH1'], [/^i/, 'IH1'], [/^o/, 'AA1'], [/^u/, 'AH1'], [/^y/, 'IH1'],
  [/^c(?=[eiy])/, 'S'], [/^(cc|c|kk|k)/, 'K'], [/^g(?=[ey])/, 'JH'], [/^gg?/, 'G'], [/^x/, 'K S'], [/^j/, 'JH'], [/^ss?/, 'S'], [/^zz?/, 'Z'],
  [/^bb?/, 'B'], [/^dd?/, 'D'], [/^ff?/, 'F'], [/^h/, 'HH'], [/^ll?/, 'L'], [/^mm?/, 'M'], [/^nn?/, 'N'], [/^pp?/, 'P'], [/^rr?/, 'R'], [/^tt?/, 'T'], [/^v/, 'V'], [/^w/, 'W'],
]

function spelt(word: string): string {
  const out: string[] = []
  for (let rest = word; rest; ) {
    const hit = LETTERS.find(([re]) => re.test(rest))
    if (!hit) {
      rest = rest.slice(1)
      continue
    }
    if (hit[1]) out.push(hit[1])
    rest = rest.slice(rest.match(hit[0])![0].length)
  }
  return out.join(' ')
}

const known = (word: string): string | undefined =>
  Object.hasOwn(OWN, word) ? OWN[word] : Object.hasOwn(dictionary, word) ? dictionary[word] : undefined

/** One plain word (letters and apostrophes) as ARPAbet text. */
function pronounce(word: string): string {
  const direct = known(word)
  if (direct) return direct
  const bare = word.replace(/'/g, '')
  if (known(bare)) return known(bare)!
  // Plurals and possessives of words we do know: a hiss after hissing sounds, voiced after voiced ones.
  if (/s$/.test(bare) && bare.length > 3) {
    const stem = known(bare.slice(0, -1)) ?? (bare.endsWith('es') ? known(bare.slice(0, -2)) : undefined)
    if (stem) {
      const last = stem.split(' ').pop()!
      return `${stem} ${/^(S|Z|SH|ZH|CH|JH)$/.test(last) ? 'IH0 Z' : /^(P|T|K|F|TH)$/.test(last) ? 'S' : 'Z'}`
    }
  }
  if (/ing$/.test(bare)) {
    const stem = known(bare.slice(0, -3)) ?? known(`${bare.slice(0, -3)}e`)
    if (stem) return `${stem} IH0 NG`
  }
  if (/ed$/.test(bare)) {
    const stem = known(bare.slice(0, -2)) ?? known(bare.slice(0, -1))
    if (stem) return `${stem} ${/(T|D)$/.test(stem) ? 'IH0 D' : /(P|K|F|S|SH|CH|TH)$/.test(stem) ? 'T' : 'D'}`
  }
  return spelt(bare)
}

/** The phones of one written word, punctuation and all: "$20," reads "twenty dollars". */
export function phonesOf(written: string): Phone[] {
  const text = written.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\[[^\]]*\]|\([^)]*\)/g, '')
  const spoken: string[] = []
  for (const piece of text.match(/\$?\d[\d,]*(?:\.\d+)?%?(?:st|nd|rd|th|s)?|[a-z][a-z']*|&|\+|@/g) ?? []) {
    if (/\d/.test(piece)) {
      const digits = piece.replace(/[^\d.]/g, '')
      const [whole, part] = digits.split('.')
      const plain = /^\d{4}$/.test(piece)
      spoken.push(...numberWords(Number(whole) || 0, plain))
      if (part) spoken.push('point', ...[...part].map((d) => ONES[Number(d)]))
      if (piece.startsWith('$')) spoken.push('dollars')
      if (piece.endsWith('%')) spoken.push('percent')
    } else spoken.push(piece === '&' ? 'and' : piece === '+' ? 'plus' : piece === '@' ? 'at' : piece.replace(/^'+|'+$/g, ''))
  }
  return spoken.filter(Boolean).flatMap((word) =>
    pronounce(word).split(' ').filter(Boolean).map((p) => ({ name: p.replace(/\d$/, ''), stress: (Number(p.match(/\d$/)?.[0] ?? 0) as 0 | 1 | 2) })),
  )
}
