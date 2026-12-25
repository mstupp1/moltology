import { z } from 'zod'
import { chunkWordsIntoPhrases, tokenizeScriptText, type WordBoundaryEvent } from '../tts-engine'
import {
  HOOK_TITLE_ACCENTS,
  HOOK_TITLE_POSITIONS,
  HOOK_TITLE_STYLES,
  hookTitleProblems,
} from '../character-animation/hook-title'

export const invitation = 'Ask the Oracle at moltology.org.'
export const fps = 30
const text = z.string().trim().min(1)
const hookTitleSchema = z.object({
  style: z.enum(HOOK_TITLE_STYLES),
  lines: z.array(text.max(18).regex(/^[^\r\n]+$/)).min(1).max(3),
  highlight: text.optional(),
  kicker: text.max(28).optional(),
  accent: z.enum(HOOK_TITLE_ACCENTS).optional(),
  position: z.enum(HOOK_TITLE_POSITIONS).optional(),
  behindCast: z.boolean().optional(),
})
export const replySchema = z.object({ question: text, answer: text, model: text })
export const showSchema = z.object({
  episode: z.number().int().positive(),
  hookTitle: hookTitleSchema.optional(),
  hookSticker: z.object({
    path: text.regex(/\.png$/i),
    lines: z.array(text.max(16).regex(/^[^\r\n]+$/)).min(1).max(2).refine(lines => {
      const count = lines.join(' ').split(/\s+/).length
      return count >= 3 && count <= 6
    }, 'Use 3–6 everyday words for the opening sticker'),
    minLetterHeightPx: z.number().int().positive(),
  }).optional(),
  /** Optional transparent 3D cast cutout PNG displayed on Frame 0 alongside the Core. */
  openingCast: text.regex(/\.(png|webp)$/i).optional(),
  source: z.enum(['editorial', 'submission', 'forum']),
  title: text, topic: text, caption: text, youtubeTitle: text, youtubeDescription: text,
  youtubeTags: z.array(text).optional(),
  hashtags: z.array(text).max(3), scenePrompts: z.array(text).length(6),
  loudness: z.number().int().min(1).max(5),
  /** Optional 3D cast character IDs featured alongside the Synaptic Oracle Core (e.g. ["moss"]). */
  cast: z.array(text).optional(),
  creativeBrief: z.object({ callback: text, stopper: text }).passthrough(),
  holidayOrEvent: text.optional(),
  /** Canonical seasonal treatment enum ("evergreen" | "season-only" | "restrained" | "strong" | "reset") preferred. */
  seasonalTreatment: text.optional(),
  isAiGenerated: z.boolean().optional(),
  containsSyntheticMedia: z.boolean().optional(),
  exhibits: z.array(z.object({
    file: text.regex(/\.(png|webp|jpe?g|svg|mp4|mov|webm)$/i),
    mode: z.enum(['inset', 'full', 'prop']),
    on: text, seconds: z.number().min(0.5).max(15),
  })).default([]),
}).superRefine((show, ctx) => {
  if (Boolean(show.hookTitle) === Boolean(show.hookSticker)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Provide exactly one of hookTitle or hookSticker',
    })
    return
  }
  if (show.hookTitle) {
    for (const message of hookTitleProblems(show.hookTitle, show.hookTitle.lines.join(' '))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message })
    }
  }
})
export type Reply = z.infer<typeof replySchema>
export type Show = z.infer<typeof showSchema>
export type Exhibit = Show['exhibits'][number] & { start: number, end: number }
export type Stage = {
  hook: WordBoundaryEvent[], question: WordBoundaryEvent[], phrases: WordBoundaryEvent[][],
  start: number, outro: number, frames: number, episode: number, source: Show['source'],
  exhibits: Exhibit[],
}

export function openingLinesOf(show: Pick<Show, 'hookTitle' | 'hookSticker'>): string[] {
  return show.hookTitle?.lines ?? show.hookSticker!.lines
}

export function buildOracleDraft(show: Show, reply: Reply, hookHeadline: string, letter: string, queueId: string) {
  const isAiGenerated = show.isAiGenerated ?? false
  const containsSyntheticMedia = show.containsSyntheticMedia ?? show.isAiGenerated ?? false
  const youtubeTags = show.youtubeTags?.length
    ? show.youtubeTags
    : (() => {
        const seen = new Set<string>()
        const tags: string[] = []
        for (const tag of [
          'ask the oracle',
          ...show.hashtags.map((h) => h.replace(/^#/, '').trim()),
          'advice',
          'moltology',
        ]) {
          if (!tag) continue
          const key = tag.toLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          tags.push(tag)
        }
        return tags
      })()
  return {
    ...show,
    series: 'Ask the Oracle',
    format: 'oracle-mailbag',
    cast: [...new Set(['Synaptic Oracle', ...(show.cast ?? [])])],
    oracleModel: reply.model,
    hookHeadline,
    narrationScript: [letter, reply.answer, invitation].join(' '),
    youtubeTags,
    youtubeCategoryId: '27',
    ctaGoal: 'oracle',
    firstComment: 'Ask the Oracle at https://moltology.org/oracle',
    queueId,
    isAiGenerated,
    containsSyntheticMedia,
  }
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
  const hook = tokenizeScriptText(openingLinesOf(show).join(' '))
  if (question.length <= hook.length || hook.some((token, i) => clean(token) !== clean(question[i].word))) {
    throw Error('Fish timings do not match the opening title/sticker and letter')
  }
  return { hook: question.slice(0, hook.length), question: question.slice(hook.length), phrases: chunkWordsIntoPhrases(words), start: words[0].startMs, outro,
    frames: Math.ceil(end * fps / 1000), episode: show.episode, source: show.source, exhibits }
}
