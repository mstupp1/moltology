import { readdirSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  archivedChangelog,
  archivedChangelogList,
  archivedNewsList,
  archivedNewsPost,
} from './editorial-archive'

const files = (folder: string) => readdirSync(folder).filter((name) => name.endsWith('.md') && name !== 'template.md')

describe('editorial archive', () => {
  it('reads every news article and changelog file, each with its own slug', () => {
    const news = archivedNewsList()
    const releases = archivedChangelogList()
    expect(new Set(news.map((post) => post.slug)).size).toBe(files('content/news').length)
    expect(new Set(releases.map((entry) => entry.slug)).size).toBe(files('content/changelogs').length)
  })

  it('lists newest first and leaves bodies out', () => {
    for (const dates of [
      archivedNewsList().map((post) => Date.parse(post.publishedAt)),
      archivedChangelogList().map((entry) => Date.parse(String(entry.releasedAt))),
    ]) {
      expect(dates).toEqual([...dates].sort((a, b) => b - a))
    }
    expect(archivedNewsList().every((post) => post.content === '')).toBe(true)
    expect(archivedChangelogList(3)).toHaveLength(3)
  })

  it('returns one article or release with its text and other recent ones', () => {
    const [newest, second, third] = archivedNewsList()
    const post = archivedNewsPost(newest.slug)
    expect(post?.content.length).toBeGreaterThan(100)
    expect(post?.related?.map((other) => other.slug)).toEqual([second.slug, third.slug])

    const release = archivedChangelog(archivedChangelogList()[1].slug)
    expect(release?.content.length).toBeGreaterThan(50)
    expect(release?.related).toHaveLength(3)
    expect(release?.related?.map((other) => other.slug)).not.toContain(release?.slug)
  })

  it('leaves unknown slugs to the database', () => {
    expect(archivedNewsPost('not-a-real-article')).toBeUndefined()
    expect(archivedChangelog('not-a-real-release')).toBeUndefined()
  })

  it('never points readers at a file on someone’s computer', () => {
    for (const { slug } of archivedNewsList()) {
      const post = archivedNewsPost(slug)!
      expect(`${post.coverImageUrl}\n${post.content}`, slug).not.toMatch(/\/Users\/|\.gemini\//)
    }
  })
})

describe('editorial archive with unpublished and broken files', () => {
  it('hides unpublished articles and skips a file it cannot read', async () => {
    vi.resetModules()
    vi.doMock('../ingest/parser', async (importOriginal) => {
      const real = await importOriginal<typeof import('../ingest/parser')>()
      return {
        ...real,
        normalizeBlogPayload: (parsed: Parameters<typeof real.normalizeBlogPayload>[0]) => {
          const post = real.normalizeBlogPayload(parsed)
          if (post.slug === 'the-lid-you-closed') return { ...post, isPublished: false }
          if (post.slug === 'the-twin-shells') throw new Error('bad frontmatter')
          return post
        },
      }
    })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const archive = await import('./editorial-archive')
    const slugs = archive.archivedNewsList().map((post) => post.slug)
    expect(slugs).not.toContain('the-lid-you-closed')
    expect(slugs).not.toContain('the-twin-shells')
    expect(slugs.length).toBe(files('content/news').length - 2)
    expect(archive.archivedNewsPost('the-lid-you-closed')).toBeNull()
    expect(errors).toHaveBeenCalledTimes(1)
    errors.mockRestore()
    vi.doUnmock('../ingest/parser')
  })
})
