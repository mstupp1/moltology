import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Lesson } from './lesson'

/** Cache by the complete timed brief so a new take gets a new score. Never retry a paid POST. */
export async function instrumental(dir: string, prompt: string, seconds: number) {
  const base = path.join(dir, 'lyria-' + createHash('sha256').update(prompt).digest('hex').slice(0, 16))
  const file = base + '.mp3'
  const check = (audio: string) => {
    const duration = Number(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'stream=duration',
        '-of',
        'csv=p=0',
        audio,
      ]),
    )
    if (!Number.isFinite(duration) || duration < seconds) throw Error('Missing or short Lyria audio')
  }
  if (fs.existsSync(file)) {
    check(file)
    return file
  }
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  if (!key) throw Error('Set GEMINI_API_KEY for Lyria')
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20', 'x-goog-api-key': key },
    body: JSON.stringify({ model: 'lyria-4', input: prompt }),
    signal: AbortSignal.timeout(300000),
  })
  if (!response.ok) throw Error(`Lyria HTTP ${response.status}`)
  const result = await response.json()
  const parts =
    result.steps
      ?.filter((s: { type: string }) => s.type === 'model_output')
      .flatMap((s: { content: unknown[] }) => s.content) ?? []
  const audio = parts.find((p: { type: string }) => p.type === 'audio')
  if (!audio?.data) throw Error('Lyria returned no audio')
  fs.writeFileSync(
    base + '.json',
    JSON.stringify({ prompt, id: result.id, plan: parts.filter((p: { type: string }) => p.type === 'text') }, null, 2),
  )
  const temp = base + '.partial.mp3'
  fs.writeFileSync(temp, Buffer.from(audio.data, 'base64'))
  check(temp)
  fs.renameSync(temp, file)
  return file
}

const themes = new Map([
  [
    'MoltMatch',
    '1970s underwater dating show. Two muted vibraphone notes, brushed drums and upright bass. Build suspense for the choice then a tiny brass celebration.',
  ],
  ['3D Field Notes', 'Curious underwater nature documentary. Plucked strings and bass clarinet track the specimen.'],
  ['Costumed Ad Parody', 'Deliriously sincere commercial jingle. Two rising marimba notes, organ and muted trumpet.'],
])

type Window = { start: number; end: number }
export function scoreBrief(lesson: Lesson, windows: Window[], seconds: number) {
  if (
    lesson.score === false ||
    lesson.format === 'reaction' ||
    lesson.format === 'clip' ||
    lesson.forumThread ||
    lesson.scenes.some((s) => s.sourceClip || s.forumCard) ||
    seconds > 300
  )
    return
  const theme = lesson.score || themes.get(lesson.series)
  if (!theme) return
  const lines = lesson.scenes.map(
    (s, i) => `[${windows[i].start.toFixed(2)}-${windows[i].end.toFixed(2)}s] ${s.musicRest ? 'Rest.' : ''} ${s.line}`,
  )
  return [
    `Original ${Math.max(48, Math.ceil(seconds))} second instrumental underscore. No vocals, speech or sound effects. ${theme}`,
    'Sparse under dialogue. Follow the emotional timing of this silent reference script. Never sing the words.',
    ...lines,
    `Resolve by ${seconds.toFixed(2)}s. Use any remaining time for an alternate reprise.`,
  ].join('\n')
}

// Enforce silence in the edit even when the model misses a cue. Ramp outside each rest.
export function restFilter(lesson: Lesson, windows: Window[]) {
  return lesson.scenes.flatMap((s, i) => {
    if (!s.musicRest) return []
    const { start, end } = windows[i]
    return [`volume='clip(max((${start}-t)/0.09,(t-${end})/0.09),0,1)':eval=frame`]
  })
}

export async function lessonScore(lesson: Lesson, windows: Window[], seconds: number, dir: string, dialogue: string) {
  const prompt = scoreBrief(lesson, windows, seconds)
  if (!prompt) return
  try {
    const file = await instrumental(dir, prompt, seconds)
    const output = path.join(dir, 'score.wav')
    const filters = ['aresample=48000', 'asetnsamples=n=240', ...restFilter(lesson, windows)]
    const mix = `[1:a]apad[voice];[0:a]${filters.join(',')}[bed];[bed][voice]sidechaincompress=threshold=0.04:ratio=2:attack=10:release=280`
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      file,
      '-i',
      dialogue,
      '-filter_complex',
      mix,
      '-t',
      String(seconds),
      output,
    ])
    return output
  } catch (error) {
    console.warn(
      'Lyria unavailable, keeping the original mix.',
      error instanceof Error ? error.message : 'Generation failed',
    )
  }
}
