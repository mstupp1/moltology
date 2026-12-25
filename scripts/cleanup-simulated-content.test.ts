import { describe, expect, it } from 'vitest'
import {
  CANNED_REVISION_FOOTERS,
  planBlogCommentCleanup,
  planForumCleanup,
  stripCannedRevisionFooter,
  type CleanupPostRow,
} from './cleanup-simulated-content'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, minute))

describe('cleanup-simulated-content', () => {
  it('strips only the 4 exact canned revision footers', () => {
    const raw = `Good observation.${CANNED_REVISION_FOOTERS[0]}`
    expect(stripCannedRevisionFooter(raw)).toBe('Good observation.')
    expect(stripCannedRevisionFooter('Real edit: updated my notes.')).toBe('Real edit: updated my notes.')
  })

  it('prunes duplicate simulated replies while sparing real members and real descendants', () => {
    const posts: CleanupPostRow[] = [
      { id: 'r1', topicId: 't1', parentId: null, userId: 'real-1', isSimulated: false, content: 'Hello', createdAt: at(1), deletedAt: null },
      { id: 's1', topicId: 't1', parentId: 'r1', userId: 'sim-1', isSimulated: true, content: 'Reply 1', createdAt: at(2), deletedAt: null },
      { id: 's2', topicId: 't1', parentId: 'r1', userId: 'sim-1', isSimulated: true, content: 'Dup reply 2', createdAt: at(3), deletedAt: null },
      { id: 's3', topicId: 't1', parentId: 'r1', userId: 'sim-1', isSimulated: true, content: 'Dup with real child', createdAt: at(4), deletedAt: null },
      { id: 'r2', topicId: 't1', parentId: 's3', userId: 'real-2', isSimulated: false, content: 'Real follow up', createdAt: at(5), deletedAt: null },
      { id: 's4', topicId: 't1', parentId: null, userId: 'sim-2', isSimulated: true, content: 'Top level', createdAt: at(6), deletedAt: null },
      { id: 's5', topicId: 't1', parentId: null, userId: 'sim-2', isSimulated: true, content: 'Consecutive dup', createdAt: at(7), deletedAt: null },
    ]
    const plan = planForumCleanup(posts)
    expect(plan.deletePostIds.sort()).toEqual(['s2', 's5'])
    expect(plan.skippedRealDescendants).toEqual(['s3'])
    expect(plan.touchedTopicIds).toEqual(['t1'])
  })

  it('trims simulated blog comments past the cap while preserving real comments', () => {
    const rows = [
      { id: 'rc', postId: 'b1', userId: 'real-1', isSimulated: false, createdAt: at(10) },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `sc-${i}`,
        postId: 'b1',
        userId: `sim-${i}`,
        isSimulated: true,
        createdAt: at(i),
      })),
    ]
    expect(planBlogCommentCleanup(rows, 4)).toEqual(['sc-4', 'sc-5'])
  })
})
