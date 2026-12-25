import { and, gte, inArray, sql } from 'drizzle-orm'
import type { getDb } from '../../db'
import {
  activityEvents,
  arcadeRuns,
  dailyQuestionAttempts,
  forumPosts,
  forumTopics,
  forumVotes,
  friendRequests,
  friendships,
  gearUnlocks,
  gemTransactions,
  memberBonds,
  moltmatchSwipes,
  notifications,
  pokes,
  profiles,
} from '../../db/schema'

type DbClient = ReturnType<typeof getDb>

/**
 * Move everything a simulated tick just wrote back in time so it lands at `at`.
 *
 * The engine writes rows with the database default (`now`). After a tick commits, rows
 * created since `since` that belong to simulated members are shifted back by
 * `finishedAt - at`, which keeps their order and puts the whole tick at or before `at`.
 * Real members' rows are never touched: every table is filtered by simulated user ids.
 */
export async function backdateSimulationTick(
  dbClient: DbClient,
  input: { since: Date; at: Date; finishedAt?: Date; simulatedIds: string[] }
) {
  const finishedAt = input.finishedAt ?? new Date()
  const shiftMs = finishedAt.getTime() - input.at.getTime()
  if (shiftMs <= 0 || input.simulatedIds.length === 0) return { shiftedMs: 0 }

  const shift = sql`make_interval(secs => ${shiftMs / 1000})`
  const ids = input.simulatedIds
  const since = input.since

  await dbClient
    .update(forumTopics)
    .set({
      createdAt: sql`${forumTopics.createdAt} - ${shift}`,
      lastReplyAt: sql`${forumTopics.lastReplyAt} - ${shift}`,
    })
    .where(and(gte(forumTopics.createdAt, since), inArray(forumTopics.userId, ids)))

  // Existing threads that simulated members replied to during the tick.
  await dbClient
    .update(forumTopics)
    .set({ lastReplyAt: sql`${forumTopics.lastReplyAt} - ${shift}` })
    .where(
      and(
        gte(forumTopics.lastReplyAt, since),
        sql`${forumTopics.createdAt} < ${since}`,
        sql`exists (select 1 from ${forumPosts} where ${forumPosts.topicId} = ${forumTopics.id} and ${forumPosts.createdAt} >= ${since} and ${inArray(forumPosts.userId, ids)})`
      )
    )

  await dbClient
    .update(forumPosts)
    .set({ createdAt: sql`${forumPosts.createdAt} - ${shift}` })
    .where(and(gte(forumPosts.createdAt, since), inArray(forumPosts.userId, ids)))

  await dbClient
    .update(forumVotes)
    .set({ createdAt: sql`${forumVotes.createdAt} - ${shift}` })
    .where(and(gte(forumVotes.createdAt, since), inArray(forumVotes.userId, ids)))

  await dbClient
    .update(activityEvents)
    .set({ createdAt: sql`${activityEvents.createdAt} - ${shift}` })
    .where(and(gte(activityEvents.createdAt, since), inArray(activityEvents.userId, ids)))

  await dbClient
    .update(notifications)
    .set({ createdAt: sql`${notifications.createdAt} - ${shift}` })
    .where(and(gte(notifications.createdAt, since), inArray(notifications.actorUserId, ids)))

  await dbClient
    .update(friendRequests)
    .set({ createdAt: sql`${friendRequests.createdAt} - ${shift}` })
    .where(and(gte(friendRequests.createdAt, since), inArray(friendRequests.senderId, ids)))

  await dbClient
    .update(moltmatchSwipes)
    .set({ createdAt: sql`${moltmatchSwipes.createdAt} - ${shift}` })
    .where(and(gte(moltmatchSwipes.createdAt, since), inArray(moltmatchSwipes.viewerId, ids)))

  await dbClient
    .update(friendships)
    .set({ createdAt: sql`${friendships.createdAt} - ${shift}` })
    .where(and(gte(friendships.createdAt, since), inArray(friendships.userAId, ids), inArray(friendships.userBId, ids)))

  await dbClient
    .update(memberBonds)
    .set({ createdAt: sql`${memberBonds.createdAt} - ${shift}` })
    .where(and(gte(memberBonds.createdAt, since), inArray(memberBonds.fromUserId, ids)))

  // Newly spawned acolytes: backdate the join date too.
  await dbClient
    .update(profiles)
    .set({ createdAt: sql`${profiles.createdAt} - ${shift}` })
    .where(and(gte(profiles.createdAt, since), inArray(profiles.id, ids)))

  await dbClient
    .update(gemTransactions)
    .set({ createdAt: sql`${gemTransactions.createdAt} - ${shift}` })
    .where(and(gte(gemTransactions.createdAt, since), inArray(gemTransactions.userId, ids)))

  await dbClient
    .update(gearUnlocks)
    .set({ createdAt: sql`${gearUnlocks.createdAt} - ${shift}` })
    .where(and(gte(gearUnlocks.createdAt, since), inArray(gearUnlocks.userId, ids)))

  await dbClient
    .update(arcadeRuns)
    .set({
      startedAt: sql`${arcadeRuns.startedAt} - ${shift}`,
      finishedAt: sql`${arcadeRuns.finishedAt} - ${shift}`,
    })
    .where(and(gte(arcadeRuns.finishedAt, since), inArray(arcadeRuns.userId, ids)))

  await dbClient
    .update(pokes)
    .set({ updatedAt: sql`${pokes.updatedAt} - ${shift}` })
    .where(and(gte(pokes.updatedAt, since), inArray(pokes.lastPokerId, ids)))

  await dbClient
    .update(dailyQuestionAttempts)
    .set({ answeredAt: sql`${dailyQuestionAttempts.answeredAt} - ${shift}` })
    .where(and(gte(dailyQuestionAttempts.answeredAt, since), inArray(dailyQuestionAttempts.userId, ids)))

  return { shiftedMs: shiftMs }
}
