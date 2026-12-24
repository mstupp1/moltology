import { validateCharacterPlacements, type CharacterPlacement } from '../character-appearance'
import { getEquipmentVisual } from '../avatar/equipment'
import { characterStage, parseLobsterAvatarConfig, type LobsterAvatarConfig } from '../lobster-avatar'
import { z } from 'zod'
import type { JWTPayload } from 'jose'
import {
  DISABLED_REMOTE_INBOX_MARK_READ,
  isRemoteInboxEnabled,
} from '../notifications-refresh'
import { changelogs, profiles, users, userStats, routines, routineCompletions, routineDaySummaries, routineStreakCarries, practiceDaySchedules, blogPosts, blogComments, forumCategories, forumTopics, forumPosts, forumVotes, forumReports, forumTopicVisits, forumBoardVisits, leads, userGearItems, friendRequests, friendships, suggestionDismissals, memberBonds, notifications, xpTransactions, type NotificationKind, type NotificationPayload } from '../../db/schema'
import { getDb } from '../../db'
import { eq, desc, like, or, sql, and, asc, ne, ilike, inArray, notInArray, isNull, lte, getTableColumns } from 'drizzle-orm'
import { union } from 'drizzle-orm/pg-core'
import { MIN_PRACTICE_DAYS, normalizeSchedule, practiceDayChecker, isValidPracticeDays, type PracticeSchedule } from '../practice-days'
import { MAX_PAGE_SIZE, PAGE_SIZES, clampOffset, clampPageSize, nextOffsetFor, takePage } from '../pagination'
import { olderThanRow } from './keyset'
import type { ChangelogEntry } from '../changelogs-data'
import { tryCheckGemMilestones } from './gems'
import { getPokeState } from './pokes'
import { GEAR_CATALOG, STARTER_EQUIPMENT_CATALOG_IDS, gearCatalogRow } from '../equipment-seed-data'
import { ensureGearCatalog } from './gear-catalog'
import { guestStarterItems } from '../guest-character'
import { resolveWriteAuth } from './write-auth'
import { ensureUserProfile } from '../user-sync'
import {
  MEMBER_SEARCH_LIMIT,
  MEMBER_SEARCH_MIN_CHARS,
  rankMemberSearchResults,
  sanitizeMemberSearchQuery,
} from '../member-search'
import {
  HANDLE_CHANGE_COOLDOWN_MS,
  HANDLE_TAKEN_MESSAGE,
  formatHandleCooldownError,
  getHandleChangeCooldown,
  isUniqueViolation,
  normalizeHandleForCompare,
  parseMemberHandle,
  pickProfileForRouteKey,
  resolveMemberPublicName,
} from '../member-handle'
import { INITIAL_BLOG_POSTS } from '../blog-data'
import type { BlogPostData } from '../blog-data'
import { getCategoryBgImage } from '../forum-seed-data'
import {
  FORUM_LOCKED_ERROR,
  FORUM_STAFF_BOARD_ERROR,
  validateForumContent,
} from '../community-rules'
import {
  FORUM_QUARANTINE_ERROR,
  forumTopicQualityFields,
  screenForumSubmission,
  visibleInHotFeed,
  type ForumSubmission,
} from '../quality/forum-gate'
import {
  slugifyForumTitle,
  compareHot,
  FORUM_REPLY_MAX_DEPTH,
  type ForumReplySort,
  toForumIso,
  visibleForumContent,
  forumCategoryLookupSlugs,
  forumCategorySlugsMatch,
  isForumStaffBoard,
  escapeLikePattern,
  forumTopicPreview,
  FORUM_HOT_CANDIDATE_POOL,
  FORUM_TOPIC_LIST_LIMIT,
  FORUM_TOPIC_PREVIEW_CHARS,
  tameForumTitle,
} from '../forum-utils'
import {
  topicHasUnreadActivity,
  type ForumVisitMaps,
} from '../forum-visits'
import { FORUM_REPORT_COPY, forumReportReasonLabel, validateForumReportInput } from '../forum-reports'
import { isAdmin } from '../permissions'
import { assertCanReply, assertCanStartTopic, loadForumStanding } from './forum-standing'
import { shouldSinkReply, type ForumStandingDecision } from '../forum-standing'
import { getAbsoluteAssetUrl, getMediaPath } from '../assets'
import { GUIDE_PDF_KEY } from '../guide-pdf'
import { AVATAR_STORED_OPTIONAL_KEYS, avatarConfigShape } from '../avatar/config-schema'
import {
  CANONICAL_ALIGNMENT_TASKS,
  TOTAL_ALIGNMENT_TASKS,
  mergeCompletions,
  ALIGNMENT_HISTORY_DAYS,
  computeStreakWithCarry,
  shiftDays,
  localDateString,
  isAlignmentDateWritable,
  type AlignmentTaskItem,
} from '../alignment-tasks'
import {
  XP_CONFIG,
  STAGE_THRESHOLDS,
  calculateStage,
  calculateProgression,
  getStreakMilestoneBonus,
  type ProgressionState,
} from '../progression'
import { resolveVectorBase } from '../vectors'
import {
  VAULT_SIZE,
  computeLoadoutTotals,
  planGearMove,
  isLookSlot,
  normalizeEquipSlot,
  toCatalogRef,
  EQUIP_SLOT_IDS,
  type CatalogRef,
  type ChassisLoadoutPayload,
  type GearItemState,
  type LoadoutTotals,
  type MoveTarget,
  type EquipSlotId,
} from '../chassis-loadout'


import { verifyTurnstileToken } from './turnstile'
import { assertForumWriteLimit } from './forum-write-limit'
import { moltmaxLabelsForScore } from '../moltmax-quiz'
import { LEAD_CAPTURE_TURNSTILE_ACTION } from '../lead-capture'
import {
  ACTIVITY_FEED_FILTER_IDS,
  type ActivityFeedFilter,
} from '../activity-events'
import {
  deleteRoutineCompletedEvent,
  listActivityEventsForUser,
  listActivityFeed,
  recordConnectionAcceptedEvents,
  recordDayAlignedEvent,
  recordForumReplyPostedEvent,
  recordForumTopicOpenedEvent,
  recordRoutineCompletedEvent,
  recordStageReachedEvent,
  recordStreakMilestoneEvent,
} from './activity-log'
import {
  assertCanSendFriendRequest,
  presentFriendNotification,
  canTransitionFriendRequest,
  getStageLabel,
  normalizeFriendPair,
  toMemberSummary,
  SYNAPTIC_NEARBY_LIMIT,
  type ConnectionsListView,
  type MemberSearchResult,
  type PublicProfileView,
  type PublicProfileBond,
  type RelationshipState,
} from '../connections'
import {
  presentBondLabel,
  presentJoinStory,
} from '../simulation-social'
import {
  countUnreadNotifications,
  friendAcceptedSourceKey,
  friendRejectedSourceKey,
  friendRequestSourceKey,
  presentNotificationView,
  type NotificationView,
} from '../notifications'
import {
  extractMentionHandles,
  forumMentionSourceKey,
  presentForumMentionNotification,
} from '../forum-mentions'
import {
  forumReplySourceKey,
  presentForumReplyNotification,
  type ForumReplyTarget,
} from '../forum-replies'

/** Public render data contains visuals only, never inventory instances or vault contents. */
export const publicAvatarConfig = sql<LobsterAvatarConfig | null>`CASE WHEN ${profiles.avatarConfig} IS NULL THEN NULL ELSE (${profiles.avatarConfig} - 'accessory' - 'claws' - 'equipment') || jsonb_build_object('equipment', CASE WHEN ${profiles.equipmentVersion} = 1 THEN ${profiles.equippedAppearance} ELSE '{}'::jsonb END, 'stage', LEAST(4, GREATEST(1, ${profiles.stage}))) END`
function withCharacterAppearance<
  T extends { avatarConfig?: unknown; equipmentVersion?: number; equippedAppearance?: unknown; stage?: number | null },
>(profile: T) {
  const config = parseLobsterAvatarConfig(profile.avatarConfig)
  return {
    ...profile,
    avatarConfig: config
      ? {
          ...config,
          accessory: undefined,
          claws: undefined,
          stage: characterStage(profile.stage),
          equipment:
            profile.equipmentVersion === 1
              ? ((profile.equippedAppearance ??
                  {}) as import('../character-appearance').EquippedAppearance)
              : {},
        }
      : null,
  }
}

type Db = ReturnType<typeof getDb>


interface AuthUser extends JWTPayload {
  id?: string
}

interface ServerFnContext {
  user?: AuthUser | null
  token?: string | null
  db?: Db
}

interface ServerFnArgs<TData = any> {
  data?: TData
  context?: any
}

const toChangelogEntry = (r: {
  id: string
  slug: string
  version: string
  title: string
  category: string
  tags?: any
  summary: string
  content: string
  isPublished: boolean
  releasedAt: Date | null
  createdAt: Date | null
}): ChangelogEntry => ({
  id: r.id,
  slug: r.slug,
  version: r.version,
  title: r.title,
  category: r.category,
  tags: Array.isArray(r.tags) ? r.tags : [],
  summary: r.summary,
  content: r.content,
  isPublished: r.isPublished,
  releasedAt: r.releasedAt ? new Date(r.releasedAt).toISOString() : new Date().toISOString(),
  createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
})

/**
 * Server Function: Get published changelogs directly from the database (authoritative).
 * No static seed fallback: an unreachable/empty DB returns an empty array and logs an
 * error so misconfigurations are surfaced instead of masquerading as seed data.
 */
export const getPublicChangelogsHandler = async ({ context }: ServerFnArgs) => {
  const dbClient = context?.db || getDb()
  try {
    const records = await dbClient
      .select()
      .from(changelogs)
      .where(eq(changelogs.isPublished, true))
      .orderBy(desc(changelogs.releasedAt))

    return (records || []).map(toChangelogEntry)
  } catch (error) {
    console.error('[ServerFn getPublicChangelogsFn] DB query failed:', error)
    return []
  }
}


/**
 * Server Function: Get a single published changelog entry by its slug.
 */
export const getChangelogBySlugHandler = async ({ data, context }: ServerFnArgs<string>) => {
  const dbClient = context?.db || getDb()
  const slug = data
  if (!slug) return null

  try {
    const [record] = await dbClient
      .select()
      .from(changelogs)
      .where(and(eq(changelogs.slug, slug), eq(changelogs.isPublished, true)))
      .limit(1)

    return record ? toChangelogEntry(record) : null
  } catch (error) {
    console.error('[ServerFn getChangelogBySlugFn] DB query failed:', error)
    return null
  }
}


/**
 * Server Function: Get authenticated user profile.
 * Accepts optional Neon JWT in `data.token` when cookies are unavailable.
 */
export async function getUserProfileHandler({ data, context }: ServerFnArgs<{ token?: string; userId?: string }>) {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return null

  const healed = await ensureUserProfile(auth.userId)
  if (healed) return withCharacterAppearance(healed)

  const [profileRecord] = await auth.dbClient
    .select()
    .from(profiles)
    .where(eq(profiles.id, auth.userId))
    .limit(1)

  return profileRecord ? withCharacterAppearance(profileRecord) : null
}


const claimMemberHandleSchema = z.object({
  handle: z.string(),
  token: z.string().optional(),
  userId: z.string().optional(),
})

export type ClaimMemberHandleInput = z.input<typeof claimMemberHandleSchema>

export async function claimMemberHandleHandler({
  data,
  context,
}: ServerFnArgs<ClaimMemberHandleInput>) {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required to claim a designation.')
  }

  const parsed = parseMemberHandle(data?.handle)
  if (!parsed.ok) {
    throw new Error(parsed.message)
  }

  const { userId, dbClient } = auth
  const [current] = await dbClient
    .select({
      handle: profiles.handle,
      larvaId: profiles.larvaId,
      handleChangedAt: profiles.handleChangedAt,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  if (!current) {
    throw new Error('Could not save username. Try again.')
  }

  const currentHandle = current.handle?.trim() || null
  if (currentHandle === parsed.handle) {
    return {
      handle: currentHandle,
      displayName: resolveMemberPublicName({
        userId,
        handle: currentHandle,
        larvaId: current.larvaId,
      }),
      larvaId: current.larvaId,
      handleChangedAt: current.handleChangedAt ?? null,
    }
  }

  const isRename = currentHandle !== null
  const now = new Date()
  if (isRename) {
    const cooldown = getHandleChangeCooldown(current.handleChangedAt, now)
    if (cooldown.locked) {
      throw new Error(formatHandleCooldownError(cooldown.nextChangeAt))
    }
  }

  const [taken] = await dbClient
    .select({ id: profiles.id })
    .from(profiles)
    .where(
      and(
        sql`lower(${profiles.handle}) = ${parsed.handle.toLowerCase()}`,
        ne(profiles.id, userId),
      ),
    )
    .limit(1)

  if (taken) {
    throw new Error(HANDLE_TAKEN_MESSAGE)
  }

  try {
    const cooldownCutoff = new Date(now.getTime() - HANDLE_CHANGE_COOLDOWN_MS)
    const updateCondition = isRename
      ? and(
          eq(profiles.id, userId),
          or(isNull(profiles.handleChangedAt), lte(profiles.handleChangedAt, cooldownCutoff)),
        )
      : and(eq(profiles.id, userId), sql`nullif(btrim(${profiles.handle}), '') is null`)

    const [updated] = await dbClient
      .update(profiles)
      .set({
        handle: parsed.handle,
        ...(isRename ? { handleChangedAt: now } : {}),
        updatedAt: now,
      })
      .where(updateCondition)
      .returning()

    if (!updated) {
      const [latest] = await dbClient
        .select({ handleChangedAt: profiles.handleChangedAt })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1)
      const latestCooldown = getHandleChangeCooldown(latest?.handleChangedAt, now)
      if (latestCooldown.locked) {
        throw new Error(formatHandleCooldownError(latestCooldown.nextChangeAt))
      }
      throw new Error('Could not save username. Try again.')
    }

    const { tryQualifyReferral } = await import('./referrals')
    await tryQualifyReferral(dbClient, userId)

    await tryCheckGemMilestones(dbClient, userId)

    return {
      handle: updated.handle,
      displayName: resolveMemberPublicName({
        userId,
        handle: updated.handle,
        larvaId: updated.larvaId,
      }),
      larvaId: updated.larvaId,
      handleChangedAt: updated.handleChangedAt ?? null,
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new Error(HANDLE_TAKEN_MESSAGE)
    }
    throw error
  }
}


/**
 * Server Function: Get authenticated user stats.
 */
export const getUserStatsHandler = async ({ data, context }: ServerFnArgs<{ token?: string }>) => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return null

  const [stats] = await auth.dbClient
    .select()
    .from(userStats)
    .where(eq(userStats.userId, auth.userId))
    .limit(1)

  return stats || null
}


interface UserStatsInput {
  pincerTorque?: number
  shellHardness?: number
  processingPower?: number
  durability?: number
  clawStrength?: number
  socialDetachmentIndex?: number
  submergenceDepthRating?: number
  moltmaxScore?: number
  moltmaxClearance?: string
  moltmaxStage?: string
  moltmaxDimensionScores?: Record<string, number>
  /** Save the audit only when the member has none yet (claiming a guest audit that was never asked to be saved). */
  onlyIfNoAudit?: boolean
  token?: string
  userId?: string
}

/**
 * Server Function: Update authenticated user stats with input validation.
 * Returns undefined when `onlyIfNoAudit` is set and the member already has an audit.
 */
export const updateUserStatsHandler = async ({ data, context }: ServerFnArgs<UserStatsInput>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to update stats.')
  const { userId, dbClient } = auth

  await dbClient
    .insert(userStats)
    .values({ userId })
    .onConflictDoNothing()

  const input = data ?? {}
  // Clearance and stage labels are derived from the score here, never taken from the client.
  const { token: _token, userId: _userId, moltmaxClearance: _clearance, moltmaxStage: _stage, onlyIfNoAudit, ...statsFields } = input
  const labels = statsFields.moltmaxScore === undefined ? null : moltmaxLabelsForScore(statsFields.moltmaxScore)
  const statsData = labels
    ? { ...statsFields, moltmaxClearance: labels.clearance, moltmaxStage: labels.stage, moltmaxCompletedAt: new Date() }
    : statsFields
  const ownRow = eq(userStats.userId, userId)
  const [updated] = await dbClient
    .update(userStats)
    .set({ ...statsData, updatedAt: new Date() })
    .where(onlyIfNoAudit ? and(ownRow, isNull(userStats.moltmaxCompletedAt)) : ownRow)
    .returning()

  if (labels && updated) await tryCheckGemMilestones(dbClient, userId)
  return updated
}


interface GetAIThreadsInput {
  userId?: string
  token?: string
}

/**
 * Server Function: Fetch the authenticated user's AI conversation threads.
 * Identity is the verified JWT only — never a client-supplied userId.
 */
export const getAIThreadsHandler = async ({ data, context }: ServerFnArgs<GetAIThreadsInput>) => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return []
  try {
    const { getUserAIThreads } = await import('../ai/service')
    return await getUserAIThreads(auth.userId)
  } catch (err) {
    console.warn('[getAIThreadsFn] DB query error:', err)
    return []
  }
}


interface GetAIMessagesInput {
  threadId: string
  userId?: string
  token?: string
  /** Newest messages to return (oldest first). Omit for the whole thread. */
  limit?: number
  /** Message id: return only messages older than this one. */
  before?: string
}

/**
 * Server Function: Fetch messages for a thread the authenticated user owns.
 */
export const getAIMessagesHandler = async ({ data, context }: ServerFnArgs<GetAIMessagesInput>) => {
  if (!data?.threadId) return []
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return []
  try {
    const { getAIThreadMessages } = await import('../ai/service')
    const msgs =
      data.limit || data.before
        ? await getAIThreadMessages(data.threadId, auth.userId, {
            limit: clampPageSize(data.limit, PAGE_SIZES.oracleMessages),
            before: data.before,
          })
        : await getAIThreadMessages(data.threadId, auth.userId)
    return msgs.map((m: any) => ({
      id: m.id,
      threadId: m.threadId,
      userId: m.userId,
      role: m.role,
      content: m.content,
      // Skill labels and read cards live in parts; without them a reloaded reply loses both.
      parts: m.parts ?? null,
      createdAt: m.createdAt,
    }))
  } catch (err) {
    console.warn('[getAIMessagesFn] DB query error:', err)
    return []
  }
}


interface CreateAIThreadInput {
  title?: string
  persona?: string
  token?: string
}

/**
 * Server Function: Create a new AI conversation thread.
 */
export const createAIThreadHandler = async ({ data, context }: ServerFnArgs<CreateAIThreadInput>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated')
  const { createAIThread } = await import('../ai/service')
  return await createAIThread({
    userId: auth.userId,
    title: data?.title || 'Ascendance Consultation',
    persona: data?.persona || 'oracle',
  })
}


const serializeAIThread = (thread: any) =>
  thread
    ? {
        id: thread.id,
        title: thread.title,
        pinnedAt: thread.pinnedAt ?? null,
        archivedAt: thread.archivedAt ?? null,
        createdAt: thread.createdAt,
        updatedAt: thread.updatedAt,
      }
    : null

interface MutateAIThreadInput {
  threadId: string
  token?: string
}

/**
 * Server Function: Pin or unpin an AI conversation thread.
 */
export const pinAIThreadHandler = async ({
  data,
  context,
}: ServerFnArgs<MutateAIThreadInput & { pinned: boolean }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated')
  if (!data?.threadId) throw new Error('Thread not found')
  const { pinAIThread } = await import('../ai/service')
  const thread = await pinAIThread(auth.userId, data.threadId, data.pinned)
  if (!thread) throw new Error('Thread not found')
  return { thread: serializeAIThread(thread) }
}


/**
 * Server Function: Archive or unarchive an AI conversation thread.
 */
export const archiveAIThreadHandler = async ({
  data,
  context,
}: ServerFnArgs<MutateAIThreadInput & { archived: boolean }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated')
  if (!data?.threadId) throw new Error('Thread not found')
  const { archiveAIThread } = await import('../ai/service')
  const thread = await archiveAIThread(auth.userId, data.threadId, data.archived)
  if (!thread) throw new Error('Thread not found')
  return { thread: serializeAIThread(thread) }
}


/**
 * Server Function: Rename an AI conversation thread.
 */
export const renameAIThreadHandler = async ({
  data,
  context,
}: ServerFnArgs<MutateAIThreadInput & { title: string }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated')
  if (!data?.threadId || !data.title) throw new Error('Thread not found')
  const { renameAIThread } = await import('../ai/service')
  const thread = await renameAIThread(auth.userId, data.threadId, data.title)
  if (!thread) throw new Error('Thread not found')
  return { thread: serializeAIThread(thread) }
}


/**
 * Server Function: Permanently delete an AI conversation thread (messages cascade).
 */
export const deleteAIThreadHandler = async ({ data, context }: ServerFnArgs<MutateAIThreadInput>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated')
  if (!data?.threadId) throw new Error('Thread not found')
  const { deleteAIThread } = await import('../ai/service')
  const ok = await deleteAIThread(auth.userId, data.threadId)
  if (!ok) throw new Error('Thread not found')
  return { ok: true }
}


/**
 * Server Function: Get all published blog posts from database or fallback to seed data.
 *
 * Listings never need article bodies, and the bodies are most of the table's bytes, so
 * `content` is left empty here. Readers load the full post with getBlogPostBySlugFn.
 */
export const getBlogPostsHandler = async ({ context }: ServerFnArgs) => {
  const dbClient = context?.db || getDb()
  try {
    const { content: _content, ...listingColumns } = getTableColumns(blogPosts)
    const records = await dbClient
      .select(listingColumns)
      .from(blogPosts)
      .where(eq(blogPosts.isPublished, true))
      .orderBy(desc(blogPosts.publishedAt))

    if (records.length > 0) {
      return records.map((r: any) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        summary: r.summary,
        content: '',
        coverImageUrl: getMediaPath(r.coverImageUrl || 'images/ai_learning_ascension_cover.jpg'),
        authorName: r.authorName,
        authorAvatar: r.authorAvatar,
        authorRole: r.authorRole || 'Stage 4 Ascendant',
        category: r.category,
        tags: (r.tags as string[]) || [],
        readTimeMinutes: r.readTimeMinutes,
        views: r.views ?? 0,
        likes: r.likes ?? 0,
        isFeatured: r.isFeatured ?? false,
        isPublished: r.isPublished,
        publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : new Date().toISOString(),
      }))
    }
  } catch (err) {
    console.warn('[getBlogPostsFn] Error loading from DB, using fallback blog data:', err)
  }
  return INITIAL_BLOG_POSTS
}


/**
 * Server Function: Get single blog post by slug.
 */
export const getBlogPostBySlugHandler = async ({ data: slug, context }: ServerFnArgs<string>) => {
  if (!slug) return null
  const dbClient = context?.db || getDb()
  try {
    const records = await dbClient
      .select()
      .from(blogPosts)
      .where(and(eq(blogPosts.slug, slug), eq(blogPosts.isPublished, true)))
      .limit(1)

    if (records.length > 0) {
      const r = records[0]
      return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        summary: r.summary,
        content: r.content,
        coverImageUrl: getMediaPath(r.coverImageUrl || 'images/ai_learning_ascension_cover.jpg'),
        authorName: r.authorName,
        authorAvatar: r.authorAvatar,
        authorRole: r.authorRole || 'Stage 4 Ascendant',
        category: r.category,
        tags: (r.tags as string[]) || [],
        readTimeMinutes: r.readTimeMinutes,
        views: r.views ?? 0,
        likes: r.likes ?? 0,
        isFeatured: r.isFeatured ?? false,
        isPublished: r.isPublished,
        publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : new Date().toISOString(),
      }
    }
  } catch (err) {
    console.warn(`[getBlogPostBySlugFn] Error loading post ${slug} from DB, fallback checking:`, err)
  }

  const fallback = INITIAL_BLOG_POSTS.find((p) => p.slug === slug && p.isPublished === true)
  return fallback ?? null
}


/**
 * Server Function: Increment blog post view count.
 */
export const incrementBlogPostViewsHandler = async ({ data: slug, context }: ServerFnArgs<string>) => {
  if (!slug) return null
  const dbClient = context?.db || getDb()
  try {
    // One atomic statement, so concurrent readers do not overwrite each other's count.
    const [updated] = await dbClient
      .update(blogPosts)
      .set({ views: sql`${blogPosts.views} + 1` })
      .where(and(eq(blogPosts.slug, slug), eq(blogPosts.isPublished, true)))
      .returning({ views: blogPosts.views })
    if (updated) return updated.views
  } catch (err) {
    console.warn(`[incrementBlogPostViewsFn] Failed to increment views for ${slug}:`, err)
  }
  return null
}


export interface BlogCommentEntry {
  id: string
  postId: string
  userId: string | null
  authorName: string
  authorAvatar: string
  authorStage: number
  /** Public handle, so the name can link to the member's profile. */
  authorHandle?: string | null
  /** Public character setup, so the row can show the member's 3D portrait. */
  authorAvatarConfig?: LobsterAvatarConfig | null
  content: string
  createdAt: string
}

export interface CreateBlogCommentInput {
  postId: string
  content: string
  userId?: string
  token?: string
  turnstileToken?: string
}

/**
 * Server Function: Get comments for a blog post.
 */
export interface GetBlogCommentsInput {
  postId: string
  /** Newest comments to return. Omit for every comment. */
  limit?: number
  /** Comment id: return only comments older than this one. */
  before?: string
}

export const getBlogCommentsHandler = async ({
  data,
  context,
}: ServerFnArgs<string | GetBlogCommentsInput>): Promise<BlogCommentEntry[]> => {
  const input: GetBlogCommentsInput = typeof data === 'string' ? { postId: data } : (data ?? { postId: '' })
  const postId = input.postId
  if (!postId) return []
  const dbClient = context?.db || getDb()
  try {
    const records = await dbClient
      .select({
        id: blogComments.id,
        postId: blogComments.postId,
        userId: blogComments.userId,
        authorName: blogComments.authorName,
        authorAvatar: blogComments.authorAvatar,
        content: blogComments.content,
        createdAt: blogComments.createdAt,
        profileStage: profiles.stage,
        profileHandle: profiles.handle,
        profileLarvaId: profiles.larvaId,
        profileAvatarConfig: publicAvatarConfig,
      })
      .from(blogComments)
      .leftJoin(profiles, eq(blogComments.userId, profiles.id))
      .where(
        and(
          eq(blogComments.postId, postId),
          input.before ? olderThanRow(blogComments, blogComments.createdAt, blogComments.id, input.before) : undefined,
        ),
      )
      .orderBy(desc(blogComments.createdAt), desc(blogComments.id))
      .limit(input.limit ? clampPageSize(input.limit, PAGE_SIZES.blogComments) : MAX_PAGE_SIZE * 10)

    return records.map((r: any) => ({
      id: r.id,
      postId: r.postId,
      userId: r.userId,
      authorName: resolveMemberPublicName({
        userId: r.userId,
        handle: r.profileHandle,
        larvaId: r.profileLarvaId ?? r.authorName,
      }),
      authorAvatar: r.authorAvatar,
      authorStage: r.profileStage ?? 1,
      authorHandle: r.profileHandle ?? null,
      authorAvatarConfig: r.profileAvatarConfig ?? null,
      content: r.content,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }))
  } catch (err) {
    console.warn(`[getBlogCommentsFn] Error loading comments for postId ${postId}:`, err)
    return []
  }
}


/**
 * Server Function: Create a blog comment (Authenticated registered users only).
 */
export const createBlogCommentHandler = async ({ data, context }: ServerFnArgs<CreateBlogCommentInput>): Promise<BlogCommentEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be registered and logged in to post comments.')
  }
  const { userId, dbClient, payload } = auth

  if (!data?.postId || !data?.content) {
    throw new Error('Invalid input: Post ID and comment content are required.')
  }

  // The comment form always sends a Turnstile token, so a missing one is treated as a bot.
  const verification = await verifyTurnstileToken({
    token: data.turnstileToken,
    expectedAction: 'blog_comment',
  })
  if (!verification.success) {
    throw new Error(verification.errorMessage || 'Bot verification check failed.')
  }

  // Guardrail 1: Clean & sanitize input
  const sanitizedContent = data.content.trim().replace(/<[^>]*>?/gm, '')

  // Validation: Length
  if (sanitizedContent.length < 3) {
    throw new Error('Comment must be at least 3 characters long.')
  }
  if (sanitizedContent.length > 1000) {
    throw new Error('Comment cannot exceed 1000 characters.')
  }

  // Toxicity / link spam filter
  const prohibitedPatterns = [/http:\/\//i, /https:\/\//i, /free money/i, /crypto scam/i]
  for (const pattern of prohibitedPatterns) {
    if (pattern.test(sanitizedContent)) {
      throw new Error('Your comment contains restricted external links or promotional content.')
    }
  }

  const [post] = await dbClient
    .select({ id: blogPosts.id })
    .from(blogPosts)
    .where(and(eq(blogPosts.id, data.postId), eq(blogPosts.isPublished, true)))
    .limit(1)
  if (!post) {
    throw new Error('This post is no longer available.')
  }

  // Comments share the forum's per-member write budget and moderation gate.
  await assertForumWriteLimit(userId)
  await requirePublishableForumPost({ body: sanitizedContent })

  const [userProfile] = await dbClient
    .select({
      handle: profiles.handle,
      larvaId: profiles.larvaId,
      stage: profiles.stage,
      avatarConfig: publicAvatarConfig,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  const authorName = resolveMemberPublicName({
    userId,
    handle: userProfile?.handle,
    larvaId: userProfile?.larvaId,
  })
  const authorAvatar = '/images/stage1_larva.png'

  const [inserted] = await dbClient
    .insert(blogComments)
    .values({
      postId: data.postId,
      userId: userId,
      authorName,
      authorAvatar,
      content: sanitizedContent,
    })
    .returning()

  return {
    id: inserted.id,
    postId: inserted.postId,
    userId: inserted.userId,
    authorName: inserted.authorName,
    authorAvatar: inserted.authorAvatar,
    authorStage: userProfile?.stage ?? 1,
    authorHandle: userProfile?.handle ?? null,
    authorAvatarConfig: userProfile?.avatarConfig ?? null,
    content: inserted.content,
    createdAt: inserted.createdAt ? new Date(inserted.createdAt).toISOString() : new Date().toISOString(),
  }
}



// ==========================================
// FORUM / COMMUNITY CORE SERVER FUNCTIONS
// ==========================================

export interface ForumCategoryEntry {
  id: string
  slug: string
  name: string
  description: string
  icon: string
  color: string
  sortOrder: number
  topicCount: number
  bgImage?: string
  /** Signed-in only: topics with activity after the member last looked. */
  unreadCount?: number
}

export interface ForumTopicEntry {
  id: string
  categoryId: string
  categorySlug?: string
  categoryName?: string
  categoryColor?: string
  userId: string | null
  authorName: string
  authorHandle?: string | null
  authorAvatar: string
  authorAvatarConfig?: any | null
  authorStage: number
  title: string
  slug: string
  content: string
  isPinned: boolean
  isLocked: boolean
  views: number
  repliesCount: number
  upvotes: number
  lastReplyAt: string
  createdAt: string
  updatedAt?: string
  deletedAt?: string | null
  voted?: boolean
  /** Signed-in only: new activity since this member last opened the thread. */
  unread?: boolean
}

export interface ForumPostEntry {
  id: string
  topicId: string
  parentId: string | null
  userId: string | null
  authorName: string
  authorHandle?: string | null
  authorAvatar: string
  authorAvatarConfig?: any | null
  authorStage: number
  content: string
  upvotes: number
  createdAt: string
  updatedAt?: string
  deletedAt?: string | null
  voted?: boolean
  /** Low-signal reply: sorts last and renders collapsed. */
  sunk?: boolean
}

/**
 * Resolves the signed-in member for forum reads (unread + visit persist).
 * Uses resolveWriteAuth so `data.token` still hydrates when middleware
 * context has no user — the same path vote writes already take.
 */
async function resolveForumReaderId(
  data?: { userId?: string; token?: string; publicOnly?: boolean } | null,
  context?: ServerFnContext,
): Promise<string | null> {
  if (data?.publicOnly === true) return null
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  return auth?.userId ?? null
}

function forumIsoOrNow(value: string | Date | null | undefined): string {
  return toForumIso(value) ?? new Date().toISOString()
}

async function requirePublishableForumPost(input: ForumSubmission) {
  const decision = await screenForumSubmission(input)
  if (decision.status === 'quarantine') {
    throw new Error(decision.reason || FORUM_QUARANTINE_ERROR)
  }
  return decision
}

function assertForumAuthor(
  rowUserId: string | null | undefined,
  actorId: string,
  action: 'edit' | 'delete',
) {
  if (!rowUserId || rowUserId !== actorId) {
    throw new Error(
      action === 'edit' ? 'You can only edit your own posts.' : 'You can only delete your own posts.',
    )
  }
}

/**
 * Fetches the set of topic ids the given user has voted on.
 */
async function fetchVotedTopicIds(dbClient: Db, userId: string, topicIds: string[]): Promise<Set<string>> {
  if (!userId || topicIds.length === 0) return new Set()
  try {
    const rows = await dbClient
      .select({ topicId: forumVotes.topicId })
      .from(forumVotes)
      .where(and(eq(forumVotes.userId, userId), sql`${forumVotes.topicId} IN (${sql.join(topicIds.map((id) => sql`${id}`), sql`, `)})`))
    return new Set(rows.filter((r) => r.topicId).map((r) => r.topicId as string))
  } catch (err) {
    console.warn('[fetchVotedTopicIds] failed:', err)
    return new Set()
  }
}

/**
 * Fetches the set of post ids the given user has voted on.
 */
async function fetchVotedPostIds(dbClient: Db, userId: string, postIds: string[]): Promise<Set<string>> {
  if (!userId || postIds.length === 0) return new Set()
  try {
    const rows = await dbClient
      .select({ postId: forumVotes.postId })
      .from(forumVotes)
      .where(and(eq(forumVotes.userId, userId), sql`${forumVotes.postId} IN (${sql.join(postIds.map((id) => sql`${id}`), sql`, `)})`))
    return new Set(rows.filter((r) => r.postId).map((r) => r.postId as string))
  } catch (err) {
    console.warn('[fetchVotedPostIds] failed:', err)
    return new Set()
  }
}

async function fetchForumVisitMaps(
  dbClient: Db,
  userId: string,
  topicIds: string[],
  categoryIds: string[],
): Promise<ForumVisitMaps> {
  const topicVisitedAtById = new Map<string, string>()
  const boardVisitedAtById = new Map<string, string>()
  if (!userId) return { topicVisitedAtById, boardVisitedAtById }

  try {
    if (topicIds.length > 0) {
      const topicRows = await dbClient
        .select({
          topicId: forumTopicVisits.topicId,
          lastVisitedAt: forumTopicVisits.lastVisitedAt,
        })
        .from(forumTopicVisits)
        .where(and(eq(forumTopicVisits.userId, userId), inArray(forumTopicVisits.topicId, topicIds)))
      for (const row of topicRows) {
        const iso = toForumIso(row.lastVisitedAt)
        if (row.topicId && iso) topicVisitedAtById.set(row.topicId, iso)
      }
    }
    if (categoryIds.length > 0) {
      const boardRows = await dbClient
        .select({
          categoryId: forumBoardVisits.categoryId,
          lastVisitedAt: forumBoardVisits.lastVisitedAt,
        })
        .from(forumBoardVisits)
        .where(and(eq(forumBoardVisits.userId, userId), inArray(forumBoardVisits.categoryId, categoryIds)))
      for (const row of boardRows) {
        const iso = toForumIso(row.lastVisitedAt)
        if (row.categoryId && iso) boardVisitedAtById.set(row.categoryId, iso)
      }
    }
  } catch (err) {
    console.warn('[fetchForumVisitMaps] failed:', err)
  }

  return { topicVisitedAtById, boardVisitedAtById }
}

export async function persistForumTopicVisit(
  dbClient: Db,
  userId: string,
  topicId: string,
  categoryId?: string | null,
): Promise<void> {
  if (!userId || !topicId) return
  try {
    await dbClient
      .insert(forumTopicVisits)
      .values({ userId, topicId, lastVisitedAt: new Date() })
      .onConflictDoUpdate({
        target: [forumTopicVisits.userId, forumTopicVisits.topicId],
        set: { lastVisitedAt: new Date() },
      })
    if (categoryId) {
      await persistForumBoardVisit(dbClient, userId, categoryId)
    }
  } catch (err) {
    console.warn('[persistForumTopicVisit] failed:', err)
  }
}

export async function persistForumBoardVisit(
  dbClient: Db,
  userId: string,
  categoryId: string,
): Promise<void> {
  if (!userId || !categoryId) return
  try {
    await dbClient
      .insert(forumBoardVisits)
      .values({ userId, categoryId, lastVisitedAt: new Date() })
      .onConflictDoNothing()
  } catch (err) {
    console.warn('[persistForumBoardVisit] failed:', err)
  }
}

/**
 * Unread topic counts per board for one member, computed in SQL so the forum
 * never loads every topic id. Same rule as `isForumTopicUnread`: a topic is
 * unread when its latest activity is after the member's topic visit, else after
 * their first look at the board, else (no look at either) always.
 */
async function countUnreadTopicsByCategory(
  dbClient: Db,
  userId: string,
  categoryIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (!userId || categoryIds.length === 0) return counts
  try {
    const result = await dbClient.execute(sql`
      SELECT t."categoryId" AS "categoryId", count(*)::int AS "count"
      FROM forum_topics t
      LEFT JOIN forum_topic_visits tv ON tv."topicId" = t."id" AND tv."userId" = ${userId}
      LEFT JOIN forum_board_visits bv ON bv."categoryId" = t."categoryId" AND bv."userId" = ${userId}
      WHERE t."categoryId" IN (${sql.join(categoryIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND GREATEST(t."lastReplyAt", t."createdAt") IS NOT NULL
        AND GREATEST(t."lastReplyAt", t."createdAt") > COALESCE(tv."lastVisitedAt", bv."lastVisitedAt", '-infinity'::timestamp)
      GROUP BY t."categoryId"
    `)
    const rows = result.rows as Array<{ categoryId: string; count: number }>
    for (const row of rows) counts.set(String(row.categoryId), Number(row.count) || 0)
  } catch (err) {
    console.warn('[countUnreadTopicsByCategory] failed:', err)
  }
  return counts
}

/**
 * Server Function: Get a single forum category by slug with its topic count.
 */
export const getForumCategoryBySlugHandler = async ({
  data,
  context,
}: ServerFnArgs<{ slug: string; userId?: string; token?: string }>): Promise<ForumCategoryEntry | null> => {
  const slug = data?.slug
  if (!slug) return null
  const dbClient = context?.db || getDb()
  const currentUserId = await resolveForumReaderId(data, context)

  try {
    const lookupSlugs = forumCategoryLookupSlugs(slug)
    const matches = await dbClient
      .select()
      .from(forumCategories)
      .where(inArray(forumCategories.slug, lookupSlugs))

    const cat = matches.find((row: { slug: string }) => row.slug === slug) ?? matches[0]

    if (cat) {
      const [countRow] = await dbClient
        .select({ count: sql<number>`count(*)::int` })
        .from(forumTopics)
        .where(eq(forumTopics.categoryId, cat.id))
      const entry: ForumCategoryEntry = {
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        icon: cat.icon,
        color: cat.color,
        sortOrder: cat.sortOrder,
        bgImage: (cat as any).bgImage || getCategoryBgImage(cat.slug),
        topicCount: countRow?.count || 0,
      }

      if (currentUserId) {
        const unread = await countUnreadTopicsByCategory(dbClient, currentUserId, [cat.id])
        entry.unreadCount = unread.get(cat.id) ?? 0
        await persistForumBoardVisit(dbClient, currentUserId, cat.id)
      }

      return entry
    }

    return null
  } catch (err) {
    console.error('[getForumCategoryBySlugFn] DB query failed:', err)
    return null
  }
}


export interface GetForumCategoriesInput {
  userId?: string
  token?: string
}

/**
 * Server Function: Get all forum categories with topic counts.
 */
export const getForumCategoriesHandler = async ({
  data,
  context,
}: ServerFnArgs<GetForumCategoriesInput>): Promise<ForumCategoryEntry[]> => {
  const dbClient = context?.db || getDb()
  const currentUserId = await resolveForumReaderId(data, context)
  try {
    const cats = await dbClient
      .select({
        id: forumCategories.id,
        slug: forumCategories.slug,
        name: forumCategories.name,
        description: forumCategories.description,
        icon: forumCategories.icon,
        color: forumCategories.color,
        sortOrder: forumCategories.sortOrder,
      })
      .from(forumCategories)
      .orderBy(forumCategories.sortOrder)

    if (cats.length > 0) {
      // Calculate topic counts per category
      const countsMap = new Map<string, number>()
      try {
        const topicCounts = await dbClient
          .select({
            categoryId: forumTopics.categoryId,
            count: sql<number>`count(*)::int`,
          })
          .from(forumTopics)
          .groupBy(forumTopics.categoryId)

        for (const tc of topicCounts) {
          countsMap.set(tc.categoryId, tc.count)
        }
      } catch (err) {
        console.warn('[getForumCategoriesFn] Topic count grouping failed:', err)
      }

      const entries: ForumCategoryEntry[] = cats.map((c: any) => ({
        ...c,
        bgImage: c.bgImage || getCategoryBgImage(c.slug),
        topicCount: countsMap.get(c.id) || 0,
      }))

      if (currentUserId) {
        const categoryIds = entries.map((entry) => entry.id)
        const unread = await countUnreadTopicsByCategory(dbClient, currentUserId, categoryIds)
        return entries.map((entry) => ({
          ...entry,
          unreadCount: unread.get(entry.id) ?? 0,
        }))
      }

      return entries
    }

    return []
  } catch (err) {
    console.error('[getForumCategoriesFn] DB query failed:', err)
    return []
  }
}


export interface GetForumTopicsInput {
  categorySlug?: string
  query?: string
  sortBy?: 'latest' | 'top' | 'active' | 'hot'
  /** Rows to return, capped at FORUM_TOPIC_LIST_LIMIT. */
  limit?: number
  /** Rows to skip, for "Load more". Default 0. */
  offset?: number
  userId?: string
  /** Neon Auth JWT so vote state can hydrate for the current initiate. */
  token?: string
  /** Only these topics (the Oracle's reply cards). Order is up to the caller. */
  slugs?: string[]
}

/**
 * Server Function: Get forum topics with filtering and search.
 */
export const getForumTopicsHandler = async ({ data, context }: ServerFnArgs<GetForumTopicsInput>): Promise<ForumTopicEntry[]> => {
  const dbClient = context?.db || getDb()
  const { categorySlug, query, sortBy = 'hot' } = data || {}
  const limit = Math.min(Math.max(data?.limit ?? FORUM_TOPIC_LIST_LIMIT, 1), FORUM_TOPIC_LIST_LIMIT)
  const offset = clampOffset(data?.offset)
  const currentUserId = await resolveForumReaderId(data, context)
  const page = <Q extends { offset: (n: number) => unknown }>(q: Q) => (offset > 0 ? q.offset(offset) : q)

  try {
    const queryBuilder = dbClient
      .select({
        id: forumTopics.id,
        categoryId: forumTopics.categoryId,
        categorySlug: forumCategories.slug,
        categoryName: forumCategories.name,
        categoryColor: forumCategories.color,
        userId: forumTopics.userId,
        authorName: forumTopics.authorName,
        authorAvatar: forumTopics.authorAvatar,
        authorStage: forumTopics.authorStage,
        title: forumTopics.title,
        slug: forumTopics.slug,
        // Lists only render a one-line preview; a little slack covers collapsed whitespace.
        content: sql<string>`left(${forumTopics.content}, ${FORUM_TOPIC_PREVIEW_CHARS * 2})`,
        isPinned: forumTopics.isPinned,
        isLocked: forumTopics.isLocked,
        views: forumTopics.views,
        repliesCount: forumTopics.repliesCount,
        upvotes: forumTopics.upvotes,
        discoveryEligible: forumTopics.discoveryEligible,
        lastReplyAt: forumTopics.lastReplyAt,
        createdAt: forumTopics.createdAt,
        updatedAt: forumTopics.updatedAt,
        deletedAt: forumTopics.deletedAt,
        profileHandle: profiles.handle,
        profileLarvaId: profiles.larvaId,
        profileAvatarConfig: publicAvatarConfig,
      })
      .from(forumTopics)
      .leftJoin(forumCategories, eq(forumTopics.categoryId, forumCategories.id))
      .leftJoin(profiles, eq(forumTopics.userId, profiles.id))

    // Apply conditions
    const conditions = []
    if (categorySlug && categorySlug !== 'all') {
      conditions.push(inArray(forumCategories.slug, forumCategoryLookupSlugs(categorySlug)))
    }
    if (query && query.trim() !== '') {
      const q = `%${escapeLikePattern(query.trim())}%`
      conditions.push(or(ilike(forumTopics.title, q), ilike(forumTopics.content, q)))
    }
    if (data?.slugs) {
      if (!data.slugs.length) return []
      conditions.push(inArray(forumTopics.slug, data.slugs))
    }

    let finalQuery = queryBuilder
    if (conditions.length > 0) {
      finalQuery = finalQuery.where(sql.join(conditions, sql` AND `)) as any
    }

    // `id` breaks ties so offset pages never repeat or skip a topic.
    if (sortBy === 'top') {
      finalQuery = page(finalQuery.orderBy(desc(forumTopics.isPinned), desc(forumTopics.upvotes), desc(forumTopics.createdAt), desc(forumTopics.id)).limit(limit) as any) as any
    } else if (sortBy === 'active') {
      finalQuery = page(finalQuery.orderBy(desc(forumTopics.isPinned), desc(forumTopics.lastReplyAt), desc(forumTopics.id)).limit(limit) as any) as any
    } else if (sortBy === 'latest') {
      finalQuery = page(finalQuery.orderBy(desc(forumTopics.isPinned), desc(forumTopics.createdAt), desc(forumTopics.id)).limit(limit) as any) as any
    } else {
      // 'hot' ranks in JS, over a pool of the most recently active topics that
      // grows with the page so "Load more" can reach past the first pool.
      finalQuery = finalQuery
        .orderBy(desc(forumTopics.isPinned), desc(forumTopics.lastReplyAt), desc(forumTopics.id))
        .limit(Math.max(FORUM_HOT_CANDIDATE_POOL, offset + limit)) as any
    }

    let records = await finalQuery

    if (sortBy === 'hot') {
      const ranked =
        query && query.trim() !== ''
          ? records
          : records.filter((row: { isPinned?: boolean | null; discoveryEligible?: boolean | null }) =>
              visibleInHotFeed({
                isPinned: row.isPinned,
                discoveryEligible: row.discoveryEligible,
              }),
            )
      records = [...ranked].sort(compareHot as any).slice(offset, offset + limit)
    }

    if (records && records.length > 0) {
      const entries: ForumTopicEntry[] = records.map((r: any) => ({
        id: r.id,
        categoryId: r.categoryId,
        categorySlug: r.categorySlug || 'general-discussion',
        categoryName: r.categoryName || 'General Discussion',
        categoryColor: r.categoryColor || '#00ffff',
        userId: r.userId,
        authorName: resolveMemberPublicName({
          userId: r.userId,
          handle: r.profileHandle,
          larvaId: r.profileLarvaId ?? r.authorName,
        }),
        authorHandle: (r.profileHandle as string | null | undefined)?.trim() || null,
        authorAvatar: r.authorAvatar,
        authorAvatarConfig: r.profileAvatarConfig ?? null,
        authorStage: r.authorStage,
        title: r.title,
        slug: r.slug,
        content: forumTopicPreview(visibleForumContent(r.content, r.deletedAt)),
        isPinned: r.isPinned,
        isLocked: r.isLocked,
        views: r.views,
        repliesCount: r.repliesCount,
        upvotes: r.upvotes,
        lastReplyAt: forumIsoOrNow(r.lastReplyAt),
        createdAt: forumIsoOrNow(r.createdAt),
        updatedAt: forumIsoOrNow(r.updatedAt ?? r.createdAt),
        deletedAt: toForumIso(r.deletedAt),
      }))

      if (currentUserId) {
        const votedIds = await fetchVotedTopicIds(dbClient, currentUserId, entries.map((e) => e.id))
        const categoryIds = [...new Set(entries.map((e) => e.categoryId).filter(Boolean))]
        const visits = await fetchForumVisitMaps(
          dbClient,
          currentUserId,
          entries.map((e) => e.id),
          categoryIds,
        )
        if (categorySlug && categorySlug !== 'all') {
          const boardId = entries[0]?.categoryId
          if (boardId) await persistForumBoardVisit(dbClient, currentUserId, boardId)
        }
        return entries.map((e) => ({
          ...e,
          voted: votedIds.has(e.id),
          unread: topicHasUnreadActivity(e, visits),
        }))
      }
      return entries
    }

    if (currentUserId && categorySlug && categorySlug !== 'all') {
      try {
        const [board] = await dbClient
          .select({ id: forumCategories.id })
          .from(forumCategories)
          .where(inArray(forumCategories.slug, forumCategoryLookupSlugs(categorySlug)))
          .limit(1)
        if (board?.id) await persistForumBoardVisit(dbClient, currentUserId, board.id)
      } catch (err) {
        console.warn('[getForumTopicsFn] Board visit persist failed:', err)
      }
    }

    // Empty DB is a valid state — never return seed IDs that cannot be replied to / voted on.
    return []
  } catch (err) {
    console.error('[getForumTopicsFn] DB query failed:', err)
    return []
  }
}


export interface GetForumTopicDetailInput {
  slugOrId: string
  categorySlug?: string
  userId?: string
  /** Neon Auth JWT so topic/reply vote state can hydrate for the current initiate. */
  token?: string
  /** When false, skip the view counter bump (client vote-state hydration). Default true. */
  trackView?: boolean
  /** Order of the first page of top-level replies. Default oldest. */
  replySort?: ForumReplySort
  /** Top-level replies on the first page (their nested replies come with them). */
  replyLimit?: number
}

export interface ForumTopicDetailResult {
  topic: ForumTopicEntry
  /** First page of replies: top-level replies plus every nested reply under them. */
  posts: ForumPostEntry[]
  /** Offset of the next page of top-level replies, or null when all are loaded. */
  nextReplyOffset?: number | null
}

export interface GetForumRepliesInput {
  topicId: string
  sort?: ForumReplySort
  offset?: number
  limit?: number
  userId?: string
  token?: string
}

export interface ForumReplyPage {
  posts: ForumPostEntry[]
  nextOffset: number | null
}

/**
 * One page of a topic's replies. Pages are cut on top-level replies, ordered the
 * same way the thread sorts siblings (sunk last, then the chosen sort), and each
 * top-level reply brings its whole nested subtree so threads never split across
 * pages. Replies whose parent no longer exists count as top-level, matching
 * `buildForumPostTree`.
 */
export async function loadForumReplyPage(
  dbClient: Db,
  topicId: string,
  opts: { sort?: ForumReplySort; offset?: number; limit?: number },
): Promise<ForumReplyPage> {
  const sort: ForumReplySort = opts.sort === 'newest' || opts.sort === 'top' ? opts.sort : 'oldest'
  const offset = clampOffset(opts.offset)
  const limit = clampPageSize(opts.limit, PAGE_SIZES.forumReplies)

  const order =
    sort === 'newest'
      ? sql`p."sunk" ASC, p."createdAt" DESC, p."id" DESC`
      : sort === 'top'
        ? sql`p."sunk" ASC, p."upvotes" DESC, p."createdAt" ASC, p."id" ASC`
        : sql`p."sunk" ASC, p."createdAt" ASC, p."id" ASC`

  // One round trip: rank this page's top-level replies (plus one to detect a next
  // page), then walk each one's nested replies down to the depth cap.
  const page = await dbClient.execute(sql`
    WITH RECURSIVE roots AS (
      SELECT p."id", row_number() OVER (ORDER BY ${order}) AS rn
      FROM forum_posts p
      WHERE p."topicId" = ${topicId}
        AND (p."parentId" IS NULL OR NOT EXISTS (
          SELECT 1 FROM forum_posts parent WHERE parent."id" = p."parentId" AND parent."topicId" = p."topicId"
        ))
      ORDER BY ${order}
      LIMIT ${limit + 1} OFFSET ${offset}
    ),
    thread AS (
      SELECT r."id", 0 AS depth FROM roots r WHERE r.rn <= ${offset + limit}
      UNION
      SELECT child."id", thread.depth + 1 FROM forum_posts child
      JOIN thread ON child."parentId" = thread."id"
      WHERE child."topicId" = ${topicId} AND thread.depth < ${FORUM_REPLY_MAX_DEPTH}
    )
    SELECT thread."id" AS "id", (SELECT count(*) FROM roots)::int AS "rootCount", (thread.depth = 0) AS "isRoot"
    FROM thread
  `)
  const pageRows = (page.rows ?? []) as Array<{ id: string; rootCount: number; isRoot: boolean }>
  if (pageRows.length === 0) return { posts: [], nextOffset: null }

  const rootCount = Number(pageRows[0].rootCount) || 0
  const rootsOnPage = pageRows.filter((row) => row.isRoot).length
  const hasMore = rootCount > limit
  const postIds = [...new Set(pageRows.map((row) => String(row.id)))]

  const postsRecords = await dbClient
    .select({
      id: forumPosts.id,
      topicId: forumPosts.topicId,
      parentId: forumPosts.parentId,
      userId: forumPosts.userId,
      authorName: forumPosts.authorName,
      authorAvatar: forumPosts.authorAvatar,
      authorStage: forumPosts.authorStage,
      content: forumPosts.content,
      upvotes: forumPosts.upvotes,
      sunk: forumPosts.sunk,
      createdAt: forumPosts.createdAt,
      updatedAt: forumPosts.updatedAt,
      deletedAt: forumPosts.deletedAt,
      profileHandle: profiles.handle,
      profileLarvaId: profiles.larvaId,
      profileStage: profiles.stage,
      profileAvatarConfig: publicAvatarConfig,
    })
    .from(forumPosts)
    .leftJoin(profiles, eq(forumPosts.userId, profiles.id))
    .where(and(eq(forumPosts.topicId, topicId), inArray(forumPosts.id, postIds)))
    .orderBy(asc(forumPosts.createdAt), asc(forumPosts.id))

  const posts: ForumPostEntry[] = postsRecords.map((p: any) => ({
    id: p.id,
    topicId: p.topicId,
    parentId: p.parentId ?? null,
    userId: p.userId,
    authorName: resolveMemberPublicName({
      userId: p.userId,
      handle: p.profileHandle,
      larvaId: p.profileLarvaId ?? p.authorName,
    }),
    authorHandle: (p.profileHandle as string | null | undefined)?.trim() || null,
    authorAvatar: p.authorAvatar,
    authorAvatarConfig: p.profileAvatarConfig ?? null,
    authorStage: p.profileStage ?? p.authorStage,
    content: visibleForumContent(p.content, p.deletedAt),
    upvotes: p.upvotes,
    sunk: Boolean(p.sunk),
    createdAt: forumIsoOrNow(p.createdAt),
    updatedAt: forumIsoOrNow(p.updatedAt ?? p.createdAt),
    deletedAt: toForumIso(p.deletedAt),
  }))

  return { posts, nextOffset: nextOffsetFor(offset, rootsOnPage, hasMore) }
}

/** Marks which of `posts` the member has upvoted. */
async function withPostVotes(dbClient: Db, userId: string | null | undefined, posts: ForumPostEntry[]): Promise<ForumPostEntry[]> {
  if (!userId || posts.length === 0) return posts
  const votedIds = await fetchVotedPostIds(dbClient, userId, posts.map((p) => p.id))
  return posts.map((p) => ({ ...p, voted: votedIds.has(p.id) }))
}

/**
 * Server Function: the next page of a topic's replies (see `loadForumReplyPage`).
 */
export const getForumRepliesHandler = async ({
  data,
  context,
}: ServerFnArgs<GetForumRepliesInput>): Promise<ForumReplyPage> => {
  if (!data?.topicId) return { posts: [], nextOffset: null }
  const currentUserId = await resolveForumReaderId(data, context)
  const dbClient = context?.db || getDb()
  try {
    const page = await loadForumReplyPage(dbClient, data.topicId, {
      sort: data.sort,
      offset: data.offset,
      limit: data.limit,
    })
    return { ...page, posts: await withPostVotes(dbClient, currentUserId, page.posts) }
  } catch (err) {
    console.error('[getForumRepliesFn] DB query failed:', err)
    return { posts: [], nextOffset: null }
  }
}

/**
 * Server Function: Get single topic detail with posts and increment view count.
 */
export const getForumTopicDetailHandler = async ({ data, context }: ServerFnArgs<GetForumTopicDetailInput>): Promise<ForumTopicDetailResult | null> => {
  const { slugOrId, categorySlug, trackView = true, replySort, replyLimit } = data || {}
  if (!slugOrId) return null
  const currentUserId = await resolveForumReaderId(data, context)
  const dbClient = context?.db || getDb()

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId)
    const topicRecord = await dbClient
      .select({
        id: forumTopics.id,
        categoryId: forumTopics.categoryId,
        categorySlug: forumCategories.slug,
        categoryName: forumCategories.name,
        categoryColor: forumCategories.color,
        userId: forumTopics.userId,
        authorName: forumTopics.authorName,
        authorAvatar: forumTopics.authorAvatar,
        authorStage: forumTopics.authorStage,
        title: forumTopics.title,
        slug: forumTopics.slug,
        content: forumTopics.content,
        isPinned: forumTopics.isPinned,
        isLocked: forumTopics.isLocked,
        views: forumTopics.views,
        repliesCount: forumTopics.repliesCount,
        upvotes: forumTopics.upvotes,
        lastReplyAt: forumTopics.lastReplyAt,
        createdAt: forumTopics.createdAt,
        updatedAt: forumTopics.updatedAt,
        deletedAt: forumTopics.deletedAt,
        profileHandle: profiles.handle,
        profileLarvaId: profiles.larvaId,
        profileStage: profiles.stage,
        profileAvatarConfig: publicAvatarConfig,
      })
      .from(forumTopics)
      .leftJoin(forumCategories, eq(forumTopics.categoryId, forumCategories.id))
      .leftJoin(profiles, eq(forumTopics.userId, profiles.id))
      .where(isUuid ? eq(forumTopics.id, slugOrId) : eq(forumTopics.slug, slugOrId))
      .limit(1)

    if (topicRecord.length > 0) {
      const t = topicRecord[0]

      // Validate nested URL: category slug must match the topic's category (aliases allowed)
      if (categorySlug && t.categorySlug && !forumCategorySlugsMatch(categorySlug, t.categorySlug)) {
        return null
      }

      // Fire-and-forget view count increment (skip on vote-state hydration refetches)
      if (trackView) {
        dbClient
          .update(forumTopics)
          .set({ views: t.views + 1 })
          .where(eq(forumTopics.id, t.id))
          .catch((err: any) => console.warn('[getForumTopicDetailFn] View count update error:', err))
      }

      const [replyPage, votedTopicIds] = await Promise.all([
        loadForumReplyPage(dbClient, t.id, {
          sort: replySort,
          offset: 0,
          limit: replyLimit,
        }),
        currentUserId
          ? fetchVotedTopicIds(dbClient, currentUserId, [t.id])
          : Promise.resolve(new Set<string>()),
        currentUserId
          ? persistForumTopicVisit(dbClient, currentUserId, t.id, t.categoryId)
          : Promise.resolve(),
      ])

      const topicVoted = votedTopicIds.has(t.id)

      return {
        topic: {
          id: t.id,
          categoryId: t.categoryId,
          categorySlug: t.categorySlug || 'general-discussion',
          categoryName: t.categoryName || 'General Discussion',
          categoryColor: t.categoryColor || '#00ffff',
          userId: t.userId,
          authorName: resolveMemberPublicName({
            userId: t.userId,
            handle: t.profileHandle,
            larvaId: t.profileLarvaId ?? t.authorName,
          }),
          authorHandle: (t.profileHandle as string | null | undefined)?.trim() || null,
          authorAvatar: t.authorAvatar,
          authorAvatarConfig: t.profileAvatarConfig ?? null,
          authorStage: t.profileStage ?? t.authorStage,
          title: t.title,
          slug: t.slug,
          content: visibleForumContent(t.content, t.deletedAt),
          isPinned: t.isPinned,
          isLocked: t.isLocked,
          views: trackView ? t.views + 1 : t.views,
          repliesCount: t.repliesCount,
          upvotes: t.upvotes,
          ...(currentUserId ? { voted: topicVoted } : {}),
          lastReplyAt: forumIsoOrNow(t.lastReplyAt),
          createdAt: forumIsoOrNow(t.createdAt),
          updatedAt: forumIsoOrNow(t.updatedAt ?? t.createdAt),
          deletedAt: toForumIso(t.deletedAt),
        },
        posts: await withPostVotes(dbClient, currentUserId, replyPage.posts),
        nextReplyOffset: replyPage.nextOffset,
      }
    }

    // Topic not in DB — never invent seed rows with non-writable IDs.
    return null
  } catch (err) {
    console.error('[getForumTopicDetailFn] DB query failed:', err)
    return null
  }
}


/** Lean public forum board slugs and non-deleted topic sitemap rows. */
export async function loadForumSitemapData(maxTopics = 500, dbClient: Db = getDb()): Promise<{
  categories: Array<{ slug: string }>
  topics: Array<{
    slug: string
    categorySlug: string | null
    lastReplyAt: string | null
    updatedAt: string | null
    createdAt: string | null
  }>
}> {
  const [categories, topics] = await Promise.all([
    dbClient.select({ slug: forumCategories.slug }).from(forumCategories),
    dbClient
      .select({
        slug: forumTopics.slug,
        categorySlug: forumCategories.slug,
        lastReplyAt: forumTopics.lastReplyAt,
        updatedAt: forumTopics.updatedAt,
        createdAt: forumTopics.createdAt,
      })
      .from(forumTopics)
      .leftJoin(forumCategories, eq(forumTopics.categoryId, forumCategories.id))
      .where(isNull(forumTopics.deletedAt))
      .orderBy(desc(forumTopics.lastReplyAt), desc(forumTopics.createdAt))
      .limit(maxTopics),
  ])
  return {
    categories,
    topics: topics.map((row) => ({
      slug: row.slug,
      categorySlug: row.categorySlug ?? null,
      lastReplyAt: toForumIso(row.lastReplyAt),
      updatedAt: toForumIso(row.updatedAt),
      createdAt: toForumIso(row.createdAt),
    })),
  }
}

export interface CreateForumTopicInput {
  categoryId: string
  title: string
  content: string
  userId?: string
  token?: string
}

/**
 * Server Function: Create a new topic with guardrails validation.
 */
export const createForumTopicHandler = async ({ data, context }: ServerFnArgs<CreateForumTopicInput>): Promise<ForumTopicEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be registered and logged in to create discussion topics.')
  }
  const { userId, dbClient, payload } = auth
  await assertForumWriteLimit(userId)
  await assertCanStartTopic(dbClient, userId, jwtClaimEmail(payload))

  if (!data?.categoryId || !data?.title || !data?.content) {
    throw new Error('Invalid input: Category, title, and content are required.')
  }

  // Content Validation
  const validation = validateForumContent(data.title, data.content)
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid content.')
  }

  const [targetCategory] = await dbClient
    .select({ slug: forumCategories.slug })
    .from(forumCategories)
    .where(eq(forumCategories.id, data.categoryId))
    .limit(1)
  if (!targetCategory) {
    throw new Error('That board is no longer available. Refresh the forums and try again.')
  }

  const [userProfile] = await dbClient
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  if (isForumStaffBoard(targetCategory.slug) && !isAdmin(null, userProfile?.role)) {
    throw new Error(FORUM_STAFF_BOARD_ERROR)
  }

  const gate = await requirePublishableForumPost({
    title: data.title,
    body: data.content,
  })

  const authorName = resolveMemberPublicName({
    userId,
    handle: userProfile?.handle,
    larvaId: userProfile?.larvaId,
  })
  const authorAvatar = '/images/stage1_larva.png'
  const authorStage = userProfile?.stage ?? 1

  // Generate clean unique slug
  const uniqueSlug = slugifyForumTitle(data.title)

  const [inserted] = await dbClient
    .insert(forumTopics)
    .values({
      categoryId: data.categoryId,
      userId,
      authorName,
      authorAvatar,
      authorStage,
      title: tameForumTitle(data.title.trim()),
      slug: uniqueSlug,
      content: data.content.trim(),
      ...forumTopicQualityFields(gate),
      lastReplyAt: new Date(),
    })
    .returning()
  await tryCheckGemMilestones(dbClient, userId)

  // Fetch category info
  const [cat] = await dbClient
    .select()
    .from(forumCategories)
    .where(eq(forumCategories.id, inserted.categoryId))
    .limit(1)

  try {
    await recordForumMentions(dbClient, {
      actorUserId: userId,
      actorPublicName: authorName,
      content: inserted.content,
      sourceType: 'topic',
      sourceId: inserted.id,
      topicId: inserted.id,
      topicSlug: inserted.slug,
      categorySlug: cat?.slug,
    })
  } catch (err) {
    console.warn('[createForumTopicFn] Mention persist error:', err)
  }

  await persistForumTopicVisit(dbClient, userId, inserted.id, inserted.categoryId)

  try {
    await recordForumTopicOpenedEvent(dbClient, userId, {
      id: inserted.id,
      title: inserted.title,
      slug: inserted.slug,
      categorySlug: cat?.slug || 'general-discussion',
      categoryName: cat?.name || 'General Discussion',
      mentionedHandles: extractMentionHandles(inserted.content),
    })
  } catch (err) {
    console.warn('[createForumTopicFn] Activity persist error:', err)
  }

  return {
    id: inserted.id,
    categoryId: inserted.categoryId,
    categorySlug: cat?.slug || 'general-discussion',
    categoryName: cat?.name || 'General Discussion',
    categoryColor: cat?.color || '#00ffff',
    userId: inserted.userId,
    authorName: inserted.authorName,
    authorHandle: userProfile?.handle?.trim() || null,
    authorAvatar: inserted.authorAvatar,
    authorAvatarConfig: userProfile ? withCharacterAppearance(userProfile).avatarConfig : null,
    authorStage: inserted.authorStage,
    title: inserted.title,
    slug: inserted.slug,
    content: inserted.content,
    isPinned: inserted.isPinned,
    isLocked: inserted.isLocked,
    views: inserted.views,
    repliesCount: inserted.repliesCount,
    upvotes: inserted.upvotes,
    lastReplyAt: forumIsoOrNow(inserted.lastReplyAt),
    createdAt: forumIsoOrNow(inserted.createdAt),
    updatedAt: forumIsoOrNow(inserted.updatedAt ?? inserted.createdAt),
    deletedAt: toForumIso(inserted.deletedAt),
  }
}


export interface CreateForumPostInput {
  topicId: string
  content: string
  parentId?: string | null
  userId?: string
  token?: string
}

/**
 * Server Function: Create a reply to an existing forum topic.
 */
export const createForumPostHandler = async ({ data, context }: ServerFnArgs<CreateForumPostInput>): Promise<ForumPostEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be registered and logged in to post replies.')
  }
  const { userId, dbClient, payload } = auth
  await assertForumWriteLimit(userId)
  const standing = await assertCanReply(dbClient, userId, jwtClaimEmail(payload))

  if (!data?.topicId || !data?.content) {
    throw new Error('Invalid input: Topic ID and content are required.')
  }

  // Content Validation
  const validation = validateForumContent(undefined, data.content)
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid content.')
  }

  const [userProfile] = await dbClient
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  const authorName = resolveMemberPublicName({
    userId,
    handle: userProfile?.handle,
    larvaId: userProfile?.larvaId,
  })
  const authorAvatar = '/images/stage1_larva.png'
  const authorStage = userProfile?.stage ?? 1

  const [topicExists] = await dbClient
    .select({
      id: forumTopics.id,
      title: forumTopics.title,
      slug: forumTopics.slug,
      categoryId: forumTopics.categoryId,
      userId: forumTopics.userId,
      isLocked: forumTopics.isLocked,
    })
    .from(forumTopics)
    .where(eq(forumTopics.id, data.topicId))
    .limit(1)

  if (!topicExists) {
    throw new Error('This thread is no longer available. Refresh the forums and try again.')
  }
  if (topicExists.isLocked) {
    throw new Error(FORUM_LOCKED_ERROR)
  }

  let parentId: string | null = data.parentId?.trim() || null
  let parentAuthorUserId: string | null = null
  if (parentId) {
    const [parent] = await dbClient
      .select({
        id: forumPosts.id,
        topicId: forumPosts.topicId,
        parentId: forumPosts.parentId,
        userId: forumPosts.userId,
      })
      .from(forumPosts)
      .where(eq(forumPosts.id, parentId))
      .limit(1)

    if (!parent || parent.topicId !== data.topicId) {
      throw new Error('That comment is no longer available. Refresh and try again.')
    }
    parentAuthorUserId = parent.userId ?? null

    // Walk ancestors to enforce hard depth cap.
    let depth = 1
    let cursor: string | null = parent.parentId
    const seen = new Set<string>([parent.id])
    while (cursor) {
      if (seen.has(cursor)) break
      seen.add(cursor)
      depth += 1
      if (depth > FORUM_REPLY_MAX_DEPTH) {
        throw new Error('This reply thread is too deep. Reply to an earlier comment instead.')
      }
      const [ancestor] = await dbClient
        .select({ id: forumPosts.id, parentId: forumPosts.parentId })
        .from(forumPosts)
        .where(eq(forumPosts.id, cursor))
        .limit(1)
      cursor = ancestor?.parentId ?? null
    }
  }

  const gate = await requirePublishableForumPost({
    title: topicExists.title,
    body: data.content,
  })
  const qualityScore = gate.source === 'model' ? gate.qualityScore : null

  const [inserted] = await dbClient
    .insert(forumPosts)
    .values({
      topicId: data.topicId,
      parentId,
      userId,
      authorName,
      authorAvatar,
      authorStage,
      content: data.content.trim(),
      qualityScore,
      sunk: shouldSinkReply({ qualityScore, authorStanding: standing.standing }),
    })
    .returning()
  await tryCheckGemMilestones(dbClient, userId)

  // Update topic repliesCount and lastReplyAt
  try {
    const [topicRecord] = await dbClient
      .select({ repliesCount: forumTopics.repliesCount })
      .from(forumTopics)
      .where(eq(forumTopics.id, data.topicId))
      .limit(1)

    const currentCount = topicRecord?.repliesCount ?? 0

    await dbClient
      .update(forumTopics)
      .set({
        repliesCount: currentCount + 1,
        lastReplyAt: new Date(),
      })
      .where(eq(forumTopics.id, data.topicId))
  } catch (err) {
    console.warn('[createForumPostFn] Topic reply counter update error:', err)
  }

  await persistForumTopicVisit(dbClient, userId, data.topicId, topicExists.categoryId)

  const mentionHandles = extractMentionHandles(inserted.content)

  let mentionedUserIds: string[] = []
  let categorySlug: string | undefined
  let categoryName: string | undefined
  if (topicExists.categoryId) {
    try {
      const [cat] = await dbClient
        .select({ slug: forumCategories.slug, name: forumCategories.name })
        .from(forumCategories)
        .where(eq(forumCategories.id, topicExists.categoryId))
        .limit(1)
      categorySlug = cat?.slug
      categoryName = cat?.name
    } catch (err) {
      console.warn('[createForumPostFn] Category slug lookup error:', err)
    }
  }

  try {
    mentionedUserIds = await recordForumMentions(dbClient, {
      actorUserId: userId,
      actorPublicName: authorName,
      content: inserted.content,
      sourceType: 'post',
      sourceId: inserted.id,
      topicId: inserted.topicId,
      topicSlug: topicExists.slug,
      categorySlug,
    })
  } catch (err) {
    console.warn('[createForumPostFn] Mention persist error:', err)
  }

  try {
    await recordForumReplyNotifications(dbClient, {
      actorUserId: userId,
      actorPublicName: authorName,
      replyPostId: inserted.id,
      topicId: inserted.topicId,
      topicAuthorUserId: topicExists.userId,
      parentAuthorUserId,
      skipUserIds: mentionedUserIds,
      topicSlug: topicExists.slug,
      categorySlug,
    })
  } catch (err) {
    console.warn('[createForumPostFn] Reply persist error:', err)
  }

  try {
    await recordForumReplyPostedEvent(dbClient, userId, {
      postId: inserted.id,
      topicId: inserted.topicId,
      topicTitle: topicExists.title || 'Community thread',
      topicSlug: topicExists.slug,
      categorySlug: categorySlug || 'general-discussion',
      categoryName: categoryName || 'Community',
      mentionedHandles: mentionHandles,
    })
  } catch (err) {
    console.warn('[createForumPostFn] Activity persist error:', err)
  }

  return {
    id: inserted.id,
    topicId: inserted.topicId,
    parentId: inserted.parentId ?? null,
    userId: inserted.userId,
    authorName: inserted.authorName,
    authorHandle: userProfile?.handle?.trim() || null,
    authorAvatar: inserted.authorAvatar,
    authorAvatarConfig: userProfile ? withCharacterAppearance(userProfile).avatarConfig : null,
    authorStage: inserted.authorStage,
    content: inserted.content,
    upvotes: inserted.upvotes,
    sunk: inserted.sunk,
    createdAt: forumIsoOrNow(inserted.createdAt),
    updatedAt: forumIsoOrNow(inserted.updatedAt ?? inserted.createdAt),
    deletedAt: toForumIso(inserted.deletedAt),
  }
}


export interface UpdateForumTopicInput {
  topicId: string
  title: string
  content: string
  userId?: string
  token?: string
}

export interface UpdateForumPostInput {
  postId: string
  content: string
  userId?: string
  token?: string
}

export interface DeleteForumTopicInput {
  topicId: string
  userId?: string
  token?: string
}

export interface DeleteForumPostInput {
  postId: string
  userId?: string
  token?: string
}

async function loadTopicCategory(
  dbClient: Db,
  categoryId: string,
): Promise<{ slug: string; name: string; color: string } | null> {
  const [cat] = await dbClient
    .select({
      slug: forumCategories.slug,
      name: forumCategories.name,
      color: forumCategories.color,
    })
    .from(forumCategories)
    .where(eq(forumCategories.id, categoryId))
    .limit(1)
  return cat ?? null
}

/**
 * Server Function: Author revises their own topic (title + body). Slug stays put.
 */
export const updateForumTopicHandler = async ({
  data,
  context,
}: ServerFnArgs<UpdateForumTopicInput>): Promise<ForumTopicEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be signed in to edit a topic.')
  }
  if (!data?.topicId || !data?.title || !data?.content) {
    throw new Error('Invalid input: Topic, title, and content are required.')
  }

  const validation = validateForumContent(data.title, data.content)
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid content.')
  }

  const { userId, dbClient } = auth
  await assertForumWriteLimit(userId)
  const [existing] = await dbClient
    .select()
    .from(forumTopics)
    .where(eq(forumTopics.id, data.topicId))
    .limit(1)

  if (!existing) {
    throw new Error('This thread is no longer available. Refresh the forums and try again.')
  }
  if (existing.deletedAt) {
    throw new Error('This topic was already withdrawn.')
  }
  assertForumAuthor(existing.userId, userId, 'edit')

  const gate = await requirePublishableForumPost({
    title: data.title,
    body: data.content,
  })

  const now = new Date()
  const [updated] = await dbClient
    .update(forumTopics)
    .set({
      title: tameForumTitle(data.title.trim()),
      content: data.content.trim(),
      ...forumTopicQualityFields(gate),
      updatedAt: now,
    })
    .where(eq(forumTopics.id, existing.id))
    .returning()

  const cat = await loadTopicCategory(dbClient, updated.categoryId)

  try {
    await recordForumMentions(dbClient, {
      actorUserId: userId,
      actorPublicName: updated.authorName,
      content: updated.content,
      sourceType: 'topic',
      sourceId: updated.id,
      topicId: updated.id,
      topicSlug: updated.slug,
      categorySlug: cat?.slug,
    })
  } catch (err) {
    console.warn('[updateForumTopicFn] Mention persist error:', err)
  }

  const [userProfile] = await dbClient
    .select({ handle: profiles.handle, avatarConfig: publicAvatarConfig })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  return {
    id: updated.id,
    categoryId: updated.categoryId,
    categorySlug: cat?.slug || 'general-discussion',
    categoryName: cat?.name || 'General Discussion',
    categoryColor: cat?.color || '#00ffff',
    userId: updated.userId,
    authorName: updated.authorName,
    authorHandle: userProfile?.handle?.trim() || null,
    authorAvatar: updated.authorAvatar,
    authorAvatarConfig: userProfile?.avatarConfig ?? null,
    authorStage: updated.authorStage,
    title: updated.title,
    slug: updated.slug,
    content: updated.content,
    isPinned: updated.isPinned,
    isLocked: updated.isLocked,
    views: updated.views,
    repliesCount: updated.repliesCount,
    upvotes: updated.upvotes,
    lastReplyAt: forumIsoOrNow(updated.lastReplyAt),
    createdAt: forumIsoOrNow(updated.createdAt),
    updatedAt: forumIsoOrNow(updated.updatedAt),
    deletedAt: toForumIso(updated.deletedAt),
  }
}


/**
 * Server Function: Author revises their own reply. Mentions re-render from the new body.
 */
export const updateForumPostHandler = async ({
  data,
  context,
}: ServerFnArgs<UpdateForumPostInput>): Promise<ForumPostEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be signed in to edit a reply.')
  }
  if (!data?.postId || !data?.content) {
    throw new Error('Invalid input: Reply and content are required.')
  }

  const validation = validateForumContent(undefined, data.content)
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid content.')
  }

  const { userId, dbClient } = auth
  await assertForumWriteLimit(userId)
  const [existing] = await dbClient
    .select()
    .from(forumPosts)
    .where(eq(forumPosts.id, data.postId))
    .limit(1)

  if (!existing) {
    throw new Error('That comment is no longer available. Refresh and try again.')
  }
  if (existing.deletedAt) {
    throw new Error('This reply was already withdrawn.')
  }
  assertForumAuthor(existing.userId, userId, 'edit')

  const gate = await requirePublishableForumPost({ body: data.content })

  const now = new Date()
  const [updated] = await dbClient
    .update(forumPosts)
    .set({
      content: data.content.trim(),
      updatedAt: now,
      // A fresh live score, or null so the 12-hour review rescreens the edit.
      qualityScore: gate.source === 'model' ? gate.qualityScore : null,
    })
    .where(eq(forumPosts.id, existing.id))
    .returning()

  try {
    const [topic] = await dbClient
      .select({
        slug: forumTopics.slug,
        categoryId: forumTopics.categoryId,
      })
      .from(forumTopics)
      .where(eq(forumTopics.id, updated.topicId))
      .limit(1)
    let categorySlug: string | undefined
    if (topic?.categoryId && extractMentionHandles(updated.content).length > 0) {
      const cat = await loadTopicCategory(dbClient, topic.categoryId)
      categorySlug = cat?.slug
    }
    await recordForumMentions(dbClient, {
      actorUserId: userId,
      actorPublicName: updated.authorName,
      content: updated.content,
      sourceType: 'post',
      sourceId: updated.id,
      topicId: updated.topicId,
      topicSlug: topic?.slug,
      categorySlug,
    })
  } catch (err) {
    console.warn('[updateForumPostFn] Mention persist error:', err)
  }

  const [userProfile] = await dbClient
    .select({ handle: profiles.handle, avatarConfig: publicAvatarConfig })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  return {
    id: updated.id,
    topicId: updated.topicId,
    parentId: updated.parentId ?? null,
    userId: updated.userId,
    authorName: updated.authorName,
    authorHandle: userProfile?.handle?.trim() || null,
    authorAvatar: updated.authorAvatar,
    authorAvatarConfig: userProfile?.avatarConfig ?? null,
    authorStage: updated.authorStage,
    content: updated.content,
    upvotes: updated.upvotes,
    createdAt: forumIsoOrNow(updated.createdAt),
    updatedAt: forumIsoOrNow(updated.updatedAt),
    deletedAt: toForumIso(updated.deletedAt),
  }
}


/**
 * Server Function: Author soft-deletes their own topic (tombstone; replies stay).
 */
export const deleteForumTopicHandler = async ({
  data,
  context,
}: ServerFnArgs<DeleteForumTopicInput>): Promise<ForumTopicEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be signed in to delete a topic.')
  }
  if (!data?.topicId) {
    throw new Error('Topic ID required.')
  }

  const { userId, dbClient } = auth
  const [existing] = await dbClient
    .select()
    .from(forumTopics)
    .where(eq(forumTopics.id, data.topicId))
    .limit(1)

  if (!existing) {
    throw new Error('This thread is no longer available. Refresh the forums and try again.')
  }
  if (existing.deletedAt) {
    throw new Error('This topic was already withdrawn.')
  }
  assertForumAuthor(existing.userId, userId, 'delete')

  const now = new Date()
  const [updated] = await dbClient
    .update(forumTopics)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(forumTopics.id, existing.id))
    .returning()

  const cat = await loadTopicCategory(dbClient, updated.categoryId)
  const [userProfile] = await dbClient
    .select({ handle: profiles.handle, avatarConfig: publicAvatarConfig })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  return {
    id: updated.id,
    categoryId: updated.categoryId,
    categorySlug: cat?.slug || 'general-discussion',
    categoryName: cat?.name || 'General Discussion',
    categoryColor: cat?.color || '#00ffff',
    userId: updated.userId,
    authorName: updated.authorName,
    authorHandle: userProfile?.handle?.trim() || null,
    authorAvatar: updated.authorAvatar,
    authorAvatarConfig: userProfile?.avatarConfig ?? null,
    authorStage: updated.authorStage,
    title: updated.title,
    slug: updated.slug,
    content: visibleForumContent(updated.content, updated.deletedAt),
    isPinned: updated.isPinned,
    isLocked: updated.isLocked,
    views: updated.views,
    repliesCount: updated.repliesCount,
    upvotes: updated.upvotes,
    lastReplyAt: forumIsoOrNow(updated.lastReplyAt),
    createdAt: forumIsoOrNow(updated.createdAt),
    updatedAt: forumIsoOrNow(updated.updatedAt),
    deletedAt: toForumIso(updated.deletedAt),
  }
}


/**
 * Server Function: Author soft-deletes their own reply (tombstone; children stay).
 */
export const deleteForumPostHandler = async ({
  data,
  context,
}: ServerFnArgs<DeleteForumPostInput>): Promise<ForumPostEntry> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be signed in to delete a reply.')
  }
  if (!data?.postId) {
    throw new Error('Reply ID required.')
  }

  const { userId, dbClient } = auth
  const [existing] = await dbClient
    .select()
    .from(forumPosts)
    .where(eq(forumPosts.id, data.postId))
    .limit(1)

  if (!existing) {
    throw new Error('That comment is no longer available. Refresh and try again.')
  }
  if (existing.deletedAt) {
    throw new Error('This reply was already withdrawn.')
  }
  assertForumAuthor(existing.userId, userId, 'delete')

  const now = new Date()
  const [updated] = await dbClient
    .update(forumPosts)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(forumPosts.id, existing.id))
    .returning()

  const [userProfile] = await dbClient
    .select({ handle: profiles.handle, avatarConfig: publicAvatarConfig })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  return {
    id: updated.id,
    topicId: updated.topicId,
    parentId: updated.parentId ?? null,
    userId: updated.userId,
    authorName: updated.authorName,
    authorHandle: userProfile?.handle?.trim() || null,
    authorAvatar: updated.authorAvatar,
    authorAvatarConfig: userProfile?.avatarConfig ?? null,
    authorStage: updated.authorStage,
    content: visibleForumContent(updated.content, updated.deletedAt),
    upvotes: updated.upvotes,
    createdAt: forumIsoOrNow(updated.createdAt),
    updatedAt: forumIsoOrNow(updated.updatedAt),
    deletedAt: toForumIso(updated.deletedAt),
  }
}


export interface CreateForumReportInput {
  topicId?: string
  postId?: string
  reason: string
  note?: string | null
  userId?: string
  token?: string
}

export interface ForumReportReceipt {
  id: string
  topicId: string | null
  postId: string | null
  reason: string
  note: string | null
  status: string
  createdAt: string
  alreadyReported: boolean
}

export interface ForumReportWatchEntry {
  id: string
  reporterId: string
  reporterName: string
  topicId: string | null
  postId: string | null
  reason: string
  reasonLabel: string
  note: string | null
  status: string
  createdAt: string
  updatedAt?: string | null
  topicTitle: string | null
  topicSlug: string | null
  categorySlug: string | null
  targetKind: 'topic' | 'reply'
  targetWithdrawn: boolean
  targetContent?: string | null
}

function jwtClaimEmail(payload: JWTPayload | null): string | null {
  const email = payload && typeof payload.email === 'string' ? payload.email : null
  return email
}

async function assertCovenantSteward(
  dbClient: Db,
  userId: string,
  payload: JWTPayload | null,
): Promise<void> {
  const [profile] = await dbClient
    .select({ role: profiles.role })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)

  if (!isAdmin(null, profile?.role)) {
    throw new Error(FORUM_REPORT_COPY.watchSealed)
  }
}

function mapForumReportReceipt(
  row: {
    id: string
    topicId: string | null
    postId: string | null
    reason: string
    note: string | null
    status: string
    createdAt: Date | string
  },
  alreadyReported: boolean,
): ForumReportReceipt {
  return {
    id: row.id,
    topicId: row.topicId,
    postId: row.postId,
    reason: row.reason,
    note: row.note,
    status: row.status,
    createdAt: forumIsoOrNow(row.createdAt),
    alreadyReported,
  }
}

/**
 * Server Function: Signed-in members flag another member's topic or reply.
 * Soft row only. One open report per reporter + target.
 */
export const createForumReportHandler = async ({
  data,
  context,
}: ServerFnArgs<CreateForumReportInput>): Promise<ForumReportReceipt> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be signed in to flag a transmission.')
  }
  if (!data?.topicId && !data?.postId) {
    throw new Error(FORUM_REPORT_COPY.missingTarget)
  }

  const parsed = validateForumReportInput({ reason: data.reason, note: data.note })
  if (!parsed.valid) {
    throw new Error(parsed.error)
  }

  const { userId, dbClient } = auth
  let topicId = data.topicId ?? null
  let postId = data.postId ?? null

  if (postId) {
    const [post] = await dbClient
      .select({
        id: forumPosts.id,
        topicId: forumPosts.topicId,
        userId: forumPosts.userId,
        deletedAt: forumPosts.deletedAt,
      })
      .from(forumPosts)
      .where(eq(forumPosts.id, postId))
      .limit(1)

    if (!post) {
      throw new Error(FORUM_REPORT_COPY.missingTarget)
    }
    if (post.deletedAt) {
      throw new Error(FORUM_REPORT_COPY.withdrawnTarget)
    }
    if (post.userId && post.userId === userId) {
      throw new Error(FORUM_REPORT_COPY.ownTarget)
    }
    if (topicId && topicId !== post.topicId) {
      throw new Error(FORUM_REPORT_COPY.missingTarget)
    }
    topicId = post.topicId
    postId = post.id
  } else if (topicId) {
    const [topic] = await dbClient
      .select({
        id: forumTopics.id,
        userId: forumTopics.userId,
        deletedAt: forumTopics.deletedAt,
      })
      .from(forumTopics)
      .where(eq(forumTopics.id, topicId))
      .limit(1)

    if (!topic) {
      throw new Error(FORUM_REPORT_COPY.missingTarget)
    }
    if (topic.deletedAt) {
      throw new Error(FORUM_REPORT_COPY.withdrawnTarget)
    }
    if (topic.userId && topic.userId === userId) {
      throw new Error(FORUM_REPORT_COPY.ownTarget)
    }
    topicId = topic.id
    postId = null
  }

  const existingQuery = postId
    ? and(
        eq(forumReports.reporterId, userId),
        eq(forumReports.postId, postId),
        eq(forumReports.status, 'open'),
      )
    : and(
        eq(forumReports.reporterId, userId),
        eq(forumReports.topicId, topicId!),
        isNull(forumReports.postId),
        eq(forumReports.status, 'open'),
      )

  const [existing] = await dbClient
    .select()
    .from(forumReports)
    .where(existingQuery)
    .limit(1)

  if (existing) {
    return mapForumReportReceipt(existing, true)
  }

  try {
    const [inserted] = await dbClient
      .insert(forumReports)
      .values({
        reporterId: userId,
        topicId,
        postId,
        reason: parsed.reason,
        note: parsed.note,
        status: 'open',
      })
      .returning()

    return mapForumReportReceipt(inserted, false)
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    const [dup] = await dbClient
      .select()
      .from(forumReports)
      .where(existingQuery)
      .limit(1)
    if (dup) return mapForumReportReceipt(dup, true)
    throw error
  }
}

export interface ListForumReportsInput {
  userId?: string
  token?: string
  status?: 'open' | 'reviewed' | 'all'
  limit?: number
  /** Rows to skip, for "Load more". */
  offset?: number
}

/**
 * Server Function: Elevated accounts read the flag ledger.
 * Query path: forum_reports where status = 'open' (default) or 'reviewed'.
 */
export const listForumReportsHandler = async ({
  data,
  context,
}: ServerFnArgs<ListForumReportsInput>): Promise<ForumReportWatchEntry[]> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required.')
  }

  const { userId, dbClient, payload } = auth
  await assertCovenantSteward(dbClient, userId, payload)

  const filterStatus = data?.status === 'reviewed' ? 'reviewed' : data?.status === 'all' ? null : 'open'
  const maxLimit = Math.min(Math.max(data?.limit ?? 50, 1), 100)

  const queryCondition = filterStatus ? eq(forumReports.status, filterStatus) : undefined
  const reportOffset = clampOffset(data?.offset)
  const reportQuery = dbClient
    .select()
    .from(forumReports)
    .where(queryCondition)
    .orderBy(desc(filterStatus === 'reviewed' ? forumReports.updatedAt : forumReports.createdAt), desc(forumReports.id))
    .limit(maxLimit)
  const reports = await (reportOffset > 0 ? reportQuery.offset(reportOffset) : reportQuery)

  if (reports.length === 0) return []

  const topicIds = [...new Set(reports.map((row) => row.topicId).filter((id): id is string => Boolean(id)))]
  const reporterIds = [...new Set(reports.map((row) => row.reporterId))]
  const postIds = [...new Set(reports.map((row) => row.postId).filter((id): id is string => Boolean(id)))]

  const [topicRows, reporterRows, postRows] = await Promise.all([
    topicIds.length
      ? dbClient
          .select({
            id: forumTopics.id,
            title: forumTopics.title,
            slug: forumTopics.slug,
            categoryId: forumTopics.categoryId,
            deletedAt: forumTopics.deletedAt,
            content: forumTopics.content,
          })
          .from(forumTopics)
          .where(inArray(forumTopics.id, topicIds))
      : Promise.resolve([]),
    reporterIds.length
      ? dbClient
          .select({
            id: profiles.id,
            handle: profiles.handle,
            larvaId: profiles.larvaId,
          })
          .from(profiles)
          .where(inArray(profiles.id, reporterIds))
      : Promise.resolve([]),
    postIds.length
      ? dbClient
          .select({
            id: forumPosts.id,
            deletedAt: forumPosts.deletedAt,
            content: forumPosts.content,
          })
          .from(forumPosts)
          .where(inArray(forumPosts.id, postIds))
      : Promise.resolve([]),
  ])

  const categoryIds = [...new Set(topicRows.map((row) => row.categoryId))]
  const categoryRows = categoryIds.length
    ? await dbClient
        .select({
          id: forumCategories.id,
          slug: forumCategories.slug,
        })
        .from(forumCategories)
        .where(inArray(forumCategories.id, categoryIds))
    : []

  const topicsById = new Map(topicRows.map((row) => [row.id, row]))
  const categoriesById = new Map(categoryRows.map((row) => [row.id, row]))
  const reportersById = new Map(reporterRows.map((row) => [row.id, row]))
  const postsById = new Map(postRows.map((row) => [row.id, row]))

  return reports.map((row) => {
    const topic = row.topicId ? topicsById.get(row.topicId) : undefined
    const reporter = reportersById.get(row.reporterId)
    const post = row.postId ? postsById.get(row.postId) : undefined
    const targetContent = post ? post.content : topic ? topic.content : null
    return {
      id: row.id,
      reporterId: row.reporterId,
      reporterName: resolveMemberPublicName({
        userId: row.reporterId,
        handle: reporter?.handle,
        larvaId: reporter?.larvaId,
      }),
      topicId: row.topicId,
      postId: row.postId,
      reason: row.reason,
      reasonLabel: forumReportReasonLabel(row.reason),
      note: row.note,
      status: row.status,
      createdAt: forumIsoOrNow(row.createdAt),
      updatedAt: forumIsoOrNow(row.updatedAt),
      topicTitle: topic?.title ?? null,
      topicSlug: topic?.slug ?? null,
      categorySlug: topic ? categoriesById.get(topic.categoryId)?.slug ?? null : null,
      targetKind: row.postId ? 'reply' : 'topic',
      targetWithdrawn: Boolean(topic?.deletedAt || post?.deletedAt),
      targetContent,
    }
  })
}

export interface ReviewForumReportInput {
  reportId: string
  userId?: string
  token?: string
}

export interface ForumReportReviewReceipt {
  id: string
  status: string
  alreadyReviewed: boolean
}

/**
 * Server Function: Elevated accounts mark an open flag as reviewed.
 * Soft status change only — the target body is not mutated.
 */
export const reviewForumReportHandler = async ({
  data,
  context,
}: ServerFnArgs<ReviewForumReportInput>): Promise<ForumReportReviewReceipt> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required.')
  }
  if (!data?.reportId) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  const { userId, dbClient, payload } = auth
  await assertCovenantSteward(dbClient, userId, payload)

  const [existing] = await dbClient
    .select({
      id: forumReports.id,
      status: forumReports.status,
    })
    .from(forumReports)
    .where(eq(forumReports.id, data.reportId))
    .limit(1)

  if (!existing) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }
  if (existing.status !== 'open') {
    return { id: existing.id, status: existing.status, alreadyReviewed: true }
  }

  const now = new Date()
  const [updated] = await dbClient
    .update(forumReports)
    .set({ status: 'reviewed', updatedAt: now })
    .where(eq(forumReports.id, existing.id))
    .returning({
      id: forumReports.id,
      status: forumReports.status,
    })

  if (!updated) {
    throw new Error(FORUM_REPORT_COPY.toastReviewError)
  }

  return {
    id: updated.id,
    status: updated.status,
    alreadyReviewed: false,
  }
}

export interface RemoveForumReportTargetInput {
  reportId: string
  userId?: string
  token?: string
}

export interface ForumReportRemovalReceipt {
  id: string
  status: string
  targetKind: 'topic' | 'reply'
  targetId: string
  alreadyWithdrawn: boolean
}

/**
 * Server Function: Elevated accounts soft-delete a flagged transmission from the forum.
 * Sets deletedAt on the forum post or topic (without dropping the DB row), and resolves open report(s).
 */
export const removeForumReportTargetHandler = async ({
  data,
  context,
}: ServerFnArgs<RemoveForumReportTargetInput>): Promise<ForumReportRemovalReceipt> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required.')
  }
  if (!data?.reportId) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  const { userId, dbClient, payload } = auth
  await assertCovenantSteward(dbClient, userId, payload)

  const [report] = await dbClient
    .select({
      id: forumReports.id,
      topicId: forumReports.topicId,
      postId: forumReports.postId,
      status: forumReports.status,
    })
    .from(forumReports)
    .where(eq(forumReports.id, data.reportId))
    .limit(1)

  if (!report) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  const now = new Date()
  let alreadyWithdrawn = false
  const targetKind: 'topic' | 'reply' = report.postId ? 'reply' : 'topic'
  const targetId = report.postId || report.topicId

  if (!targetId) {
    throw new Error(FORUM_REPORT_COPY.missingTarget)
  }

  if (report.postId) {
    const [post] = await dbClient
      .select({ id: forumPosts.id, deletedAt: forumPosts.deletedAt })
      .from(forumPosts)
      .where(eq(forumPosts.id, report.postId))
      .limit(1)

    if (!post) {
      throw new Error(FORUM_REPORT_COPY.missingTarget)
    }
    if (post.deletedAt) {
      alreadyWithdrawn = true
    } else {
      await dbClient
        .update(forumPosts)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(forumPosts.id, post.id))
    }

    // Resolve all open reports on this post
    await dbClient
      .update(forumReports)
      .set({ status: 'reviewed', updatedAt: now })
      .where(and(eq(forumReports.postId, report.postId), eq(forumReports.status, 'open')))
  } else if (report.topicId) {
    const [topic] = await dbClient
      .select({ id: forumTopics.id, deletedAt: forumTopics.deletedAt })
      .from(forumTopics)
      .where(eq(forumTopics.id, report.topicId))
      .limit(1)

    if (!topic) {
      throw new Error(FORUM_REPORT_COPY.missingTarget)
    }
    if (topic.deletedAt) {
      alreadyWithdrawn = true
    } else {
      await dbClient
        .update(forumTopics)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(forumTopics.id, topic.id))
    }

    // Resolve all open reports on this topic
    await dbClient
      .update(forumReports)
      .set({ status: 'reviewed', updatedAt: now })
      .where(and(eq(forumReports.topicId, report.topicId), isNull(forumReports.postId), eq(forumReports.status, 'open')))
  }

  // Ensure this report is resolved
  await dbClient
    .update(forumReports)
    .set({ status: 'reviewed', updatedAt: now })
    .where(eq(forumReports.id, report.id))

  return {
    id: report.id,
    status: 'reviewed',
    targetKind,
    targetId,
    alreadyWithdrawn,
  }
}

export interface RestoreForumReportTargetInput {
  reportId: string
  restoreContent?: boolean
  userId?: string
  token?: string
}

/**
 * Server Function: Elevated accounts restore a soft-deleted transmission back to the forum.
 */
export const restoreForumReportTargetHandler = async ({
  data,
  context,
}: ServerFnArgs<RestoreForumReportTargetInput>): Promise<{
  id: string
  restoredContent: boolean
}> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required.')
  }
  if (!data?.reportId) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  const { userId, dbClient, payload } = auth
  await assertCovenantSteward(dbClient, userId, payload)

  const [report] = await dbClient
    .select({
      id: forumReports.id,
      topicId: forumReports.topicId,
      postId: forumReports.postId,
    })
    .from(forumReports)
    .where(eq(forumReports.id, data.reportId))
    .limit(1)

  if (!report) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  const now = new Date()
  let restoredContent = false

  if (data?.restoreContent !== false) {
    if (report.postId) {
      await dbClient
        .update(forumPosts)
        .set({ deletedAt: null, updatedAt: now })
        .where(eq(forumPosts.id, report.postId))
      restoredContent = true
    } else if (report.topicId) {
      await dbClient
        .update(forumTopics)
        .set({ deletedAt: null, updatedAt: now })
        .where(eq(forumTopics.id, report.topicId))
      restoredContent = true
    }
  }

  return {
    id: report.id,
    restoredContent,
  }
}

/**
 * Server Function: Elevated accounts reopen a reviewed flag.
 */
export const reopenForumReportHandler = async ({
  data,
  context,
}: ServerFnArgs<{ reportId: string; userId?: string; token?: string }>): Promise<{
  id: string
  status: 'open'
}> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required.')
  }
  if (!data?.reportId) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  const { userId, dbClient, payload } = auth
  await assertCovenantSteward(dbClient, userId, payload)

  const now = new Date()
  const [updated] = await dbClient
    .update(forumReports)
    .set({ status: 'open', updatedAt: now })
    .where(eq(forumReports.id, data.reportId))
    .returning({ id: forumReports.id, status: forumReports.status })

  if (!updated) {
    throw new Error(FORUM_REPORT_COPY.missingReport)
  }

  return {
    id: updated.id,
    status: 'open',
  }
}

export interface ToggleForumVoteInput {
  topicId?: string
  postId?: string
  userId?: string
  token?: string
}

export interface ForumVoteResult {
  upvotes: number
  voted: boolean
}

/**
 * Server Function: Toggle an upvote on a topic (one vote per user).
 */
export const toggleForumTopicVoteHandler = async ({ data, context }: ServerFnArgs<ToggleForumVoteInput>): Promise<ForumVoteResult> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be logged in to upvote.')
  }
  if (!data?.topicId) {
    throw new Error('Topic ID required.')
  }

  const { userId, dbClient } = auth
  const topicId = data.topicId

  const [topic] = await dbClient
    .select({ upvotes: forumTopics.upvotes })
    .from(forumTopics)
    .where(eq(forumTopics.id, topicId))
    .limit(1)

  if (!topic) {
    throw new Error('This thread is no longer available. Refresh the forums and try again.')
  }

  const currentUpvotes = topic.upvotes

  const [existing] = await dbClient
    .select({ id: forumVotes.id })
    .from(forumVotes)
    .where(and(eq(forumVotes.userId, userId), eq(forumVotes.topicId, topicId)))
    .limit(1)

  if (existing) {
    await dbClient.delete(forumVotes).where(eq(forumVotes.id, existing.id))
    const newCount = Math.max(0, currentUpvotes - 1)
    await dbClient.update(forumTopics).set({ upvotes: newCount }).where(eq(forumTopics.id, topicId))
    return { upvotes: newCount, voted: false }
  }

  await dbClient.insert(forumVotes).values({ userId, topicId })
  const newCount = currentUpvotes + 1
  await dbClient.update(forumTopics).set({ upvotes: newCount }).where(eq(forumTopics.id, topicId))
  return { upvotes: newCount, voted: true }
}


export interface GetForumStandingInput {
  userId?: string
  token?: string
}

/**
 * Server Function: the signed-in member's forum Standing and what it unlocks.
 * Signed-out readers get null.
 */
export const getForumStandingHandler = async ({
  data,
  context,
}: ServerFnArgs<GetForumStandingInput>): Promise<ForumStandingDecision | null> => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return null
  return loadForumStanding(auth.dbClient, auth.userId, jwtClaimEmail(auth.payload))
}

/**
 * Server Function: Toggle an upvote on a reply (one vote per user).
 */
export const toggleForumPostVoteHandler = async ({ data, context }: ServerFnArgs<ToggleForumVoteInput>): Promise<ForumVoteResult> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: You must be logged in to upvote.')
  }
  if (!data?.postId) {
    throw new Error('Post ID required.')
  }

  const { userId, dbClient } = auth
  const postId = data.postId

  const [post] = await dbClient
    .select({ upvotes: forumPosts.upvotes })
    .from(forumPosts)
    .where(eq(forumPosts.id, postId))
    .limit(1)

  if (!post) {
    throw new Error('This reply is no longer available. Refresh the thread and try again.')
  }

  const currentUpvotes = post.upvotes

  const [existing] = await dbClient
    .select({ id: forumVotes.id })
    .from(forumVotes)
    .where(and(eq(forumVotes.userId, userId), eq(forumVotes.postId, postId)))
    .limit(1)

  if (existing) {
    await dbClient.delete(forumVotes).where(eq(forumVotes.id, existing.id))
    const newCount = Math.max(0, currentUpvotes - 1)
    await dbClient.update(forumPosts).set({ upvotes: newCount }).where(eq(forumPosts.id, postId))
    return { upvotes: newCount, voted: false }
  }

  await dbClient.insert(forumVotes).values({ userId, postId })
  const newCount = currentUpvotes + 1
  await dbClient.update(forumPosts).set({ upvotes: newCount }).where(eq(forumPosts.id, postId))
  return { upvotes: newCount, voted: true }
}


// Lead Capture & Field Manual Decryption API
const submitLeadSchema = z.object({
  email: z.string().email('Valid email telemetry is required for decryption transmission.'),
  source: z.string().optional().default('moltmax_guide'),
  referrer: z.string().max(300).optional(),
  turnstileToken: z.string().optional(),
  emailOptIn: z.boolean().optional().default(false),
})

export type SubmitLeadInput = z.input<typeof submitLeadSchema>

export async function submitLeadHandler(args: ServerFnArgs<SubmitLeadInput>) {
  const { data } = args
  const validated = submitLeadSchema.parse(data || {})
  const normalizedEmail = validated.email.trim().toLowerCase()
  const source = validated.source || 'moltmax_guide'
  const referrer = validated.referrer || null
  const emailOptIn = validated.emailOptIn ?? false

  const verification = await verifyTurnstileToken({ token: validated.turnstileToken, expectedAction: LEAD_CAPTURE_TURNSTILE_ACTION })
  if (!verification.success) throw new Error(verification.errorMessage || 'Bot protection check failed. Please try again.')
  const downloadUrl = getAbsoluteAssetUrl(GUIDE_PDF_KEY)
  let isExisting = false
  let marketingStatus: 'pending' | 'subscribed' | 'error' | undefined
  try {
    const db = getDb()
    const [existing] = await db.select().from(leads).where(eq(leads.email, normalizedEmail)).limit(1)
    isExisting = Boolean(existing)
    if (!existing) await db.insert(leads).values({ email: normalizedEmail, source, referrer, claimedPdf: true, emailOptIn: false })
    if (emailOptIn) {
      const { requestEmailOptIn } = await import('./email-opt-in')
      marketingStatus = (await requestEmailOptIn(normalizedEmail, source)).status
    }
  } catch {
    if (emailOptIn) marketingStatus = 'error'
    console.warn('[submitLead] Could not save lead preferences.')
  }
  return { success: true, isExisting, email: normalizedEmail, downloadUrl, marketingStatus,
    message: 'Your guide is ready.' }
}

// User Email Communication Preferences API
const updateEmailPreferencesSchema = z.object({
  emailOptIn: z.boolean(), source: z.string().optional(), token: z.string().optional(), userId: z.string().optional(),
})
export type UpdateEmailPreferencesInput = z.input<typeof updateEmailPreferencesSchema>

export async function updateEmailPreferencesHandler({ data, context }: ServerFnArgs<UpdateEmailPreferencesInput>) {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Authentication required to update email preferences.')
  const validated = updateEmailPreferencesSchema.parse(data || {})
  const { authUser } = await import('../../db/schema')
  const [user] = await auth.dbClient.select({ email: authUser.email }).from(authUser).where(eq(authUser.id, auth.userId)).limit(1)
  if (!user) throw new Error('Could not find your account.')
  const { setEmailPreference } = await import('./email-opt-in')
  const result = await setEmailPreference(user.email, validated.emailOptIn, 'settings_page')
  if (result.status === 'error') throw new Error('Could not send your subscription confirmation. Please try again.')
  return { success: true, emailOptIn: result.status === 'subscribed', confirmationPending: validated.emailOptIn && result.status === 'pending' }
}

// Legacy avatar preferences adapter; shares the unified character persistence contract.
const lobsterAvatarConfigSchema = z.object({
  ...avatarConfigShape,
  token: z.string().optional(),
  userId: z.string().optional(),
})

export type SaveLobsterAvatarInput = z.input<typeof lobsterAvatarConfigSchema>

export async function saveLobsterAvatarHandler({
  data,
  context,
}: ServerFnArgs<SaveLobsterAvatarInput>) {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Authentication required to save avatar.')
  }

  const validated = lobsterAvatarConfigSchema.parse(data || {})
  const { userId, dbClient } = auth

  const { isValidLobsterAvatarStyle, LOBSTER_AVATAR_STYLE } = await import('../lobster-avatar')
  if (!isValidLobsterAvatarStyle(validated.style)) {
    throw new Error('Invalid avatar style.')
  }

  const extras: Record<string, string | number | boolean> = {}
  for (const key of AVATAR_STORED_OPTIONAL_KEYS) {
    const value = validated[key]
    if (value === undefined) continue
    const cleaned = typeof value === 'string' ? value.trim() : value
    if (cleaned !== '') extras[key] = cleaned
  }
  const avatarConfig = {
    ...extras,
    style: LOBSTER_AVATAR_STYLE,
    seed: validated.seed.trim(),
  }

  const payload = await loadChassisPayload(dbClient, userId)
  await commitCharacter(
    dbClient,
    userId,
    payload.appearanceRevision ?? 0,
    avatarConfig as LobsterAvatarConfig,
    payload.items.map((i) => ({
      id: i.id,
      equippedSlot: i.equippedSlot,
      vaultIndex: i.vaultIndex,
    })),
  )
  const saved = await loadChassisPayload(dbClient, userId)
  return { success: true, avatarConfig: saved.config }
}

const clearLobsterAvatarSchema = z.object({
  token: z.string().optional(),
  userId: z.string().optional(),
})

export type ClearLobsterAvatarInput = z.input<typeof clearLobsterAvatarSchema>

export async function clearLobsterAvatarHandler({
  data,
  context,
}: ServerFnArgs<ClearLobsterAvatarInput>) {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Authentication required to clear avatar.')
  }

  const { userId, dbClient } = auth

  const payload = await loadChassisPayload(dbClient, userId)
  await commitCharacter(
    dbClient,
    userId,
    payload.appearanceRevision ?? 0,
    null,
    payload.items.map((i) => ({
      id: i.id,
      equippedSlot: i.equippedSlot,
      vaultIndex: i.vaultIndex,
    })),
  )

  return { success: true }
}

export interface GetDailyAlignmentInput {
  date?: string
  userId?: string
  token?: string
}

export interface ToggleDailyAlignmentInput {
  taskKey: string
  completed: boolean
  date: string
  userId?: string
  token?: string
}

export interface DailyAlignmentResponse {
  date: string
  tasks: AlignmentTaskItem[]
  completedKeys: string[]
  completedCount: number
  totalCount: number
  isAllCompleted: boolean
  history: Array<{ date: string; completedCount: number }>
  streakDays: number
  /** The member's practice-day changes, oldest first. Empty means the default (Mon to Fri). */
  practiceSchedule?: PracticeSchedule
  xp?: number
  stage?: number
  progression?: ProgressionState
  /** Gems this toggle added (positive) or took back (negative). Only set by the toggle. */
  gemsDelta?: number
}

const getDailyAlignmentSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  userId: z.string().optional(),
  token: z.string().optional(),
})

const toggleDailyAlignmentSchema = z.object({
  taskKey: z.string().min(1),
  completed: z.boolean(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  userId: z.string().optional(),
  token: z.string().optional(),
})

export async function syncUserProgression(dbClient: Db, userId: string): Promise<{ xp: number; stage: number }> {
  try {
    const [sumResult] = await dbClient
      .select({
        totalXp: sql<number>`COALESCE(SUM(${xpTransactions.amount}), 0)::int`,
      })
      .from(xpTransactions)
      .where(eq(xpTransactions.userId, userId))

    let totalXp = Math.max(0, sumResult?.totalXp ?? 0)

    // Fallback: If user had an existing legacy stage before XP ledger, seed their starting XP
    if (totalXp === 0) {
      const [existingProfile] = await dbClient
        .select({ xp: profiles.xp, stage: profiles.stage })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1)

      if (existingProfile && (existingProfile.stage > 1 || existingProfile.xp > 0)) {
        totalXp = Math.max(
          existingProfile.xp,
          STAGE_THRESHOLDS.find((s) => s.stage === existingProfile.stage)?.minXp ?? 0
        )
        if (totalXp > 0) {
          await dbClient
            .insert(xpTransactions)
            .values({
              userId,
              amount: totalXp,
              source: 'legacy_stage_migration',
              sourceKey: `legacy_stage:${existingProfile.stage}`,
              description: `Legacy clearance alignment for Stage ${existingProfile.stage}`,
            })
            .onConflictDoNothing()
        }
      }
    }

    const computedStage = calculateStage(totalXp).stage

    await dbClient
      .update(profiles)
      .set({
        xp: totalXp,
        stage: computedStage,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, userId))

    return { xp: totalXp, stage: computedStage }
  } catch (err) {
    console.warn('[syncUserProgression] progression update warning:', err)
    return { xp: 0, stage: 1 }
  }
}

export const getDailyAlignmentData = async (
  dbClient: Db,
  userId: string,
  targetDate: string
): Promise<DailyAlignmentResponse> => {
  // Keep the streak scan bounded to the legacy 364-day ceiling when a carry
  // has not been created yet; the member-facing history remains exactly 90d.
  const STREAK_FALLBACK_LOOKBACK_DAYS = 52 * 7 - 1
  const queryStartDate = shiftDays(targetDate, -STREAK_FALLBACK_LOOKBACK_DAYS)
  const streakScanStartDate = sql<string>`COALESCE(
    (
      SELECT to_char(("anchorDate"::date + 1), 'YYYY-MM-DD')
      FROM routine_streak_carries
      WHERE "userId" = ${userId} AND "anchorDate" < ${targetDate}
      LIMIT 1
    ),
    ${queryStartDate}
  )`
  const rawCompletions = dbClient
    .select({
      completedOn: routineCompletions.completedOn,
      taskKey: routineCompletions.taskKey,
      rowKind: sql<string>`'task'`,
      streakDays: sql<number | null>`NULL::integer`,
    })
    .from(routineCompletions)
    .where(
      and(
        eq(routineCompletions.userId, userId),
        sql`${routineCompletions.completedOn} >= ${streakScanStartDate}`,
        sql`${routineCompletions.completedOn} <= ${targetDate}`
      )
    )
  const summarizedCompletions = dbClient
    .select({
      completedOn: routineDaySummaries.completedOn,
      taskKey: sql<string>`unnest(${routineDaySummaries.taskKeys})`,
      rowKind: sql<string>`'task'`,
      streakDays: sql<number | null>`NULL::integer`,
    })
    .from(routineDaySummaries)
    .where(
      and(
        eq(routineDaySummaries.userId, userId),
        sql`${routineDaySummaries.completedOn} >= ${streakScanStartDate}`,
        sql`${routineDaySummaries.completedOn} <= ${targetDate}`
      )
    )
  const streakCarry = dbClient
    .select({
      completedOn: routineStreakCarries.anchorDate,
      taskKey: sql<string>`''`,
      rowKind: sql<string>`'carry'`,
      streakDays: routineStreakCarries.streakDays,
    })
    .from(routineStreakCarries)
    .where(eq(routineStreakCarries.userId, userId))
  const scheduleRows = dbClient
    .select({
      completedOn: practiceDaySchedules.effectiveFrom,
      taskKey: sql<string>`''`,
      rowKind: sql<string>`'schedule'`,
      streakDays: sql<number | null>`${practiceDaySchedules.days}::integer`,
    })
    .from(practiceDaySchedules)
    .where(eq(practiceDaySchedules.userId, userId))
  // One SQL statement gives raw, compacted task keys, the carry and the practice days the
  // same snapshot while cleanup advances the retention boundary.
  const alignmentRows = await union(rawCompletions, summarizedCompletions, streakCarry, scheduleRows)
  const practiceSchedule = normalizeSchedule(
    alignmentRows
      .filter((row) => row.rowKind === 'schedule')
      .map((row) => ({ from: row.completedOn, days: Number(row.streakDays ?? 0) })),
  )
  const carryRow = alignmentRows.find((row) => row.rowKind === 'carry')
  const carry = carryRow
    ? { anchorDate: carryRow.completedOn, streakDays: Number(carryRow.streakDays ?? 0) }
    : null
  const pastCompletions = alignmentRows.filter((row) => row.rowKind === 'task')

  const completedKeys = pastCompletions
    .filter((row) => row.completedOn === targetDate)
    .map((row) => row.taskKey)
  const tasks = mergeCompletions(completedKeys)
  const completedCount = completedKeys.length

  const dayCounts = new Map<string, Set<string>>()
  for (const c of pastCompletions) {
    if (!dayCounts.has(c.completedOn)) {
      dayCounts.set(c.completedOn, new Set())
    }
    dayCounts.get(c.completedOn)!.add(c.taskKey)
  }

  const history: Array<{ date: string; completedCount: number }> = []
  for (let i = ALIGNMENT_HISTORY_DAYS - 1; i >= 0; i--) {
    const d = shiftDays(targetDate, -i)
    const count = dayCounts.get(d)?.size || 0
    history.push({ date: d, completedCount: count })
  }

  const streakStartDate = carry && carry.anchorDate < targetDate
    ? shiftDays(carry.anchorDate, 1)
    : queryStartDate
  const streakHistory: Array<{ date: string; completedCount: number }> = []
  const streakDayCount = Math.max(0, Math.round((Date.parse(`${targetDate}T00:00:00Z`) - Date.parse(`${streakStartDate}T00:00:00Z`)) / 86_400_000))
  for (let i = streakDayCount; i >= 0; i--) {
    const d = shiftDays(targetDate, -i)
    streakHistory.push({ date: d, completedCount: dayCounts.get(d)?.size || 0 })
  }
  const streakDays = computeStreakWithCarry(
    streakHistory,
    targetDate,
    carry,
    TOTAL_ALIGNMENT_TASKS,
    practiceDayChecker(practiceSchedule),
  )

  // Fetch or sync user XP and stage
  let xp = 0
  let stage = 1
  try {
    const [profileRecord] = await dbClient
      .select({
        xp: profiles.xp,
        stage: profiles.stage,
      })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1)

    xp = profileRecord?.xp ?? 0
    stage = profileRecord?.stage ?? 1
  } catch (err) {
    console.warn('[getDailyAlignmentData] profile XP query warning:', err)
  }

  const progression = calculateProgression(xp, stage)

  return {
    date: targetDate,
    tasks,
    completedKeys,
    completedCount,
    totalCount: TOTAL_ALIGNMENT_TASKS,
    isAllCompleted: completedCount >= TOTAL_ALIGNMENT_TASKS,
    history,
    streakDays,
    practiceSchedule,
    xp,
    stage,
    progression,
  }
}

export const getDailyAlignmentHandler = async ({
  data,
  context,
}: ServerFnArgs<GetDailyAlignmentInput>): Promise<DailyAlignmentResponse> => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  const { date } = getDailyAlignmentSchema.parse(data || {})
  const targetDate = date || localDateString()

  if (!auth) {
    const tasks = mergeCompletions([])
    const progression = calculateProgression(0, 1)
    return {
      date: targetDate,
      tasks,
      completedKeys: [],
      completedCount: 0,
      totalCount: TOTAL_ALIGNMENT_TASKS,
      isAllCompleted: false,
      history: [],
      streakDays: 0,
      practiceSchedule: [],
      xp: 0,
      stage: 1,
      progression,
    }
  }

  return await getDailyAlignmentData(auth.dbClient, auth.userId, targetDate)
}

export const toggleDailyAlignmentTaskHandler = async ({
  data,
  context,
}: ServerFnArgs<ToggleDailyAlignmentInput>): Promise<DailyAlignmentResponse> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Unauthenticated: Authentication required to update daily alignment.')
  }

  const { taskKey, completed, date } = toggleDailyAlignmentSchema.parse(data)
  const { userId, dbClient } = auth

  const targetTask = CANONICAL_ALIGNMENT_TASKS.find((t) => t.key === taskKey)
  if (!targetTask) {
    throw new Error(`Invalid liturgy identifier: ${taskKey}`)
  }
  if (!isAlignmentDateWritable(date)) {
    throw new Error(
      'That date is outside the allowed window. Check off liturgies for yesterday, today, or tomorrow.'
    )
  }
  const taskTitle = targetTask.title || taskKey

  const [beforeProfile] = await dbClient
    .select({ stage: profiles.stage, chitinGems: profiles.chitinGems })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1)
  const previousStage = beforeProfile?.stage ?? 1
  const previousGems = beforeProfile?.chitinGems ?? 0

  if (completed) {
    await dbClient
      .insert(routineCompletions)
      .values({
        userId,
        taskKey,
        completedOn: date,
      })
      .onConflictDoNothing()
    const { tryQualifyReferral } = await import('./referrals')
    await tryQualifyReferral(dbClient, userId)
    try {
      await recordRoutineCompletedEvent(dbClient, userId, taskKey, date)
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] activity event write warning:', err)
    }

    // 1. Award base XP for this specific liturgy
    try {
      await dbClient
        .insert(xpTransactions)
        .values({
          userId,
          amount: XP_CONFIG.taskCompletionXp,
          source: 'task_completion',
          sourceKey: `routine:${taskKey}:${date}`,
          description: `Completed liturgy: ${taskTitle}`,
        })
        .onConflictDoNothing()
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] task XP transaction warning:', err)
    }

    // 2. Check if all tasks for today are now completed
    try {
      const dayRows = await dbClient
        .select({ taskKey: routineCompletions.taskKey })
        .from(routineCompletions)
        .where(
          and(
            eq(routineCompletions.userId, userId),
            eq(routineCompletions.completedOn, date)
          )
        )

      if (dayRows.length >= TOTAL_ALIGNMENT_TASKS) {
        await dbClient
          .insert(xpTransactions)
          .values({
            userId,
            amount: XP_CONFIG.allTasksDailyBonusXp,
            source: 'all_tasks_bonus',
            sourceKey: `routine_all:${date}`,
            description: `Daily Alignment Complete: All ${TOTAL_ALIGNMENT_TASKS} liturgies executed`,
          })
          .onConflictDoNothing()
      }
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] all tasks bonus warning:', err)
    }

    // 3. Recalculate progression and update profile
    try {
      await syncUserProgression(dbClient, userId)
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] sync progression warning:', err)
    }
  } else {
    await dbClient
      .delete(routineCompletions)
      .where(
        and(
          eq(routineCompletions.userId, userId),
          eq(routineCompletions.taskKey, taskKey),
          eq(routineCompletions.completedOn, date)
        )
      )
    try {
      await deleteRoutineCompletedEvent(dbClient, userId, taskKey, date)
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] activity event delete warning:', err)
    }

    // Revoke base task XP and all-tasks bonus if unchecked
    try {
      await dbClient
        .delete(xpTransactions)
        .where(
          and(
            eq(xpTransactions.userId, userId),
            or(
              eq(xpTransactions.sourceKey, `routine:${taskKey}:${date}`),
              eq(xpTransactions.sourceKey, `routine_all:${date}`),
              like(xpTransactions.sourceKey, `streak:%:${date}`)
            )
          )
        )
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] XP revoke warning:', err)
    }

    // Recalculate progression and update profile
    try {
      await syncUserProgression(dbClient, userId)
    } catch (err) {
      console.warn('[toggleDailyAlignmentTaskFn] sync progression warning:', err)
    }
  }

  const result = await getDailyAlignmentData(dbClient, userId, date)

  try {
    if (result.isAllCompleted) {
      await recordDayAlignedEvent(dbClient, userId, date, result.completedCount, result.totalCount)
      const streakBonus = getStreakMilestoneBonus(result.streakDays)
      if (streakBonus > 0) {
        await dbClient
          .insert(xpTransactions)
          .values({
            userId,
            amount: streakBonus,
            source: 'streak_milestone',
            sourceKey: `streak:${result.streakDays}:${date}`,
            description: `Streak milestone: ${result.streakDays} days`,
          })
          .onConflictDoNothing()
        await recordStreakMilestoneEvent(dbClient, userId, date, result.streakDays, streakBonus)
      }
    }
    const nextStage = result.stage ?? previousStage
    if (nextStage > previousStage) {
      await recordStageReachedEvent(dbClient, userId, nextStage, previousStage)
    }
  } catch (err) {
    console.warn('[toggleDailyAlignmentTaskFn] highlight activity warning:', err)
  }

  let gemsDelta = 0
  try {
    const { awardGems, dailyGemAwards, revokeDailyGems, checkGemMilestones } = await import('./gems')
    if (completed) {
      await awardGems(dbClient, userId, dailyGemAwards(date, result.isAllCompleted, result.streakDays))
    } else {
      await revokeDailyGems(dbClient, userId, date)
    }
    await checkGemMilestones(dbClient, userId)
    const [after] = await dbClient
      .select({ chitinGems: profiles.chitinGems })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1)
    gemsDelta = (after?.chitinGems ?? previousGems) - previousGems
  } catch (err) {
    console.warn('[toggleDailyAlignmentTaskFn] gem award warning:', err)
  }

  return { ...result, gemsDelta }
}



export interface SetPracticeDaysInput {
  days: number
  /** The member's own today (YYYY-MM-DD); the change applies from the day after. */
  date: string
  userId?: string
  token?: string
}

const setPracticeDaysSchema = z.object({
  days: z.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  userId: z.string().optional(),
  token: z.string().optional(),
})

/**
 * Saves a member's practice days. The change applies from tomorrow, so today's off or
 * practice status (and the streak it protects) can't be changed after the fact. Saving
 * twice in one day replaces tomorrow's change.
 */
export const setPracticeDaysHandler = async ({
  data,
  context,
}: ServerFnArgs<SetPracticeDaysInput>): Promise<{ practiceSchedule: PracticeSchedule; effectiveFrom: string }> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) {
    throw new Error('Sign in to choose your practice days.')
  }
  const { days, date } = setPracticeDaysSchema.parse(data)
  if (!isValidPracticeDays(days)) {
    throw new Error(`Pick at least ${MIN_PRACTICE_DAYS} practice days.`)
  }
  if (!isAlignmentDateWritable(date)) {
    throw new Error('Your device date looks wrong. Check it and try again.')
  }
  const { userId, dbClient } = auth
  const effectiveFrom = shiftDays(date, 1)

  await dbClient
    .delete(practiceDaySchedules)
    .where(and(eq(practiceDaySchedules.userId, userId), sql`${practiceDaySchedules.effectiveFrom} > ${effectiveFrom}`))
  await dbClient
    .insert(practiceDaySchedules)
    .values({ userId, effectiveFrom, days })
    .onConflictDoUpdate({
      target: [practiceDaySchedules.userId, practiceDaySchedules.effectiveFrom],
      set: { days, updatedAt: new Date() },
    })

  const rows = await dbClient
    .select({ from: practiceDaySchedules.effectiveFrom, days: practiceDaySchedules.days })
    .from(practiceDaySchedules)
    .where(eq(practiceDaySchedules.userId, userId))
  return { practiceSchedule: normalizeSchedule(rows), effectiveFrom }
}

export interface GetActivityEventsInput {
  userId?: string
  token?: string
  limit?: number
}

const getActivityEventsSchema = z.object({
  userId: z.string().optional(),
  token: z.string().optional(),
  limit: z.number().int().min(1).max(40).optional(),
})

export const getActivityEventsHandler = async ({
  data,
  context,
}: ServerFnArgs<GetActivityEventsInput>) => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return []
  const parsed = getActivityEventsSchema.parse(data || {})
  try {
    return await listActivityEventsForUser(auth.dbClient, auth.userId, parsed.limit)
  } catch (error) {
    console.error('[ServerFn getActivityEventsFn] DB query failed:', error)
    return []
  }
}


export interface GetActivityFeedInput {
  userId?: string
  token?: string
  scope?: 'self' | 'circle'
  filter?: ActivityFeedFilter
  limit?: number
  cursor?: string
}

const getActivityFeedSchema = z.object({
  userId: z.string().optional(),
  token: z.string().optional(),
  scope: z.enum(['self', 'circle']).optional(),
  filter: z.enum(ACTIVITY_FEED_FILTER_IDS).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  cursor: z.string().min(1).max(120).optional(),
})

export const getActivityFeedHandler = async ({
  data,
  context,
}: ServerFnArgs<GetActivityFeedInput>) => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return { events: [], nextCursor: null }
  const parsed = getActivityFeedSchema.parse(data || {})
  try {
    return await listActivityFeed(auth.dbClient, auth.userId, {
      scope: parsed.scope,
      filter: parsed.filter,
      limit: parsed.limit,
      cursor: parsed.cursor,
    })
  } catch (error) {
    console.error('[ServerFn getActivityFeedFn] DB query failed:', error)
    return { events: [], nextCursor: null }
  }
}

// ─── Chassis loadout (equipment vault) ───────────────────────────────────────

// ─── Chassis loadout (equipment vault) ───────────────────────────────────────

function toGearState(row: typeof userGearItems.$inferSelect): GearItemState {
  const look = isLookSlot(row.equippedSlot) ? row.equippedSlot : null
  let equippedSlot = look ? null : normalizeEquipSlot(row.equippedSlot as EquipSlotId | 'claws' | null)
  if (equippedSlot === 'head' && gearCatalogRow(row.catalogItemId)?.category === 'face') {
    equippedSlot = 'face'
  }
  return {
    id: row.id,
    catalogItemId: row.catalogItemId,
    equippedSlot,
    vaultIndex: row.vaultIndex ?? null,
    lookSlot: look,
  }
}

async function loadChassisPayload(dbClient: Db, userId: string): Promise<ChassisLoadoutPayload> {
  await dbClient.execute(sql`SELECT public.initialize_character(${userId})`)
  // One statement gives config, revision, and owned placements the same MVCC snapshot.
  // Separate concurrent SELECTs could pair a newer revision with older equipment.
  const result = await dbClient.execute<{
    items: (typeof userGearItems.$inferSelect)[]
    profile: typeof profiles.$inferSelect
    unlocks: string[]
    stats: { moltmaxDimensionScores: Record<string, number> | null; moltmaxCompletedAt: string | null } | null
  }>(sql`SELECT
    (SELECT COALESCE(jsonb_agg(g ORDER BY g.id), '[]'::jsonb) FROM public.user_gear_items g WHERE g."userId"=${userId}) AS items,
    (SELECT to_jsonb(p) FROM public.profiles p WHERE p.id=${userId}) AS profile,
    (SELECT COALESCE(jsonb_agg(u."catalogItemId"), '[]'::jsonb) FROM public.gear_unlocks u WHERE u."userId"=${userId}) AS unlocks,
    (SELECT jsonb_build_object('moltmaxDimensionScores', s."moltmaxDimensionScores", 'moltmaxCompletedAt', s."moltmaxCompletedAt") FROM public.user_stats s WHERE s."userId"=${userId}) AS stats`)
  const { items: gearRows, profile, unlocks, stats } = result.rows[0]
  const items = gearRows.map(toGearState)
  // Everyone, admins included, wears what they own: the starter set, anything unlocked, and anything already placed.
  const owned = new Set<string>([
    ...STARTER_EQUIPMENT_CATALOG_IDS,
    ...(unlocks ?? []),
    ...items.map((i) => i.catalogItemId),
  ])
  const catalog = GEAR_CATALOG.filter((c) => owned.has(c.id) && getEquipmentVisual(c.appearanceKey || c.slug)).map(toCatalogRef)
  return {
    catalog,
    items,
    totals: computeLoadoutTotals(items, new Map(catalog.map((c) => [c.id, c]))),
    vaultSize: VAULT_SIZE,
    config: profile ? withCharacterAppearance(profile).avatarConfig : null,
    appearanceRevision: profile?.appearanceRevision ?? 0,
    allUnlocked: true,
    vectorBase: resolveVectorBase(stats, userId),
  }
}

/**
 * Owned pieces live in the collection, so gear rows only exist while placed.
 * Unplaced gear rows (left behind by a save that failed after granting) are dropped.
 */
async function dropUnplacedAdminGear(dbClient: Db, userId: string) {
  await dbClient.execute(sql`DELETE FROM public.user_gear_items g USING public.equipment_catalog c
    WHERE g."userId"=${userId} AND c.id=g."catalogItemId" AND c.kind='gear'
      AND g."equippedSlot" IS NULL AND g."vaultIndex" IS NULL`)
}

/** Save step: create instances for newly equipped owned pieces and drop released ones. */
async function applyAdminGearChanges(
  dbClient: Db,
  userId: string,
  payload: ChassisLoadoutPayload,
  grants: { id: string; catalogItemId: string }[],
  release: string[],
) {
  const gear = new Set(payload.catalog.filter((c) => c.kind === 'gear').map((c) => c.id))
  const owned = new Set(payload.items.map((i) => i.id))
  if (grants.some((g) => owned.has(g.id) || !gear.has(g.catalogItemId)))
    throw new Error('Invalid or unowned equipment placement.')
  const released = release.filter((id) => owned.has(id))
  if (released.length)
    await dbClient
      .delete(userGearItems)
      .where(and(eq(userGearItems.userId, userId), inArray(userGearItems.id, released)))
  if (grants.length) await ensureGearCatalog(dbClient)
  if (grants.length)
    await dbClient
      .insert(userGearItems)
      .values(grants.map((g) => ({ id: g.id, userId, catalogItemId: g.catalogItemId })))
}

async function commitCharacter(
  dbClient: Db,
  userId: string,
  revision: number,
  config: LobsterAvatarConfig | null,
  placements: CharacterPlacement[],
) {
  try {
    await dbClient.execute(
      sql`SELECT public.commit_character(${userId},${revision},${config ? JSON.stringify(config) : null}::jsonb,${JSON.stringify(placements)}::jsonb)`,
    )
  } catch (error) {
    const cause =
      (error as { cause?: { message?: string } }).cause?.message ??
      (error instanceof Error ? error.message : '')
    if (
      /Your character changed|Invalid or unowned|Duplicate equipment|Include every owned/.test(
        cause,
      )
    )
      throw new Error(cause.split('\n')[0])
    throw new Error('Could not save your character. Please try again.')
  }
  if (config) {
    const { tryQualifyReferral } = await import('./referrals')
    await tryQualifyReferral(dbClient, userId)
  }
}

export interface SaveCharacterInput {
  token?: string
  userId?: string
  expectedRevision: number
  config: LobsterAvatarConfig
  placements: CharacterPlacement[]
  /** New instances of owned pieces that the draft equips. */
  grants?: { id: string; catalogItemId: string }[]
  /** Placed instances the draft let go of. */
  release?: string[]
}
export async function saveCharacterHandler({ data, context }: ServerFnArgs<SaveCharacterInput>) {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to save your character.')
  if (!data) throw new Error('Missing character payload.')
  const config = z.object(avatarConfigShape).parse(data.config)
  if (config.style !== 'critters') throw new Error('Invalid character style.')
  let payload = await loadChassisPayload(auth.dbClient, auth.userId)
  const grants = data.grants ?? []
  const release = data.release ?? []
  if (grants.length || release.length) {
    if (!payload.allUnlocked) throw new Error('Invalid or unowned equipment placement.')
    if ((payload.appearanceRevision ?? 0) !== data.expectedRevision)
      throw new Error('Your character changed in another session. Reload before saving.')
    await dropUnplacedAdminGear(auth.dbClient, auth.userId)
    await applyAdminGearChanges(auth.dbClient, auth.userId, payload, grants, release)
    payload = await loadChassisPayload(auth.dbClient, auth.userId)
  }
  const error = validateCharacterPlacements(payload.items, payload.catalog, data.placements)
  if (error) throw new Error(error)
  await commitCharacter(
    auth.dbClient,
    auth.userId,
    data.expectedRevision,
    config as LobsterAvatarConfig,
    data.placements,
  )
  return loadChassisPayload(auth.dbClient, auth.userId)
}

/**
 * What a guest edits in Customize: the starter character a new member gets, with no database
 * writes. Their draft stays in the browser until they sign up.
 */
async function loadGuestChassisPayload(dbClient: Db): Promise<ChassisLoadoutPayload> {
  const owned = new Set(STARTER_EQUIPMENT_CATALOG_IDS)
  const catalog = GEAR_CATALOG.filter((c) => owned.has(c.id) && getEquipmentVisual(c.appearanceKey || c.slug)).map(toCatalogRef)
  const listed = new Set(catalog.map((c) => c.id))
  const items = guestStarterItems().filter((i) => listed.has(i.catalogItemId))
  return {
    catalog,
    items,
    totals: computeLoadoutTotals(items, new Map(catalog.map((c) => [c.id, c]))),
    vaultSize: VAULT_SIZE,
    config: null,
    appearanceRevision: 0,
    allUnlocked: true,
    vectorBase: resolveVectorBase(null, 'guest'),
  }
}

export const getChassisLoadoutHandler = async ({
  data,
  context,
}: ServerFnArgs<{ token?: string; userId?: string }>) => {
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!auth) return loadGuestChassisPayload(context?.db || getDb())
  const payload = await loadChassisPayload(auth.dbClient, auth.userId)
  if (!payload.allUnlocked || payload.items.every((i) => i.equippedSlot || i.vaultIndex !== null))
    return payload
  await dropUnplacedAdminGear(auth.dbClient, auth.userId)
  return loadChassisPayload(auth.dbClient, auth.userId)
}


const moveGearTargetSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('equip'),
    slot: z.enum(EQUIP_SLOT_IDS as [EquipSlotId, ...EquipSlotId[]]),
  }),
  z.object({
    type: z.literal('vault'),
    index: z.number().int().min(0).max(VAULT_SIZE - 1),
  }),
])

interface MoveGearItemInput {
  itemId: string
  target: MoveTarget
  token?: string
  userId?: string
}

export const moveGearItemHandler = async ({ data, context }: ServerFnArgs<MoveGearItemInput>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to update equipment.')
  if (!data?.itemId || !data?.target) throw new Error('Missing gear move payload.')
  const { userId, dbClient } = auth

  const payload = await loadChassisPayload(dbClient, userId)
  const currentPlan = planGearMove(
    payload.items,
    new Map(payload.catalog.map((c) => [c.id, c])),
    data.itemId,
    data.target,
    VAULT_SIZE,
  )
  if (!currentPlan.ok) throw new Error(currentPlan.error)
  const updates = new Map(currentPlan.updates.map((u) => [u.id, u]))
  const placements = payload.items.map((item) => ({
    id: item.id,
    equippedSlot: item.equippedSlot,
    vaultIndex: item.vaultIndex,
    ...updates.get(item.id),
  }))
  await commitCharacter(
    dbClient,
    userId,
    payload.appearanceRevision ?? 0,
    payload.config ?? null,
    placements,
  )

  return loadChassisPayload(dbClient, userId)
}

// ─── Public profiles & connections ───────────────────────────────────────────

async function loadMemberEquippedLoadout(dbClient: Db, targetUserId: string) {
  const [[owner], [stats]] = await Promise.all([
    dbClient
      .select({ version: profiles.equipmentVersion })
      .from(profiles)
      .where(eq(profiles.id, targetUserId))
      .limit(1),
    dbClient
      .select({
        moltmaxDimensionScores: userStats.moltmaxDimensionScores,
        moltmaxCompletedAt: userStats.moltmaxCompletedAt,
      })
      .from(userStats)
      .where(eq(userStats.userId, targetUserId))
      .limit(1),
  ])
  const vectorBase = resolveVectorBase(stats, targetUserId)
  if (owner?.version !== 1)
    return { catalog: [], items: [], totals: computeLoadoutTotals([], new Map()), vectorBase }
  const gearRows = await dbClient
    .select()
    .from(userGearItems)
    .where(eq(userGearItems.userId, targetUserId))

  const catalog = GEAR_CATALOG.map(toCatalogRef)
  const items = gearRows.map(toGearState).filter((item) => item.equippedSlot != null)
  const catalogById = new Map(catalog.map((c) => [c.id, c]))
  const totals = computeLoadoutTotals(items, catalogById)

  return {
    catalog: catalog.filter((c) => items.some((item) => item.catalogItemId === c.id)),
    items,
    totals,
    vectorBase,
  }
}

export async function resolveRelationship(
  dbClient: Db,
  viewerId: string,
  targetId: string
): Promise<{ relationship: RelationshipState; pendingRequestId: string | null }> {
  if (viewerId === targetId) {
    return { relationship: 'self', pendingRequestId: null }
  }

  const [userAId, userBId] = normalizeFriendPair(viewerId, targetId)
  const [friendship] = await dbClient
    .select({ id: friendships.id })
    .from(friendships)
    .where(and(eq(friendships.userAId, userAId), eq(friendships.userBId, userBId)))
    .limit(1)

  if (friendship) {
    return { relationship: 'friends', pendingRequestId: null }
  }

  const pending = await dbClient
    .select({
      id: friendRequests.id,
      senderId: friendRequests.senderId,
      recipientId: friendRequests.recipientId,
    })
    .from(friendRequests)
    .where(
      and(
        eq(friendRequests.status, 'pending'),
        or(
          and(eq(friendRequests.senderId, viewerId), eq(friendRequests.recipientId, targetId)),
          and(eq(friendRequests.senderId, targetId), eq(friendRequests.recipientId, viewerId))
        )
      )
    )
    .limit(1)

  if (pending[0]) {
    if (pending[0].senderId === viewerId) {
      return { relationship: 'pending_sent', pendingRequestId: pending[0].id }
    }
    return { relationship: 'pending_received', pendingRequestId: pending[0].id }
  }

  return { relationship: 'none', pendingRequestId: null }
}

export async function recordForumMentions(
  dbClient: Db,
  input: {
    actorUserId: string
    actorPublicName: string
    content: string
    sourceType: 'topic' | 'post'
    sourceId: string
    topicId: string
    topicSlug?: string
    categorySlug?: string
  },
): Promise<string[]> {
  const handles = extractMentionHandles(input.content)
  if (handles.length === 0) return []

  const rows = await dbClient
    .select({
      id: profiles.id,
      handle: profiles.handle,
    })
    .from(profiles)
    .where(
      or(
        ...handles.map(
          (handle) => sql`lower(${profiles.handle}) = ${normalizeHandleForCompare(handle)}`,
        ),
      ),
    )

  const copy = presentForumMentionNotification({ handle: input.actorPublicName })
  const seen = new Set<string>()
  const mentionedUserIds: string[] = []

  for (const row of rows) {
    if (!row.id || row.id === input.actorUserId || seen.has(row.id)) continue
    seen.add(row.id)
    await insertNotification(dbClient, {
      userId: row.id,
      kind: 'forum_mention',
      actorUserId: input.actorUserId,
      title: copy.title,
      detail: copy.detail,
      payload: {
        profileId: input.actorUserId,
        topicId: input.topicId,
        postId: input.sourceType === 'post' ? input.sourceId : undefined,
        categorySlug: input.categorySlug,
        topicSlug: input.topicSlug,
        handle: row.handle?.trim() || undefined,
      },
      sourceKey: forumMentionSourceKey(input.sourceType, input.sourceId, row.id),
    })
    mentionedUserIds.push(row.id)
  }

  return mentionedUserIds
}

export async function recordForumReplyNotifications(
  dbClient: Db,
  input: {
    actorUserId: string
    actorPublicName: string
    replyPostId: string
    topicId: string
    topicAuthorUserId?: string | null
    parentAuthorUserId?: string | null
    skipUserIds?: string[]
    topicSlug?: string
    categorySlug?: string
  },
): Promise<number> {
  const skip = new Set(input.skipUserIds ?? [])
  skip.add(input.actorUserId)

  const recipients = new Map<string, ForumReplyTarget>()
  if (input.topicAuthorUserId && !skip.has(input.topicAuthorUserId)) {
    recipients.set(input.topicAuthorUserId, 'topic')
  }
  if (input.parentAuthorUserId && !skip.has(input.parentAuthorUserId)) {
    recipients.set(input.parentAuthorUserId, 'post')
  }

  if (recipients.size === 0) return 0

  let written = 0
  for (const [recipientUserId, replyTarget] of recipients) {
    const copy = presentForumReplyNotification({
      handle: input.actorPublicName,
      target: replyTarget,
    })
    await insertNotification(dbClient, {
      userId: recipientUserId,
      kind: 'forum_reply',
      actorUserId: input.actorUserId,
      title: copy.title,
      detail: copy.detail,
      payload: {
        profileId: input.actorUserId,
        topicId: input.topicId,
        postId: input.replyPostId,
        categorySlug: input.categorySlug,
        topicSlug: input.topicSlug,
        replyTarget,
      },
      sourceKey: forumReplySourceKey(input.replyPostId, recipientUserId),
    })
    written += 1
  }

  return written
}

export async function insertNotification(
  dbClient: Db,
  input: {
    userId: string
    kind: NotificationKind
    actorUserId: string
    title: string
    detail: string
    payload: NotificationPayload
    sourceKey: string
  }
) {
  await dbClient
    .insert(notifications)
    .values({
      userId: input.userId,
      kind: input.kind,
      actorUserId: input.actorUserId,
      title: input.title,
      detail: input.detail,
      payload: input.payload,
      sourceKey: input.sourceKey,
    })
    .onConflictDoNothing()
}

async function findMemberProfileByRouteKey(dbClient: Db, routeKey: string) {
  const key = routeKey.trim()
  if (!key) return null
  const rows = await dbClient
    .select({
      id: profiles.id,
      larvaId: profiles.larvaId,
      handle: profiles.handle,
      stage: profiles.stage,
      avatarConfig: publicAvatarConfig,
      createdAt: profiles.createdAt,
      joinSource: profiles.joinSource,
      referredByUserId: profiles.referredByUserId,
      simulatedPersona: profiles.simulatedPersona,
      isPremium: profiles.isPremium,
    })
    .from(profiles)
    .where(
      or(
        eq(profiles.id, key),
        sql`lower(${profiles.handle}) = ${normalizeHandleForCompare(key)}`,
      ),
    )
    .limit(2)
  return pickProfileForRouteKey(key, rows)
}

export const getPublicProfileHandler = async ({
  data,
  context,
}: ServerFnArgs<{ profileId: string; token?: string; userId?: string }>): Promise<PublicProfileView | null> => {
  // Dossiers are public (docs/logic data.member-share-previews). A signed-in
  // viewer only adds their friend relationship to the result.
  const auth = await resolveWriteAuth({ data, context, requireAuth: false })
  if (!data?.profileId) throw new Error('Missing profile id.')
  const dbClient: Db = auth?.dbClient ?? context?.db ?? getDb()

  const profile = await findMemberProfileByRouteKey(dbClient, data.profileId)

  if (!profile) return null

  const [stats] = await dbClient
    .select()
    .from(userStats)
    .where(eq(userStats.userId, profile.id))
    .limit(1)

  const { relationship, pendingRequestId } = auth
    ? await resolveRelationship(dbClient, auth.userId, profile.id)
    : { relationship: 'none' as const, pendingRequestId: null }
  const poke = auth && auth.userId !== profile.id ? await getPokeState(dbClient, auth.userId, profile.id) : undefined

  const displayName = resolveMemberPublicName({
    userId: profile.id,
    handle: profile.handle,
    larvaId: profile.larvaId,
  })

  let referredBy: PublicProfileView['referredBy'] = null
  if (profile.referredByUserId) {
    const [sponsor] = await dbClient
      .select({
        id: profiles.id,
        handle: profiles.handle,
        larvaId: profiles.larvaId,
      })
      .from(profiles)
      .where(eq(profiles.id, profile.referredByUserId))
      .limit(1)
    if (sponsor) {
      referredBy = {
        id: sponsor.id,
        handle: sponsor.handle?.trim() || null,
        displayName: resolveMemberPublicName({
          userId: sponsor.id,
          handle: sponsor.handle,
          larvaId: sponsor.larvaId,
        }),
      }
    }
  }

  const joinStory = presentJoinStory(
    profile.joinSource,
    referredBy?.displayName || profile.simulatedPersona?.referredByHandle
  )

  const bondRows = await dbClient
    .select({
      fromUserId: memberBonds.fromUserId,
      toUserId: memberBonds.toUserId,
      kind: memberBonds.kind,
    })
    .from(memberBonds)
    .where(or(eq(memberBonds.fromUserId, profile.id), eq(memberBonds.toUserId, profile.id)))
    .limit(12)

  const counterpartIds = [...new Set(
    bondRows.map((row) => (row.fromUserId === profile.id ? row.toUserId : row.fromUserId))
  )]
  const counterpartRows =
    counterpartIds.length > 0
      ? await dbClient
          .select({
            id: profiles.id,
            handle: profiles.handle,
            larvaId: profiles.larvaId,
          })
          .from(profiles)
          .where(inArray(profiles.id, counterpartIds))
          .limit(12)
      : []
  const counterpartById = new Map(counterpartRows.map((row) => [row.id, row]))

  const bonds: PublicProfileBond[] = []
  for (const row of bondRows) {
    const viewerIsFrom = row.fromUserId === profile.id
    const otherId = viewerIsFrom ? row.toUserId : row.fromUserId
    const other = counterpartById.get(otherId)
    if (!other) continue
    const otherName = resolveMemberPublicName({
      userId: other.id,
      handle: other.handle,
      larvaId: other.larvaId,
    })
    if (row.kind === 'brought_in' && joinStory) continue
    bonds.push({
      kind: row.kind,
      label: presentBondLabel(row.kind, otherName, viewerIsFrom),
      memberId: other.id,
      memberName: otherName,
      memberHandle: other.handle?.trim() || null,
    })
  }

  return {
    id: profile.id,
    larvaId: profile.larvaId,
    handle: profile.handle?.trim() || null,
    displayName,
    stage: profile.stage,
    stageLabel: getStageLabel(profile.stage),
    avatarConfig: (profile.avatarConfig as PublicProfileView['avatarConfig']) ?? null,
    memberSince: profile.createdAt.toISOString(),
    moltmax: stats
      ? {
          score: stats.moltmaxScore,
          clearance: stats.moltmaxClearance,
          stage: stats.moltmaxStage,
        }
      : null,
    relationship,
    pendingRequestId,
    bio: profile.simulatedPersona?.bio?.trim() || null,
    traits: (profile.simulatedPersona?.traits || []).map((trait) => ({
      id: trait.id,
      label: trait.label,
    })),
    joinStory,
    referredBy,
    bonds,
    isPremium: profile.isPremium === true,
    ...(poke ? { poke } : {}),
  }
}


export const getMemberLoadoutHandler = async ({
  data,
  context,
}: ServerFnArgs<{ profileId: string; token?: string; userId?: string }>) => {
  // Equipped gear is part of the public dossier; the rest of the inventory stays private.
  if (!data?.profileId) throw new Error('Missing profile id.')
  const dbClient: Db = context?.db ?? getDb()

  const exists = await findMemberProfileByRouteKey(dbClient, data.profileId)
  if (!exists) throw new Error('Member profile not found.')

  return loadMemberEquippedLoadout(dbClient, exists.id)
}


export const searchMembersHandler = async ({
  data,
  context,
}: ServerFnArgs<{ query: string; token?: string; userId?: string }>): Promise<MemberSearchResult[]> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to search members.')

  const query = sanitizeMemberSearchQuery(data?.query || '')
  if (query.length < MEMBER_SEARCH_MIN_CHARS) return []

  const contains = `%${query}%`
  const prefix = `${query}%`

  const rows = await auth.dbClient
    .select({
      id: profiles.id,
      larvaId: profiles.larvaId,
      handle: profiles.handle,
      stage: profiles.stage,
      avatarConfig: publicAvatarConfig,
    })
    .from(profiles)
    .where(
      and(
        ne(profiles.id, auth.userId),
        or(ilike(profiles.handle, contains), ilike(profiles.larvaId, contains)),
      ),
    )
    .orderBy(
      sql`CASE
        WHEN lower(coalesce(${profiles.handle}, '')) LIKE lower(${prefix}) THEN 0
        WHEN lower(coalesce(${profiles.handle}, '')) LIKE lower(${contains}) THEN 1
        WHEN lower(${profiles.larvaId}) LIKE lower(${prefix}) THEN 2
        ELSE 3
      END`,
      asc(profiles.larvaId),
    )
    .limit(MEMBER_SEARCH_LIMIT)

  const mapped: MemberSearchResult[] = rows.map((row) => ({
    id: row.id,
    larvaId: row.larvaId,
    handle: row.handle?.trim() || null,
    displayName: resolveMemberPublicName({
      userId: row.id,
      handle: row.handle,
      larvaId: row.larvaId,
    }),
    stage: row.stage,
    stageLabel: getStageLabel(row.stage),
    avatarConfig: (row.avatarConfig as MemberSearchResult['avatarConfig']) ?? null,
  }))

  if (mapped.length > 0) {
    const friendRows = await auth.dbClient
      .select({ userAId: friendships.userAId, userBId: friendships.userBId })
      .from(friendships)
      .where(
        or(
          and(eq(friendships.userAId, auth.userId), inArray(friendships.userBId, mapped.map((m) => m.id))),
          and(eq(friendships.userBId, auth.userId), inArray(friendships.userAId, mapped.map((m) => m.id))),
        ),
      )
    const friendIds = new Set(friendRows.map((row) => (row.userAId === auth.userId ? row.userBId : row.userAId)))
    for (const member of mapped) member.isFriend = friendIds.has(member.id)
  }

  return rankMemberSearchResults(query, mapped)
}


export async function createPendingFriendRequest(
  dbClient: Db,
  sender: { id: string; larvaId?: string | null; handle?: string | null },
  recipientId: string,
): Promise<{ requestId: string; status: 'pending' }> {
  const [created] = await dbClient
    .insert(friendRequests)
    .values({
      senderId: sender.id,
      recipientId,
      status: 'pending',
    })
    .returning()

  const copy = presentFriendNotification('friend_request', {
    userId: sender.id,
    handle: sender.handle,
    larvaId: sender.larvaId,
  })
  await insertNotification(dbClient, {
    userId: recipientId,
    kind: 'friend_request',
    actorUserId: sender.id,
    title: copy.title,
    detail: copy.detail,
    payload: { requestId: created.id, profileId: sender.id },
    sourceKey: friendRequestSourceKey(created.id),
  })

  return { requestId: created.id, status: 'pending' }
}

export async function acceptPendingFriendRequest(
  dbClient: Db,
  request: { id: string; senderId: string; recipientId: string },
  actor?: { id: string; larvaId?: string | null; handle?: string | null } | null,
): Promise<void> {
  await dbClient
    .update(friendRequests)
    .set({ status: 'accepted', respondedAt: new Date() })
    .where(eq(friendRequests.id, request.id))

  const resolvedActor =
    actor ??
    (
      await dbClient
        .select({ id: profiles.id, larvaId: profiles.larvaId, handle: profiles.handle })
        .from(profiles)
        .where(eq(profiles.id, request.recipientId))
        .limit(1)
    )[0]

  const [userAId, userBId] = normalizeFriendPair(request.senderId, request.recipientId)
  await dbClient
    .insert(friendships)
    .values({ userAId, userBId })
    .onConflictDoNothing()
  await Promise.all([userAId, userBId].map((id) => tryCheckGemMilestones(dbClient, id)))

  const copy = presentFriendNotification('friend_accepted', {
    userId: request.recipientId,
    handle: resolvedActor?.handle,
    larvaId: resolvedActor?.larvaId,
  })
  await insertNotification(dbClient, {
    userId: request.senderId,
    kind: 'friend_accepted',
    actorUserId: request.recipientId,
    title: copy.title,
    detail: copy.detail,
    payload: { requestId: request.id, profileId: request.recipientId },
    sourceKey: friendAcceptedSourceKey(request.id),
  })

  try {
    const [sender] = await dbClient
      .select({ id: profiles.id, larvaId: profiles.larvaId, handle: profiles.handle })
      .from(profiles)
      .where(eq(profiles.id, request.senderId))
      .limit(1)
    if (sender) {
      await recordConnectionAcceptedEvents(
        dbClient,
        { id: request.recipientId, handle: resolvedActor?.handle, larvaId: resolvedActor?.larvaId },
        { id: sender.id, handle: sender.handle, larvaId: sender.larvaId }
      )
    }
  } catch (err) {
    console.warn('[acceptPendingFriendRequest] Activity persist error:', err)
  }

  // Mark the recipient's actionable notification as read
  await dbClient
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, request.recipientId),
        eq(notifications.sourceKey, friendRequestSourceKey(request.id)),
        isNull(notifications.readAt)
      )
    )
}

export const sendFriendRequestHandler = async ({
  data,
  context,
}: ServerFnArgs<{ recipientId: string; token?: string; userId?: string }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to send friend requests.')
  if (!data?.recipientId) throw new Error('Missing recipient.')

  assertCanSendFriendRequest(auth.userId, data.recipientId)

  const [recipient] = await auth.dbClient
    .select({ id: profiles.id, larvaId: profiles.larvaId })
    .from(profiles)
    .where(eq(profiles.id, data.recipientId))
    .limit(1)
  if (!recipient) throw new Error('That member could not be found.')

  const { relationship } = await resolveRelationship(auth.dbClient, auth.userId, data.recipientId)
  if (relationship === 'friends') throw new Error('You are already friends with this member.')
  if (relationship === 'pending_sent') throw new Error('Friend request already sent.')
  if (relationship === 'pending_received') {
    throw new Error('This member already sent you a friend request. Accept it from Connections or Activity Center.')
  }

  const [sender] = await auth.dbClient
    .select({ id: profiles.id, larvaId: profiles.larvaId, handle: profiles.handle })
    .from(profiles)
    .where(eq(profiles.id, auth.userId))
    .limit(1)

  return createPendingFriendRequest(
    auth.dbClient,
    { id: auth.userId, handle: sender?.handle, larvaId: sender?.larvaId },
    data.recipientId,
  )
}


export const respondFriendRequestHandler = async ({
  data,
  context,
}: ServerFnArgs<{ requestId: string; action: 'accept' | 'reject'; token?: string; userId?: string }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to respond to friend requests.')
  if (!data?.requestId || !data?.action) throw new Error('Missing request response payload.')

  const [request] = await auth.dbClient
    .select()
    .from(friendRequests)
    .where(eq(friendRequests.id, data.requestId))
    .limit(1)

  if (!request) throw new Error('Friend request not found.')
  if (request.recipientId !== auth.userId) {
    throw new Error('Only the recipient can accept or decline this request.')
  }
  if (!canTransitionFriendRequest(request.status as 'pending', data.action === 'accept' ? 'accepted' : 'rejected')) {
    throw new Error('This friend request can no longer be updated.')
  }

  const nextStatus = data.action === 'accept' ? 'accepted' : 'rejected'
  const [actor] = await auth.dbClient
    .select({ id: profiles.id, larvaId: profiles.larvaId, handle: profiles.handle })
    .from(profiles)
    .where(eq(profiles.id, auth.userId))
    .limit(1)

  if (data.action === 'accept') {
    await acceptPendingFriendRequest(auth.dbClient, request, actor)
    return { requestId: request.id, status: nextStatus }
  }

  await auth.dbClient
    .update(friendRequests)
    .set({ status: nextStatus, respondedAt: new Date() })
    .where(eq(friendRequests.id, request.id))

  const copy = presentFriendNotification('friend_rejected', {
    userId: auth.userId,
    handle: actor?.handle,
    larvaId: actor?.larvaId,
  })
  await insertNotification(auth.dbClient, {
    userId: request.senderId,
    kind: 'friend_rejected',
    actorUserId: auth.userId,
    title: copy.title,
    detail: copy.detail,
    payload: { requestId: request.id, profileId: auth.userId },
    sourceKey: friendRejectedSourceKey(request.id),
  })

  // Mark the recipient's actionable notification as read
  await auth.dbClient
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, auth.userId),
        eq(notifications.sourceKey, friendRequestSourceKey(request.id)),
        isNull(notifications.readAt)
      )
    )

  return { requestId: request.id, status: nextStatus }
}


export const cancelFriendRequestHandler = async ({
  data,
  context,
}: ServerFnArgs<{ requestId: string; token?: string; userId?: string }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to cancel friend requests.')
  if (!data?.requestId) throw new Error('Missing request id.')

  const [request] = await auth.dbClient
    .select()
    .from(friendRequests)
    .where(eq(friendRequests.id, data.requestId))
    .limit(1)

  if (!request) throw new Error('Friend request not found.')
  if (request.senderId !== auth.userId) {
    throw new Error('Only the sender can cancel this request.')
  }
  if (!canTransitionFriendRequest(request.status as 'pending', 'cancelled')) {
    throw new Error('This friend request can no longer be cancelled.')
  }

  await auth.dbClient
    .update(friendRequests)
    .set({ status: 'cancelled', respondedAt: new Date() })
    .where(eq(friendRequests.id, request.id))

  return { requestId: request.id, status: 'cancelled' as const }
}


export const removeConnectionHandler = async ({
  data,
  context,
}: ServerFnArgs<{ friendId: string; token?: string; userId?: string }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to remove a connection.')
  if (!data?.friendId) throw new Error('Missing friend id.')
  if (data.friendId === auth.userId) throw new Error('Cannot remove yourself.')

  const [userAId, userBId] = normalizeFriendPair(auth.userId, data.friendId)
  await auth.dbClient
    .delete(friendships)
    .where(and(eq(friendships.userAId, userAId), eq(friendships.userBId, userBId)))

  return { ok: true as const }
}


/** Ranking matches `rankSynapticNearby`: same stage, then ±1, then fill; recency; newer account; xp. */
async function selectSynapticNearby(
  dbClient: ReturnType<typeof getDb>,
  viewerId: string,
  excludeIds: string[],
): Promise<ConnectionsListView['friends']> {
  const uniqueExcludeIds = [...new Set(excludeIds)]
  const rows = await dbClient
    .select({
      id: profiles.id,
      larvaId: profiles.larvaId,
      handle: profiles.handle,
      stage: profiles.stage,
      avatarConfig: publicAvatarConfig,
    })
    .from(profiles)
    .where(
      and(
        uniqueExcludeIds.length > 0 ? notInArray(profiles.id, uniqueExcludeIds) : sql`true`,
        sql`NOT EXISTS (
          SELECT 1 FROM friendships f
          WHERE (f."userAId" = ${viewerId} AND f."userBId" = ${profiles.id})
             OR (f."userBId" = ${viewerId} AND f."userAId" = ${profiles.id})
        )`,
        sql`NOT EXISTS (
          SELECT 1 FROM suggestion_dismissals d
          WHERE d."viewerId" = ${viewerId}
            AND d."dismissedUserId" = ${profiles.id}
        )`,
      ),
    )
    .orderBy(
      sql`CASE
        WHEN ${profiles.stage} = (SELECT p2."stage" FROM profiles p2 WHERE p2."id" = ${viewerId}) THEN 0
        WHEN abs(${profiles.stage} - (SELECT p2."stage" FROM profiles p2 WHERE p2."id" = ${viewerId})) = 1 THEN 1
        ELSE 2
      END`,
      desc(profiles.updatedAt),
      desc(profiles.createdAt),
      desc(profiles.xp),
    )
    .limit(SYNAPTIC_NEARBY_LIMIT)

  return rows.map((row) =>
    toMemberSummary({
      ...row,
      avatarConfig: (row.avatarConfig as LobsterAvatarConfig | null) ?? null,
    }),
  )
}

export const listConnectionsHandler = async ({
  data,
  context,
}: ServerFnArgs<{
  token?: string
  userId?: string
  includeSuggestions?: boolean
  friendsOffset?: number
  friendsLimit?: number
}>): Promise<ConnectionsListView> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to list connections.')

  const friendsOffset = clampOffset(data?.friendsOffset)
  const friendsLimit = clampPageSize(data?.friendsLimit, PAGE_SIZES.friends)
  const mine = or(eq(friendships.userAId, auth.userId), eq(friendships.userBId, auth.userId))

  const [friendshipRows, [friendTotal], pendingRows] = await Promise.all([
    auth.dbClient
      .select()
      .from(friendships)
      .where(mine)
      .orderBy(desc(friendships.createdAt), desc(friendships.id))
      .limit(friendsLimit + 1)
      .offset(friendsOffset),
    auth.dbClient.select({ count: sql<number>`count(*)::int` }).from(friendships).where(mine),
    auth.dbClient
      .select()
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.status, 'pending'),
          or(eq(friendRequests.senderId, auth.userId), eq(friendRequests.recipientId, auth.userId))
        )
      )
      .orderBy(desc(friendRequests.createdAt)),
  ])
  const friendPage = takePage(friendshipRows, friendsLimit)

  const friendIds = friendPage.items.map((row) =>
    row.userAId === auth.userId ? row.userBId : row.userAId
  )
  const relatedIds = [
    ...new Set(pendingRows.flatMap((row) => [row.senderId, row.recipientId])),
  ].filter((id) => id !== auth.userId)
  const combinedIds = [...new Set([...friendIds, ...relatedIds])]

  const combinedProfiles =
    combinedIds.length === 0
      ? []
      : await auth.dbClient
          .select({
            id: profiles.id,
            larvaId: profiles.larvaId,
            handle: profiles.handle,
            stage: profiles.stage,
            avatarConfig: publicAvatarConfig,
          })
          .from(profiles)
          .where(inArray(profiles.id, combinedIds))

  const friendSinceById = new Map(
    friendPage.items.map((row) => [
      row.userAId === auth.userId ? row.userBId : row.userAId,
      row.createdAt,
    ])
  )

  const profileById = new Map(combinedProfiles.map((p) => [p.id, p]))

  const incoming = pendingRows
    .filter((row) => row.recipientId === auth.userId)
    .map((row) => {
      const other = profileById.get(row.senderId)
      if (!other) return null
      return toMemberSummary({
        ...other,
        avatarConfig: (other.avatarConfig as LobsterAvatarConfig | null) ?? null,
        requestId: row.id,
        since: row.createdAt,
      })
    })
    .filter(Boolean) as ConnectionsListView['incoming']

  const outgoing = pendingRows
    .filter((row) => row.senderId === auth.userId)
    .map((row) => {
      const other = profileById.get(row.recipientId)
      if (!other) return null
      return toMemberSummary({
        ...other,
        avatarConfig: (other.avatarConfig as LobsterAvatarConfig | null) ?? null,
        requestId: row.id,
        since: row.createdAt,
      })
    })
    .filter(Boolean) as ConnectionsListView['outgoing']

  const profileByFriendId = profileById
  // Keep newest-friendship-first order; profiles come back in arbitrary order.
  const friends = friendIds.flatMap((id) => {
    const p = profileByFriendId.get(id)
    if (!p) return []
    return [
      toMemberSummary({
        ...p,
        avatarConfig: (p.avatarConfig as LobsterAvatarConfig | null) ?? null,
        since: friendSinceById.get(p.id) ?? null,
      }),
    ]
  })

  const pendingCounterpartIds = pendingRows.map((row) =>
    row.senderId === auth.userId ? row.recipientId : row.senderId,
  )

  const suggested = data?.includeSuggestions
    ? await selectSynapticNearby(auth.dbClient, auth.userId, [
        auth.userId,
        ...pendingCounterpartIds,
      ])
    : undefined

  return {
    friends,
    friendCount: friendTotal?.count ?? friends.length,
    nextFriendsOffset: nextOffsetFor(friendsOffset, friendPage.items.length, friendPage.hasMore),
    incoming,
    outgoing,
    ...(suggested ? { suggested } : {}),
  }
}

/** How many friend requests are waiting on the member. Powers the sidebar badge. */
export const countPendingFriendRequestsHandler = async ({
  data,
  context,
}: ServerFnArgs<{ token?: string; userId?: string }>): Promise<{ incoming: number }> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) return { incoming: 0 }
  const [row] = await auth.dbClient
    .select({ count: sql<number>`count(*)::int` })
    .from(friendRequests)
    .where(and(eq(friendRequests.status, 'pending'), eq(friendRequests.recipientId, auth.userId)))
  return { incoming: Number(row?.count) || 0 }
}

export const dismissSynapticNearbyHandler = async ({
  data,
  context,
}: ServerFnArgs<{ memberId: string; token?: string; userId?: string }>) => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to hide a suggestion.')
  if (!data?.memberId) throw new Error('Missing member id.')
  if (data.memberId === auth.userId) throw new Error('You cannot hide yourself.')

  const [target] = await auth.dbClient
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, data.memberId))
    .limit(1)
  if (!target) throw new Error('That member could not be found.')

  await auth.dbClient
    .insert(suggestionDismissals)
    .values({
      viewerId: auth.userId,
      dismissedUserId: data.memberId,
    })
    .onConflictDoNothing({
      target: [suggestionDismissals.viewerId, suggestionDismissals.dismissedUserId],
    })

  return { ok: true as const }
}



export const getNotificationsHandler = async (
  { data, context }: ServerFnArgs<{ token?: string; userId?: string; limit?: number }>,
  opts?: { enabled?: boolean },
): Promise<{
  notifications: NotificationView[]
  unreadCount: number
}> => {
  if (!isRemoteInboxEnabled(opts?.enabled)) {
    return { notifications: [], unreadCount: 0 }
  }
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to load notifications.')

  const limit = Math.min(Math.max(data?.limit ?? 30, 1), 50)
  const rows = await auth.dbClient
    .select({
      id: notifications.id,
      kind: notifications.kind,
      title: notifications.title,
      detail: notifications.detail,
      actorUserId: notifications.actorUserId,
      payload: notifications.payload,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      actorLarvaId: profiles.larvaId,
      actorHandle: profiles.handle,
    })
    .from(notifications)
    .leftJoin(profiles, eq(notifications.actorUserId, profiles.id))
    .where(eq(notifications.userId, auth.userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)

  const views: NotificationView[] = rows.map((row) => {
    const payload = (row.payload || {}) as NotificationPayload
    const readAt = row.readAt ? row.readAt.toISOString() : null
    return presentNotificationView({
      id: row.id,
      kind: row.kind as NotificationView['kind'],
      title: row.title,
      detail: row.detail,
      actorUserId: row.actorUserId,
      actorLarvaId: row.actorLarvaId ?? null,
      actorHandle: row.actorHandle?.trim() || null,
      payload,
      readAt,
      createdAt: row.createdAt.toISOString(),
    })
  })

  // A full page may hide older unread rows, so only then ask the database for the real count.
  let unreadCount = countUnreadNotifications(views)
  if (rows.length >= limit) {
    const [counted] = await auth.dbClient
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)))
    unreadCount = Number(counted?.count ?? unreadCount)
  }

  return {
    notifications: views,
    unreadCount,
  }
}


export const markNotificationReadHandler = async (
  { data, context }: ServerFnArgs<{ notificationId?: string; all?: boolean; token?: string; userId?: string }>,
  opts?: { enabled?: boolean },
) => {
  if (!isRemoteInboxEnabled(opts?.enabled)) return DISABLED_REMOTE_INBOX_MARK_READ
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to mark notifications read.')

  const now = new Date()
  if (data?.all) {
    await auth.dbClient
      .update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)))
    return { ok: true as const }
  }

  if (!data?.notificationId) throw new Error('Missing notification id.')
  await auth.dbClient
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.id, data.notificationId), eq(notifications.userId, auth.userId)))

  return { ok: true as const }
}


