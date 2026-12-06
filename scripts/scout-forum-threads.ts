#!/usr/bin/env tsx
/**
 * Read-only forum scouting & ForumCard preview tool for Molt Pod Forum episodes.
 *
 *   npm run anim:forum -- list [--limit 12] [--days 30] [--board <slug>] [--sort hot|top|recent] [--real-only] [--dev] [--json]
 *   npm run anim:forum -- thread <slug-or-id> [--dev] [--json]
 *   npm run anim:forum -- card --json <path-or-inline-json> --out <tmp/.../card.png>
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { and, asc, desc, eq, gte, isNull, sql } from 'drizzle-orm'
import { forumCategories, forumPosts, forumTopics, profiles } from '../src/db/schema'
import { getIngestDb } from '../src/lib/ingest/handlers'
import { renderForumMonitorCard } from './lib/character-animation/compose'
import type { ForumCard } from './lib/character-animation/lesson'
import {
  buildForumCardSnippets,
  forumThreadUrl,
  plainForumText,
  trimExcerpt,
  type ScoutedForumReply,
  type ScoutedForumThread,
} from './lib/character-animation/forum-scout'

function usage(): never {
  console.log(`Usage: npm run anim:forum -- <subcommand> [options]

Subcommands:
  list [--limit 12] [--days 30] [--board <slug>] [--sort hot|top|recent] [--real-only] [--dev] [--db <url>] [--json]
      Scout active, discovery-eligible forum threads (read-only).

  thread <slug-or-id> [--dev] [--db <url>] [--json]
      Inspect one thread + top non-sunk replies and print ready-to-paste forumCard JSON snippets.

  card --json <path-or-inline-json> --out <tmp/.../card.png>
      Render a 1080x1920 studio-monitor preview PNG of a ForumCard JSON spec (strictly outside public/ and src/).`)
  process.exit(0)
}

function flagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag)
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined
}

function isDisallowedOutPath(rawPath: string): boolean {
  const norm = rawPath.replace(/\\/g, '/').replace(/^\.\//, '')
  return norm.startsWith('public/') || norm.startsWith('src/') || norm === 'public' || norm === 'src'
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function cmdList(args: string[]) {
  const limit = Math.max(1, Math.min(50, Number(flagValue(args, '--limit') ?? 12)))
  const days = Math.max(0, Number(flagValue(args, '--days') ?? 30))
  const board = flagValue(args, '--board')?.trim()
  const sort = (flagValue(args, '--sort') ?? 'hot') as 'hot' | 'top' | 'recent'
  const realOnly = args.includes('--real-only')
  const asJson = args.includes('--json')
  const db = getIngestDb({ dev: args.includes('--dev'), dbUrl: flagValue(args, '--db') })

  const conditions = [
    isNull(forumTopics.deletedAt),
    eq(forumTopics.isLocked, false),
    eq(forumTopics.discoveryEligible, true),
  ]
  if (days > 0) {
    conditions.push(gte(forumTopics.createdAt, new Date(Date.now() - days * 86_400_000)))
  }
  if (board) {
    conditions.push(eq(forumCategories.slug, board))
  }
  if (realOnly) {
    conditions.push(eq(profiles.isSimulated, false))
  }

  const orderBy =
    sort === 'top'
      ? [desc(forumTopics.upvotes), desc(forumTopics.repliesCount), desc(forumTopics.createdAt)]
      : sort === 'recent'
        ? [desc(forumTopics.createdAt)]
        : [
            desc(sql`(${forumTopics.upvotes} * 2 + ${forumTopics.repliesCount} * 3 + COALESCE(${forumTopics.qualityScore}, 50) / 10.0)`),
            desc(forumTopics.lastReplyAt),
          ]

  const rows = await db
    .select({
      id: forumTopics.id,
      slug: forumTopics.slug,
      boardSlug: forumCategories.slug,
      boardName: forumCategories.name,
      title: forumTopics.title,
      content: forumTopics.content,
      upvotes: forumTopics.upvotes,
      repliesCount: forumTopics.repliesCount,
      qualityScore: forumTopics.qualityScore,
      createdAt: forumTopics.createdAt,
      authorName: forumTopics.authorName,
      authorStage: forumTopics.authorStage,
      handle: profiles.handle,
      stage: profiles.stage,
      isSimulated: profiles.isSimulated,
    })
    .from(forumTopics)
    .innerJoin(forumCategories, eq(forumTopics.categoryId, forumCategories.id))
    .leftJoin(profiles, eq(forumTopics.userId, profiles.id))
    .where(and(...conditions))
    .orderBy(...orderBy)
    .limit(limit)

  const items = rows.map((r) => {
    const thread: ScoutedForumThread = {
      id: r.id,
      slug: r.slug,
      boardSlug: r.boardSlug,
      boardName: r.boardName,
      title: r.title,
      content: r.content,
      upvotes: r.upvotes,
      repliesCount: r.repliesCount,
      qualityScore: r.qualityScore,
      createdAt: r.createdAt,
      author: {
        handle: r.handle,
        authorName: r.authorName,
        stage: r.stage ?? r.authorStage,
        isSimulated: Boolean(r.isSimulated),
      },
    }
    return {
      ...thread,
      url: forumThreadUrl(r.boardSlug, r.slug),
      excerpt: trimExcerpt(plainForumText(r.content), 160),
    }
  })

  if (asJson) {
    console.log(JSON.stringify(items, null, 2))
    return
  }

  if (!items.length) {
    console.log('No matching forum threads found.')
    return
  }

  for (const [idx, item] of items.entries()) {
    const origin = item.author.isSimulated ? 'SIM' : 'REAL'
    const quality = item.qualityScore !== null ? ` · q=${item.qualityScore}` : ''
    console.log(
      `${idx + 1}. [${origin}] [${item.boardName}] ${item.title}\n   ▲ ${item.upvotes} · ${item.repliesCount} replies${quality} · Stage ${item.author.stage}\n   ${item.url}\n   slug: ${item.slug}\n   ${item.excerpt}\n`,
    )
  }
}

async function cmdThread(args: string[]) {
  const target = args.find((a, idx) => !a.startsWith('-') && (idx === 0 || !['--db'].includes(args[idx - 1])))
  if (!target) throw new Error('Pass a thread slug or UUID: npm run anim:forum -- thread <slug-or-id>')

  const asJson = args.includes('--json')
  const db = getIngestDb({ dev: args.includes('--dev'), dbUrl: flagValue(args, '--db') })

  const whereTopic = UUID_RE.test(target)
    ? and(eq(forumTopics.id, target), isNull(forumTopics.deletedAt))
    : and(eq(forumTopics.slug, target), isNull(forumTopics.deletedAt))

  const [row] = await db
    .select({
      id: forumTopics.id,
      slug: forumTopics.slug,
      boardSlug: forumCategories.slug,
      boardName: forumCategories.name,
      title: forumTopics.title,
      content: forumTopics.content,
      upvotes: forumTopics.upvotes,
      repliesCount: forumTopics.repliesCount,
      qualityScore: forumTopics.qualityScore,
      createdAt: forumTopics.createdAt,
      authorName: forumTopics.authorName,
      authorStage: forumTopics.authorStage,
      handle: profiles.handle,
      stage: profiles.stage,
      isSimulated: profiles.isSimulated,
    })
    .from(forumTopics)
    .innerJoin(forumCategories, eq(forumTopics.categoryId, forumCategories.id))
    .leftJoin(profiles, eq(forumTopics.userId, profiles.id))
    .where(whereTopic)
    .limit(1)

  if (!row) {
    throw new Error(`Forum thread not found: ${target}`)
  }

  const thread: ScoutedForumThread = {
    id: row.id,
    slug: row.slug,
    boardSlug: row.boardSlug,
    boardName: row.boardName,
    title: row.title,
    content: row.content,
    upvotes: row.upvotes,
    repliesCount: row.repliesCount,
    qualityScore: row.qualityScore,
    createdAt: row.createdAt,
    author: {
      handle: row.handle,
      authorName: row.authorName,
      stage: row.stage ?? row.authorStage,
      isSimulated: Boolean(row.isSimulated),
    },
  }

  const replyRows = await db
    .select({
      id: forumPosts.id,
      content: forumPosts.content,
      upvotes: forumPosts.upvotes,
      qualityScore: forumPosts.qualityScore,
      createdAt: forumPosts.createdAt,
      authorName: forumPosts.authorName,
      authorStage: forumPosts.authorStage,
      handle: profiles.handle,
      stage: profiles.stage,
      isSimulated: profiles.isSimulated,
    })
    .from(forumPosts)
    .leftJoin(profiles, eq(forumPosts.userId, profiles.id))
    .where(and(eq(forumPosts.topicId, row.id), isNull(forumPosts.deletedAt), eq(forumPosts.sunk, false)))
    .orderBy(desc(forumPosts.upvotes), desc(sql`COALESCE(${forumPosts.qualityScore}, 0)`), asc(forumPosts.createdAt))
    .limit(20)

  const replies: ScoutedForumReply[] = replyRows.map((r) => ({
    id: r.id,
    content: r.content,
    upvotes: r.upvotes,
    qualityScore: r.qualityScore,
    createdAt: r.createdAt,
    author: {
      handle: r.handle,
      authorName: r.authorName,
      stage: r.stage ?? r.authorStage,
      isSimulated: Boolean(r.isSimulated),
    },
  }))

  const url = forumThreadUrl(thread.boardSlug, thread.slug)
  const snippets = buildForumCardSnippets(thread, replies)

  if (asJson) {
    console.log(JSON.stringify({ url, thread, replies, snippets }, null, 2))
    return
  }

  const origin = thread.author.isSimulated ? 'SIM' : 'REAL'
  console.log(`\n[${origin}] [${thread.boardName}] ${thread.title}`)
  console.log(`URL: ${url}`)
  console.log(`Author: ${thread.author.handle ? `@${thread.author.handle}` : thread.author.authorName} (Stage ${thread.author.stage}) · ▲ ${thread.upvotes} · ${thread.repliesCount} replies\n`)
  console.log(plainForumText(thread.content))

  if (replies.length) {
    console.log(`\n--- Top Replies (${replies.length}) ---`)
    for (const [i, r] of replies.slice(0, 5).entries()) {
      const tag = r.author.isSimulated ? 'SIM' : 'REAL'
      const who = r.author.handle ? `@${r.author.handle}` : r.author.authorName
      console.log(`${i + 1}. [${tag}] ${who} (Stage ${r.author.stage}) · ▲ ${r.upvotes}${r.qualityScore !== null ? ` · q=${r.qualityScore}` : ''}\n   ${plainForumText(r.content)}\n`)
    }
  } else {
    console.log('\n--- No non-sunk replies yet ---')
  }

  console.log('\n--- Ready-to-paste forumCard snippets ---')
  console.log(JSON.stringify(snippets, null, 2))
}

function cmdCard(args: string[]) {
  const jsonArg = flagValue(args, '--json')
  const outArg = flagValue(args, '--out')
  if (!jsonArg || !outArg) {
    throw new Error('Pass --json <path-or-inline-json> and --out <tmp/.../card.png>')
  }
  if (isDisallowedOutPath(outArg)) {
    throw new Error('--out path must stay outside public/ and src/')
  }

  const rawJson = jsonArg.trim().startsWith('{') ? jsonArg : fs.readFileSync(path.resolve(process.cwd(), jsonArg), 'utf8')
  const parsed = JSON.parse(rawJson) as ForumCard | { forumCard: ForumCard }
  const card = 'forumCard' in parsed ? parsed.forumCard : parsed
  const outPath = path.resolve(process.cwd(), outArg)
  renderForumMonitorCard(card, outPath)
  console.log(`✅ Forum card rendered: ${path.relative(process.cwd(), outPath)}`)
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2)
  if (!sub || sub === '-h' || sub === '--help') usage()
  if (sub === 'list') await cmdList(rest)
  else if (sub === 'thread') await cmdThread(rest)
  else if (sub === 'card') cmdCard(rest)
  else usage()
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : err}`)
  process.exit(1)
})
