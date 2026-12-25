import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import { loggingOnlyMiddleware, publicMiddleware } from './functions'
import {
  DISABLED_REMOTE_INBOX_LIST,
  DISABLED_REMOTE_INBOX_MARK_READ,
  isRemoteInboxEnabled,
} from '../notifications-refresh'
import {
  EQUIP_SLOT_IDS,
  VAULT_SIZE,
  type EquipSlotId,
  type MoveTarget,
} from '../chassis-loadout'
import { ARCADE_GAME_IDS, type ArcadeGameId } from '../arcade'
import { POKE_ACTION_IDS, type PokeActionId } from '../pokes'
import { MOLTMATCH_FILTERS, type MoltmatchFilter } from '../moltmatch'
import type { MoltmatchSwipeDirection } from '../../db/schema'
import { ACTIVITY_FEED_FILTER_IDS } from '../activity-events'
import { avatarConfigShape } from '../avatar/config-schema'

export type * from './db-services'

export const getReferralSummaryFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string }) => z.object({ token: z.string().optional() }).parse(data))
  .handler(async (args) => {
    const { getReferralSummaryHandler } = await import('./referrals')
    return getReferralSummaryHandler(args)
  })

export const getGemWalletFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string }) => z.object({ token: z.string().optional() }).parse(data))
  .handler(async (args) => {
    const { getGemWalletHandler } = await import('./gems')
    return getGemWalletHandler(args)
  })

export const getWalletBalancesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string }) => z.object({ token: z.string().optional() }).parse(data))
  .handler(async (args) => {
    const { getWalletBalancesHandler } = await import('./market')
    return getWalletBalancesHandler(args)
  })

export const getMarketFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string }) => z.object({ token: z.string().optional() }).parse(data))
  .handler(async (args) => {
    const { getMarketHandler } = await import('./market')
    return getMarketHandler(args)
  })

export const buyGearFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; catalogItemId: string }) =>
    z.object({ token: z.string().optional(), catalogItemId: z.string().uuid() }).parse(data),
  )
  .handler(async (args) => {
    const { buyGearHandler } = await import('./market')
    return buyGearHandler(args)
  })
export const buyBundleFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; bundleId: string }) =>
    z.object({ token: z.string().optional(), bundleId: z.string().min(1).max(80) }).parse(data),
  )
  .handler(async (args) => {
    const { buyBundleHandler } = await import('./market')
    return buyBundleHandler(args)
  })
export const getOracleSkillsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string }) => z.object({ token: z.string().optional() }).parse(data))
  .handler(async (args) => {
    const { getOracleSkillsHandler } = await import('./oracle-skills')
    return getOracleSkillsHandler(args)
  })

export const buyOracleSkillFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; skillId: string }) =>
    z.object({ token: z.string().optional(), skillId: z.string().min(1).max(48) }).parse(data),
  )
  .handler(async (args) => {
    const { buyOracleSkillHandler } = await import('./oracle-skills')
    return buyOracleSkillHandler(args)
  })

export const setOracleSkillSettingsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; autoPick?: boolean; skillId?: string; enabled?: boolean }) =>
    z
      .object({
        token: z.string().optional(),
        autoPick: z.boolean().optional(),
        skillId: z.string().min(1).max(48).optional(),
        enabled: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { setOracleSkillSettingsHandler } = await import('./oracle-skills')
    return setOracleSkillSettingsHandler(args)
  })

export const getOracleChatSettingsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string }) => z.object({ token: z.string().optional() }).parse(data))
  .handler(async (args) => {
    const { getOracleChatSettingsHandler } = await import('./oracle-chat-settings')
    return getOracleChatSettingsHandler(args)
  })

export const saveOracleChatSettingsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; personality?: string; customInstructions?: string }) =>
    z
      .object({
        token: z.string().optional(),
        personality: z.string().min(1).max(24).optional(),
        // A little room over the cap so the server can answer with the plain-language limit.
        customInstructions: z.string().max(2_000).optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { saveOracleChatSettingsHandler } = await import('./oracle-chat-settings')
    return saveOracleChatSettingsHandler(args)
  })

export const createCreditCheckoutFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; packId: string }) =>
    z.object({ token: z.string().optional(), packId: z.string().min(1).max(40) }).parse(data),
  )
  .handler(async (args) => {
    const { createCreditCheckoutHandler } = await import('./molt-credits')
    return createCreditCheckoutHandler(args)
  })

export type {
  AdminMemberDirectory,
  AdminMemberRole,
  AdminPurchaseRow,
  AdminTelemetry,
} from './admin-oversight'
export type { ExperimentRow } from './experiments'

// ============================================================================
// SERVER FUNCTIONS (Thin RPC Proxies - Bundled for Client & Server)
// Handlers dynamically import './db-services' to keep the client bundle zero-bloat.
// ============================================================================

/** Release list without bodies. Falls back to the archive when the database has no answer. */
export const getPublicChangelogsFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .validator((data?: { limit?: number }) => z.object({ limit: z.number().int().min(1).max(100).optional() }).optional().parse(data))
  .handler(async (args) => {
    const { getPublicChangelogsHandler } = await import('./db-services')
    const rows = await getPublicChangelogsHandler(args)
    if (rows.length > 0) return rows
    const { archivedChangelogList } = await import('./editorial-archive')
    return archivedChangelogList(args.data?.limit)
  })

export const getChangelogBySlugFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .validator((data: string) => z.string().min(1).parse(data))
  .handler(async (args) => {
    const { archivedChangelog, withRelatedChangelogs } = await import('./editorial-archive')
    const archived = archivedChangelog(args.data)
    if (archived !== undefined) return archived
    const { getChangelogBySlugHandler } = await import('./db-services')
    const entry = await getChangelogBySlugHandler(args)
    return entry && withRelatedChangelogs(entry)
  })

export const getUserProfileFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) => data ?? {})
  .handler(async (args) => {
    const mod = await import('./db-services')
    const handler = mod.getUserProfileHandler ?? (mod as any).default?.getUserProfileHandler
    return handler(args)
  })

const claimMemberHandleSchema = z.object({
  handle: z.string(),
  token: z.string().optional(),
  userId: z.string().optional(),
})

export const claimMemberHandleFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof claimMemberHandleSchema>) => claimMemberHandleSchema.parse(data))
  .handler(async (args) => {
    const { claimMemberHandleHandler } = await import('./db-services')
    return claimMemberHandleHandler(args)
  })

export const getUserStatsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { userId: string; token?: string }) =>
    z.object({ userId: z.string().min(1), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { getUserStatsHandler } = await import('./db-services')
    return getUserStatsHandler(args)
  })

export interface UserStatsInput {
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
  onlyIfNoAudit?: boolean
  token?: string
  userId?: string
}

export const updateUserStatsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: UserStatsInput) => {
    return z
      .object({
        pincerTorque: z.number().min(0).max(100).optional(),
        shellHardness: z.number().min(0).max(100).optional(),
        processingPower: z.number().min(0).max(100).optional(),
        durability: z.number().min(0).max(100).optional(),
        clawStrength: z.number().min(0).max(100).optional(),
        socialDetachmentIndex: z.number().min(0).max(100).optional(),
        submergenceDepthRating: z.number().min(0).max(100000).optional(),
        moltmaxScore: z.number().int().min(12).max(99).optional(),
        moltmaxClearance: z.string().min(1).max(10).optional(),
        moltmaxStage: z.string().min(1).max(100).optional(),
        moltmaxDimensionScores: z.record(z.string(), z.number().min(0).max(100)).optional(),
        onlyIfNoAudit: z.boolean().optional(),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  })
  .handler(async (args) => {
    const { updateUserStatsHandler } = await import('./db-services')
    return updateUserStatsHandler(args)
  })

export const getAIThreadsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { userId: string; token?: string }) =>
    z.object({ userId: z.string().min(1), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { getAIThreadsHandler } = await import('./db-services')
    return getAIThreadsHandler(args)
  })

export const getAIMessagesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { threadId: string; userId?: string; token?: string; limit?: number; before?: string }) =>
    z
      .object({
        threadId: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
        limit: z.number().int().min(1).max(101).optional(),
        before: z.string().uuid().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { getAIMessagesHandler } = await import('./db-services')
    return (getAIMessagesHandler as any)(args)
  })

export const createAIThreadFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { userId: string; title: string; token?: string }) =>
    z.object({ userId: z.string().min(1), title: z.string().min(1), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { createAIThreadHandler } = await import('./db-services')
    return (createAIThreadHandler as any)(args)
  })

export const pinAIThreadFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { threadId: string; pinned: boolean; token?: string }) =>
    z.object({ threadId: z.string().min(1), pinned: z.boolean(), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { pinAIThreadHandler } = await import('./db-services')
    return (pinAIThreadHandler as any)(args)
  })

export const archiveAIThreadFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { threadId: string; archived: boolean; token?: string }) =>
    z.object({ threadId: z.string().min(1), archived: z.boolean(), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { archiveAIThreadHandler } = await import('./db-services')
    return (archiveAIThreadHandler as any)(args)
  })

export const renameAIThreadFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { threadId: string; title: string; token?: string }) =>
    z.object({ threadId: z.string().min(1), title: z.string().min(1).max(120), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { renameAIThreadHandler } = await import('./db-services')
    return (renameAIThreadHandler as any)(args)
  })

export const deleteAIThreadFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { threadId: string; token?: string }) =>
    z.object({ threadId: z.string().min(1), token: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { deleteAIThreadHandler } = await import('./db-services')
    return (deleteAIThreadHandler as any)(args)
  })

export const getBlogPostsFn = createServerFn({ method: 'GET' })
  .middleware(loggingOnlyMiddleware)
  .handler(async (args) => {
    const { getBlogPostsHandler } = await import('./db-services')
    const rows = await getBlogPostsHandler(args)
    if (rows.length > 0) return rows
    const { archivedNewsList } = await import('./editorial-archive')
    return archivedNewsList()
  })

export const getBlogPostBySlugFn = createServerFn({ method: 'GET' })
  .middleware(loggingOnlyMiddleware)
  .validator((slug: string) => z.string().min(1).parse(slug))
  .handler(async (args) => {
    const { archivedNewsPost, withRelatedNews } = await import('./editorial-archive')
    const archived = archivedNewsPost(args.data)
    if (archived !== undefined) return archived
    const { getBlogPostBySlugHandler } = await import('./db-services')
    const post = await getBlogPostBySlugHandler(args)
    return post && withRelatedNews(post)
  })

export const getBlogCommentsFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .validator((data: { postSlug: string; limit?: number; before?: string }) =>
    z
      .object({
        postSlug: z.string().min(1).max(200),
        limit: z.number().int().min(1).max(101).optional(),
        before: z.string().uuid().optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { getBlogCommentsHandler } = await import('./db-services')
    return getBlogCommentsHandler(args)
  })

export const createBlogCommentFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    postSlug: string
    content: string
    userId?: string
    token?: string
    turnstileToken?: string
  }) =>
    z
      .object({
        postSlug: z.string().min(1).max(200),
        content: z.string().min(3).max(1000),
        userId: z.string().optional(),
        token: z.string().optional(),
        turnstileToken: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { createBlogCommentHandler } = await import('./db-services')
    return createBlogCommentHandler(args)
  })

export const getForumCategoryBySlugFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { slug: string; userId?: string; token?: string; publicOnly?: boolean }) =>
    z.object({
      slug: z.string().min(1),
      userId: z.string().optional(),
      token: z.string().optional(),
      publicOnly: z.boolean().optional(),
    }).parse(data),
  )
  .handler(async (args) => {
    const { getForumCategoryBySlugHandler } = await import('./db-services')
    return getForumCategoryBySlugHandler(args)
  })

export const getForumCategoriesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { userId?: string; token?: string; publicOnly?: boolean }) =>
    z
      .object({
        userId: z.string().optional(),
        token: z.string().optional(),
        publicOnly: z.boolean().optional(),
      })
      .optional()
      .parse(data || {}),
  )
  .handler(async (args) => {
    const { getForumCategoriesHandler } = await import('./db-services')
    return getForumCategoriesHandler(args)
  })

export const getForumTopicsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    categorySlug?: string
    query?: string
    sortBy?: 'latest' | 'top' | 'active' | 'hot'
    limit?: number
    offset?: number
    userId?: string
    token?: string
    publicOnly?: boolean
  }) =>
    z
      .object({
        categorySlug: z.string().optional(),
        query: z.string().max(120).optional(),
        sortBy: z.enum(['latest', 'top', 'active', 'hot']).optional(),
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).max(100_000).optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
        publicOnly: z.boolean().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { getForumTopicsHandler } = await import('./db-services')
    return getForumTopicsHandler(args)
  })

export const getForumTopicDetailFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    slugOrId: string
    categorySlug?: string
    userId?: string
    token?: string
    publicOnly?: boolean
    trackView?: boolean
    replySort?: 'oldest' | 'newest' | 'top'
    replyLimit?: number
  }) =>
    z
      .object({
        slugOrId: z.string().min(1),
        categorySlug: z.string().optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
        publicOnly: z.boolean().optional(),
        trackView: z.boolean().optional(),
        replySort: z.enum(['oldest', 'newest', 'top']).optional(),
        replyLimit: z.number().int().min(1).max(100).optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { getForumTopicDetailHandler } = await import('./db-services')
    return getForumTopicDetailHandler(args)
  })

export const getForumRepliesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId: string
    sort?: 'oldest' | 'newest' | 'top'
    offset?: number
    limit?: number
    userId?: string
    token?: string
  }) =>
    z
      .object({
        // Seeded topics use ids such as 20000000-0000-0000-0000-000000000003, which strict uuid() rejects.
        topicId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
        sort: z.enum(['oldest', 'newest', 'top']).optional(),
        offset: z.number().int().min(0).max(100_000).optional(),
        limit: z.number().int().min(1).max(100).optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { getForumRepliesHandler } = await import('./db-services')
    return getForumRepliesHandler(args)
  })

export const createForumTopicFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    categoryId: string
    title: string
    content: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        categoryId: z.string().uuid(),
        title: z.string().min(1),
        content: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { createForumTopicHandler } = await import('./db-services')
    return createForumTopicHandler(args)
  })

export const getForumStandingFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { userId?: string; token?: string }) =>
    z
      .object({
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { getForumStandingHandler } = await import('./db-services')
    return getForumStandingHandler(args)
  })

export const createForumPostFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId: string
    content: string
    parentId?: string | null
    userId?: string
    token?: string
  }) =>
    z
      .object({
        topicId: z.string().min(1),
        content: z.string().min(1),
        parentId: z.string().min(1).nullable().optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { createForumPostHandler } = await import('./db-services')
    return createForumPostHandler(args)
  })

export const updateForumTopicFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId: string
    title: string
    content: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        topicId: z.string().min(1),
        title: z.string().min(1),
        content: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { updateForumTopicHandler } = await import('./db-services')
    return updateForumTopicHandler(args)
  })

export const updateForumPostFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    postId: string
    content: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        postId: z.string().min(1),
        content: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { updateForumPostHandler } = await import('./db-services')
    return updateForumPostHandler(args)
  })

export const deleteForumTopicFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        topicId: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { deleteForumTopicHandler } = await import('./db-services')
    return deleteForumTopicHandler(args)
  })

export const deleteForumPostFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    postId: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        postId: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { deleteForumPostHandler } = await import('./db-services')
    return deleteForumPostHandler(args)
  })

export const toggleForumTopicVoteFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId?: string
    postId?: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        topicId: z.string().optional(),
        postId: z.string().optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { toggleForumTopicVoteHandler } = await import('./db-services')
    return toggleForumTopicVoteHandler(args)
  })

export const toggleForumPostVoteFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId?: string
    postId?: string
    userId?: string
    token?: string
  }) =>
    z
      .object({
        topicId: z.string().optional(),
        postId: z.string().optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { toggleForumPostVoteHandler } = await import('./db-services')
    return toggleForumPostVoteHandler(args)
  })

export const createForumReportFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    topicId?: string
    postId?: string
    reason: string
    note?: string | null
    userId?: string
    token?: string
  }) =>
    z
      .object({
        topicId: z.string().min(1).optional(),
        postId: z.string().min(1).optional(),
        reason: z.string().min(1),
        note: z.string().nullable().optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { createForumReportHandler } = await import('./db-services')
    return createForumReportHandler(args)
  })

export const listForumReportsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { userId?: string; token?: string; status?: 'open' | 'reviewed' | 'all'; limit?: number; offset?: number }) =>
    z
      .object({
        userId: z.string().optional(),
        token: z.string().optional(),
        status: z.enum(['open', 'reviewed', 'all']).optional(),
        limit: z.number().optional(),
        offset: z.number().int().min(0).max(100_000).optional(),
      })
      .parse(data ?? {})
  )
  .handler(async (args) => {
    const { listForumReportsHandler } = await import('./db-services')
    return listForumReportsHandler(args)
  })

export const reviewForumReportFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { reportId: string; userId?: string; token?: string }) =>
    z
      .object({
        reportId: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { reviewForumReportHandler } = await import('./db-services')
    return reviewForumReportHandler(args)
  })

export const removeForumReportTargetFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { reportId: string; userId?: string; token?: string }) =>
    z
      .object({
        reportId: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { removeForumReportTargetHandler } = await import('./db-services')
    return removeForumReportTargetHandler(args)
  })

export const restoreForumReportTargetFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { reportId: string; restoreContent?: boolean; userId?: string; token?: string }) =>
    z
      .object({
        reportId: z.string().min(1),
        restoreContent: z.boolean().optional(),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { restoreForumReportTargetHandler } = await import('./db-services')
    return restoreForumReportTargetHandler(args)
  })

export const reopenForumReportFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { reportId: string; userId?: string; token?: string }) =>
    z
      .object({
        reportId: z.string().min(1),
        userId: z.string().optional(),
        token: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { reopenForumReportHandler } = await import('./db-services')
    return reopenForumReportHandler(args)
  })

const submitLeadSchema = z.object({
  email: z.string().email('Valid email telemetry is required for decryption transmission.'),
  source: z.string().optional().default('moltmax_guide'),
  referrer: z.string().max(300).optional(),
  turnstileToken: z.string().optional(),
  emailOptIn: z.boolean().optional().default(false),
})

export const submitLeadFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof submitLeadSchema>) => submitLeadSchema.parse(data))
  .handler(async (args) => {
    const { submitLeadHandler } = await import('./db-services')
    return submitLeadHandler(args)
  })

const updateEmailPreferencesSchema = z.object({
  emailOptIn: z.boolean(),
  source: z.string().optional(),
  token: z.string().optional(),
  userId: z.string().optional(),
})

export const updateEmailPreferencesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof updateEmailPreferencesSchema>) => updateEmailPreferencesSchema.parse(data))
  .handler(async (args) => {
    const { updateEmailPreferencesHandler } = await import('./db-services')
    return updateEmailPreferencesHandler(args)
  })

const lobsterAvatarConfigSchema = z.object({
  ...avatarConfigShape,
  token: z.string().optional(),
  userId: z.string().optional(),
})

export const saveLobsterAvatarFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof lobsterAvatarConfigSchema>) => lobsterAvatarConfigSchema.parse(data))
  .handler(async (args) => {
    const { saveLobsterAvatarHandler } = await import('./db-services')
    return saveLobsterAvatarHandler(args)
  })

const clearLobsterAvatarSchema = z.object({
  token: z.string().optional(),
  userId: z.string().optional(),
})

export const clearLobsterAvatarFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof clearLobsterAvatarSchema>) => clearLobsterAvatarSchema.parse(data))
  .handler(async (args) => {
    const { clearLobsterAvatarHandler } = await import('./db-services')
    return clearLobsterAvatarHandler(args)
  })

const getDailyAlignmentSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  userId: z.string().optional(),
  token: z.string().optional(),
})

export const getDailyAlignmentFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: z.input<typeof getDailyAlignmentSchema>) => getDailyAlignmentSchema.parse(data || {}))
  .handler(async (args) => {
    const { getDailyAlignmentHandler } = await import('./db-services')
    return getDailyAlignmentHandler(args)
  })

const toggleDailyAlignmentSchema = z.object({
  taskKey: z.string().min(1),
  completed: z.boolean(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  userId: z.string().optional(),
  token: z.string().optional(),
})

export const toggleDailyAlignmentTaskFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof toggleDailyAlignmentSchema>) => toggleDailyAlignmentSchema.parse(data))
  .handler(async (args) => {
    const { toggleDailyAlignmentTaskHandler } = await import('./db-services')
    return toggleDailyAlignmentTaskHandler(args)
  })

const setPracticeDaysSchema = z.object({
  days: z.number().int().min(0).max(127),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  userId: z.string().optional(),
  token: z.string().optional(),
})

export const setPracticeDaysFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof setPracticeDaysSchema>) => setPracticeDaysSchema.parse(data))
  .handler(async (args) => {
    const { setPracticeDaysHandler } = await import('./db-services')
    return setPracticeDaysHandler(args)
  })

const getActivityEventsSchema = z.object({
  limit: z.number().int().min(1).max(50).optional(),
  userId: z.string().optional(),
  token: z.string().optional(),
})

export const getActivityEventsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof getActivityEventsSchema>) => getActivityEventsSchema.parse(data))
  .handler(async (args) => {
    const { getActivityEventsHandler } = await import('./db-services')
    return getActivityEventsHandler(args)
  })

const getActivityFeedSchema = z.object({
  scope: z.enum(['self', 'circle']).optional(),
  filter: z.enum(ACTIVITY_FEED_FILTER_IDS).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  cursor: z.string().min(1).max(120).optional(),
  userId: z.string().optional(),
  token: z.string().optional(),
})

export const getActivityFeedFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof getActivityFeedSchema>) => getActivityFeedSchema.parse(data))
  .handler(async (args) => {
    const { getActivityFeedHandler } = await import('./db-services')
    return getActivityFeedHandler(args)
  })

export const getChassisLoadoutFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) => data ?? {})
  .handler(async (args) => {
    const { getChassisLoadoutHandler } = await import('./db-services')
    return getChassisLoadoutHandler(args)
  })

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

export const moveGearItemFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: MoveGearItemInput) =>
    z
      .object({
        itemId: z.string().uuid(),
        target: moveGearTargetSchema,
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { moveGearItemHandler } = await import('./db-services')
    return moveGearItemHandler(args)
  })

export const getPublicProfileFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { profileId: string; token?: string; userId?: string }) =>
    z.object({ profileId: z.string().min(1), token: z.string().optional(), userId: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { getPublicProfileHandler } = await import('./db-services')
    return getPublicProfileHandler(args)
  })

export const getMemberLoadoutFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .validator((data: { profileId: string; token?: string; userId?: string }) =>
    z.object({ profileId: z.string().min(1), token: z.string().optional(), userId: z.string().optional() }).parse(data)
  )
  .handler(async (args) => {
    const { getMemberLoadoutHandler } = await import('./db-services')
    return getMemberLoadoutHandler(args)
  })

export const searchMembersFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { query: string; token?: string; userId?: string }) =>
    z
      .object({
        query: z.string().min(1).max(80),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { searchMembersHandler } = await import('./db-services')
    return searchMembersHandler(args)
  })

export const sendFriendRequestFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { recipientId: string; token?: string; userId?: string }) =>
    z
      .object({
        recipientId: z.string().min(1),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { sendFriendRequestHandler } = await import('./db-services')
    return sendFriendRequestHandler(args)
  })

export const respondFriendRequestFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { requestId: string; action: 'accept' | 'reject'; token?: string; userId?: string }) =>
    z
      .object({
        requestId: z.string().uuid(),
        action: z.enum(['accept', 'reject']),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { respondFriendRequestHandler } = await import('./db-services')
    return respondFriendRequestHandler(args)
  })

export const cancelFriendRequestFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { requestId: string; token?: string; userId?: string }) =>
    z
      .object({
        requestId: z.string().uuid(),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { cancelFriendRequestHandler } = await import('./db-services')
    return cancelFriendRequestHandler(args)
  })

export const removeConnectionFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { friendId: string; token?: string; userId?: string }) =>
    z
      .object({
        friendId: z.string().min(1),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { removeConnectionHandler } = await import('./db-services')
    return removeConnectionHandler(args)
  })

export const dismissSynapticNearbyFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { memberId: string; token?: string; userId?: string }) =>
    z
      .object({
        memberId: z.string().min(1),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    const { dismissSynapticNearbyHandler } = await import('./db-services')
    return dismissSynapticNearbyHandler(args)
  })

export const listConnectionsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: {
    token?: string
    userId?: string
    includeSuggestions?: boolean
    friendsOffset?: number
    friendsLimit?: number
  }) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        includeSuggestions: z.boolean().optional(),
        friendsOffset: z.number().int().min(0).max(100_000).optional(),
        friendsLimit: z.number().int().min(1).max(100).optional(),
      })
      .parse(data ?? {})
  )
  .handler(async (args) => {
    const { listConnectionsHandler } = await import('./db-services')
    return listConnectionsHandler(args)
  })

export const countPendingFriendRequestsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data ?? {})
  )
  .handler(async (args) => {
    const { countPendingFriendRequestsHandler } = await import('./db-services')
    return countPendingFriendRequestsHandler(args)
  })

export const getNotificationsFn = createServerFn({ method: 'POST' })
  // loggingOnly: optionalAuth would verify JWT / getSession (Neon) before the handler.
  .middleware(loggingOnlyMiddleware)
  .validator((data?: { token?: string; userId?: string; limit?: number }) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      })
      .parse(data ?? {})
  )
  .handler(async (args) => {
    if (!isRemoteInboxEnabled()) return DISABLED_REMOTE_INBOX_LIST
    const { getNotificationsHandler } = await import('./db-services')
    return getNotificationsHandler(args)
  })

export const markNotificationReadFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .validator((data: { notificationId?: string; all?: boolean; token?: string; userId?: string }) =>
    z
      .object({
        notificationId: z.string().uuid().optional(),
        all: z.boolean().optional(),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async (args) => {
    if (!isRemoteInboxEnabled()) return DISABLED_REMOTE_INBOX_MARK_READ
    const { markNotificationReadHandler } = await import('./db-services')
    return markNotificationReadHandler(args)
  })

const createSupportTicketSchema = z.object({
  body: z.string().min(1),
  turnstileToken: z.string().optional(),
  molt_bait_field: z.string().optional(),
  to: z.string().optional(),
  recipient: z.string().optional(),
  token: z.string().optional(),
  userId: z.string().optional(),
  clientIp: z.string().optional(),
})

const submitContactFormSchema = z.object({
  name: z.string().max(200),
  email: z.string().max(320),
  topic: z.string().max(32).optional(),
  message: z.string().max(5000),
  emailOptIn: z.boolean().optional(),
  turnstileToken: z.string().optional(),
  molt_bait_field: z.string().optional(),
})

export const submitContactFormFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof submitContactFormSchema>) => submitContactFormSchema.parse(data))
  .handler(async (args) => {
    const { submitContactFormHandler } = await import('./contact-form')
    return submitContactFormHandler(args)
  })

export const createSupportTicketFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: z.input<typeof createSupportTicketSchema>) => createSupportTicketSchema.parse(data))
  .handler(async (args) => {
    const { createSupportTicketHandler } = await import('./support-tickets')
    return createSupportTicketHandler(args)
  })

const adminAuthSchema = z.object({
  token: z.string().optional(),
  userId: z.string().optional(),
})

export const getAdminTelemetryFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) => adminAuthSchema.parse(data ?? {}))
  .handler(async (args) => {
    const { getAdminTelemetryHandler } = await import('./admin-oversight')
    return getAdminTelemetryHandler(args)
  })

export const searchAdminMembersFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string; query?: string; offset?: number }) =>
    adminAuthSchema
      .extend({
        query: z.string().max(80).optional(),
        offset: z.number().int().min(0).max(100_000).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async (args) => {
    const { searchAdminMembersHandler } = await import('./admin-oversight')
    return searchAdminMembersHandler(args)
  })

export const setAdminMemberRoleFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; userId?: string; profileId: string; role: string }) =>
    adminAuthSchema
      .extend({
        profileId: z.string().min(1),
        role: z.enum(['user', 'admin']),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { setAdminMemberRoleHandler } = await import('./admin-oversight')
    return setAdminMemberRoleHandler(args)
  })

export const listAdminPurchasesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string; limit?: number; offset?: number }) =>
    adminAuthSchema
      .extend({
        limit: z.number().int().min(1).max(51).optional(),
        offset: z.number().int().min(0).max(100_000).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async (args) => {
    const { listAdminPurchasesHandler } = await import('./admin-oversight')
    return listAdminPurchasesHandler(args)
  })

export const getLogicAtlasFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) => adminAuthSchema.parse(data ?? {}))
  .handler(async (args) => {
    const { getLogicAtlasHandler } = await import('./logic-atlas')
    return getLogicAtlasHandler(args)
  })

export const getMyExperimentsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) => adminAuthSchema.parse(data ?? {}))
  .handler(async (args) => {
    const { getMyExperimentsHandler } = await import('./experiments')
    return getMyExperimentsHandler(args)
  })

export const setExperimentFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; userId?: string; id: string; on: boolean }) =>
    adminAuthSchema
      .extend({
        id: z.string().min(1).max(64),
        on: z.boolean(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { setExperimentHandler } = await import('./experiments')
    return setExperimentHandler(args)
  })

/** Store the signed-in member's portrait image, so other browsers need not draw it in 3D. */
export const saveAvatarStillFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: import('./avatar-still').SaveAvatarStillInput) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        image: z.string().min(32).max(200_000),
        large: z.string().min(32).max(600_000).optional(),
        drawn: z.string().max(32).optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { saveAvatarStillHandler } = await import('./avatar-still')
    return saveAvatarStillHandler(args)
  })

/** The forum's group photo, and whether this visitor's browser should retake it. */
export const getCommunityPhotoFn = createServerFn({ method: 'GET' })
  .middleware(loggingOnlyMiddleware)
  .handler(async () => {
    const { getCommunityPhotoHandler } = await import('./community-photo')
    return getCommunityPhotoHandler()
  })

/** Store a group photo drawn by a signed-in visitor's browser, when a retake is due. */
export const saveCommunityPhotoFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: import('./community-photo').SaveCommunityPhotoInput) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        castHash: z.string().min(1).max(32),
        // Base64 of the 2 MB full size photo and the 800 KB half size copy.
        image: z.string().min(32).max(2_700_000),
        smallImage: z.string().min(32).max(1_100_000),
        spots: z
          .array(z.object({ id: z.string().min(1).max(64), x: z.number(), y: z.number(), r: z.number() }))
          .max(64),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { saveCommunityPhotoHandler } = await import('./community-photo')
    return saveCommunityPhotoHandler(args)
  })

/** One explicit save for the complete character draft. Render snapshots are server-owned. */
export const saveCharacterFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: import('./db-services').SaveCharacterInput) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        expectedRevision: z.number().int().nonnegative(),
        config: z.object(avatarConfigShape),
        placements: z
          .array(
            z.object({
              id: z.string().uuid(),
              equippedSlot: z.enum(EQUIP_SLOT_IDS as [EquipSlotId, ...EquipSlotId[]]).nullable(),
              vaultIndex: z.number().int().min(0).max(VAULT_SIZE - 1).nullable(),
            }),
          )
          .max(VAULT_SIZE + EQUIP_SLOT_IDS.length),
        grants: z
          .array(z.object({ id: z.string().uuid(), catalogItemId: z.string().uuid() }))
          .max(EQUIP_SLOT_IDS.length)
          .optional(),
        release: z.array(z.string().uuid()).max(VAULT_SIZE + EQUIP_SLOT_IDS.length).optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { saveCharacterHandler } = await import('./db-services')
    return saveCharacterHandler(args as Parameters<typeof saveCharacterHandler>[0])
  })

/* ── Community leaderboard ─────────────────────────────────── */

export type { LeaderboardEntry, LeaderboardView, RankHonors, CrestHolder } from './leaderboard'

/** Public: weekly or all-time XP ranking, last week's crest holders and lasting records. */
export const getLeaderboardFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .validator((data: { window?: 'week' | 'all'; viewerId?: string; limit?: number; offset?: number; stage?: number | null }) =>
    z
      .object({
        window: z.enum(['week', 'all']).default('week'),
        viewerId: z.string().max(128).optional(),
        limit: z.number().int().min(1).max(25).optional(),
        offset: z.number().int().min(0).max(100_000).optional(),
        stage: z.number().int().min(1).max(4).nullable().optional(),
      })
      .parse(data || {}),
  )
  .handler(async ({ data }) => {
    const { getLeaderboard } = await import('./leaderboard')
    return getLeaderboard({
      window: data.window,
      viewerId: data.viewerId ?? null,
      limit: data.limit,
      offset: data.offset,
      stage: data.stage ?? null,
    })
  })

/** Public: who wears a crest this week and every member's top-3 record. Small and cached client-side. */
export const getRankHonorsFn = createServerFn({ method: 'POST' })
  .middleware(loggingOnlyMiddleware)
  .handler(async () => {
    const { getRankHonors } = await import('./leaderboard')
    return getRankHonors()
  })

const oracleCardRefList = z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,199}(?:#\d{1,4})?$/)).max(16)

/** Card data for what an Oracle reply read (public content only). */
export const getOracleCardsFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    forum?: string[]
    news?: string[]
    changelog?: string[]
    academy?: string[]
    codex?: string[]
    token?: string
  }) =>
    z
      .object({
        forum: oracleCardRefList.default([]),
        news: oracleCardRefList.default([]),
        changelog: oracleCardRefList.default([]),
        academy: oracleCardRefList.default([]),
        codex: oracleCardRefList.default([]),
        token: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { getOracleCardsHandler } = await import('./oracle-content-source')
    const { token, ...refs } = data
    return getOracleCardsHandler(refs, token)
  })

/* ── Arcade ─────────────────────────────────────────────── */

export type { ArcadeBoard, ArcadeBoardEntry, ArcadeRunResult, ArcadeRunTicket } from './arcade'

const arcadeGameSchema = z.enum(ARCADE_GAME_IDS)

/** A seed for the next run, and a run id when a signed-in member's score will be recorded. */
export const startArcadeRunFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; game: ArcadeGameId }) =>
    z.object({ token: z.string().optional(), game: arcadeGameSchema }).parse(data),
  )
  .handler(async (args) => {
    const { startArcadeRunHandler } = await import('./arcade')
    return startArcadeRunHandler(args)
  })

/** Records a finished run's score (checked against its time) and any XP it earns. */
export const finishArcadeRunFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; game: ArcadeGameId; runId: string; score: number }) =>
    z
      .object({
        token: z.string().optional(),
        game: arcadeGameSchema,
        runId: z.string().uuid(),
        score: z.number().int().min(0).max(99999),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { finishArcadeRunHandler } = await import('./arcade')
    return finishArcadeRunHandler(args)
  })

/** Public: a game's top 10 this week or all time, plus the viewer's own place. */
export const getArcadeBoardFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; game: ArcadeGameId; window?: 'week' | 'all' }) =>
    z
      .object({ token: z.string().optional(), game: arcadeGameSchema, window: z.enum(['week', 'all']).default('week') })
      .parse(data),
  )
  .handler(async (args) => {
    const { getArcadeBoardHandler } = await import('./arcade')
    return getArcadeBoardHandler(args)
  })

/* ── Pokes ──────────────────────────────────────────────── */

/** Pokes another member with one of the actions in src/lib/pokes.ts; returns the new turn. */
export const sendPokeFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { token?: string; userId?: string; targetId: string; action: PokeActionId }) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        targetId: z.string().min(1).max(128),
        action: z.enum(POKE_ACTION_IDS),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { sendPokeHandler } = await import('./pokes')
    return sendPokeHandler(args)
  })

/* ── Moltmatch ──────────────────────────────────────────── */

export const getMoltmatchDeckFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: {
    token?: string
    userId?: string
    filter?: MoltmatchFilter
    excludeIds?: string[]
    limit?: number
  }) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
        filter: z.enum(MOLTMATCH_FILTERS).optional(),
        excludeIds: z.array(z.string().min(1).max(128)).max(100).optional(),
        limit: z.number().int().min(1).max(30).optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async (args) => {
    const { getMoltmatchDeckHandler } = await import('./moltmatch')
    return getMoltmatchDeckHandler(args)
  })

export const swipeMoltmatchFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: {
    targetId: string
    direction: MoltmatchSwipeDirection
    token?: string
    userId?: string
  }) =>
    z
      .object({
        targetId: z.string().min(1).max(128),
        direction: z.enum(['like', 'pass', 'super']),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { swipeMoltmatchHandler } = await import('./moltmatch')
    return swipeMoltmatchHandler(args)
  })

export const undoMoltmatchSwipeFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data: { targetId: string; token?: string; userId?: string }) =>
    z
      .object({
        targetId: z.string().min(1).max(128),
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async (args) => {
    const { undoMoltmatchSwipeHandler } = await import('./moltmatch')
    return undoMoltmatchSwipeHandler(args)
  })

export const resetMoltmatchPassesFn = createServerFn({ method: 'POST' })
  .middleware(publicMiddleware)
  .validator((data?: { token?: string; userId?: string }) =>
    z
      .object({
        token: z.string().optional(),
        userId: z.string().optional(),
      })
      .parse(data ?? {}),
  )
  .handler(async (args) => {
    const { resetMoltmatchPassesHandler } = await import('./moltmatch')
    return resetMoltmatchPassesHandler(args)
  })
