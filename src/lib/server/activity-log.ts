import { and, desc, eq, inArray, like, lt, or, sql } from 'drizzle-orm'
import { activityEvents, aiThreads, profiles, type ActivityEventMetadata } from '../../db/schema'
import { getDb } from '../../db'
import { CANONICAL_ALIGNMENT_TASKS, TOTAL_ALIGNMENT_TASKS } from '../alignment-tasks'
import { resolveMemberPublicName } from '../member-handle'
import {
  ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED,
  ACTIVITY_EVENT_KIND_DAY_ALIGNED,
  ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED,
  ACTIVITY_EVENT_KIND_FORUM_TOPIC_OPENED,
  ACTIVITY_EVENT_KIND_ORACLE_MILESTONE,
  ACTIVITY_EVENT_KIND_ROUTINE_COMPLETED,
  ACTIVITY_EVENT_KIND_STAGE_REACHED,
  ACTIVITY_EVENT_KIND_STREAK_MILESTONE,
  alignmentActivityHref,
  buildConnectionAcceptedCopy,
  buildDayAlignedCopy,
  buildForumReplyPostedCopy,
  buildForumTopicOpenedCopy,
  buildOracleMilestoneCopy,
  buildRoutineCompletedCopy,
  buildStageReachedCopy,
  buildStreakMilestoneCopy,
  connectionAcceptedSourceKey,
  dayAlignedSourceKey,
  decodeActivityCursor,
  encodeActivityCursor,
  forumReplyPostedSourceKey,
  forumTopicHref,
  forumTopicOpenedSourceKey,
  isOracleConsultationMilestone,
  kindsForActivityFilter,
  memberActivityHref,
  oracleMilestoneSourceKey,
  resolveActivityKindMeta,
  routineActivitySourceKey,
  stageReachedSourceKey,
  streakMilestoneSourceKey,
  toActivityEventView,
  type ActivityEventView,
  type ActivityFeedFilter,
  type ActivityFeedPage,
  type ActivityFeedScope,
  type ActivityVisibility,
} from '../activity-events'
import { type LobsterAvatarConfig } from '../lobster-avatar'
import {
  buildPokeReceivedCopy,
  buildPokeSentCopy,
  normalizePokePair,
  pokeActivitySourceKey,
  type PokeActionId,
} from '../pokes'

type Db = ReturnType<typeof getDb>

const DEFAULT_STREAM_LIMIT = 8
const DEFAULT_FEED_LIMIT = 20
const MAX_FEED_LIMIT = 50

export interface ActivityFeedQuery {
  scope?: ActivityFeedScope
  filter?: ActivityFeedFilter
  limit?: number
  cursor?: string | null
}

async function insertActivityEvent(
  dbClient: Db,
  values: {
    userId: string
    kind: string
    title: string
    detail: string
    valueBadge?: string | null
    sourceKey: string
    visibility?: ActivityVisibility
    metadata?: ActivityEventMetadata
    href?: string | null
  }
): Promise<void> {
  const meta = resolveActivityKindMeta(values.kind)
  await dbClient
    .insert(activityEvents)
    .values({
      userId: values.userId,
      kind: values.kind,
      title: values.title,
      detail: values.detail,
      valueBadge: values.valueBadge ?? null,
      sourceKey: values.sourceKey,
      visibility: values.visibility ?? meta.defaultVisibility,
      metadata: values.metadata ?? {},
      href: values.href ?? null,
    })
    .onConflictDoNothing()
}

export async function recordRoutineCompletedEvent(
  dbClient: Db,
  userId: string,
  taskKey: string,
  date: string
): Promise<void> {
  const task = CANONICAL_ALIGNMENT_TASKS.find((item) => item.key === taskKey)
  if (!task) return
  const copy = buildRoutineCompletedCopy(task)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_ROUTINE_COMPLETED,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: routineActivitySourceKey(taskKey, date),
    metadata: {
      taskKey,
      taskTitle: task.title,
      time: task.time,
      date,
    },
    href: alignmentActivityHref(),
  })
}

export async function recordDayAlignedEvent(
  dbClient: Db,
  userId: string,
  date: string,
  completedCount = TOTAL_ALIGNMENT_TASKS,
  totalCount = TOTAL_ALIGNMENT_TASKS
): Promise<void> {
  const copy = buildDayAlignedCopy(completedCount, totalCount)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_DAY_ALIGNED,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: dayAlignedSourceKey(date),
    metadata: {
      date,
      completedCount,
      totalCount,
    },
    href: alignmentActivityHref(),
  })
}

export async function recordStreakMilestoneEvent(
  dbClient: Db,
  userId: string,
  date: string,
  streakDays: number,
  bonusXp = 0
): Promise<void> {
  if (streakDays <= 0) return
  const copy = buildStreakMilestoneCopy(streakDays)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_STREAK_MILESTONE,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: streakMilestoneSourceKey(streakDays, date),
    metadata: {
      date,
      streakDays,
      bonusXp,
    },
    href: alignmentActivityHref(),
  })
}

export async function recordStageReachedEvent(
  dbClient: Db,
  userId: string,
  stage: number,
  previousStage?: number
): Promise<void> {
  if (stage <= 1) return
  const copy = buildStageReachedCopy(stage)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_STAGE_REACHED,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: stageReachedSourceKey(stage),
    metadata: {
      stage,
      previousStage,
      stageTitle: copy.title.replace(/^Reached\s+/, ''),
    },
    href: '/character/progress',
  })
}

export async function recordConnectionAcceptedEvent(
  dbClient: Db,
  userId: string,
  peer: { id: string; handle?: string | null; larvaId?: string | null }
): Promise<void> {
  if (!userId || !peer.id || userId === peer.id) return
  const peerName = resolveMemberPublicName({
    userId: peer.id,
    handle: peer.handle,
    larvaId: peer.larvaId,
  })
  const copy = buildConnectionAcceptedCopy(peerName)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: connectionAcceptedSourceKey(userId, peer.id),
    metadata: {
      peerUserId: peer.id,
      peerHandle: peer.handle?.trim() || undefined,
      peerName,
    },
    href: memberActivityHref({ id: peer.id, handle: peer.handle }),
  })
}

export async function recordConnectionAcceptedEvents(
  dbClient: Db,
  left: { id: string; handle?: string | null; larvaId?: string | null },
  right: { id: string; handle?: string | null; larvaId?: string | null }
): Promise<void> {
  if (!left.id || !right.id || left.id === right.id) return
  await recordConnectionAcceptedEvent(dbClient, left.id, right)
  await recordConnectionAcceptedEvent(dbClient, right.id, left)
}

type PokeMember = { id: string; handle?: string | null; larvaId?: string | null }

/** One private row in each member's own feed: "You pinched Juno" and "Kit pinched you". */
export async function recordPokeEvents(
  dbClient: Db,
  input: { poker: PokeMember; target: PokeMember; action: PokeActionId; count: number },
): Promise<void> {
  const { poker, target, action, count } = input
  if (!poker.id || !target.id || poker.id === target.id) return
  const pokerName = resolveMemberPublicName({ userId: poker.id, handle: poker.handle, larvaId: poker.larvaId })
  const targetName = resolveMemberPublicName({ userId: target.id, handle: target.handle, larvaId: target.larvaId })
  const [left, right] = normalizePokePair(poker.id, target.id)
  const sourceKey = pokeActivitySourceKey(`${left}:${right}`, count)
  const sent = buildPokeSentCopy(action, targetName, count)
  const received = buildPokeReceivedCopy(action, pokerName, count)
  await insertActivityEvent(dbClient, {
    userId: poker.id,
    kind: sent.kind,
    title: sent.title,
    detail: sent.detail,
    sourceKey,
    metadata: { peerUserId: target.id, peerHandle: target.handle?.trim() || undefined, peerName: targetName, pokeAction: action, pokeCount: count },
    href: memberActivityHref({ id: target.id, handle: target.handle }),
  })
  await insertActivityEvent(dbClient, {
    userId: target.id,
    kind: received.kind,
    title: received.title,
    detail: received.detail,
    sourceKey,
    metadata: { peerUserId: poker.id, peerHandle: poker.handle?.trim() || undefined, peerName: pokerName, pokeAction: action, pokeCount: count },
    href: memberActivityHref({ id: poker.id, handle: poker.handle }),
  })
}

export async function recordForumTopicOpenedEvent(
  dbClient: Db,
  userId: string,
  topic: {
    id: string
    title: string
    slug: string
    categorySlug: string
    categoryName: string
    mentionedHandles?: string[]
  }
): Promise<void> {
  if (!userId || !topic.id || !topic.slug || !topic.categorySlug) return
  const mentionedHandles = (topic.mentionedHandles ?? []).map((handle) => handle.trim()).filter(Boolean)
  const copy = buildForumTopicOpenedCopy(topic.title, topic.categoryName)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_FORUM_TOPIC_OPENED,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: forumTopicOpenedSourceKey(topic.id),
    metadata: {
      topicId: topic.id,
      topicSlug: topic.slug,
      topicTitle: topic.title,
      categorySlug: topic.categorySlug,
      categoryName: topic.categoryName,
      ...(mentionedHandles.length > 0 ? { mentionedHandles } : {}),
    },
    href: forumTopicHref(topic.categorySlug, topic.slug),
  })
}

export async function recordForumReplyPostedEvent(
  dbClient: Db,
  userId: string,
  reply: {
    postId: string
    topicId: string
    topicTitle: string
    topicSlug: string
    categorySlug: string
    categoryName: string
    mentionedHandles?: string[]
  }
): Promise<void> {
  if (!userId || !reply.postId || !reply.topicId || !reply.topicSlug || !reply.categorySlug) return
  const mentionedHandles = (reply.mentionedHandles ?? []).map((handle) => handle.trim()).filter(Boolean)
  const copy = buildForumReplyPostedCopy(reply.topicTitle, reply.categoryName)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: forumReplyPostedSourceKey(reply.postId),
    metadata: {
      postId: reply.postId,
      topicId: reply.topicId,
      topicSlug: reply.topicSlug,
      topicTitle: reply.topicTitle,
      categorySlug: reply.categorySlug,
      categoryName: reply.categoryName,
      ...(mentionedHandles.length > 0 ? { mentionedHandles } : {}),
    },
    href: forumTopicHref(reply.categorySlug, reply.topicSlug, reply.postId),
  })
}

export async function recordOracleConsultationMilestone(
  dbClient: Db,
  userId: string,
  consultationCount: number,
  threadId?: string
): Promise<void> {
  if (!userId || !isOracleConsultationMilestone(consultationCount)) return
  const copy = buildOracleMilestoneCopy(consultationCount)
  await insertActivityEvent(dbClient, {
    userId,
    kind: ACTIVITY_EVENT_KIND_ORACLE_MILESTONE,
    title: copy.title,
    detail: copy.detail,
    valueBadge: copy.valueBadge,
    sourceKey: oracleMilestoneSourceKey(consultationCount),
    metadata: {
      consultationCount,
      threadId,
    },
    href: '/oracle',
  })
}

export async function maybeRecordOracleConsultationMilestone(
  dbClient: Db,
  userId: string,
  threadId?: string
): Promise<void> {
  if (!userId) return
  const rows = await dbClient
    .select({ id: aiThreads.id })
    .from(aiThreads)
    .where(and(eq(aiThreads.userId, userId), eq(aiThreads.persona, 'oracle')))
  const consultationCount = Array.isArray(rows) ? rows.length : 0
  await recordOracleConsultationMilestone(dbClient, userId, consultationCount, threadId)
}

export async function deleteRoutineCompletedEvent(
  dbClient: Db,
  userId: string,
  taskKey: string,
  date: string
): Promise<void> {
  await dbClient
    .delete(activityEvents)
    .where(
      and(
        eq(activityEvents.userId, userId),
        or(
          eq(activityEvents.sourceKey, routineActivitySourceKey(taskKey, date)),
          eq(activityEvents.sourceKey, dayAlignedSourceKey(date)),
          like(activityEvents.sourceKey, `streak:%:${date}`)
        )
      )
    )
}

/** Public render data contains visuals only, matching db-services.ts without creating a circular import. */
const publicAvatarConfig = sql<LobsterAvatarConfig | null>`CASE WHEN ${profiles.avatarConfig} IS NULL THEN NULL ELSE (${profiles.avatarConfig} - 'accessory' - 'claws' - 'equipment') || jsonb_build_object('equipment', CASE WHEN ${profiles.equipmentVersion} = 1 THEN ${profiles.equippedAppearance} ELSE '{}'::jsonb END, 'stage', LEAST(4, GREATEST(1, ${profiles.stage}))) END`

export async function listActivityFeed(
  dbClient: Db,
  viewerId: string,
  query: ActivityFeedQuery = {},
  now = new Date()
): Promise<ActivityFeedPage> {
  const scope: ActivityFeedScope = query.scope === 'self' ? 'self' : 'circle'
  const filter: ActivityFeedFilter = query.filter ?? 'all'
  const limit = Math.min(Math.max(query.limit ?? DEFAULT_FEED_LIMIT, 1), MAX_FEED_LIMIT)
  const kindFilter = kindsForActivityFilter(filter)
  const cursor = query.cursor ? decodeActivityCursor(query.cursor) : null

  // Circle reads friends through a subquery so the feed never ships every friend id.
  const conditions = [
    scope === 'circle'
      ? sql`EXISTS (
          SELECT 1 FROM friendships f
          WHERE (f."userAId" = ${viewerId} AND f."userBId" = ${activityEvents.userId})
             OR (f."userBId" = ${viewerId} AND f."userAId" = ${activityEvents.userId})
        )`
      : eq(activityEvents.userId, viewerId),
  ]

  if (scope === 'circle') {
    conditions.push(inArray(activityEvents.visibility, ['friends', 'public']))
  }

  if (kindFilter && kindFilter.length > 0) {
    conditions.push(inArray(activityEvents.kind, kindFilter))
  }

  if (cursor) {
    const cursorDate = new Date(cursor.createdAt)
    conditions.push(
      or(
        lt(activityEvents.createdAt, cursorDate),
        and(eq(activityEvents.createdAt, cursorDate), lt(activityEvents.id, cursor.id))
      )!
    )
  }

  const records = await dbClient
    .select({
      id: activityEvents.id,
      userId: activityEvents.userId,
      kind: activityEvents.kind,
      title: activityEvents.title,
      detail: activityEvents.detail,
      valueBadge: activityEvents.valueBadge,
      visibility: activityEvents.visibility,
      href: activityEvents.href,
      metadata: activityEvents.metadata,
      createdAt: activityEvents.createdAt,
      actorHandle: profiles.handle,
      actorLarvaId: profiles.larvaId,
      actorStage: profiles.stage,
      actorAvatarConfig: publicAvatarConfig,
    })
    .from(activityEvents)
    .innerJoin(profiles, eq(activityEvents.userId, profiles.id))
    .where(and(...conditions))
    .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
    .limit(limit + 1)

  const rows = records || []
  const hasMore = rows.length > limit
  const pageRows = hasMore ? rows.slice(0, limit) : rows
  const events = pageRows.map((row) => toActivityEventView(row, now, viewerId))
  const last = pageRows[pageRows.length - 1]
  const nextCursor =
    hasMore && last
      ? encodeActivityCursor(
          (last.createdAt instanceof Date ? last.createdAt : new Date(last.createdAt)).toISOString(),
          last.id
        )
      : null

  return { events, nextCursor }
}

export async function listActivityEventsForUser(
  dbClient: Db,
  userId: string,
  limit = DEFAULT_STREAM_LIMIT,
  now = new Date()
): Promise<ActivityEventView[]> {
  const page = await listActivityFeed(
    dbClient,
    userId,
    { scope: 'self', filter: 'all', limit },
    now
  )
  return page.events
}
