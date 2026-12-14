import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as schema from '../../db/schema'
import { loadDailyQuestionsContent, syncDailyQuestions } from './daily-questions-sync'

const tempDirs: string[] = []

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qotd-sync-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('loadDailyQuestionsContent', () => {
  it('loads all repository question batches with zero issues', () => {
    const all = loadDailyQuestionsContent('content/daily-questions')
    expect(all.issues).toEqual([])
    expect(all.questions.length).toBeGreaterThanOrEqual(7)

    const starter = loadDailyQuestionsContent('content/daily-questions', ['2026-12-07'])
    expect(starter.issues).toEqual([])
    expect(starter.questions).toHaveLength(7)
    expect(starter.questions[0].date).toBe('2026-12-07')
    expect(starter.questions[6].date).toBe('2026-12-13')
  })

  it('flags duplicate dates, duplicate slugs, bad correctIndex, and copy hygiene violations', () => {
    const dir = makeTempDir()
    const badSlashPair = ['Title', 'Subtitle'].join(' // ')
    fs.writeFileSync(
      path.join(dir, '2026-12-14.json'),
      JSON.stringify({
        weekOf: '2026-12-14',
        questions: [
          {
            date: '2026-12-14',
            slug: 'first-question',
            category: 'blog',
            prompt: `${badSlashPair} prompt?`,
            choices: ['Choice A', 'Choice B', 'Choice C'],
            correctIndex: 5,
            explanation: 'Built with TanStack and Drizzle.',
          },
          {
            date: '2026-12-14',
            slug: 'first-question',
            category: 'humor',
            prompt: 'Valid prompt here?',
            choices: ['One', 'Two', 'Three \u{1F99E}'],
            correctIndex: 0,
            explanation: 'Clean explanation.',
          },
        ],
      }),
    )

    const result = loadDailyQuestionsContent(dir)
    const messages = result.issues.map((i) => i.message).join('\n')
    expect(messages).toContain('Duplicate date 2026-12-14')
    expect(messages).toContain('Duplicate slug "first-question"')
    expect(messages).toContain('correctIndex')
    expect(messages).toContain('banned slash pair')
    expect(messages).toContain('leaks internal tech name')
    expect(messages).toContain('contains emoji')
  })

  it('warns when blog, news, moltology, or platform questions omit a source link', () => {
    const dir = makeTempDir()
    fs.writeFileSync(
      path.join(dir, '2026-12-21.json'),
      JSON.stringify({
        weekOf: '2026-12-21',
        questions: [
          {
            date: '2026-12-21',
            slug: 'missing-source-blog',
            category: 'blog',
            prompt: 'Question referencing a dispatch without a link?',
            choices: ['Choice A', 'Choice B', 'Choice C'],
            correctIndex: 0,
            explanation: 'Explanation here.',
          },
          {
            date: '2026-12-22',
            slug: 'humor-without-source',
            category: 'humor',
            prompt: 'Pure crustacean observation without a link?',
            choices: ['Choice A', 'Choice B', 'Choice C'],
            correctIndex: 1,
            explanation: 'Explanation here.',
          },
        ],
      }),
    )

    const result = loadDailyQuestionsContent(dir)
    expect(result.issues.filter((i) => i.severity === 'error')).toEqual([])
    const warnings = result.issues.filter((i) => i.severity === 'warning')
    expect(warnings).toHaveLength(1)
    expect(warnings[0].message).toContain('Category "blog" should include a source link')
  })
})

describe('syncDailyQuestions', () => {
  it('inserts new questions, updates changed ones, and protects correctIndex when attempts exist', async () => {
    const existingRow = {
      id: '11111111-1111-4111-8111-111111111111',
      date: '2026-12-08',
      slug: 'old-slug',
      category: 'mix',
      prompt: 'Old prompt?',
      choices: ['A', 'B', 'C'],
      correctIndex: 1,
      explanation: 'Old explanation.',
      sourceLabel: null,
      sourceHref: null,
      weekKey: '2026-12-07',
      status: 'published',
    }

    const inserted: unknown[] = []
    const updated: unknown[] = []
    let attemptCount = 2

    const db = {
      select: vi.fn((fields?: unknown) => ({
        from: vi.fn((table: unknown) => ({
          where: vi.fn(async () => {
            if (table === schema.dailyQuestions) return [existingRow]
            if (table === schema.dailyQuestionAttempts && fields) return [{ count: attemptCount }]
            return []
          }),
        })),
      })),
      insert: vi.fn(() => ({
        values: vi.fn(async (val: unknown) => {
          inserted.push(val)
        }),
      })),
      update: vi.fn(() => ({
        set: vi.fn((val: unknown) => ({
          where: vi.fn(async () => {
            updated.push(val)
          }),
        })),
      })),
    }

    const items = [
      {
        date: '2026-12-08',
        slug: 'old-slug',
        category: 'mix' as const,
        prompt: 'Updated prompt?',
        choices: ['A', 'B', 'C'],
        correctIndex: 1,
        explanation: 'Updated explanation.',
        source: null,
        status: 'published' as const,
        weekKey: '2026-12-07',
        sourcePath: 'content/daily-questions/2026-12-07.json',
      },
      {
        date: '2026-12-09',
        slug: 'new-question',
        category: 'moltology' as const,
        prompt: 'New prompt?',
        choices: ['X', 'Y', 'Z'],
        correctIndex: 0,
        explanation: 'New explanation.',
        source: null,
        status: 'published' as const,
        weekKey: '2026-12-07',
        sourcePath: 'content/daily-questions/2026-12-07.json',
      },
    ]

    const reports = await syncDailyQuestions(db, items)
    expect(reports).toEqual([
      { date: '2026-12-08', slug: 'old-slug', action: 'updated', status: 'published' },
      { date: '2026-12-09', slug: 'new-question', action: 'created', status: 'published' },
    ])
    expect(updated).toHaveLength(1)
    expect(inserted).toHaveLength(1)

    await expect(
      syncDailyQuestions(db, [{ ...items[0], correctIndex: 2 }]),
    ).rejects.toThrow('Pass --force to override')

    const forced = await syncDailyQuestions(db, [{ ...items[0], correctIndex: 2 }], { force: true })
    expect(forced[0].action).toBe('updated')
  })
})
