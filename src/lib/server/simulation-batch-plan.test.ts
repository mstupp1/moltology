import { describe, expect, it } from 'vitest'
import { dedupeBatchTasks, isBatchPlan, waveTickRange } from './simulation-batch-plan'
import type { SimulationPlanTask } from './simulation-engine'

const reply = (id: string, authorId: string, targetPostId: string | null, topicId = 'topic-1') =>
  ({ id, kind: 'forum_reply', authorId, targetPostId, topicId }) as unknown as SimulationPlanTask
const spawn = (id: string) => ({ id, kind: 'spawn_persona' }) as unknown as SimulationPlanTask
const topic = (id: string) => ({ id, kind: 'forum_topic' }) as unknown as SimulationPlanTask

describe('dedupeBatchTasks', () => {
  it('drops a repeat reply by the same member to the same thread across ticks', () => {
    const out = dedupeBatchTasks(
      [[reply('r1', 'a', 'p1')], [reply('r1', 'a', 'p2'), reply('r2', 'b', 'p1')]],
      5
    )
    expect(out[0]).toHaveLength(1)
    expect(out[1].map((t) => t.id)).toEqual(['t2-r2'])
  })

  it('caps new forum topics and blog comments per article across ticks', () => {
    const cappedTopics = dedupeBatchTasks([[topic('ft1')], [topic('ft2')], [topic('ft3')]], 0, { maxTopics: 2 })
    expect(cappedTopics.flat().filter((t) => t.kind === 'forum_topic')).toHaveLength(2)

    const comment = (authorId: string) => ({ ...topic('c'), kind: 'blog_comment', authorId, postId: 'article' }) as SimulationPlanTask
    const cappedComments = dedupeBatchTasks([[comment('a'), comment('b')], [comment('c')]], 0, { maxBlogCommentsPerArticle: 2 })
    expect(cappedComments.flat()).toHaveLength(2)
  })

  it('splits 7 weekly ticks into waves of 4 and 3', () => {
    expect(waveTickRange(1, 7)).toEqual([0, 4])
    expect(waveTickRange(2, 7)).toEqual([4, 7])
  })

  it('falls back to the topic when there is no target post', () => {
    const out = dedupeBatchTasks([[reply('r1', 'a', null)], [reply('r1', 'a', null)]], 5)
    expect(out[1]).toHaveLength(0)
  })

  it('drops repeat member/article pairs across ticks while allowing other authors', () => {
    const comment = (authorId: string) => ({ ...topic('c'), kind: 'blog_comment', authorId, postId: 'article' }) as SimulationPlanTask
    const out = dedupeBatchTasks([[comment('a')], [comment('a'), comment('b')]], 0)
    expect(out[0]).toHaveLength(1)
    expect(out[1]).toHaveLength(1)
  })

  it('caps spawns at the remaining population capacity', () => {
    const out = dedupeBatchTasks([[spawn('s')], [spawn('s')], [spawn('s')]], 2)
    expect(out.flat().filter((t) => t.kind === 'spawn_persona')).toHaveLength(2)
    expect(dedupeBatchTasks([[spawn('s')]], 0)[0]).toHaveLength(0)
  })

  it('prefixes ids with the tick number and keeps topics', () => {
    const out = dedupeBatchTasks([[topic('forum-topic-1')], [topic('forum-topic-1')]], 0)
    expect(out.map((tasks) => tasks[0].id)).toEqual(['t1-forum-topic-1', 't2-forum-topic-1'])
  })
})

describe('isBatchPlan', () => {
  it('recognises batch plans only', () => {
    expect(isBatchPlan({ kind: 'batch', ticks: [] })).toBe(true)
    expect(isBatchPlan({ version: 1, tasks: [] })).toBe(false)
    expect(isBatchPlan(null)).toBe(false)
  })
})
