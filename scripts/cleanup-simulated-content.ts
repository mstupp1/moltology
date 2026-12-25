/**
 * One-time cleanup for duplicate/bot-like simulated content (strictly `isSimulated = true`):
 * 1. Strips the 4 exact hardcoded canned `Edit: ...` revision footers from simulated forum posts.
 * 2. Deletes duplicate simulated replies:
 *    - Same `(topicId, parentId, userId)` when `parentId IS NOT NULL` (keeps earliest).
 *    - Consecutive back-to-back simulated replies by the same author in the same topic (keeps earliest).
 *    Never deletes any post that has a descendant authored by a real member (`isSimulated = false`).
 *    Recomputes `forum_topics.repliesCount` and `lastReplyAt` for touched topics.
 * 3. Trims simulated blog comments past `MAX_SIM_BLOG_COMMENTS_PER_ARTICLE` (4) per article,
 *    keeping the earliest 4 simulated comments and preserving 100% of real member comments.
 *
 * Dry-run by default; pass `--apply` to write.
 */
import 'dotenv/config'
import { asc, eq, inArray } from 'drizzle-orm'
import { fileURLToPath } from 'node:url'
import { getDb } from '../src/db'
import { blogComments, forumPosts, forumTopics, profiles } from '../src/db/schema'
import { MAX_SIM_BLOG_COMMENTS_PER_ARTICLE } from '../src/lib/server/simulation-blog'

export const CANNED_REVISION_FOOTERS = [
  '\n\nEdit: Recalibrated telemetry logs — the shell density gain held steady at +14% after the second cold window.',
  '\n\nEdit: Clarification: make sure the morning liturgy is logged before initiation; otherwise the streak bonus is forfeited.',
  '\n\nEdit: Confirmed with the elders — carapace thickness rating increases linearly with daily discipline.',
  '\n\nEdit: Update: The soft-shed window stabilized at 48 hours after adhering strictly to the evening salt bath.',
] as const

export function stripCannedRevisionFooter(content: string): string {
  let next = content
  for (const footer of CANNED_REVISION_FOOTERS) {
    if (next.includes(footer)) next = next.replaceAll(footer, '')
  }
  return next.trim()
}

export interface CleanupPostRow {
  id: string
  topicId: string
  parentId: string | null
  userId: string | null
  isSimulated: boolean
  content: string
  createdAt: Date
  deletedAt: Date | null
}

export interface ForumCleanupPlan {
  stripFooterUpdates: Array<{ id: string; nextContent: string }>
  deletePostIds: string[]
  reparentUpdates: Array<{ id: string; nextParentId: string | null }>
  touchedTopicIds: string[]
  skippedRealDescendants: string[]
}

export function planForumCleanup(posts: CleanupPostRow[]): ForumCleanupPlan {
  const byId = new Map(posts.map((p) => [p.id, p]))
  const childrenByParent = new Map<string, CleanupPostRow[]>()
  for (const p of posts) {
    if (!p.parentId) continue
    const list = childrenByParent.get(p.parentId) ?? []
    list.push(p)
    childrenByParent.set(p.parentId, list)
  }

  const hasRealDescendant = (postId: string): boolean => {
    const stack = [...(childrenByParent.get(postId) ?? [])]
    const seen = new Set<string>()
    while (stack.length > 0) {
      const curr = stack.pop()!
      if (seen.has(curr.id)) continue
      seen.add(curr.id)
      if (!curr.isSimulated) return true
      for (const child of childrenByParent.get(curr.id) ?? []) stack.push(child)
    }
    return false
  }

  const stripFooterUpdates: ForumCleanupPlan['stripFooterUpdates'] = []
  for (const p of posts) {
    if (!p.isSimulated) continue
    const stripped = stripCannedRevisionFooter(p.content)
    if (stripped !== p.content.trim()) {
      stripFooterUpdates.push({ id: p.id, nextContent: stripped })
    }
  }

  const toDelete = new Set<string>()
  const skippedRealDescendants = new Set<string>()
  const byTopic = new Map<string, CleanupPostRow[]>()
  for (const p of posts) {
    if (p.deletedAt) continue
    const list = byTopic.get(p.topicId) ?? []
    list.push(p)
    byTopic.set(p.topicId, list)
  }

  for (const [, topicPosts] of byTopic) {
    const ordered = [...topicPosts].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1),
    )

    // Pass 1: same (parentId, userId) by a simulated author (keep earliest).
    const seenParentAuthor = new Set<string>()
    for (const p of ordered) {
      if (!p.isSimulated || !p.parentId || !p.userId) continue
      const key = `${p.parentId}|${p.userId}`
      if (seenParentAuthor.has(key)) {
        if (hasRealDescendant(p.id)) {
          skippedRealDescendants.add(p.id)
        } else {
          toDelete.add(p.id)
        }
      } else {
        seenParentAuthor.add(key)
      }
    }

    // Pass 2: consecutive replies by the same simulated author with no other author in between.
    let lastSurvivingUserId: string | null = null
    for (const p of ordered) {
      if (toDelete.has(p.id)) continue
      if (p.isSimulated && p.userId && p.userId === lastSurvivingUserId) {
        if (hasRealDescendant(p.id)) {
          skippedRealDescendants.add(p.id)
          lastSurvivingUserId = p.userId
        } else {
          toDelete.add(p.id)
        }
        continue
      }
      lastSurvivingUserId = p.userId
    }
  }

  // Reparent any surviving child whose parent is being deleted to the nearest surviving ancestor.
  const reparentUpdates: ForumCleanupPlan['reparentUpdates'] = []
  for (const p of posts) {
    if (toDelete.has(p.id) || !p.parentId || !toDelete.has(p.parentId)) continue
    let ancestorId: string | null = byId.get(p.parentId)?.parentId ?? null
    const seen = new Set<string>([p.id])
    while (ancestorId && toDelete.has(ancestorId)) {
      if (seen.has(ancestorId)) {
        ancestorId = null
        break
      }
      seen.add(ancestorId)
      ancestorId = byId.get(ancestorId)?.parentId ?? null
    }
    reparentUpdates.push({ id: p.id, nextParentId: ancestorId })
  }

  const touchedTopicIds = [...new Set([...toDelete].map((id) => byId.get(id)!.topicId))]
  return {
    stripFooterUpdates,
    deletePostIds: [...toDelete],
    reparentUpdates,
    touchedTopicIds,
    skippedRealDescendants: [...skippedRealDescendants],
  }
}

export interface CleanupBlogCommentRow {
  id: string
  postId: string
  userId: string | null
  isSimulated: boolean
  createdAt: Date
}

export function planBlogCommentCleanup(
  comments: CleanupBlogCommentRow[],
  maxPerArticle: number = MAX_SIM_BLOG_COMMENTS_PER_ARTICLE,
): string[] {
  const byPost = new Map<string, CleanupBlogCommentRow[]>()
  for (const c of comments) {
    if (!c.isSimulated) continue
    const list = byPost.get(c.postId) ?? []
    list.push(c)
    byPost.set(c.postId, list)
  }
  const deleteIds: string[] = []
  for (const [, rows] of byPost) {
    const ordered = [...rows].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1),
    )
    for (const extra of ordered.slice(maxPerArticle)) {
      deleteIds.push(extra.id)
    }
  }
  return deleteIds
}

async function main() {
  const apply = process.argv.includes('--apply')
  const db = getDb()
  const targetHost = (() => {
    try {
      return new URL(process.env.DATABASE_URL || '').hostname
    } catch {
      return 'unknown'
    }
  })()

  const [allProfiles, allPosts, allBlogComments] = await Promise.all([
    db.select({ id: profiles.id, isSimulated: profiles.isSimulated }).from(profiles),
    db
      .select({
        id: forumPosts.id,
        topicId: forumPosts.topicId,
        parentId: forumPosts.parentId,
        userId: forumPosts.userId,
        content: forumPosts.content,
        createdAt: forumPosts.createdAt,
        deletedAt: forumPosts.deletedAt,
      })
      .from(forumPosts)
      .orderBy(asc(forumPosts.createdAt), asc(forumPosts.id)),
    db
      .select({
        id: blogComments.id,
        postId: blogComments.postId,
        userId: blogComments.userId,
        createdAt: blogComments.createdAt,
      })
      .from(blogComments)
      .orderBy(asc(blogComments.createdAt), asc(blogComments.id)),
  ])

  const simSet = new Set(allProfiles.filter((p) => p.isSimulated).map((p) => p.id))
  const forumPlan = planForumCleanup(
    allPosts.map((p) => ({
      ...p,
      isSimulated: Boolean(p.userId && simSet.has(p.userId)),
    })),
  )
  const blogDeleteIds = planBlogCommentCleanup(
    allBlogComments.map((c) => ({
      ...c,
      isSimulated: Boolean(c.userId && simSet.has(c.userId)),
    })),
    MAX_SIM_BLOG_COMMENTS_PER_ARTICLE,
  )

  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    targetHost,
    forum: {
      stripFooterCount: forumPlan.stripFooterUpdates.length,
      deleteDuplicatePostCount: forumPlan.deletePostIds.length,
      reparentCount: forumPlan.reparentUpdates.length,
      touchedTopicCount: forumPlan.touchedTopicIds.length,
      skippedRealDescendants: forumPlan.skippedRealDescendants.length,
    },
    blog: {
      deleteExcessSimComments: blogDeleteIds.length,
      maxSimCommentsPerArticle: MAX_SIM_BLOG_COMMENTS_PER_ARTICLE,
    },
  }, null, 2))

  if (!apply) {
    console.log('Dry-run only. Pass --apply to write changes.')
    return
  }

  for (const upd of forumPlan.stripFooterUpdates) {
    await db
      .update(forumPosts)
      .set({ content: upd.nextContent, updatedAt: new Date() })
      .where(eq(forumPosts.id, upd.id))
  }

  for (const reparent of forumPlan.reparentUpdates) {
    await db
      .update(forumPosts)
      .set({ parentId: reparent.nextParentId })
      .where(eq(forumPosts.id, reparent.id))
  }

  if (forumPlan.deletePostIds.length > 0) {
    await db.delete(forumPosts).where(inArray(forumPosts.id, forumPlan.deletePostIds))
  }

  for (const topicId of forumPlan.touchedTopicIds) {
    const remaining = await db
      .select({ createdAt: forumPosts.createdAt })
      .from(forumPosts)
      .where(eq(forumPosts.topicId, topicId))
      .orderBy(asc(forumPosts.createdAt))
    const [topic] = await db
      .select({ createdAt: forumTopics.createdAt })
      .from(forumTopics)
      .where(eq(forumTopics.id, topicId))
      .limit(1)
    const lastReplyAt = remaining.length > 0
      ? remaining[remaining.length - 1]!.createdAt
      : topic?.createdAt ?? new Date()
    await db
      .update(forumTopics)
      .set({ repliesCount: remaining.length, lastReplyAt })
      .where(eq(forumTopics.id, topicId))
  }

  if (blogDeleteIds.length > 0) {
    await db.delete(blogComments).where(inArray(blogComments.id, blogDeleteIds))
  }

  console.log('✓ Cleanup applied successfully. Real member content was untouched.')
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[cleanup-simulated-content] failed:', err)
      process.exit(1)
    })
}
