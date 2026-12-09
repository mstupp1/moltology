#!/usr/bin/env node
/**
 * Writes Moltology Question of the Day batches from content/daily-questions/*.json into Neon PostgreSQL.
 * Format: content/daily-questions/README.md. Workflow: .agents/skills/daily-question-creator/SKILL.md.
 */
import path from 'node:path'
import { getIngestDb } from '../src/lib/ingest/handlers'
import {
  DAILY_QUESTIONS_CONTENT_ROOT,
  loadDailyQuestionsContent,
  syncDailyQuestions,
} from '../src/lib/ingest/daily-questions-sync'

function printHelp() {
  console.log(`
Usage:
  npm run qotd:ingest -- [options] [week-or-date ...]

Reads ${DAILY_QUESTIONS_CONTENT_ROOT}/*.json and upserts daily questions into the database by date.

Options:
      --dry-run      Validate every file and show what would change without writing.
      --dev          Write to the development database (DEV_DATABASE_URL).
      --db <url>     Explicit database connection string.
                     Without --dev or --db the production database is used.
      --force        Allow changing correctIndex even when member attempts already exist.
      --root <dir>   Read a different content folder (default ${DAILY_QUESTIONS_CONTENT_ROOT}).
  -h, --help         Show this help.

Examples:
  npm run qotd:ingest -- --dry-run
  npm run qotd:ingest -- --dev 2026-12-07
  npm run qotd:ingest -- 2026-12-07
`)
}

function parseArgs(argv: string[]) {
  const options = {
    dryRun: false,
    dev: false,
    force: false,
    dbUrl: undefined as string | undefined,
    root: DAILY_QUESTIONS_CONTENT_ROOT,
    only: [] as string[],
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') options.help = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--dev') options.dev = true
    else if (arg === '--force') options.force = true
    else if (arg === '--db') options.dbUrl = argv[++i]
    else if (arg === '--root') options.root = argv[++i]
    else if (!arg.startsWith('-')) options.only.push(arg)
    else throw new Error(`Unknown option ${arg}`)
  }
  return options
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    printHelp()
    return
  }

  const loaded = loadDailyQuestionsContent(options.root, options.only)
  for (const issue of loaded.issues) {
    const mark = issue.severity === 'error' ? '✗' : '⚠'
    console.log(`  ${mark} ${path.relative(process.cwd(), issue.path)}: ${issue.message}`)
  }

  const errors = loaded.issues.filter((issue) => issue.severity === 'error').length
  if (errors > 0) {
    console.error(`\n${errors} problem(s) to fix before anything is written.`)
    process.exit(1)
  }

  if (loaded.questions.length === 0) {
    console.log(
      options.only.length
        ? `Nothing in ${options.root} matches ${options.only.join(', ')}.`
        : `No question batches in ${options.root} yet.`,
    )
    return
  }

  let db: any = null
  try {
    db = getIngestDb({ dev: options.dev, dbUrl: options.dbUrl })
  } catch (error) {
    if (!options.dryRun) throw error
    console.log('No database URL found; checking files only.')
  }

  const target = !db
    ? 'files only'
    : options.dbUrl
      ? 'custom database'
      : options.dev
        ? 'dev database'
        : 'PRODUCTION database'
  console.log(
    `${options.dryRun ? 'Checking' : 'Writing'} ${loaded.questions.length} daily question(s) (${target})...`,
  )

  const reports = await syncDailyQuestions(db, loaded.questions, {
    dryRun: options.dryRun,
    force: options.force,
    log: (line) => console.log(line),
  })

  for (const report of reports) {
    const note = report.note ? ` (${report.note})` : ''
    console.log(`  ✓ ${report.date} ${report.slug}: ${report.action}, ${report.status}${note}`)
  }

  const created = reports.filter((r) => r.action === 'created').length
  const updated = reports.filter((r) => r.action === 'updated').length
  const unchanged = reports.filter((r) => r.action === 'unchanged').length
  console.log(`\nDone: ${created} created, ${updated} updated, ${unchanged} unchanged.`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
