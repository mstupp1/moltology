import { forumMarkdownPlainText } from '../../../src/lib/forum-markdown'
import type { ForumCard, ForumCardEntry } from './lesson'

export interface ForumAuthorInput {
  handle?: string | null
  authorName: string
  stage: number
  isSimulated: boolean
}

export interface ScoutedForumThread {
  id: string
  slug: string
  boardSlug: string
  boardName: string
  title: string
  content: string
  upvotes: number
  repliesCount: number
  qualityScore: number | null
  createdAt: Date | string
  author: ForumAuthorInput
}

export interface ScoutedForumReply {
  id: string
  content: string
  upvotes: number
  qualityScore: number | null
  createdAt: Date | string
  author: ForumAuthorInput
}

function clampStage(stage: number): 1 | 2 | 3 | 4 {
  if (stage >= 4) return 4
  if (stage === 3) return 3
  if (stage === 2) return 2
  return 1
}

/** Converts stored forum Markdown into clean single-spaced plain text for cards and briefs. */
export function plainForumText(markdown: string): string {
  if (!markdown || !markdown.trim()) return ''
  return forumMarkdownPlainText(markdown).replace(/\s+/g, ' ').trim()
}

/** Trims text cleanly at a word boundary with an ellipsis when exceeding `maxChars`. */
export function trimExcerpt(text: string, maxChars = 240): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxChars) return clean
  const limit = Math.max(1, maxChars - 1)
  const slice = clean.slice(0, limit)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(limit * 0.6) ? slice.slice(0, lastSpace) : slice
  return `${cut.trimEnd()}…`
}

/** Canonical public URL for a Moltology forum thread. */
export function forumThreadUrl(categorySlug: string, topicSlug: string): string {
  return `https://moltology.org/forum/${categorySlug}/${topicSlug}`
}

/**
 * Formats an author label under Soft-Shell Covenant privacy rules:
 * real humans asking for advice on a post default to anonymized `Stage N Initiate`,
 * while highlighted replies and simulated community accounts credit their `@handle`.
 */
export function formatForumAuthor(author: ForumAuthorInput, mode: 'post' | 'reply'): string {
  const stage = clampStage(author.stage)
  if (mode === 'post' && !author.isSimulated) {
    return `Stage ${stage} Initiate`
  }
  const handle = author.handle?.trim().replace(/^@+/, '')
  if (handle) return `@${handle}`
  return author.authorName.trim() || `Stage ${stage} Initiate`
}

/** Builds ready-to-paste `post`, `reply`, and `versus` `ForumCard` JSON payloads from a thread. */
export function buildForumCardSnippets(
  thread: ScoutedForumThread,
  replies: ScoutedForumReply[],
): { post: ForumCard; reply?: ForumCard; versus?: ForumCard } {
  const titleText = plainForumText(thread.title)
  const post: ForumCard = {
    kind: 'post',
    board: thread.boardName,
    title: trimExcerpt(titleText, 140),
    author: formatForumAuthor(thread.author, 'post'),
    stage: clampStage(thread.author.stage),
    excerpt: trimExcerpt(plainForumText(thread.content), 240),
    upvotes: thread.upvotes,
    repliesCount: thread.repliesCount,
  }

  let reply: ForumCard | undefined
  if (replies.length >= 1) {
    const top = replies[0]
    reply = {
      kind: 'reply',
      title: trimExcerpt(titleText, 100),
      author: formatForumAuthor(top.author, 'reply'),
      stage: clampStage(top.author.stage),
      excerpt: trimExcerpt(plainForumText(top.content), 240),
      upvotes: top.upvotes,
      badge: 'Top reply',
    }
  }

  let versus: ForumCard | undefined
  if (replies.length >= 2) {
    const toEntry = (r: ScoutedForumReply, badge: string): ForumCardEntry => ({
      author: formatForumAuthor(r.author, 'reply'),
      stage: clampStage(r.author.stage),
      excerpt: trimExcerpt(plainForumText(r.content), 165),
      upvotes: r.upvotes,
      badge,
    })
    versus = {
      kind: 'versus',
      board: thread.boardName,
      title: trimExcerpt(titleText, 90),
      entries: [toEntry(replies[0], 'Reply A'), toEntry(replies[1], 'Reply B')],
    }
  }

  return { post, ...(reply ? { reply } : {}), ...(versus ? { versus } : {}) }
}
