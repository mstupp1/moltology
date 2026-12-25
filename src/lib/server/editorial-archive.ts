import type { BlogPostData } from '../blog-data'
import type { ChangelogEntry } from '../changelogs'
import { getMediaPath } from '../assets'
import { normalizeBlogPayload, normalizeChangelogPayload, parseContentFile } from '../ingest/parser'

/**
 * News articles and changelog entries built into the server from `content/`.
 *
 * Crawlers open old articles and releases around the clock. Reading those from Postgres woke
 * the database for each one, so single articles and releases come from here first and the
 * database only answers for something published since the last deploy. An edit to an archived
 * file goes live with the deploy that contains it.
 *
 * Server only, and only through Vite: `import.meta.glob` does not exist under `tsx`, so import
 * this lazily from server functions, never from `db-services.ts` or a script.
 */
const NEWS_FILES = import.meta.glob<string>(['/content/news/*.md', '!/content/news/template.md'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const CHANGELOG_FILES = import.meta.glob<string>(['/content/changelogs/*.md', '!/content/changelogs/template.md'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const RELATED_NEWS = 2
const RELATED_CHANGELOGS = 3

function iso(value: string | Date | null | undefined): string {
  return new Date(value ?? 0).toISOString()
}

/** One malformed file must not take every other article down with it. */
function readAll<T>(files: Record<string, string>, read: (file: string, raw: string) => T): T[] {
  return Object.entries(files).flatMap(([file, raw]) => {
    try {
      return [read(file, raw)]
    } catch (err) {
      console.error(`[editorial-archive] Skipped ${file}:`, err)
      return []
    }
  })
}

let news: BlogPostData[] | null = null
let changelogs: ChangelogEntry[] | null = null

/** Every archived article, newest first, unpublished ones included. */
function allNews(): BlogPostData[] {
  news ??= readAll(NEWS_FILES, (file, raw): BlogPostData => {
    const post = normalizeBlogPayload(parseContentFile(file, raw))
    return {
      slug: post.slug,
      title: post.title,
      summary: post.summary,
      content: post.content,
      coverImageUrl: getMediaPath(post.coverImageUrl || 'images/ai_learning_ascension_cover.jpg'),
      authorName: post.authorName ?? '',
      authorAvatar: post.authorAvatar ?? '',
      authorRole: post.authorRole,
      category: post.category ?? '',
      tags: post.tags ?? [],
      readTimeMinutes: post.readTimeMinutes ?? 1,
      isFeatured: post.isFeatured,
      isPublished: post.isPublished === true,
      publishedAt: iso(post.publishedAt),
    }
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  return news
}

/** Every archived release, newest first, unpublished ones included. */
function allChangelogs(): ChangelogEntry[] {
  changelogs ??= readAll(CHANGELOG_FILES, (file, raw): ChangelogEntry => {
    const entry = normalizeChangelogPayload(parseContentFile(file, raw))
    return {
      slug: entry.slug,
      version: entry.version ?? '',
      title: entry.title,
      category: entry.category,
      tags: entry.tags ?? [],
      summary: entry.summary,
      content: entry.content,
      isPublished: entry.isPublished === true,
      releasedAt: iso(entry.releasedAt),
    }
  }).sort((a, b) => Date.parse(String(b.releasedAt)) - Date.parse(String(a.releasedAt)))
  return changelogs
}

const withoutBody = <T extends { content: string }>(row: T): T => ({ ...row, content: '' })

/** Published articles without bodies, newest first. Used when the database has no answer. */
export function archivedNewsList(): BlogPostData[] {
  return allNews().filter((post) => post.isPublished).map(withoutBody)
}

/** Published releases without bodies, newest first. Used when the database has no answer. */
export function archivedChangelogList(limit?: number): ChangelogEntry[] {
  return allChangelogs().filter((entry) => entry.isPublished).slice(0, limit).map(withoutBody)
}

/** `undefined` when the archive has no such article; `null` when it does but it is unpublished. */
export function archivedNewsPost(slug: string): BlogPostData | null | undefined {
  const post = allNews().find((candidate) => candidate.slug === slug)
  if (!post) return undefined
  return post.isPublished ? withRelatedNews(post) : null
}

/** `undefined` when the archive has no such release; `null` when it does but it is unpublished. */
export function archivedChangelog(slug: string): ChangelogEntry | null | undefined {
  const entry = allChangelogs().find((candidate) => candidate.slug === slug)
  if (!entry) return undefined
  return entry.isPublished ? withRelatedChangelogs(entry) : null
}

export function withRelatedNews(post: BlogPostData): BlogPostData {
  return { ...post, related: archivedNewsList().filter((other) => other.slug !== post.slug).slice(0, RELATED_NEWS) }
}

export function withRelatedChangelogs(entry: ChangelogEntry): ChangelogEntry {
  return {
    ...entry,
    related: archivedChangelogList(RELATED_CHANGELOGS + 1).filter((other) => other.slug !== entry.slug).slice(0, RELATED_CHANGELOGS),
  }
}
