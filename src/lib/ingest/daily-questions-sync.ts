import fs from 'node:fs'
import path from 'node:path'
import { eq, inArray, sql } from 'drizzle-orm'
import * as schema from '../../db/schema'
import { hasSlashPair } from '../copy-slash-pair'
import {
  DAILY_QUESTION_CATEGORIES,
  isDailyQuestionCategory,
  isDailyQuestionDate,
  type DailyQuestionCategory,
  type DailyQuestionSource,
} from '../daily-question'

export const DAILY_QUESTIONS_CONTENT_ROOT = 'content/daily-questions'

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const TECH_LEAK_PATTERN = /\b(?:TanStack|Drizzle|Neon PostgreSQL|Vite|Better Auth|JWT|Postgres)\b/i
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u

export interface DailyQuestionContentItem {
  date: string
  slug: string
  category: DailyQuestionCategory
  prompt: string
  choices: string[]
  correctIndex: number
  explanation: string
  source: DailyQuestionSource | null
  status: 'draft' | 'published'
  weekKey: string
  sourcePath: string
}

export interface DailyQuestionIssue {
  path: string
  message: string
  severity: 'error' | 'warning'
}

export interface DailyQuestionLoadResult {
  questions: DailyQuestionContentItem[]
  issues: DailyQuestionIssue[]
  filesRead: number
}

export interface DailyQuestionSyncReport {
  date: string
  slug: string
  action: 'created' | 'updated' | 'unchanged'
  status: 'draft' | 'published'
  note?: string
}

function checkCopyHygiene(text: string, field: string, filePath: string, issues: DailyQuestionIssue[]) {
  if (hasSlashPair(text)) {
    issues.push({ path: filePath, message: `${field} contains a banned slash pair.`, severity: 'error' })
  }
  if (text.includes('◈')) {
    issues.push({ path: filePath, message: `${field} contains the banned diamond glyph.`, severity: 'error' })
  }
  if (EMOJI_PATTERN.test(text)) {
    issues.push({ path: filePath, message: `${field} contains emoji, which is banned in HUD copy.`, severity: 'error' })
  }
  const techHit = text.match(TECH_LEAK_PATTERN)
  if (techHit) {
    issues.push({
      path: filePath,
      message: `${field} leaks internal tech name "${techHit[0]}" (STYLE_GUIDE BAN 5).`,
      severity: 'error',
    })
  }
}

function matchesOnlyFilter(only: string[], fileName: string, weekKey: string, date?: string, slug?: string): boolean {
  if (only.length === 0) return true
  const base = fileName.replace(/\.json$/i, '')
  return only.some(
    (entry) =>
      entry === fileName ||
      entry === base ||
      entry === weekKey ||
      (date ? entry === date : false) ||
      (slug ? entry === slug : false),
  )
}

export function loadDailyQuestionsContent(
  root = DAILY_QUESTIONS_CONTENT_ROOT,
  only: string[] = [],
): DailyQuestionLoadResult {
  const issues: DailyQuestionIssue[] = []
  const allQuestions: DailyQuestionContentItem[] = []
  let filesRead = 0

  if (!fs.existsSync(root)) {
    return { questions: [], issues, filesRead: 0 }
  }

  const fileNames = fs
    .readdirSync(root)
    .filter((name) => name.endsWith('.json') && !name.startsWith('_') && !name.startsWith('.'))
    .sort()

  const seenDates = new Map<string, string>()
  const seenSlugs = new Map<string, string>()

  for (const fileName of fileNames) {
    const filePath = path.join(root, fileName)
    let raw: unknown
    try {
      raw = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    } catch (error) {
      issues.push({
        path: filePath,
        message: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
        severity: 'error',
      })
      continue
    }

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      issues.push({ path: filePath, message: 'Top-level value must be a JSON object.', severity: 'error' })
      continue
    }

    const doc = raw as Record<string, unknown>
    const defaultWeek = fileName.replace(/\.json$/i, '')
    const weekKey = typeof doc.weekOf === 'string' ? doc.weekOf.trim() : defaultWeek
    if (doc.weekOf !== undefined && !isDailyQuestionDate(weekKey)) {
      issues.push({ path: filePath, message: `Invalid weekOf "${String(doc.weekOf)}". Expected YYYY-MM-DD.`, severity: 'error' })
    }

    if (!Array.isArray(doc.questions) || doc.questions.length === 0) {
      issues.push({ path: filePath, message: 'Missing non-empty "questions" array.', severity: 'error' })
      continue
    }

    filesRead += 1

    doc.questions.forEach((entry, idx) => {
      const label = `${filePath}#questions[${idx}]`
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        issues.push({ path: label, message: 'Question entry must be an object.', severity: 'error' })
        return
      }

      const item = entry as Record<string, unknown>
      const date = typeof item.date === 'string' ? item.date.trim() : ''
      const slug = typeof item.slug === 'string' ? item.slug.trim() : ''
      const category = item.category
      const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : ''
      const explanation = typeof item.explanation === 'string' ? item.explanation.trim() : ''
      const statusRaw = item.status === undefined ? 'published' : item.status

      if (!isDailyQuestionDate(date)) {
        issues.push({ path: label, message: `Invalid date "${String(item.date)}". Expected YYYY-MM-DD.`, severity: 'error' })
      } else {
        const prior = seenDates.get(date)
        if (prior) {
          issues.push({ path: label, message: `Duplicate date ${date} (already defined in ${prior}).`, severity: 'error' })
        } else {
          seenDates.set(date, fileName)
        }
      }

      if (!SLUG_PATTERN.test(slug)) {
        issues.push({ path: label, message: `Invalid kebab-case slug "${String(item.slug)}".`, severity: 'error' })
      } else {
        const prior = seenSlugs.get(slug)
        if (prior) {
          issues.push({ path: label, message: `Duplicate slug "${slug}" (already defined in ${prior}).`, severity: 'error' })
        } else {
          seenSlugs.set(slug, fileName)
        }
      }

      if (!isDailyQuestionCategory(category)) {
        issues.push({
          path: label,
          message: `Invalid category "${String(category)}". Expected one of: ${DAILY_QUESTION_CATEGORIES.join(', ')}.`,
          severity: 'error',
        })
      }

      if (!prompt) {
        issues.push({ path: label, message: 'Prompt must be a non-empty string.', severity: 'error' })
      } else {
        if (prompt.length > 280) {
          issues.push({ path: label, message: `Prompt is ${prompt.length} chars (max 280).`, severity: 'error' })
        }
        checkCopyHygiene(prompt, 'prompt', label, issues)
      }

      if (!explanation) {
        issues.push({ path: label, message: 'Explanation must be a non-empty string.', severity: 'error' })
      } else {
        if (explanation.length > 420) {
          issues.push({ path: label, message: `Explanation is ${explanation.length} chars (max 420).`, severity: 'error' })
        }
        checkCopyHygiene(explanation, 'explanation', label, issues)
      }

      if (statusRaw !== 'draft' && statusRaw !== 'published') {
        issues.push({ path: label, message: `Invalid status "${String(statusRaw)}". Use "draft" or "published".`, severity: 'error' })
      }

      const rawChoices = Array.isArray(item.choices) ? item.choices : null
      const choices: string[] = []
      if (!rawChoices || rawChoices.length < 3 || rawChoices.length > 4) {
        issues.push({ path: label, message: 'Choices must contain 3 or 4 options.', severity: 'error' })
      } else {
        const seenChoices = new Set<string>()
        rawChoices.forEach((choice, choiceIdx) => {
          if (typeof choice !== 'string' || !choice.trim()) {
            issues.push({ path: label, message: `Choice ${choiceIdx} must be a non-empty string.`, severity: 'error' })
            return
          }
          const trimmed = choice.trim()
          if (trimmed.length > 140) {
            issues.push({ path: label, message: `Choice ${choiceIdx} is ${trimmed.length} chars (max 140).`, severity: 'error' })
          }
          const lower = trimmed.toLowerCase()
          if (seenChoices.has(lower)) {
            issues.push({ path: label, message: `Duplicate choice "${trimmed}".`, severity: 'error' })
          }
          seenChoices.add(lower)
          checkCopyHygiene(trimmed, `choices[${choiceIdx}]`, label, issues)
          choices.push(trimmed)
        })
      }

      const correctIndex = item.correctIndex
      if (
        typeof correctIndex !== 'number' ||
        !Number.isInteger(correctIndex) ||
        correctIndex < 0 ||
        correctIndex >= choices.length
      ) {
        issues.push({
          path: label,
          message: `correctIndex (${String(correctIndex)}) must be an integer between 0 and ${Math.max(0, choices.length - 1)}.`,
          severity: 'error',
        })
      }

      let source: DailyQuestionSource | null = null
      if (item.source !== undefined && item.source !== null) {
        if (typeof item.source !== 'object' || Array.isArray(item.source)) {
          issues.push({ path: label, message: 'source must be an object with { label, href }.', severity: 'error' })
        } else {
          const s = item.source as Record<string, unknown>
          const sLabel = typeof s.label === 'string' ? s.label.trim() : ''
          const sHref = typeof s.href === 'string' ? s.href.trim() : ''
          if (!sLabel) {
            issues.push({ path: label, message: 'source.label must be a non-empty string.', severity: 'error' })
          } else {
            checkCopyHygiene(sLabel, 'source.label', label, issues)
          }
          if (!sHref || (!sHref.startsWith('/') && !sHref.startsWith('https://'))) {
            issues.push({
              path: label,
              message: `source.href "${sHref}" must start with "/" or "https://".`,
              severity: 'error',
            })
          }
          if (sLabel && sHref) {
            source = { label: sLabel, href: sHref }
          }
        }
      } else if (
        category === 'blog' ||
        category === 'news' ||
        category === 'moltology' ||
        category === 'platform'
      ) {
        issues.push({
          path: label,
          message: `Category "${category}" should include a source link ({ label, href }) so members can look it up.`,
          severity: 'warning',
        })
      }

      if (
        isDailyQuestionDate(date) &&
        SLUG_PATTERN.test(slug) &&
        isDailyQuestionCategory(category) &&
        prompt &&
        explanation &&
        choices.length >= 3 &&
        typeof correctIndex === 'number' &&
        Number.isInteger(correctIndex) &&
        correctIndex >= 0 &&
        correctIndex < choices.length &&
        (statusRaw === 'draft' || statusRaw === 'published')
      ) {
        if (matchesOnlyFilter(only, fileName, weekKey, date, slug)) {
          allQuestions.push({
            date,
            slug,
            category,
            prompt,
            choices,
            correctIndex,
            explanation,
            source,
            status: statusRaw,
            weekKey,
            sourcePath: filePath,
          })
        }
      }
    })
  }

  allQuestions.sort((a, b) => a.date.localeCompare(b.date))
  return { questions: allQuestions, issues, filesRead }
}

type Db = any

function sameChoices(a: unknown, b: string[]): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false
  return a.every((val, i) => val === b[i])
}

export async function syncDailyQuestions(
  db: Db,
  questions: DailyQuestionContentItem[],
  options: { dryRun?: boolean; force?: boolean; log?: (line: string) => void } = {},
): Promise<DailyQuestionSyncReport[]> {
  const { dryRun = false, force = false } = options
  const reports: DailyQuestionSyncReport[] = []
  if (questions.length === 0) return reports

  if (!db) {
    return questions.map((q) => ({
      date: q.date,
      slug: q.slug,
      action: 'created',
      status: q.status,
      note: 'files only',
    }))
  }

  const dates = questions.map((q) => q.date)
  let existingRows: Array<typeof schema.dailyQuestions.$inferSelect> = []
  try {
    existingRows = (await db
      .select()
      .from(schema.dailyQuestions)
      .where(inArray(schema.dailyQuestions.date, dates))) as Array<typeof schema.dailyQuestions.$inferSelect>
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } } | null)?.code ??
      (error as { cause?: { code?: string } } | null)?.cause?.code
    const message = String((error as { message?: string } | null)?.message || error || '')
    if (dryRun && (code === '42P01' || /does not exist/i.test(message))) {
      return questions.map((q) => ({
        date: q.date,
        slug: q.slug,
        action: 'created',
        status: q.status,
        note: 'files only; table not yet migrated on target',
      }))
    }
    throw error
  }

  const byDate = new Map(existingRows.map((row) => [row.date, row]))

  for (const item of questions) {
    const existing = byDate.get(item.date)
    if (!existing) {
      if (!dryRun) {
        await db.insert(schema.dailyQuestions).values({
          date: item.date,
          slug: item.slug,
          category: item.category,
          prompt: item.prompt,
          choices: item.choices,
          correctIndex: item.correctIndex,
          explanation: item.explanation,
          sourceLabel: item.source?.label ?? null,
          sourceHref: item.source?.href ?? null,
          weekKey: item.weekKey,
          status: item.status,
        })
      }
      reports.push({
        date: item.date,
        slug: item.slug,
        action: 'created',
        status: item.status,
      })
      continue
    }

    if (existing.correctIndex !== item.correctIndex && !force) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.dailyQuestionAttempts)
        .where(eq(schema.dailyQuestionAttempts.questionId, existing.id))
      const attemptCount = Number(count) || 0
      if (attemptCount > 0) {
        throw new Error(
          `Cannot change correctIndex for ${item.date} (${item.slug}) because ${attemptCount} member attempt(s) already exist. Pass --force to override.`,
        )
      }
    }

    const unchanged =
      existing.slug === item.slug &&
      existing.category === item.category &&
      existing.prompt === item.prompt &&
      sameChoices(existing.choices, item.choices) &&
      existing.correctIndex === item.correctIndex &&
      existing.explanation === item.explanation &&
      (existing.sourceLabel ?? null) === (item.source?.label ?? null) &&
      (existing.sourceHref ?? null) === (item.source?.href ?? null) &&
      (existing.weekKey ?? null) === item.weekKey &&
      existing.status === item.status

    if (unchanged) {
      reports.push({
        date: item.date,
        slug: item.slug,
        action: 'unchanged',
        status: item.status,
      })
      continue
    }

    if (!dryRun) {
      await db
        .update(schema.dailyQuestions)
        .set({
          slug: item.slug,
          category: item.category,
          prompt: item.prompt,
          choices: item.choices,
          correctIndex: item.correctIndex,
          explanation: item.explanation,
          sourceLabel: item.source?.label ?? null,
          sourceHref: item.source?.href ?? null,
          weekKey: item.weekKey,
          status: item.status,
          updatedAt: new Date(),
        })
        .where(eq(schema.dailyQuestions.id, existing.id))
    }

    reports.push({
      date: item.date,
      slug: item.slug,
      action: 'updated',
      status: item.status,
    })
  }

  return reports
}
