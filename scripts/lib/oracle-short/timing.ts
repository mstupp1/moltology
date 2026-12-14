import { z } from 'zod'
import { chunkWordsIntoPhrases, tokenizeScriptText, type WordBoundaryEvent } from '../tts-engine'

export const invitation = 'Ask the Oracle at moltology.org.'
export const fps = 30
const text = z.string().trim().min(1)
export const replySchema = z.object({ question: text, answer: text, model: text })
export const showSchema = z.object({
  episode: z.number().int().positive(),
  source: z.enum(['editorial', 'submission', 'forum']),
  title: text, topic: text, caption: text, youtubeTitle: text, youtubeDescription: text,
  hashtags: z.array(text).max(3), scenePrompts: z.array(text).length(6),
  loudness: z.number().int().min(1).max(5),
  creativeBrief: z.object({ callback: text, stopper: text }).passthrough(),
  holidayOrEvent: text.optional(), seasonalTreatment: text.optional(),
  exhibits: z.array(z.object({
    file: text.regex(/\.(png|webp|jpe?g|svg|mp4|mov|webm)$/i),
    mode: z.enum(['inset', 'full', 'prop']),
    on: text, seconds: z.number().min(0.5).max(15),
  })).default([]),
})
export type Reply = z.infer<typeof replySchema>
export type Show = z.infer<typeof showSchema>
export type Exhibit = Show['exhibits'][number] & { start: number, end: number }
export type Stage = {
  question: WordBoundaryEvent[], phrases: WordBoundaryEvent[][],
  start: number, outro: number, frames: number, episode: number, source: Show['source'],
  exhibits: Exhibit[],
}

export function plan(show: Show, question: WordBoundaryEvent[], answer: WordBoundaryEvent[],
  start: number, outro: number, end: number): Stage {
  if (!question.length || !answer.length) throw Error('Missing Fish word timings')
  const words = answer.map(w => ({ ...w, startMs: w.startMs + start, endMs: w.endMs + start }))
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const exhibits = show.exhibits.map(cue => {
    const match = tokenizeScriptText(cue.on).map(clean)
    const indices = words.flatMap((_, i) => match.every((token, j) =>
      token && token === clean(words[i + j]?.word ?? '')) ? [i] : [])
    if (indices.length !== 1) throw Error(`Choose a unique spoken cue for "${cue.on}"`)
    const start = Math.ceil(words[indices[0]].startMs * fps / 1000)
    return { ...cue, start, end: start + Math.round(cue.seconds * fps) }
  }).sort((a, b) => a.start - b.start)
  for (const [i, cue] of exhibits.entries()) {
    if (cue.start < (exhibits[i - 1]?.end ?? 0) || cue.end > Math.floor(outro * fps / 1000)) {
      throw Error('Exhibits must fit inside the answer without overlapping')
    }
  }
  return { question, phrases: chunkWordsIntoPhrases(words), start: words[0].startMs, outro,
    frames: Math.ceil(end * fps / 1000), episode: show.episode, source: show.source, exhibits }
}
