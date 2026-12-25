#!/usr/bin/env node
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { getAbsoluteAssetUrl } from '../src/lib/assets'
import { createHash } from 'node:crypto'
import { execSync, execFileSync } from 'node:child_process'
import { generateVoiceover } from './lib/tts-engine'
import { getRandomFishVoice } from './lib/tts-providers/fish-audio'
import { compositeReel, renderCtaOutroFrame, ColorGradingPreset } from './lib/reel-compositor'
import { generateVeoVideo, DEFAULT_VIDEO_MODEL } from './generate-video'
import { DEFAULT_IMAGE_MODEL, generateGeminiImage } from './generate-image'
import { resolveThematicOutroCard } from './lib/outro-catalog'
import {
  splitNarrationIntoBeats,
  computeBeatDurations,
  pickVeoClipDuration,
  directScenePrompts,
  SCENE_NEGATIVE_PROMPT,
} from './lib/reel-director'
import { publishArchivedSocial } from './lib/social-archive'
import { continuityFields } from './lib/social-continuity'
import { getRandomCharacterKey, CharacterKey } from './lib/character-overlay'
import {
  checkYouTubeCustomThumbnailEligibility,
  getConnectedTikTokAccountId,
  queueDualReelAndShort,
  QueueDualReelAndShortResult,
  type ShortVideoPlatform,
  type TikTokCommercialContentType,
  QUEUE_IDS,
  DEFAULT_PROFILE_ID as CANONICAL_PROFILE_ID,
  DEFAULT_INSTAGRAM_ACCOUNT_ID as CANONICAL_INSTAGRAM_ACCOUNT_ID,
  DEFAULT_YOUTUBE_ACCOUNT_ID as CANONICAL_YOUTUBE_ACCOUNT_ID,
} from './lib/zernio-client'

export type CtaGoal = 'quiz' | 'guide' | 'codex' | 'oracle' | 'chassis' | 'routine' | 'forum' | 'moltmatch' | 'demo' | 'homepage'

export interface CtaGoalConfig {
  goal: CtaGoal
  keyword: string
  url: string
  actionText: string
  headline: string
  subheadline: string
  captionCta: string
  firstCommentText: string
  defaultTexture?: 'chitin' | 'hex' | 'alloy' | 'carbon' | 'basalt' | 'circuit' | 'none' | string
  mascot?: string
  endingScriptPhrases: string[]
}

const MOLTMAX_QUIZ_URL = 'https://moltology.org/moltmax'

export const CTA_GOAL_CONFIGS: Record<CtaGoal, CtaGoalConfig> = {
  quiz: {
    goal: 'quiz',
    keyword: 'QUIZ',
    url: MOLTMAX_QUIZ_URL,
    actionText: 'Try the Moltmaxxing Audit',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Try the Moltmaxxing Audit',
    captionCta: 'Try the Moltmaxxing Audit.',
    firstCommentText: `Try the Moltmaxxing Audit: ${MOLTMAX_QUIZ_URL}`,
    defaultTexture: 'basalt',
    mascot: 'crab_stats',
    endingScriptPhrases: ['Try the audit at moltology.org.'],
  },
  guide: {
    goal: 'guide',
    keyword: 'GUIDE',
    url: 'https://moltology.org/news/the-2026-moltmaxxing-protocol-guide',
    actionText: 'Read the Moltmaxxing Protocol Guide',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Read the Moltmaxxing Protocol Guide',
    captionCta: 'Read the Moltmaxxing Protocol Guide.',
    firstCommentText: 'Read the Moltmaxxing Protocol Guide: https://moltology.org/news/the-2026-moltmaxxing-protocol-guide',
    defaultTexture: 'chitin',
    mascot: 'lobster_pointing',
    endingScriptPhrases: ['Learn how to build your routine at moltology.org.'],
  },
  oracle: {
    goal: 'oracle',
    keyword: 'ORACLE',
    url: 'https://moltology.org/oracle',
    actionText: 'Ask the Oracle',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Ask the Oracle',
    captionCta: 'Ask the Oracle.',
    firstCommentText: 'Ask the Oracle: https://moltology.org/oracle',
    defaultTexture: 'circuit',
    mascot: 'crab_stats',
    endingScriptPhrases: ['Try the Oracle at moltology.org.'],
  },
  chassis: {
    goal: 'chassis',
    keyword: 'CHASSIS',
    url: 'https://moltology.org/chassis',
    actionText: 'Explore the equipment vault',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Explore the equipment vault',
    captionCta: 'Explore the equipment vault.',
    firstCommentText: 'Explore the equipment vault: https://moltology.org/chassis',
    defaultTexture: 'alloy',
    mascot: 'lobster_thumbs_up',
    endingScriptPhrases: ['Explore the equipment vault at moltology.org.'],
  },
  routine: {
    goal: 'routine',
    keyword: 'ROUTINE',
    url: 'https://moltology.org/news/the-2026-moltmaxxing-protocol-guide',
    actionText: 'Read the routine guide',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Read the routine guide',
    captionCta: 'Read the routine guide.',
    firstCommentText: 'Read the routine guide: https://moltology.org/news/the-2026-moltmaxxing-protocol-guide',
    defaultTexture: 'carbon',
    mascot: 'lobster_thumbs_up',
    endingScriptPhrases: ['Find your next routine at moltology.org.'],
  },
  codex: {
    goal: 'codex',
    keyword: 'CODEX',
    url: 'https://moltology.org/codex',
    actionText: 'Read the Benthic Codex',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Read the Benthic Codex',
    captionCta: 'Read the Benthic Codex.',
    firstCommentText: 'Read the Benthic Codex: https://moltology.org/codex',
    defaultTexture: 'basalt',
    mascot: 'lobster_peaceful',
    endingScriptPhrases: ['Read more in the Codex at moltology.org.'],
  },
  forum: {
    goal: 'forum',
    keyword: 'FORUM',
    url: 'https://moltology.org/forum',
    actionText: 'Join the community conversation',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Join the community conversation',
    captionCta: 'Join the community conversation.',
    firstCommentText: 'Join the community conversation: https://moltology.org/forum',
    defaultTexture: 'basalt',
    mascot: 'lobster_pointing',
    endingScriptPhrases: ['Join the conversation at moltology.org.'],
  },
  moltmatch: {
    goal: 'moltmatch',
    keyword: 'MATCH',
    url: 'https://moltology.org/moltmatch',
    actionText: 'Find your match on Moltmatch',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Find your match on Moltmatch',
    captionCta: 'Find your match on Moltmatch.',
    firstCommentText: 'Find your match on Moltmatch: https://moltology.org/moltmatch',
    defaultTexture: 'chitin',
    mascot: 'crab_stats',
    endingScriptPhrases: ['Find your match at moltology.org/moltmatch.'],
  },
  demo: {
    goal: 'demo',
    keyword: 'DEMO',
    url: 'https://moltology.org',
    actionText: 'Explore Moltology',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Explore Moltology',
    captionCta: 'Explore Moltology.',
    firstCommentText: 'Explore Moltology: https://moltology.org',
    defaultTexture: 'alloy',
    mascot: 'lobster_pointing',
    endingScriptPhrases: ['Learn more at moltology.org.'],
  },
  homepage: {
    goal: 'homepage',
    keyword: 'INITIATE',
    url: 'https://moltology.org',
    actionText: 'Find your first step',
    headline: 'Submit. Shed. Ascend.',
    subheadline: 'Find your first step',
    captionCta: 'Find your first step.',
    firstCommentText: 'Find your first step: https://moltology.org',
    defaultTexture: 'chitin',
    mascot: 'lobster_pointing',
    endingScriptPhrases: ['Find your first step at moltology.org.'],
  },
}

/** Replace a generated template's website invitation while retaining its useful narration.
 * Reviewed --content-json scripts bypass this helper and retain their authored copy.
 */
export function withReelWebsiteCta(narration: string, config: CtaGoalConfig): string {
  const sentences = narration.split(/(?<=[.!?])\s+/)
  const body = sentences.filter((sentence) =>
    !/moltology(?:\.org| dot org)|\bcomment\s+(?:QUIZ|GUIDE|ORACLE|CHASSIS|ROUTINE|CODEX|FORUM|DEMO|INITIATE)\b|\b(?:save|share|send) this\b/i.test(sentence)
  ).join(' ').trim()
  return `${body} ${config.endingScriptPhrases[0]}`.trim()
}

export function resolveCtaGoalConfig(
  goal?: CtaGoal | string,
  context?: { theme?: string; topic?: string; slug?: string; content?: string }
): CtaGoalConfig {
  if (goal && CTA_GOAL_CONFIGS[goal as CtaGoal]) {
    return CTA_GOAL_CONFIGS[goal as CtaGoal]
  }

  const text = `${context?.theme || ''} ${context?.topic || ''} ${context?.slug || ''} ${context?.content || ''}`.toLowerCase()

  // 0. Hold / Support Desk / The Hold You Sat Through -> Quiz
  if (
    text.includes('the-hold-you-sat-through') ||
    text.includes('the hold you sat through') ||
    text.includes('then they hired a voice again') ||
    text.includes('judgment still would not fit') ||
    text.includes('judgment did not fit') ||
    text.includes('ai boomerang') ||
    text.includes('careerminds') ||
    text.includes('orgvue')
  ) {
    return CTA_GOAL_CONFIGS.quiz
  }

  // 0. Sidewalk / Feet / Clark Street -> Routine
  if (
    text.includes('the-sidewalk-still-belongs-to-feet') ||
    text.includes('sidewalk still belongs to feet') ||
    text.includes('scooting past the swarm') ||
    text.includes('clark street') ||
    text.includes('coco delivery')
  ) {
    return CTA_GOAL_CONFIGS.routine
  }

  // 0. The Floor They Didn't Clear / Wheeled Robot Partner / ELEY -> Chassis
  if (
    text.includes('the-floor-they-didnt-clear') ||
    text.includes("the floor they didn't clear") ||
    text.includes('the floor they didnt clear') ||
    text.includes('a partner that rolls') ||
    text.includes('eley')
  ) {
    return CTA_GOAL_CONFIGS.chassis
  }

  // 0. The Parts Bin Still Teaching / Atlas Shadows the Line / Metaplant -> Chassis
  if (
    text.includes('the-parts-bin-still-teaching') ||
    text.includes('the parts bin still teaching') ||
    text.includes('parts bin') ||
    text.includes('atlas shadows the line') ||
    text.includes('the cubbies teach first') ||
    text.includes('the bin was the skill') ||
    text.includes('metaplant')
  ) {
    return CTA_GOAL_CONFIGS.chassis
  }

  // 0. The Fence Still Up / Digit 5 / Safety Without The Fence -> Chassis
  if (
    text.includes('the-fence-still-up') ||
    text.includes('the fence still up') ||
    text.includes('then one sat beside you') ||
    text.includes('digit 5')
  ) {
    return CTA_GOAL_CONFIGS.chassis
  }

  // 0. The Seventh Seat / Household Agent / Shared Inbox -> Quiz
  if (
    text.includes('the-seventh-seat-at-the-table') ||
    text.includes('the seventh seat at the table') ||
    text.includes('the seventh seat') ||
    text.includes('seventh seat') ||
    text.includes('waiting for your inbox')
  ) {
    return CTA_GOAL_CONFIGS.quiz
  }

  // 0. Soft-Shell Window & Sacred Liturgies -> Codex
  if (text.includes('soft-shell window') || text.includes('the-phone-rings') || text.includes('someone else\'s voice') || text.includes('room service without the knock')) {
    return CTA_GOAL_CONFIGS.codex
  }

  // 1. Diagnostic & Biometric Scans -> Quiz
  if (text.includes('quiz') || text.includes('clearance audit') || text.includes('15-stage') || text.includes('percentile') || text.includes('diagnostic') || text.includes('clearance test') || text.includes('biometric') || (text.includes('audit') && !text.includes('not an audit'))) {
    return CTA_GOAL_CONFIGS.quiz
  }

  // 2. Hardware, Photonics, Wafers, SMR, Cooling, Robotics, Pincers, Grippers, Chassis, Silicon -> Chassis
  if (
    text.includes('chassis') ||
    text.includes('vault') ||
    text.includes('hardware') ||
    text.includes('photonics') ||
    text.includes('laser') ||
    text.includes('wafer') ||
    text.includes('monolith') ||
    text.includes('copper') ||
    text.includes('cooling') ||
    text.includes('hydrothermal') ||
    text.includes('robot') ||
    text.includes('gripper') ||
    text.includes('neuromorphic') ||
    text.includes('spiking') ||
    text.includes('pincer') ||
    text.includes('subsea')
  ) {
    return CTA_GOAL_CONFIGS.chassis
  }

  // 3. Reasoning, Prompt Design, LLMs, SAE, Attention, Transformers -> Oracle
  if (
    text.includes('oracle') ||
    text.includes('prompt') ||
    text.includes('reasoning') ||
    text.includes('sparse autoencoder') ||
    text.includes('monosemantic') ||
    text.includes('kv-cache') ||
    text.includes('attention') ||
    text.includes('world model') ||
    text.includes('jepa') ||
    text.includes('llm') ||
    text.includes('transformer') ||
    text.includes('deliberation') ||
    text.includes('interpretability')
  ) {
    return CTA_GOAL_CONFIGS.oracle
  }

  // 4. Burnout, Procrastination, Sitting, Desk, Tabs, Habits, 24-hour execution -> Routine
  if (
    text.includes('routine') ||
    text.includes('blueprint') ||
    text.includes('sitting') ||
    text.includes('chair') ||
    text.includes('procrastinat') ||
    text.includes('burnout') ||
    text.includes('desk') ||
    text.includes('tab') ||
    text.includes('focus')
  ) {
    return CTA_GOAL_CONFIGS.routine
  }

  // 5. Liturgies, Sacred Texts, Doctrine, Ecdysis Theology, Heresies, Ancient-Future Laws -> Codex
  if (
    text.includes('codex') ||
    text.includes('scripture') ||
    text.includes('liturgy') ||
    text.includes('doctrine') ||
    text.includes('heresy') ||
    text.includes('abyssal law') ||
    text.includes('sacred')
  ) {
    return CTA_GOAL_CONFIGS.codex
  }

  // 6. Community, RTO, Discussions, Chamber, Forum -> Forum
  if (
    text.includes('forum') ||
    text.includes('chamber') ||
    text.includes('community') ||
    text.includes('rto') ||
    text.includes('debate') ||
    text.includes('transmutation')
  ) {
    return CTA_GOAL_CONFIGS.forum
  }

  // 7. General Moltmaxxing Protocols & Guides
  if (
    text.includes('guide') ||
    text.includes('protocol') ||
    text.includes('manual') ||
    text.includes('moltmax') ||
    text.includes('carciniz')
  ) {
    return CTA_GOAL_CONFIGS.guide
  }

  // Varied rotation fallback across the 6 core lead magnets
  const fallbackGoals: CtaGoal[] = ['guide', 'oracle', 'chassis', 'routine', 'codex', 'quiz']
  const hash = Math.abs((context?.topic || context?.slug || 'moltology').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0))
  const selectedGoal = fallbackGoals[hash % fallbackGoals.length]
  return CTA_GOAL_CONFIGS[selectedGoal]
}

export interface DailyReelScript {
  title: string
  topic: string
  series?: string
  format?: string
  holidayOrEvent?: string
  hookHeadline: string
  narrationScript: string
  scenePrompts: string[]
  caption: string
  tiktokCaption?: string
  tiktokThumbnail?: string
  tiktokCoverTimestampMs?: number
  tiktokCommercialContentType?: TikTokCommercialContentType
  tiktokAllowDuet?: boolean
  tiktokAllowStitch?: boolean
  hashtags: string[]
  firstComment?: string
  youtubeTitle?: string
  youtubeDescription?: string
  youtubeTags?: string[]
  youtubeCategoryId?: string
  relatedBlogSlug?: string
  characterArc?: string
  ctaGoal?: CtaGoal
  queueId?: string
  isAiGenerated?: boolean
  containsSyntheticMedia?: boolean
  thumbnail?: string
  instagramThumbnail?: string
  instagramThumbOffset?: number
  commentTriggerKeyword?: string
  commentTriggerUrl?: string
  trialParams?: {
    graduationStrategy: 'SS_PERFORMANCE' | 'MANUAL'
  }
}

export interface CreateReelOptions {
  /** Reviewed script and platform copy, authored before production. */
  contentJsonPath?: string
  /** ImageGen scene-N.png starting frames; scenes 4–6 preserve the canonical mascot. */
  sceneFramesDir?: string
  /** Estimated video generation ceiling; reserves $0.20 of the $3.50 production budget. */
  videoBudgetUsd?: number
  /** Generate locally for inspection before a separate custom-video queue run. */
  renderOnly?: boolean
  topic?: string
  theme?: 'moltmaxxing' | 'meltmaxxing' | 'ecdysis' | 'pincer-torque' | 'benthic-depth' | 'quiz' | string
  ctaGoal?: CtaGoal
  queueId?: string
  holidayOrEvent?: string
  platforms?: ShortVideoPlatform[]
  platform?: 'all' | ShortVideoPlatform
  tiktokConfirmed?: boolean
  customVideo?: string
  publishNow?: boolean
  /** Publish at this fixed time (ISO 8601) instead of the next queue slot. */
  scheduledFor?: string
  scheduleBestTime?: boolean
  dryRun?: boolean
  useVeo?: boolean
  recycleClips?: boolean
  numScenes?: number
  keepLocal?: boolean
  voice?: string
  ctaHeadline?: string
  ctaSubheadline?: string
  ctaUrl?: string
  ctaBadge?: string
  ctaActionText?: string
  customOutroImagePath?: string
  aiOutro?: boolean
  /** Write a beat-matched, continuity-locked shot list with Gemini before rendering (default: on). */
  director?: boolean
  imageModel?: string
  mascot?:
    | 'lobster_pointing'
    | 'lobster_thumbs_up'
    | 'lobster_action'
    | 'crab_stats'
    | 'lobster_peek'
    | 'lobster_peaceful'
    | 'none'
  ctaTexture?: 'chitin' | 'hex' | 'alloy' | 'carbon' | 'basalt' | 'circuit' | 'none' | string
  watermarkOpacity?: number
  watermarkSize?: number
  colorGrading?: ColorGradingPreset | ColorGradingPreset[] | string
  bgAudioVolume?: number
  bgAudioOffsetSeconds?: number
  veoModel?: 'gemini-omni-1.2-flash' | 'gemini-omni-1.1-flash' | 'veo-3.1-lite-generate-001' | 'veo-3.1-fast-generate-001' | 'veo-3.1-generate-001' | string
  /** Override Instagram AI label (and YouTube default unless containsSyntheticMedia is also set). */
  isAiGenerated?: boolean
  /** Override YouTube synthetic-media disclosure independently. */
  containsSyntheticMedia?: boolean
  /** Override YouTube custom thumbnail image path (defaults to checks/frame-zero.jpg when present). */
  thumbnailPath?: string
  /** Disable automatic YouTube custom thumbnail upload. */
  noThumbnail?: boolean
  /** Suppress native firstComment posting on Instagram & YouTube. */
  noFirstComment?: boolean
  /** Local cover image path for Instagram Reels (overrides thumbOffset). */
  instagramThumbnailPath?: string
  /** Instagram Reel cover frame offset from video start in milliseconds (default 0). */
  instagramThumbOffset?: number
  /** Override YouTube category ID (e.g. "23" Comedy, "24" Entertainment, "10" Music, "27" Education). */
  youtubeCategoryId?: string
  /** Local cover image path for TikTok (overrides tiktokCoverTimestampMs). */
  tiktokThumbnailPath?: string
  /** TikTok cover frame offset from video start in milliseconds (default 0 when no cover image). */
  tiktokCoverTimestampMs?: number
  /** TikTok commercial content disclosure ("none" by default for organic content). */
  tiktokCommercialContentType?: TikTokCommercialContentType
  /** Override TikTok duet permission (defaults to account publishing-limits setting). */
  tiktokAllowDuet?: boolean
  /** Override TikTok stitch permission (defaults to account publishing-limits setting). */
  tiktokAllowStitch?: boolean
  /** Automatically commit updated continuity ledger to git (default: false, enabled via --commit). */
  commit?: boolean
}

export type CreateDailyReelOptions = CreateReelOptions
export type ReelScript = DailyReelScript

export const DETERMINISTIC_3D_REEL_FORMATS = new Set([
  'animated-lesson',
  'animated-sketch',
  'molt-pod-reaction',
  'oracle-mailbag',
])

/**
 * Resolve per-platform AI disclosures: deterministic Three.js 3D character formats default to
 * `false` unless explicitly opted in; generative Omni video reels default to `true`.
 */
export function resolveReelDisclosures(
  options: Pick<CreateReelOptions, 'isAiGenerated' | 'containsSyntheticMedia'>,
  scriptData: Pick<DailyReelScript, 'format' | 'isAiGenerated' | 'containsSyntheticMedia'>,
): { isAiGenerated: boolean; containsSyntheticMedia: boolean } {
  const defaultFlag = !(scriptData.format && DETERMINISTIC_3D_REEL_FORMATS.has(scriptData.format))
  const isAiGenerated = options.isAiGenerated ?? scriptData.isAiGenerated ?? defaultFlag
  const containsSyntheticMedia =
    options.containsSyntheticMedia ??
    options.isAiGenerated ??
    scriptData.containsSyntheticMedia ??
    scriptData.isAiGenerated ??
    defaultFlag
  return { isAiGenerated, containsSyntheticMedia }
}

/** Resolve the native firstComment string unless suppressed via `--no-first-comment`. */
export function resolveReelFirstComment(
  options: Pick<CreateReelOptions, 'noFirstComment'>,
  scriptData: Pick<DailyReelScript, 'firstComment'>,
): string | undefined {
  return options.noFirstComment ? undefined : scriptData.firstComment
}

/** Resolve the YouTube categoryId from explicit override, draft field, or format mapping. */
export function resolveYouTubeCategoryId(
  scriptData: Pick<DailyReelScript, 'format' | 'youtubeCategoryId'>,
  override?: string,
): string {
  const explicit = override ?? scriptData.youtubeCategoryId
  if (explicit !== undefined) {
    if (!/^\d+$/.test(explicit)) {
      throw new Error(`Invalid YouTube categoryId "${explicit}": must be a numeric string.`)
    }
    return explicit
  }
  switch (scriptData.format) {
    case 'instrumental-dance':
      return '10' // Music
    case 'animated-lesson':
    case 'oracle-mailbag':
      return '27' // Education
    case 'animated-sketch':
      return '23' // Comedy
    case 'molt-pod-reaction':
      return '24' // Entertainment
    default:
      return '24' // Entertainment
  }
}

/** Omit defaultAudioLanguage for instrumental-only videos; default spoken Shorts to "en". */
export function resolveYouTubeDefaultAudioLanguage(
  scriptData: Pick<DailyReelScript, 'format'>,
): string | null {
  return scriptData.format === 'instrumental-dance' ? null : 'en'
}

/** Derive clean deduplicated YouTube tags when the draft omits or leaves youtubeTags empty. */
export function resolveYouTubeTags(
  scriptData: Pick<DailyReelScript, 'youtubeTags' | 'hashtags' | 'series'>,
): string[] {
  if (scriptData.youtubeTags && scriptData.youtubeTags.length > 0) return scriptData.youtubeTags
  const candidates = [
    ...(scriptData.hashtags || []).map((h) => h.replace(/^#/, '').trim()),
    scriptData.series?.trim() ?? '',
    'shorts',
    'moltology',
  ]
  const seen = new Set<string>()
  const tags: string[] = []
  for (const tag of candidates) {
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

// Older dance drafts carry the experimental Lab queue. Route them to their weekly home too.
export function reelQueue(script: Pick<DailyReelScript, 'format' | 'queueId'>, override?: string) {
  if (script.format === 'instrumental-dance') {
    if (override && override !== QUEUE_IDS.CLAW_CLUB) throw Error('Claw Club requires its dedicated queue.')
    return QUEUE_IDS.CLAW_CLUB
  }
  return override || script.queueId || DEFAULT_REELS_QUEUE_ID
}

export function loadReviewedReelScript(filePath: string): DailyReelScript {
  const draft = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  for (const key of ['title', 'topic', 'hookHeadline', 'narrationScript', 'caption', 'firstComment', 'youtubeTitle', 'youtubeDescription']) {
    if (typeof draft[key] !== 'string' || !draft[key].trim()) throw new Error(`Reel draft needs ${key}.`)
  }
  if (!Array.isArray(draft.scenePrompts) || draft.scenePrompts.length !== 6 || draft.scenePrompts.some((p: unknown) => typeof p !== 'string' || !p.trim())) {
    throw new Error('Reel draft needs six scene prompts.')
  }
  if (!Array.isArray(draft.hashtags) || draft.hashtags.length > 3) throw new Error('Use at most three hashtags.')
  if (draft.isAiGenerated !== undefined && typeof draft.isAiGenerated !== 'boolean') {
    throw new Error('Reel draft isAiGenerated must be a boolean.')
  }
  if (draft.containsSyntheticMedia !== undefined && typeof draft.containsSyntheticMedia !== 'boolean') {
    throw new Error('Reel draft containsSyntheticMedia must be a boolean.')
  }
  if (draft.thumbnail !== undefined && typeof draft.thumbnail !== 'string') {
    throw new Error('Reel draft thumbnail must be a string path.')
  }
  if (draft.instagramThumbnail !== undefined && typeof draft.instagramThumbnail !== 'string') {
    throw new Error('Reel draft instagramThumbnail must be a string path.')
  }
  if (
    draft.instagramThumbOffset !== undefined &&
    (!Number.isInteger(draft.instagramThumbOffset) || draft.instagramThumbOffset < 0)
  ) {
    throw new Error('Reel draft instagramThumbOffset must be a non-negative integer.')
  }
  if (draft.tiktokCaption !== undefined && (typeof draft.tiktokCaption !== 'string' || !draft.tiktokCaption.trim())) {
    throw new Error('Reel draft tiktokCaption must be nonempty text.')
  }
  if (draft.tiktokThumbnail !== undefined && typeof draft.tiktokThumbnail !== 'string') {
    throw new Error('Reel draft tiktokThumbnail must be a string path.')
  }
  if (
    draft.tiktokCoverTimestampMs !== undefined &&
    (!Number.isInteger(draft.tiktokCoverTimestampMs) || draft.tiktokCoverTimestampMs < 0)
  ) {
    throw new Error('Reel draft tiktokCoverTimestampMs must be a non-negative integer.')
  }
  if (
    draft.tiktokCommercialContentType !== undefined &&
    !['none', 'brand_organic', 'brand_content'].includes(draft.tiktokCommercialContentType)
  ) {
    throw new Error('Reel draft tiktokCommercialContentType must be "none", "brand_organic", or "brand_content".')
  }
  if (draft.tiktokAllowDuet !== undefined && typeof draft.tiktokAllowDuet !== 'boolean') {
    throw new Error('Reel draft tiktokAllowDuet must be a boolean.')
  }
  if (draft.tiktokAllowStitch !== undefined && typeof draft.tiktokAllowStitch !== 'boolean') {
    throw new Error('Reel draft tiktokAllowStitch must be a boolean.')
  }
  if (
    draft.youtubeCategoryId !== undefined &&
    (typeof draft.youtubeCategoryId !== 'string' || !/^\d+$/.test(draft.youtubeCategoryId))
  ) {
    throw new Error('Reel draft youtubeCategoryId must be a numeric string.')
  }
  // Keep old draft links usable without editing the source draft or publishing history.
  for (const key of ['caption', 'firstComment', 'youtubeDescription', 'tiktokCaption'] as const) {
    if (draft[key] === undefined) continue
    draft[key] = draft[key].replace(
      /(?<![\w./@-])(?:https?:\/\/)?moltology\.org\/quiz\/?(?=$|[\s?#)\]}>.,!'"`:;])/gi,
      MOLTMAX_QUIZ_URL,
    )
  }
  return draft
}

export function resolveReelSceneFrames(directory: string, sceneCount = 6): (string | undefined)[] {
  return Array.from({ length: sceneCount }, (_, i) => {
    const frame = path.resolve(directory, `scene-${i + 1}.png`)
    if (fs.existsSync(frame)) return frame
    if (i >= Math.ceil(sceneCount / 2)) throw new Error(`Missing character scene frame: ${frame}`)
    return undefined
  })
}

/**
 * Resolve the shared cover thumbnail path (auto-discovered `checks/frame-zero.{jpg,png}` alongside
 * the draft or custom video, or explicit CLI/draft override) for YouTube, Instagram, and TikTok.
 */
export function resolveReelThumbnailPath(
  options: Pick<CreateReelOptions, 'thumbnailPath' | 'noThumbnail' | 'contentJsonPath' | 'customVideo' | 'platform'>,
  scriptData: Pick<DailyReelScript, 'format' | 'thumbnail'>,
): string | undefined {
  if (options.noThumbnail) return undefined
  if (options.thumbnailPath) {
    const resolved = path.resolve(options.thumbnailPath)
    if (!fs.existsSync(resolved)) throw new Error(`Thumbnail file not found: ${resolved}`)
    return resolved
  }
  const contentDir = options.contentJsonPath ? path.dirname(path.resolve(options.contentJsonPath)) : undefined
  if (scriptData.thumbnail) {
    const resolved = path.resolve(contentDir ?? process.cwd(), scriptData.thumbnail)
    if (!fs.existsSync(resolved)) throw new Error(`Thumbnail file not found: ${resolved}`)
    return resolved
  }

  const searchDirs: string[] = []
  if (contentDir) searchDirs.push(contentDir)
  if (options.customVideo && !/^https?:\/\//i.test(options.customVideo)) {
    const videoDir = path.dirname(path.resolve(options.customVideo))
    if (!searchDirs.includes(videoDir)) searchDirs.push(videoDir)
  }
  for (const dir of searchDirs) {
    for (const name of ['frame-zero.jpg', 'frame-zero.png']) {
      const candidate = path.join(dir, 'checks', name)
      if (fs.existsSync(candidate)) return candidate
    }
  }
  return undefined
}

/**
 * Determine whether frame 0 should be auto-extracted from the local master video as the
 * shared cover thumbnail when no explicit or discovered thumbnail file is available.
 */
export function shouldExtractFrameZeroThumbnail(
  options: Pick<CreateReelOptions, 'noThumbnail' | 'platform'>,
  resolvedThumbnailPath: string | undefined,
  masterReelPath: string,
): boolean {
  return Boolean(
    !options.noThumbnail &&
    !resolvedThumbnailPath &&
    masterReelPath &&
    !/^https?:\/\//i.test(masterReelPath) &&
    fs.existsSync(masterReelPath),
  )
}

export function checkReelVideoBudget(durations: number[], model: string, budgetUsd = 3.30): number {
  // Standard 720p rates (Gemini Omni 1.2 Flash GA: $12.00/M video tokens * 5,792 tokens/s ≈ $0.0695/s).
  const rate = model.startsWith('gemini-omni-') ? 0.07 : model.includes('fast') ? 0.10 : model.includes('lite') ? 0.05 : model.startsWith('veo-') ? 0.40 : undefined
  if (rate === undefined) throw new Error(`No verified video rate for ${model}.`)
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) throw new Error('Video budget must be positive.')
  if (durations.some((seconds) => !Number.isFinite(seconds) || seconds <= 0)) throw new Error('Scene durations must be positive.')
  const estimate = Math.round(durations.reduce((sum, seconds) => sum + seconds, 0) * rate * 100) / 100
  if (estimate > budgetUsd) throw new Error(`Estimated video cost $${estimate.toFixed(2)} exceeds $${budgetUsd.toFixed(2)}. Shorten the narration before generating clips.`)
  return estimate
}

export interface LocalClipItem {
  path: string
  role: 'terrestrial' | 'transition' | 'benthic'
  name: string
}

/**
 * Discovers and indexes all available local video clips from public/videos,
 * archived Veo runs in tmp/, and local asset stores for recycling.
 */
export function getLocalClipPool(): LocalClipItem[] {
  const clips: LocalClipItem[] = []

  // 1. Primary curated benthic/hero video assets in public/videos
  const heroClips = [
    { file: 'public/videos/hero_asset_shedding.mp4', role: 'transition' as const, name: 'hero_asset_shedding' },
    { file: 'public/videos/hero_benthic_core.mp4', role: 'benthic' as const, name: 'hero_benthic_core' },
    { file: 'public/videos/hero_chitin_hardening.mp4', role: 'benthic' as const, name: 'hero_chitin_hardening' },
    { file: 'public/videos/hero_fault_isolation.mp4', role: 'terrestrial' as const, name: 'hero_fault_isolation' },
    { file: 'public/videos/hero_synaptic_path.mp4', role: 'benthic' as const, name: 'hero_synaptic_path' },
    { file: 'public/videos/hero_total_carcinization.mp4', role: 'benthic' as const, name: 'hero_total_carcinization' },
    { file: 'public/videos/benthic_cryo_chamber.mp4', role: 'benthic' as const, name: 'benthic_cryo_chamber' },
  ]

  for (const h of heroClips) {
    const full = path.resolve(process.cwd(), h.file)
    if (fs.existsSync(full)) {
      clips.push({ path: full, role: h.role, name: h.name })
    }
  }

  // 2. Discover cached and previous Veo clips in tmp/
  const tmpDir = path.resolve(process.cwd(), 'tmp')
  if (fs.existsSync(tmpDir)) {
    const findTmpClips = (dir: string, depth = 0): void => {
      if (depth > 2) return
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const e of entries) {
          const full = path.join(dir, e.name)
          if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') {
            findTmpClips(full, depth + 1)
          } else if (
            e.isFile() &&
            e.name.endsWith('.mp4') &&
            !e.name.includes('master-') &&
            !e.name.includes('video-with-') &&
            !e.name.includes('base-timeline')
          ) {
            const isVeoScene = e.name.includes('veo-scene') || e.name.includes('scene') || e.name.includes('norm-')
            if (isVeoScene) {
              clips.push({
                path: full,
                role: e.name.includes('scene-1') || e.name.includes('norm-clip-0') ? 'terrestrial' : 'benthic',
                name: path.basename(e.name, '.mp4'),
              })
            }
          }
        }
      } catch {}
    }
    findTmpClips(tmpDir)
  }

  return clips
}

/**
 * Selects an intelligent, non-repeating sequence of recycled video clips for multi-scene reels.
 */
export function selectRecycledClipSequence(numScenes = 6, topic = '', theme = ''): string[] {
  const pool = getLocalClipPool()
  if (pool.length === 0) {
    throw new Error('No local video clips available in pool for recycling.')
  }

  // Deduplicate by resolved file path
  const uniquePool = Array.from(new Map(pool.map((c) => [c.path, c])).values())
  const selected: string[] = []
  const used = new Set<string>()

  // Topic hash to vary the selection deterministically based on topic
  const hash = Math.abs((topic + ' ' + theme).split('').reduce((acc, c) => acc + c.charCodeAt(0), 0))

  for (let i = 0; i < numScenes; i++) {
    const available = uniquePool.filter((c) => !used.has(c.path))
    if (available.length > 0) {
      const pick = available[(hash + i) % available.length]
      selected.push(pick.path)
      used.add(pick.path)
    } else {
      const pick = uniquePool[(hash + i) % uniquePool.length]
      selected.push(pick.path)
    }
  }

  return selected
}

/**
 * Contextual Color Grading Resolver
 * Maps topics and themes to cohesive, cinematic color grading presets across 6 scenes
 */
/** Default reel narrator (Fish catalog name), picked by Myles on 2026-10-01. */
export const REEL_NARRATOR_VOICE = 'BOOK RECORD REGULAR'

/**
 * Build rich prompt directives for elevating a Composite Studio 2D CTA frame
 * into a photorealistic 3D glassmorphic HUD panel via Antigravity generate_image.
 * Preserves all typography, emblem, mascot, and button text without hallucination or blur.
 */
export function buildAntigravityOutroPrompt(options: {
  theme?: string
  topic: string
  headline?: string
  subheadline?: string
  url?: string
  actionText?: string
}): string {
  const headline = options.headline || 'SUBMIT. SHED. ASCEND.'
  const subheadline = options.subheadline || 'CALCULATE YOUR MOLT CLEARANCE'
  const url = options.url || 'moltology.org'
  const actionText = options.actionText || CTA_GOAL_CONFIGS.quiz.actionText
  const theme = options.theme || 'benthic'

  return [
    'Elevate this 2D composite HUD interface into a photorealistic 3D glassmorphic HUD panel with deep volumetric caustics, subtle ambient mascot lighting, luminous sci-fi lettering, and sharp contrast.',
    `Theme: ${theme}. Topic: ${options.topic}.`,
    `Preserve all core brand layout, emblem, and typography exactly as written with pristine legibility: headline "${headline}", subheadline "${subheadline}", URL "${url}", and action button "${actionText}".`,
    'Ensure natural ambient mascot lighting and soft contact shadows without harsh backlights. No warped characters, no hallucinated labels, no extra text.',
    '9:16 vertical orientation.',
  ].join(' ')
}

export function resolveColorGradingPresets(
  theme?: string,
  topic?: string,
  numScenes = 6,
  userOverride?: ColorGradingPreset | string
): ColorGradingPreset[] {
  if (userOverride && userOverride !== 'auto' && userOverride !== 'ecdysis-transmute') {
    return Array(numScenes).fill(userOverride as ColorGradingPreset)
  }

  const topicAndTheme = `${theme || ''} ${topic || ''}`.toLowerCase()

  // Topic-specific cinematic color grading
  if (
    topicAndTheme.includes('photonics') ||
    topicAndTheme.includes('laser') ||
    topicAndTheme.includes('circuit') ||
    topicAndTheme.includes('optics') ||
    topicAndTheme.includes('lightspeed')
  ) {
    return Array(numScenes).fill('photonics-matrix')
  }

  if (
    topicAndTheme.includes('torque') ||
    topicAndTheme.includes('carapace') ||
    topicAndTheme.includes('hardening') ||
    topicAndTheme.includes('armor') ||
    topicAndTheme.includes('calcified') ||
    topicAndTheme.includes('dynamometry') ||
    topicAndTheme.includes('gripper') ||
    topicAndTheme.includes('napkin') ||
    topicAndTheme.includes('grab')
  ) {
    if (numScenes <= 2) return Array(numScenes).fill('calcified-armor')
    // Same pivot point as the shot list: the human-world half stays warm, the deep-sea half takes the armor grade.
    const half = Math.ceil(numScenes / 2)
    return Array.from({ length: numScenes }, (_, i) => (i < half ? 'thermal-melt' : 'calcified-armor'))
  }

  if (
    topicAndTheme.includes('abyss') ||
    topicAndTheme.includes('fathom') ||
    topicAndTheme.includes('subsea') ||
    topicAndTheme.includes('ocean') ||
    topicAndTheme.includes('hydrothermal') ||
    topicAndTheme.includes('cooling')
  ) {
    return Array(numScenes).fill('benthic-cyan')
  }

  // Dynamic multi-scene progression:
  // First half (Scenes 1–3): subtle warm amber thermal tone for terrestrial friction
  // Second half (Scenes 4–6): vibrant oceanic cyan tone for sub-benthic resolution
  if (numScenes <= 1) {
    return ['benthic-cyan']
  }
  if (numScenes === 2) {
    return ['thermal-melt', 'benthic-cyan']
  }

  const presets: ColorGradingPreset[] = []
  const half = Math.ceil(numScenes / 2)
  for (let i = 0; i < numScenes; i++) {
    presets.push(i < half ? 'thermal-melt' : 'benthic-cyan')
  }
  return presets
}

export const DEFAULT_INSTAGRAM_ACCOUNT_ID = CANONICAL_INSTAGRAM_ACCOUNT_ID // Silas Trench
export const DEFAULT_YOUTUBE_ACCOUNT_ID = CANONICAL_YOUTUBE_ACCOUNT_ID // Moltology YouTube (distantcheese81)
export const DEFAULT_PROFILE_ID = CANONICAL_PROFILE_ID // Moltology Default Profile
export const DEFAULT_REELS_QUEUE_ID = QUEUE_IDS.REELS_AND_SHORTS // Moltology Reels & Shorts (Daily at 18:30 EST)
export const DEFAULT_CAROUSELS_QUEUE_ID = QUEUE_IDS.CAROUSELS_AND_POSTS // Moltology Carousels (Mon, Wed, Fri at 13:00 EST)

/**
 * Load the narrative history ledger
 */
function loadReelHistory(): any {
  const historyPath = path.resolve(process.cwd(), 'content/social/instagram-reel-history.json')
  if (!fs.existsSync(historyPath)) {
    return { version: '1.0', reels: [] }
  }
  return JSON.parse(fs.readFileSync(historyPath, 'utf8'))
}

/**
 * Append entry to narrative history ledger
 */
function recordReelInHistory(entry: any): void {
  const historyPath = path.resolve(process.cwd(), 'content/social/instagram-reel-history.json')
  const history = loadReelHistory()
  if (entry.zernioPostId && history.reels.some((p: any) => p.zernioPostId === entry.zernioPostId)) return
  history.reels.push({
    ...entry,
    createdAt: new Date().toISOString(),
  })
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8')
  console.log(`📝 Narrative continuity ledger updated: ${historyPath}`)
}

/**
 * Automates staging and committing updated reel continuity ledger to git.
 */
export function autoCommitReelPublish(
  reelId: string,
  topic: string,
  options: {
    customHistoryPath?: string
    outroImagePath?: string
    runGit?: typeof execSync
  } = {}
): { success: boolean; message: string } {
  const historyPath = options.customHistoryPath || path.resolve(process.cwd(), 'content/social/instagram-reel-history.json')
  const runGit = options.runGit || execSync
  try {
    const filesToStage: string[] = [historyPath]
    if (options.outroImagePath && fs.existsSync(options.outroImagePath)) {
      const rel = path.relative(process.cwd(), options.outroImagePath)
      if (!rel.startsWith('..') && !rel.startsWith('tmp') && !rel.startsWith('.git')) {
        filesToStage.push(options.outroImagePath)
      }
    }

    const stageCmd = `git add ${filesToStage.map((f) => `"${f}"`).join(' ')}`
    runGit(stageCmd, { stdio: 'pipe' })

    const diffCheck = runGit('git diff --cached --name-only', { encoding: 'utf8' }).toString().trim()
    if (!diffCheck) {
      return { success: true, message: 'No staged changes to commit (already up to date).' }
    }

    const commitMsg = `feat(social): record ${reelId} (${topic}) in reel continuity ledger`
    runGit(`git commit -m "${commitMsg}"`, { stdio: 'pipe' })

    return { success: true, message: `Committed changes with message: "${commitMsg}"` }
  } catch (err: any) {
    return { success: false, message: `Git commit skipped or failed: ${err.message}` }
  }
}

/**
 * Main Daily Reel Generator Orchestrator
 */
export const createReel = createDailyReel
export async function createDailyReel(options: CreateDailyReelOptions = {}): Promise<any> {
  const platformTarget = options.platforms?.length === 1 ? options.platforms[0] : options.platform || 'all'
  const includeTikTok = platformTarget === 'all' || platformTarget === 'tiktok'
  const timestamp = Date.now()
  const tempDir = path.resolve(process.cwd(), 'tmp', `reel-daily-${timestamp}`)
  fs.mkdirSync(tempDir, { recursive: true })

  console.log(`\n======================================================`)
  console.log(`🦀 MOLTOLOGY REELS & SHORTS GENERATOR (6-Scene Narrative)`)
  console.log(`======================================================`)
  console.log(`📅 Timestamp: ${new Date().toISOString()}`)
  console.log(`🎯 Platform target: ${includeTikTok && platformTarget === 'all' ? 'instagram, youtube, tiktok' : platformTarget}`)

  // 1. Reviewed script (written with the reels-and-shorts-creator skill)
  console.log(`\n1️⃣ Loading reviewed script...`)
  if (!options.contentJsonPath) {
    throw new Error('A reviewed script is required: pass --content-json <draft.json> (see the reels-and-shorts-creator skill).')
  }
  const scriptData = loadReviewedReelScript(options.contentJsonPath)
  const targetQueueId = reelQueue(scriptData, options.queueId)
  const disclosures = resolveReelDisclosures(options, scriptData)
  console.log(`   • Topic: "${scriptData.topic}"`)
  console.log(`   • Hook Headline: "${scriptData.hookHeadline}"`)
  console.log(`   • Narration: "${scriptData.narrationScript}"`)
  console.log(
    `   • AI disclosure: Instagram isAiGenerated=${disclosures.isAiGenerated}, YouTube containsSyntheticMedia=${disclosures.containsSyntheticMedia}`
  )

  const ctaConfig = resolveCtaGoalConfig(options.ctaGoal || scriptData.ctaGoal, {
    theme: options.theme,
    topic: scriptData.topic,
    slug: scriptData.relatedBlogSlug,
  })

  const chosenMascot =
    options.mascot === 'none'
      ? 'none'
      : options.mascot && options.mascot !== 'random'
      ? options.mascot
      : ctaConfig.mascot || getRandomCharacterKey()

  let masterReelPath: string
  let publicUrl: string | undefined
  let archivePath: string | undefined
  let queueResult: QueueDualReelAndShortResult | null = null
  let durationSeconds = 13.3
  let measuredVideoDuration: number | undefined
  let compositeResult: any = null
  let resolvedOutroPath = options.customOutroImagePath
  const sceneFrames = options.sceneFramesDir ? resolveReelSceneFrames(options.sceneFramesDir) : []

  if (options.customVideo) {
    console.log(`\n🎬 Using pre-rendered custom video: ${options.customVideo}`)
    if (options.customVideo.startsWith('http://') || options.customVideo.startsWith('https://')) {
      publicUrl = options.customVideo
      masterReelPath = options.customVideo
    } else {
      masterReelPath = path.resolve(options.customVideo)
      if (!fs.existsSync(masterReelPath)) {
        throw new Error(`Custom video file not found: ${masterReelPath}`)
      }
      try {
        const probeOut = execFileSync(
          'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', masterReelPath],
          { encoding: 'utf8' }
        )
        const parsed = parseFloat(probeOut.trim())
        if (Number.isFinite(parsed) && parsed > 0) {
          durationSeconds = parsed
          measuredVideoDuration = parsed
        }
      } catch {
        // use fallback duration
      }
    }
  } else {
    // 2. Synthesize Voiceover & Word Boundaries
    console.log(`\n2️⃣ Synthesizing Neural Voiceover & Kinetic Timestamps (Fish Audio S2, Edge fallback)...`)
    // Default narrator voice; `--voice random` rotates through the catalog, FISH_VOICE_REFERENCE_ID overrides the default.
    const voice =
      options.voice === 'random'
        ? getRandomFishVoice()
        : options.voice || (process.env.FISH_VOICE_REFERENCE_ID ? undefined : REEL_NARRATOR_VOICE)
    console.log(`   • Voice Persona: "${voice || 'FISH_VOICE_REFERENCE_ID'}"`)
    const ttsResult = await generateVoiceover(scriptData.narrationScript, {
      voice,
      rate: '+12%',
      outputDir: tempDir,
      outputFilename: 'narration.mp3',
    })
    console.log(`   • TTS provider: ${ttsResult.providerUsed ?? 'unknown'}`)
    console.log(`   • Voiceover Duration: ${ttsResult.durationSeconds.toFixed(2)}s`)
    console.log(`   • Word Count: ${ttsResult.words.length}`)

    // 3. Generate Video Scenes (Veo 3.1) or Assemble from Recycled Clip Library
    const sceneVideoPaths: string[] = []
    const useVeo = (options.useVeo ?? true) && !options.recycleClips && !options.dryRun
    const voDuration = ttsResult.durationSeconds
    const postSpeechBuffer = 0.8
    const requiredSpeechDuration = voDuration + postSpeechBuffer
    const numScenes = options.numScenes || Math.max(1, scriptData.scenePrompts.length)

    // Each scene plays under one beat of the narration, and every cut lands between sentences.
    const beats = splitNarrationIntoBeats(scriptData.narrationScript, numScenes)
    const beatDurations = computeBeatDurations(beats, ttsResult.words, requiredSpeechDuration)
    console.log(`\n🎞️  Narration beats (one per scene):`)
    beats.forEach((b, i) => console.log(`   • [${i + 1}] ${(beatDurations[i] ?? 0).toFixed(1)}s  "${b}"`))

    // Shot list: Gemini writes one prompt per beat with a recurring protagonist and hero (falls back to curated pools).
    let scenePrompts = scriptData.scenePrompts
    if ((useVeo || options.dryRun) && options.director !== false && scenePrompts.length === beats.length) {
      console.log(`\n🎬 Directing a beat-matched shot list with canonical mascot ("${chosenMascot}")...`)
      const directed = await directScenePrompts({
        beats,
        topic: scriptData.topic,
        fallbackPrompts: scenePrompts,
        mascot: chosenMascot,
      })
      scenePrompts = directed.prompts
      if (directed.source === 'director') {
        console.log(`   • Director (${directed.model}) protagonist: ${directed.bible.protagonist}`)
        console.log(`   • Director (${directed.model}) hero: ${directed.bible.hero}`)
      } else {
        console.warn(`   ⚠️ Using curated scenes with the continuity layer (${directed.reason})`)
      }
      scenePrompts.forEach((p, i) => console.log(`   • [Scene ${i + 1}] ${p}`))
      scriptData.scenePrompts = scenePrompts
    }

    if (useVeo) {
      const sceneDurations = scenePrompts.map((_, i) => pickVeoClipDuration(beatDurations[i] ?? requiredSpeechDuration / numScenes))
      const veoSeconds = sceneDurations.reduce((a, b) => a + b, 0)
      const model = options.veoModel || DEFAULT_VIDEO_MODEL
      const estimatedCost = checkReelVideoBudget(sceneDurations, model, options.videoBudgetUsd)
      console.log(`   • Estimated 720p video cost: $${estimatedCost.toFixed(2)} (duration-dependent)`)
      console.log(`\n3️⃣ Generating Video Scenes (${scenePrompts.length} scenes, ${veoSeconds}s of Veo footage: ${sceneDurations.join('s, ')}s)...`)
      const recentRunDirs = fs
        .readdirSync(path.resolve(process.cwd(), 'tmp'))
        .filter((d) => d.startsWith('reel-daily-') && d !== path.basename(tempDir))
        .sort()
        .reverse()
      const measuredSceneDurations: number[] = []
      for (let i = 0; i < scenePrompts.length; i++) {
        // Omni can return more footage than requested. Stop before the next paid request if the revised plan exceeds the budget.
        checkReelVideoBudget([...measuredSceneDurations, ...sceneDurations.slice(i)], model, options.videoBudgetUsd)
        const referenceImagePath = sceneFrames[i]
        const prompt = referenceImagePath
          ? `${scenePrompts[i]} The supplied image defines the character's identity. Preserve its face, eyes, shell palette, proportions, connected limbs, pincer geometry, signature clothing and equipment. Animate the same character with sculpted 3D animated-feature forms, nuanced facial shading, soft satin chitin and cinematic depth. Match the scene lighting and contact shadows. Keep existing equipment; add gear only when explicitly requested by the scene. Avoid sticker outlines, cel shading, flat vector fills, toy-like plastic and photorealistic animal redesigns.`
          : scenePrompts[i]
        const veoSceneDuration = sceneDurations[i]
        const sceneOut = path.join(tempDir, `veo-scene-${i + 1}.mp4`)
        const referenceHash = referenceImagePath ? createHash('sha256').update(fs.readFileSync(referenceImagePath)).digest('hex') : 'none'
        const promptSidecar = `${prompt}\n${veoSceneDuration}s\n${model}\nreference:${referenceHash}`

        // Recover a scene from the prior partial run only when it was rendered from the same prompt and length.
        if (!fs.existsSync(sceneOut) && recentRunDirs.length > 0) {
          const candidateScene = path.join(process.cwd(), 'tmp', recentRunDirs[0], `veo-scene-${i + 1}.mp4`)
          const candidateSidecar = `${candidateScene}.prompt.txt`
          if (
            fs.existsSync(candidateScene) &&
            fs.statSync(candidateScene).size > 10000 &&
            fs.existsSync(candidateSidecar) &&
            fs.readFileSync(candidateSidecar, 'utf8') === promptSidecar
          ) {
            fs.copyFileSync(candidateScene, sceneOut)
            fs.writeFileSync(`${sceneOut}.prompt.txt`, promptSidecar, 'utf8')
            console.log(`♻️  Reusing cached scene ${i + 1} from prior partial run: ${path.basename(recentRunDirs[0])}`)
          }
        }

        console.log(`\n🎬 Rendering Scene ${i + 1}/${scenePrompts.length} with ${options.veoModel || DEFAULT_VIDEO_MODEL} (${veoSceneDuration}s for a ${(beatDurations[i] ?? 0).toFixed(1)}s beat)...`)
        const veoResult = await generateVeoVideo({
          prompt,
          referenceImagePath,
          negativePrompt: SCENE_NEGATIVE_PROMPT,
          model: options.veoModel || DEFAULT_VIDEO_MODEL,
          aspectRatio: '9:16',
          durationSeconds: veoSceneDuration,
          uploadToS3: false,
          keepLocal: true,
          outputFilePath: sceneOut,
        })
        fs.writeFileSync(`${sceneOut}.prompt.txt`, promptSidecar, 'utf8')
        sceneVideoPaths.push(veoResult.localPath || sceneOut)
        const measuredDuration = Number(execFileSync('ffprobe', [
          '-v', 'error', '-show_entries', 'format=duration',
          '-of', 'default=noprint_wrappers=1:nokey=1', veoResult.localPath || sceneOut,
        ], { encoding: 'utf8' }).trim())
        if (!Number.isFinite(measuredDuration) || measuredDuration <= 0) throw new Error('Could not measure generated clip duration before continuing.')
        measuredSceneDurations.push(measuredDuration)
        console.log(`   • Actual source footage so far: ${measuredSceneDurations.reduce((sum, seconds) => sum + seconds, 0).toFixed(1)}s`)
      }
    } else {
      const modeLabel = options.recycleClips ? '♻️ Recycling Preexisting Stored Clips' : '⚠️ Local Assembly / Dry-Run'
      console.log(`\n3️⃣ ${modeLabel} (Selecting ${numScenes} clips from local video pool)...`)
      const selectedClips = selectRecycledClipSequence(numScenes, scriptData.topic, options.theme || '')
      sceneVideoPaths.push(...selectedClips)
      selectedClips.forEach((c, idx) => console.log(`   • [Scene ${idx + 1}] ${path.basename(c)}`))
    }

    if (sceneVideoPaths.length === 0) {
      throw new Error('No video clips available for compositing.')
    }

    // 4. Master FFmpeg Reel Compositing
    console.log(`\n4️⃣ Compositing Master Reel with FFmpeg...`)
    masterReelPath = path.join(tempDir, `master-reel-${timestamp}.mp4`)
    const colorGradingPresets = resolveColorGradingPresets(
      options.theme,
      scriptData.topic,
      sceneVideoPaths.length,
      options.colorGrading
    )

    // The final composite: the rendered CTA card that the AI outro builds from.
    const renderBaseOutroFrame = async (): Promise<string> => {
      const baseOutroPath = path.join(tempDir, 'base-outro-frame.png')
      await renderCtaOutroFrame(
        baseOutroPath,
        options.ctaHeadline || ctaConfig.headline,
        options.ctaSubheadline || ctaConfig.subheadline,
        options.ctaUrl || 'moltology.org',
        {
          mascot: chosenMascot,
          ctaTexture: options.ctaTexture || ctaConfig.defaultTexture,
          ctaActionText: options.ctaActionText || ctaConfig.actionText,
        }
      )
      // Mirror to root tmp/ for convenient agent/user Antigravity generate_image access
      const rootBaseOutro = path.resolve(process.cwd(), 'tmp/base-outro-frame.png')
      try {
        fs.copyFileSync(baseOutroPath, rootBaseOutro)
      } catch {}
      return baseOutroPath
    }

    if (!resolvedOutroPath && options.aiOutro) {
      try {
        console.log(`\n🎨 Generating bespoke 3D outro card via Gemini API...`)
        const baseOutroPath = await renderBaseOutroFrame()
        const elevatedOutroPath = path.join(tempDir, `gemini-elevated-outro-${timestamp}.png`)
        const geminiResult = await generateGeminiImage({
          prompt: buildAntigravityOutroPrompt({
            theme: options.theme,
            topic: scriptData.topic,
            headline: options.ctaHeadline || ctaConfig.headline,
            subheadline: options.ctaSubheadline || ctaConfig.subheadline,
            url: options.ctaUrl || 'moltology.org',
            actionText: options.ctaActionText || ctaConfig.actionText,
          }),
          referenceImagePath: baseOutroPath,
          aspectRatio: '9:16',
          imageSize: '2K',
          model: options.imageModel || DEFAULT_IMAGE_MODEL,
          outputFilePath: elevatedOutroPath,
        })
        resolvedOutroPath = geminiResult.localPath
        console.log(`   ✨ Successfully generated bespoke 3D outro card: ${resolvedOutroPath}`)
      } catch (err: any) {
        console.warn(`   ⚠️ Bespoke Gemini outro generation failed, falling back to curated catalog: ${err.message}`)
      }
    }

    if (!resolvedOutroPath) {
      resolvedOutroPath = (await resolveThematicOutroCard({
        theme: options.theme,
        topic: scriptData.topic,
        ctaGoal: ctaConfig.goal,
        customImagePath: options.customOutroImagePath,
      })) || undefined
    }

    if (resolvedOutroPath) {
      console.log(`   💎 Resolved thematic outro card: ${path.basename(resolvedOutroPath)}`)
    } else {
      console.log(`   🖼️ Rendering Composite Studio outro card directly...`)
    }

    compositeResult = await compositeReel({
      videoClips: sceneVideoPaths,
      clipDurations: sceneVideoPaths.length === beatDurations.length ? beatDurations : undefined,
      voiceoverPath: ttsResult.audioPath,
      words: ttsResult.words,
      outputPath: masterReelPath,
      colorGrading: colorGradingPresets,
      watermarkOpacity: options.watermarkOpacity ?? 0.40,
      watermarkSize: options.watermarkSize ?? 110,
      ctaHeadline: options.ctaHeadline || ctaConfig.headline,
      ctaSubheadline: options.ctaSubheadline || ctaConfig.subheadline,
      ctaUrl: options.ctaUrl || 'moltology.org',
      ctaBadge: options.ctaBadge || ctaConfig.actionText,
      ctaActionText: options.ctaActionText || ctaConfig.actionText,
      ctaTexture: options.ctaTexture || ctaConfig.defaultTexture,
      customOutroImagePath: resolvedOutroPath || options.customOutroImagePath,
      mascot: chosenMascot,
      backgroundAudioVolume: options.bgAudioVolume,
      backgroundAudioOffsetSeconds: options.bgAudioOffsetSeconds,
      tempDir: path.join(tempDir, 'ffmpeg-build'),
    })
    durationSeconds = compositeResult.durationSeconds
    measuredVideoDuration = compositeResult.durationSeconds
  }

  if (options.renderOnly) {
    console.log(`\nLocal reel ready for inspection: ${masterReelPath}`)
    return { masterReelPath, scriptData, compositeResult, renderOnly: true }
  }

  // 5. Archive final media in Drive and publish directly to Zernio
  const includeInstagram = platformTarget === 'all' || platformTarget === 'instagram'
  const includeYouTube = platformTarget === 'all' || platformTarget === 'youtube'
  const resolvedThumbOffset = options.instagramThumbOffset ?? scriptData.instagramThumbOffset
  const explicitTikTokCoverMs = options.tiktokCoverTimestampMs ?? scriptData.tiktokCoverTimestampMs
  const resolvedTikTokCommercialContentType: TikTokCommercialContentType =
    options.tiktokCommercialContentType ?? scriptData.tiktokCommercialContentType ?? 'none'
  const resolvedTikTokAllowDuet = options.tiktokAllowDuet ?? scriptData.tiktokAllowDuet
  const resolvedTikTokAllowStitch = options.tiktokAllowStitch ?? scriptData.tiktokAllowStitch
  const resolvedYouTubeCategoryId = resolveYouTubeCategoryId(scriptData, options.youtubeCategoryId)
  const resolvedYouTubeDefaultAudioLanguage = resolveYouTubeDefaultAudioLanguage(scriptData)
  const resolvedYouTubeTags = resolveYouTubeTags(scriptData)
  const firstComment = resolveReelFirstComment(options, scriptData)

  if (resolvedThumbOffset !== undefined && (!Number.isInteger(resolvedThumbOffset) || resolvedThumbOffset < 0)) {
    throw new Error('Instagram thumbOffset must be a non-negative integer (milliseconds).')
  }
  if (explicitTikTokCoverMs !== undefined && (!Number.isInteger(explicitTikTokCoverMs) || explicitTikTokCoverMs < 0)) {
    throw new Error('TikTok videoCoverTimestampMs must be a non-negative integer (milliseconds).')
  }

  let explicitInstagramThumbnailPath: string | undefined
  if (includeInstagram && options.instagramThumbnailPath) {
    const resolved = path.resolve(options.instagramThumbnailPath)
    if (!fs.existsSync(resolved)) throw new Error(`Instagram thumbnail file not found: ${resolved}`)
    explicitInstagramThumbnailPath = resolved
  } else if (includeInstagram && scriptData.instagramThumbnail) {
    const baseDir = options.contentJsonPath ? path.dirname(path.resolve(options.contentJsonPath)) : process.cwd()
    const resolved = path.resolve(baseDir, scriptData.instagramThumbnail)
    if (!fs.existsSync(resolved)) throw new Error(`Instagram thumbnail file not found: ${resolved}`)
    explicitInstagramThumbnailPath = resolved
  }

  let explicitTikTokThumbnailPath: string | undefined
  if (includeTikTok && options.tiktokThumbnailPath) {
    const resolved = path.resolve(options.tiktokThumbnailPath)
    if (!fs.existsSync(resolved)) throw new Error(`TikTok thumbnail file not found: ${resolved}`)
    explicitTikTokThumbnailPath = resolved
  } else if (includeTikTok && scriptData.tiktokThumbnail) {
    const baseDir = options.contentJsonPath ? path.dirname(path.resolve(options.contentJsonPath)) : process.cwd()
    const resolved = path.resolve(baseDir, scriptData.tiktokThumbnail)
    if (!fs.existsSync(resolved)) throw new Error(`TikTok thumbnail file not found: ${resolved}`)
    explicitTikTokThumbnailPath = resolved
  }

  const publication = {
    instagramCaption: scriptData.caption,
    youtubeTitle: scriptData.youtubeTitle || `${scriptData.hookHeadline} #Shorts`,
    youtubeDescription: scriptData.youtubeDescription || `${scriptData.narrationScript}\n\n${ctaConfig.captionCta} ${ctaConfig.url}`,
    youtubeTags: resolvedYouTubeTags,
    youtubeMadeForKids: false,
    youtubeCategoryId: resolvedYouTubeCategoryId,
    youtubeDefaultLanguage: 'en',
    youtubeDefaultAudioLanguage: resolvedYouTubeDefaultAudioLanguage,
    firstComment, queueId: targetQueueId, profileId: DEFAULT_PROFILE_ID,
    instagramAccountId: DEFAULT_INSTAGRAM_ACCOUNT_ID, youtubeAccountId: DEFAULT_YOUTUBE_ACCOUNT_ID,
    isAiGenerated: disclosures.isAiGenerated,
    containsSyntheticMedia: disclosures.containsSyntheticMedia,
    ...(resolvedThumbOffset !== undefined ? { instagramThumbOffset: resolvedThumbOffset } : {}),
    validateMediaWindow: true, publishNow: !!options.publishNow, platform: platformTarget,
    ...(options.scheduledFor ? { scheduledFor: options.scheduledFor } : {}),
    ...(includeTikTok ? {
      tiktokCaption: scriptData.tiktokCaption,
      tiktokCommercialContentType: resolvedTikTokCommercialContentType,
      ...(resolvedTikTokAllowDuet !== undefined ? { tiktokAllowDuet: resolvedTikTokAllowDuet } : {}),
      ...(resolvedTikTokAllowStitch !== undefined ? { tiktokAllowStitch: resolvedTikTokAllowStitch } : {}),
      videoDurationSeconds: measuredVideoDuration,
      tiktokAccountId: options.dryRun ? undefined : await getConnectedTikTokAccountId(),
    } : {}),
  }

  if (!options.dryRun) {
    // URL-only inputs are downloaded once, then archived and uploaded locally.
    if (publicUrl) {
      const response = await fetch(getAbsoluteAssetUrl(publicUrl))
      if (!response.ok) throw new Error(`Could not download final reel (HTTP ${response.status}).`)
      masterReelPath = path.join(tempDir, 'master.mp4')
      await pipeline(Readable.fromWeb(response.body as any), fs.createWriteStream(masterReelPath))
    }
    let resolvedThumbnailPath = resolveReelThumbnailPath(
      {
        thumbnailPath: options.thumbnailPath,
        noThumbnail: options.noThumbnail,
        contentJsonPath: options.contentJsonPath,
        customVideo: options.customVideo,
        platform: platformTarget,
      },
      scriptData,
    )
    if (
      shouldExtractFrameZeroThumbnail(
        { noThumbnail: options.noThumbnail, platform: platformTarget },
        resolvedThumbnailPath,
        masterReelPath,
      )
    ) {
      const extractedThumb = path.join(tempDir, 'frame-zero.jpg')
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', masterReelPath, '-frames:v', '1', '-q:v', '2', extractedThumb])
      if (fs.existsSync(extractedThumb)) resolvedThumbnailPath = extractedThumb
    }
    const effectiveYtThumbnailPath = includeYouTube ? resolvedThumbnailPath : undefined
    const effectiveIgThumbnailPath = includeInstagram
      ? (explicitInstagramThumbnailPath ?? (resolvedThumbOffset !== undefined ? undefined : resolvedThumbnailPath))
      : undefined
    const effectiveTikTokThumbnailPath = includeTikTok
      ? (explicitTikTokThumbnailPath ?? (explicitTikTokCoverMs !== undefined ? undefined : resolvedThumbnailPath))
      : undefined
    const effectiveTikTokCoverMs = includeTikTok
      ? (explicitTikTokCoverMs ?? (!effectiveTikTokThumbnailPath ? 0 : undefined))
      : undefined

    if (includeYouTube && effectiveYtThumbnailPath) {
      try {
        const thumbEligibility = await checkYouTubeCustomThumbnailEligibility(publication.youtubeAccountId)
        if (!thumbEligibility.eligible) {
          console.warn(`⚠️  YouTube custom thumbnail will be skipped: ${thumbEligibility.reason}`)
        }
      } catch (err) {
        console.warn(`⚠️  Could not verify YouTube custom thumbnail eligibility: ${String(err)}`)
      }
    }

    const archiveFiles = [masterReelPath]
    const archiveIndexByPath = new Map<string, number>()
    const registerArchiveFile = (filePath: string | undefined): number | undefined => {
      if (!filePath) return undefined
      const key = path.resolve(filePath)
      const existing = archiveIndexByPath.get(key)
      if (existing !== undefined) return existing
      const idx = archiveFiles.length
      archiveFiles.push(filePath)
      archiveIndexByPath.set(key, idx)
      return idx
    }
    const ytThumbIndex = registerArchiveFile(effectiveYtThumbnailPath)
    const igThumbIndex = registerArchiveFile(effectiveIgThumbnailPath)
    const tiktokThumbIndex = registerArchiveFile(effectiveTikTokThumbnailPath)

    const livePublication = {
      ...publication,
      ...(effectiveTikTokCoverMs !== undefined ? { tiktokCoverTimestampMs: effectiveTikTokCoverMs } : {}),
    }

    const archived = await publishArchivedSocial({
      kind: 'reel', files: archiveFiles, metadata: { script: scriptData, durationSeconds, publication: livePublication },
    }, (archivedPaths) => queueDualReelAndShort({
      ...livePublication,
      videoPath: archivedPaths[0],
      ...(ytThumbIndex !== undefined ? { thumbnailPath: archivedPaths[ytThumbIndex] } : {}),
      ...(igThumbIndex !== undefined ? { instagramThumbnailPath: archivedPaths[igThumbIndex] } : {}),
      ...(tiktokThumbIndex !== undefined ? { tiktokThumbnailPath: archivedPaths[tiktokThumbIndex] } : {}),
    }))
    archivePath = archived.archive.relativePath
    queueResult = archived.result
    publicUrl = queueResult.mediaUrls?.[0]

    // Record to Social History Ledger
    recordReelInHistory({
      id: `reel-${timestamp}`,
      topic: scriptData.topic,
      hookHeadline: scriptData.hookHeadline,
      holidayOrEvent: scriptData.holidayOrEvent || options.holidayOrEvent || null,
      relatedBlogSlug: scriptData.relatedBlogSlug || null,
      characterArc: scriptData.characterArc,
      narrationScript: scriptData.narrationScript,
      ...continuityFields(scriptData as unknown as Record<string, unknown>),
      archivePath,
      zernioMediaUrls: queueResult.mediaUrls || [],
      thumbnailUrl: queueResult.thumbnailUrl || null,
      s3ThumbKey: null,
      durationSeconds,
      status: queueResult.status === 'scheduled' ? 'queued' : queueResult.status,
      scheduledFor: queueResult?.scheduledFor || null,
      queueId: targetQueueId,
      zernioInstagramPostId: queueResult?.instagramPostId || null,
      zernioYouTubePostId: queueResult?.youtubePostId || null,
      ...(queueResult.tiktokPostId ? { zernioTikTokPostId: queueResult.tiktokPostId } : {}),
      zernioPostId: queueResult?.postId || null,
      zernioCommentId: queueResult?.commentId || null,
      isAiGenerated: disclosures.isAiGenerated,
      containsSyntheticMedia: disclosures.containsSyntheticMedia,
      firstComment: firstComment ?? null,
      caption: scriptData.caption,
      hashtags: scriptData.hashtags,
      ctaGoal: ctaConfig.goal,
      commentTriggerKeyword: ctaConfig.keyword,
      commentTriggerUrl: ctaConfig.url,
      ...(scriptData.trialParams ? { trialParams: scriptData.trialParams } : {}),
    })

    if (options.commit) {
      console.log(`\n📌 Auto-committing reel continuity ledger to git...`)
      const commitRes = autoCommitReelPublish(`reel-${timestamp}`, scriptData.topic, {
        outroImagePath: resolvedOutroPath,
      })
      if (commitRes.success) {
        console.log(`   ↳ Git: ${commitRes.message}`)
      } else {
        console.warn(`   ↳ Git Warning: ${commitRes.message}`)
      }
    }
  } else {
    const resolvedThumbnailPath = resolveReelThumbnailPath(
      {
        thumbnailPath: options.thumbnailPath,
        noThumbnail: options.noThumbnail,
        contentJsonPath: options.contentJsonPath,
        customVideo: options.customVideo,
        platform: platformTarget,
      },
      scriptData,
    )
    const willExtractFrameZero = shouldExtractFrameZeroThumbnail(
      { noThumbnail: options.noThumbnail, platform: platformTarget },
      resolvedThumbnailPath,
      masterReelPath,
    )
    const effectiveYtThumbnailPath = includeYouTube ? resolvedThumbnailPath : undefined
    const effectiveIgThumbnailPath = includeInstagram
      ? (explicitInstagramThumbnailPath ?? (resolvedThumbOffset !== undefined ? undefined : resolvedThumbnailPath))
      : undefined
    const effectiveTikTokThumbnailPath = includeTikTok
      ? (explicitTikTokThumbnailPath ?? (explicitTikTokCoverMs !== undefined ? undefined : resolvedThumbnailPath))
      : undefined
    const effectiveTikTokCoverMs = includeTikTok
      ? (explicitTikTokCoverMs ?? (!willExtractFrameZero && !effectiveTikTokThumbnailPath ? 0 : undefined))
      : undefined
    console.log(`\n5️⃣ [Dry Run] Skipped Drive archive and uploads. Master video saved at: ${masterReelPath}`)
    if (willExtractFrameZero) {
      console.log('   • Shared Cover Thumbnail: will auto-extract frame-zero.jpg from master video on live run')
    }
    queueResult = await queueDualReelAndShort({
      ...publication,
      ...(effectiveTikTokCoverMs !== undefined ? { tiktokCoverTimestampMs: effectiveTikTokCoverMs } : {}),
      videoUrl: publicUrl || `https://placeholder.storage.neon.tech/moltology-public-assets/videos/social/reels/${path.basename(masterReelPath)}`,
      ...(effectiveYtThumbnailPath ? { thumbnailPath: effectiveYtThumbnailPath } : {}),
      ...(effectiveIgThumbnailPath ? { instagramThumbnailPath: effectiveIgThumbnailPath } : {}),
      ...(effectiveTikTokThumbnailPath ? { tiktokThumbnailPath: effectiveTikTokThumbnailPath } : {}),
      dryRun: true,
    })
  }

  console.log(`\n======================================================`)
  console.log(`✨ REEL GENERATION & QUEUEING COMPLETE!`)
  console.log(`======================================================`)
  console.log(`📹 Master Video: ${masterReelPath}`)
  if (publicUrl) console.log(`🔗 Public Stream URL: ${publicUrl}`)
  if (queueResult?.postId) console.log(`🚀 Unified Zernio Post ID: ${queueResult.postId}`)
  if (queueResult?.scheduledFor) {
    console.log(`⏰ ${queueResult.dryRun ? 'Requested time' : 'Scheduled slot'}: ${queueResult.scheduledFor}`)
  }
  if (platformTarget !== 'tiktok') console.log(`💬 Recommended Caption:\n${scriptData.caption}`)
  if (includeTikTok) console.log(`💬 TikTok caption:\n${scriptData.tiktokCaption ?? scriptData.caption}`)

  return {
    masterReelPath,
    publicUrl,
    archivePath,
    scriptData,
    compositeResult,
    queueResult,
  }
}

async function runCli() {
  const args = process.argv.slice(2)
  if (args.includes('-h') || args.includes('--help')) {
    console.log(`
Usage:
  npx tsx scripts/create-reel.ts [options]

Options:
  --content-json <path>     Required. Reviewed six-scene narration and platform copy
  --scene-frames <dir>      ImageGen scene-N.png inputs (character scenes 4–6 required)
  --video-budget <usd>     Estimated video budget (default 3.30; excludes other services)
  --render-only           Generate locally for inspection without upload or queueing
  --theme <name>            Optional hint for colour grading and recycled clips
  --cta-goal <name>         Conversion goal: quiz | guide | codex | forum | moltmatch | demo | homepage
  --mascot <name>           Outro mascot: any key in src/lib/mascots.ts (e.g. lobster_pointing, crab_builder) | random | none
  --topic <string>          Topic hint for the base outro render
  --holiday <string>        Specific holiday or cultural event
  --color-grade <preset>    Cinematic color grading: auto | benthic-cyan | thermal-melt | photonics-matrix | calcified-armor | none
  --publish-now             Publish directly to Instagram immediately (skip draft)
  --schedule-best-time      Schedule for optimal audience engagement time via Zernio
  --scheduled-for <iso>     Publish at a fixed time (e.g. 2026-12-25T10:00:00-05:00) instead of the next
                            queue slot; must be within 7 days (Zernio upload lifetime)
  --no-veo                  Skip Google Veo rendering (use local benthic footage)
  --dry-run                 Local test without archiving to Drive or uploading to Zernio
  --recycle-clips           Assemble reel from pre-existing stored video clips without generating new Veo footage
  --voice <name>            Fish Audio catalog voice (default: BOOK RECORD REGULAR, or env FISH_VOICE_REFERENCE_ID; "random" rotates) or Edge TTS voice for fallback (default: en-US-ChristopherNeural). Fish voices: Ethan, Mommy, Just Many, Twilight Sparkle, Young Creative Voice, Friendly Young Woman, Laura, BOOK RECORD REGULAR, Friendly Young Female
  --bg-volume <number>      Background soundtrack volume multiplier (default: 0.14)
  --bg-offset <seconds>     Soundtrack start point in seconds (e.g. 0, 18, 36, 54, 72, 95, 120)
  --veo-model <name>        Video model ID (default: gemini-omni-1.2-flash)
  --custom-outro <path>     Path to bespoke elevated outro card image (from Antigravity generate_image or user polish)
  --render-base-outro       Render Composite Studio base outro frame to tmp/ and print Antigravity prompt
  --commit                  Automatically commit updated continuity ledger to git
  --ai-outro                Generate bespoke 3D outro card via Gemini API (needs an image generator)
  --no-director             Skip the Gemini shot list and use the curated scene prompts (still continuity-styled)
  --image-model <name>      Image model for AI outro: nano-banana-3 | nano-banana-2.1 | nano-banana-pro | nano-banana-2 (default: nano-banana-3)
  --platform <name>         all | instagram | youtube | tiktok (default: all — Instagram, YouTube, and TikTok)
  --tiktok-confirm          Deprecated no-op; TikTok is included by default with --platform all or tiktok.
  --queue-id <id>           Override target Zernio queue ID (default: script.queueId or Moltology Reels & Shorts)
  --custom-video <path/url> Path or URL to pre-rendered master video to skip generation
  --ai-label                Set Instagram and TikTok AI labels (and YouTube default unless overridden)
  --no-ai-label             Disable Instagram AI label (and YouTube default unless overridden)
  --youtube-synthetic-media / --no-youtube-synthetic-media
                            Override YouTube containsSyntheticMedia independently
  --youtube-category <id>   Override YouTube categoryId (e.g. 23 Comedy, 24 Entertainment, 10 Music, 27 Education)
  --thumbnail <path>        Shared custom cover image (auto-detects checks/frame-zero.jpg across all 3 platforms)
  --no-thumbnail            Skip automatic cover image upload across all platforms
  --instagram-thumbnail <path>
                            Custom Instagram Reel cover image (overrides --thumb-offset)
  --thumb-offset <ms>       Instagram Reel cover frame offset in milliseconds (default 0)
  --tiktok-commercial <none|brand_organic|brand_content>
                            TikTok commercial disclosure (default: none; opt in only for direct promos/sponsorships)
  --tiktok-duet / --no-tiktok-duet
                            Override TikTok duet permission (defaults to account setting)
  --tiktok-stitch / --no-tiktok-stitch
                            Override TikTok stitch permission (defaults to account setting)
  --tiktok-thumbnail <path> Custom TikTok cover image (overrides --tiktok-cover-ms)
  --tiktok-cover-ms <ms>    TikTok cover frame offset in milliseconds (default 0 when no cover image)

Examples:
  npx tsx scripts/create-reel.ts --content-json tmp/reel-next/draft.json --scene-frames tmp/reel-next/frames --custom-outro tmp/reel-next/outro.png --render-only
  npx tsx scripts/create-reel.ts --content-json tmp/reel-next/draft.json --custom-video tmp/reel-daily-123/master-reel-123.mp4 --commit
  npx tsx scripts/create-reel.ts --content-json .agents/skills/reels-and-shorts-creator/references/example-draft.json --recycle-clips --dry-run
  npx tsx scripts/create-reel.ts --render-base-outro
`)
    process.exit(0)
  }

  let topic: string | undefined
  let contentJsonPath: string | undefined
  let sceneFramesDir: string | undefined
  let videoBudgetUsd: number | undefined
  let renderOnly = false
  let theme: string | undefined
  let ctaGoal: any
  let queueId: string | undefined
  let mascot: any
  let holidayOrEvent: string | undefined
  let colorGrading: any
  let publishNow = false
  let scheduleBestTime = false
  let scheduledFor: string | undefined
  let useVeo = true
  let dryRun = false
  let recycleClips = false
  let voice: string | undefined
  let bgAudioVolume: number | undefined
  let bgAudioOffsetSeconds: number | undefined
  let veoModel: string | undefined
  let customOutroImagePath: string | undefined
  let customVideo: string | undefined
  let platform: string | undefined
  let tiktokConfirmed = false
  let aiOutro = false
  let renderBaseOutro = false
  let commit = false
  let director = true
  let imageModel: string | undefined
  let ctaTexture: any
  let isAiGenerated: boolean | undefined
  let containsSyntheticMedia: boolean | undefined
  let thumbnailPath: string | undefined
  let noThumbnail = false
  let noFirstComment = false
  let instagramThumbnailPath: string | undefined
  let instagramThumbOffset: number | undefined
  let youtubeCategoryId: string | undefined
  let tiktokThumbnailPath: string | undefined
  let tiktokCoverTimestampMs: number | undefined
  let tiktokCommercialContentType: TikTokCommercialContentType | undefined
  let tiktokAllowDuet: boolean | undefined
  let tiktokAllowStitch: boolean | undefined

  let ctaHeadline: string | undefined
  let ctaSubheadline: string | undefined
  let ctaUrl: string | undefined
  let ctaBadge: string | undefined
  let ctaActionText: string | undefined

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--topic' && args[i + 1]) topic = args[++i]
    else if (args[i] === '--content-json' && args[i + 1]) contentJsonPath = args[++i]
    else if (args[i] === '--scene-frames' && args[i + 1]) sceneFramesDir = args[++i]
    else if (args[i] === '--video-budget' && args[i + 1]) videoBudgetUsd = Number(args[++i])
    else if (args[i] === '--render-only') renderOnly = true
    else if (args[i] === '--theme' && args[i + 1]) theme = args[++i]
    else if (args[i] === '--cta-goal' && args[i + 1]) ctaGoal = args[++i]
    else if (args[i] === '--queue-id' && args[i + 1]) queueId = args[++i]
    else if (args[i] === '--cta-headline' && args[i + 1]) ctaHeadline = args[++i]
    else if (args[i] === '--cta-subheadline' && args[i + 1]) ctaSubheadline = args[++i]
    else if (args[i] === '--cta-url' && args[i + 1]) ctaUrl = args[++i]
    else if (args[i] === '--cta-badge' && args[i + 1]) ctaBadge = args[++i]
    else if (args[i] === '--cta-action-text' && args[i + 1]) ctaActionText = args[++i]
    else if (args[i] === '--cta-texture' && args[i + 1]) ctaTexture = args[++i]
    else if (args[i] === '--mascot' && args[i + 1]) mascot = args[++i]
    else if (args[i] === '--holiday' && args[i + 1]) holidayOrEvent = args[++i]
    else if ((args[i] === '--color-grade' || args[i] === '--visual-preset') && args[i + 1]) colorGrading = args[++i]
    else if (args[i] === '--publish-now') publishNow = true
    else if (args[i] === '--schedule-best-time') scheduleBestTime = true
    else if (args[i] === '--scheduled-for' && args[i + 1]) scheduledFor = args[++i]
    else if (args[i] === '--no-veo') useVeo = false
    else if (args[i] === '--dry-run') dryRun = true
    else if (args[i] === '--recycle-clips') recycleClips = true
    else if (args[i] === '--voice' && args[i + 1]) voice = args[++i]
    else if (args[i] === '--bg-volume' && args[i + 1]) bgAudioVolume = parseFloat(args[++i])
    else if (args[i] === '--bg-offset' && args[i + 1]) bgAudioOffsetSeconds = parseFloat(args[++i])
    else if (args[i] === '--veo-model' && args[i + 1]) veoModel = args[++i]
    else if (args[i] === '--custom-outro' && args[i + 1]) customOutroImagePath = args[++i]
    else if (args[i] === '--custom-video' && args[i + 1]) customVideo = args[++i]
    else if (args[i] === '--platform') platform = args[++i] ?? ''
    else if (args[i] === '--tiktok-confirm') tiktokConfirmed = true
    else if (args[i] === '--ai-outro') aiOutro = true
    else if (args[i] === '--render-base-outro') renderBaseOutro = true
    else if (args[i] === '--commit') commit = true
    else if (args[i] === '--no-director') director = false
    else if (args[i] === '--image-model' && args[i + 1]) imageModel = args[++i]
    else if (args[i] === '--ai-label') isAiGenerated = true
    else if (args[i] === '--no-ai-label') isAiGenerated = false
    else if (args[i] === '--youtube-synthetic-media') containsSyntheticMedia = true
    else if (args[i] === '--no-youtube-synthetic-media') containsSyntheticMedia = false
    else if (args[i] === '--thumbnail' && args[i + 1]) thumbnailPath = args[++i]
    else if (args[i] === '--no-thumbnail') noThumbnail = true
    else if (args[i] === '--no-first-comment') noFirstComment = true
    else if (args[i] === '--instagram-thumbnail' && args[i + 1]) instagramThumbnailPath = args[++i]
    else if (args[i] === '--thumb-offset' && args[i + 1]) instagramThumbOffset = Number(args[++i])
    else if (args[i] === '--youtube-category' && args[i + 1]) youtubeCategoryId = args[++i]
    else if (args[i] === '--tiktok-thumbnail' && args[i + 1]) tiktokThumbnailPath = args[++i]
    else if (args[i] === '--tiktok-cover-ms' && args[i + 1]) tiktokCoverTimestampMs = Number(args[++i])
    else if (args[i] === '--tiktok-commercial' && args[i + 1]) tiktokCommercialContentType = args[++i] as TikTokCommercialContentType
    else if (args[i] === '--tiktok-duet') tiktokAllowDuet = true
    else if (args[i] === '--no-tiktok-duet') tiktokAllowDuet = false
    else if (args[i] === '--tiktok-stitch') tiktokAllowStitch = true
    else if (args[i] === '--no-tiktok-stitch') tiktokAllowStitch = false
  }

  if (renderBaseOutro) {
    const topicText = topic || 'The 2026 Benthic Shift'
    const ctaConfig = resolveCtaGoalConfig(ctaGoal || 'quiz', { theme, topic: topicText })
    const chosenMascot = mascot === 'none' ? 'none' : (mascot && mascot !== 'random' ? mascot : (ctaConfig.mascot || getRandomCharacterKey()))
    const outPath = customOutroImagePath || path.resolve(process.cwd(), 'tmp/base-outro-frame.png')
    const finalHeadline = ctaHeadline || ctaConfig.headline
    const finalSubheadline = ctaSubheadline || ctaConfig.subheadline
    const finalUrl = ctaUrl ? ctaUrl.replace(/^https?:\/\//, '') : 'moltology.org'
    const finalActionText = ctaActionText || ctaBadge || ctaConfig.actionText

    console.log(`\n📸 Rendering Composite Studio base outro frame to ${outPath}...`)
    await renderCtaOutroFrame(
      outPath,
      finalHeadline,
      finalSubheadline,
      finalUrl,
      {
        mascot: chosenMascot,
        ctaTexture: ctaTexture || ctaConfig.defaultTexture,
        ctaActionText: finalActionText,
      }
    )
    const prompt = buildAntigravityOutroPrompt({
      theme,
      topic: topicText,
      headline: finalHeadline,
      subheadline: finalSubheadline,
      url: finalUrl,
      actionText: finalActionText,
    })
    console.log(`✅ Base outro frame rendered: ${outPath}`)
    console.log(`\n💡 Antigravity generate_image Directives:`)
    console.log(`   ImagePaths: ["${outPath}"]`)
    console.log(`   AspectRatio: "9:16"`)
    console.log(`   Prompt: "${prompt}"\n`)
    process.exit(0)
  }

  try {
    if (platform !== undefined && platform !== 'all' && platform !== 'instagram' && platform !== 'youtube' && platform !== 'tiktok') {
      throw new Error('--platform must be all, instagram, youtube, or tiktok.')
    }
    if (
      tiktokCommercialContentType !== undefined &&
      !['none', 'brand_organic', 'brand_content'].includes(tiktokCommercialContentType)
    ) {
      throw new Error('--tiktok-commercial must be none, brand_organic, or brand_content.')
    }
    await createDailyReel({
      contentJsonPath,
      sceneFramesDir,
      videoBudgetUsd,
      renderOnly,
      topic,
      theme,
      ctaGoal,
      queueId,
      ctaTexture,
      ctaHeadline,
      ctaSubheadline,
      ctaUrl,
      ctaActionText,
      mascot,
      holidayOrEvent,
      colorGrading,
      publishNow,
      scheduledFor,
      scheduleBestTime,
      useVeo,
      dryRun,
      recycleClips,
      voice,
      bgAudioVolume,
      bgAudioOffsetSeconds,
      veoModel,
      customOutroImagePath,
      customVideo,
      platform,
      tiktokConfirmed,
      aiOutro,
      director,
      imageModel,
      isAiGenerated,
      containsSyntheticMedia,
      youtubeCategoryId,
      thumbnailPath,
      noThumbnail,
      noFirstComment,
      instagramThumbnailPath,
      instagramThumbOffset,
      tiktokThumbnailPath,
      tiktokCoverTimestampMs,
      tiktokCommercialContentType,
      tiktokAllowDuet,
      tiktokAllowStitch,
      commit,
    })
  } catch (err: any) {
    console.error(`\n❌ Daily reel creation failed: ${err.message}`)
    process.exit(1)
  }
}

if (process.argv[1]?.includes('create-reel.ts') || process.argv[1]?.includes('create-reel.ts')) {
  runCli()
}
