/**
 * Neon storage + retention policy (lean by default, lenient overlay).
 *
 * Windows live here so jobs, reports, and the plan stay in lockstep.
 * Cleanup CLIs use these windows; production execution is an explicit operator action.
 *
 * Source of truth for the written plan: docs/neon-storage-retention.md
 */

import { ALIGNMENT_HISTORY_DAYS } from './alignment-tasks'
import { CHAT_ARCHIVE_RETENTION_DAYS } from './ai/chat-retention'

export type RetentionProfile = 'lean' | 'lenient'

export type RetentionClass =
  | 'canonical'
  | 'hot-delete'
  | 'hot-summarize-delete'
  | 'hot-summarize-archive-delete'
  | 'legal'
  | 'auth-managed'

export type TableRetentionPolicy = {
  table: string
  retentionClass: RetentionClass
  /** Keep full rows this many days. Null = keep for the life of the account. */
  hotDays: number | null
  /** Compact into a summary row after this many days. */
  summarizeAfterDays?: number
  /** Dump off-database (private object storage) after this many days. */
  archiveAfterDays?: number
  /** Hard-delete source rows after this many days (post-summarize/archive). */
  deleteAfterDays?: number
  /** Shorter window for `profiles.isSimulated = true` telemetry. */
  simulatedDays?: number
  notes: string
}

export type RetentionWindows = {
  activityEventsHotDays: number
  notificationsReadDays: number
  notificationsUnreadDays: number
  routineCompletionsHotDays: number
  routineDaySummaryDays: number
  chatArchivedDays: number
  aiUsageEventsHotDays: number
  aiUsageDailySummaryDays: number
  friendRequestClosedDays: number
  moltmatchSwipesHotDays: number
  leadsUnconvertedDays: number
  simulatedTelemetryDays: number
}

const ROUTINE_DAY_SUMMARY_RETENTION_DAYS = ALIGNMENT_HISTORY_DAYS + 1

export const LEAN_WINDOWS: RetentionWindows = {
  activityEventsHotDays: 14,
  notificationsReadDays: 14,
  notificationsUnreadDays: 90,
  routineCompletionsHotDays: 45,
  routineDaySummaryDays: ROUTINE_DAY_SUMMARY_RETENTION_DAYS,
  chatArchivedDays: CHAT_ARCHIVE_RETENTION_DAYS,
  aiUsageEventsHotDays: 30,
  aiUsageDailySummaryDays: 400,
  friendRequestClosedDays: 30,
  moltmatchSwipesHotDays: 30,
  leadsUnconvertedDays: 730,
  simulatedTelemetryDays: 14,
}

/** Relaxed overlay — flip `RETENTION_PROFILE=lenient` when storage headroom allows. */
export const LENIENT_WINDOWS: RetentionWindows = {
  activityEventsHotDays: 90,
  notificationsReadDays: 90,
  notificationsUnreadDays: 365,
  routineCompletionsHotDays: 60,
  routineDaySummaryDays: ROUTINE_DAY_SUMMARY_RETENTION_DAYS,
  chatArchivedDays: CHAT_ARCHIVE_RETENTION_DAYS,
  aiUsageEventsHotDays: 90,
  aiUsageDailySummaryDays: 1095,
  friendRequestClosedDays: 90,
  moltmatchSwipesHotDays: 90,
  leadsUnconvertedDays: 1825,
  simulatedTelemetryDays: 90,
}

export const RETENTION_PROFILES: Record<RetentionProfile, RetentionWindows> = {
  lean: LEAN_WINDOWS,
  lenient: LENIENT_WINDOWS,
}

/** Neon Free v3 logical size cap for this project (bytes). */
export const NEON_FREE_BRANCH_LIMIT_BYTES = 512 * 1024 * 1024

export const STORAGE_WARN_RATIO = 0.4
export const STORAGE_CRITICAL_RATIO = 0.7

export function parseRetentionProfile(raw: string | undefined | null): RetentionProfile {
  return raw === 'lenient' ? 'lenient' : 'lean'
}

export function getRetentionWindows(profile: RetentionProfile = 'lean'): RetentionWindows {
  return RETENTION_PROFILES[profile]
}

export function buildTablePolicies(windows: RetentionWindows): TableRetentionPolicy[] {
  return [
    {
      table: 'profiles',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Account identity. Purge only on account deletion (privacy: 90 days after close).',
    },
    {
      table: 'user_stats',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Current moltmax / biometric snapshot. One row per member.',
    },
    {
      table: 'routines',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Member-defined cadence definitions, not the completion log.',
    },
    {
      table: 'friendships',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Active bonds. Keep while the account exists.',
    },
    {
      table: 'member_bonds',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Active member-profile and simulation relationships. Not a legacy log.',
    },
    {
      table: 'xp_transactions',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Progression is recalculated from the full ledger; never apply a log TTL.',
    },
    {
      table: 'gem_transactions',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Gem balances are the sum of the full ledger; never apply a log TTL.',
    },
    {
      table: 'credit_transactions',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Paid Molt Credit balances and their Stripe payments; never apply a log TTL.',
    },
    {
      table: 'signup_risk_events',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Required by screening and Standing decisions; retain until equivalent decision state exists.',
    },
    {
      table: 'user_gear_items',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Current vault / loadout. Not a time series.',
    },
    {
      table: 'user_avatars',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Small row count. Image bytes already live in object storage.',
    },
    {
      table: 'equipment_catalog',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Published chassis catalog. Version in git + DB; never TTL.',
    },
    {
      table: 'forum_categories',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Canonical community taxonomy.',
    },
    {
      table: 'forum_topics',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Public community record. Cap simulation spawn rate instead of deleting.',
    },
    {
      table: 'forum_posts',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Public replies. Same as topics — keep; throttle the simulator.',
    },
    {
      table: 'forum_votes',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Vote rows are tiny. Drop only with the parent topic/post.',
    },
    {
      table: 'blog_posts',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Editorial canon. Heavy TOAST; keep. Media URLs point at S3.',
    },
    {
      table: 'blog_comments',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Public comments. Keep while the post exists.',
    },
    {
      table: 'changelogs',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'System transmutation log. Keep published rows.',
    },
    {
      table: 'activity_events',
      retentionClass: 'hot-delete',
      hotDays: windows.activityEventsHotDays,
      deleteAfterDays: windows.activityEventsHotDays,
      simulatedDays: windows.simulatedTelemetryDays,
      notes: 'Personal HUD + circle social stream. High-churn telemetry. Delete past the hot window.',
    },
    {
      table: 'notifications',
      retentionClass: 'hot-delete',
      hotDays: windows.notificationsUnreadDays,
      deleteAfterDays: windows.notificationsUnreadDays,
      notes: `Read rows drop after ${windows.notificationsReadDays}d; unread after ${windows.notificationsUnreadDays}d.`,
    },
    {
      table: 'friend_requests',
      retentionClass: 'hot-delete',
      hotDays: windows.friendRequestClosedDays,
      deleteAfterDays: windows.friendRequestClosedDays,
      notes: 'Delete rejected/cancelled after the closed window. Accepted rows may drop once a friendship exists.',
    },
    {
      table: 'moltmatch_swipes',
      retentionClass: 'hot-delete',
      hotDays: windows.moltmatchSwipesHotDays,
      deleteAfterDays: windows.moltmatchSwipesHotDays,
      simulatedDays: windows.simulatedTelemetryDays,
      notes: 'Moltmatch discovery swipe history (cooldown passes and likes). Delete after the hot window.',
    },
    {
      table: 'routine_completions',
      retentionClass: 'hot-summarize-delete',
      hotDays: windows.routineCompletionsHotDays,
      summarizeAfterDays: windows.routineCompletionsHotDays,
      deleteAfterDays: windows.routineDaySummaryDays,
      notes: `Per-task rows for ${windows.routineCompletionsHotDays}d. Daily task-key summaries for ${windows.routineDaySummaryDays}d preserve the 90-day view; a per-member carry preserves longer streaks.`,
    },
    {
      table: 'routine_day_summaries',
      retentionClass: 'hot-delete',
      hotDays: windows.routineDaySummaryDays,
      deleteAfterDays: windows.routineDaySummaryDays,
      notes: 'Compact task keys for the 90-day member history plus one UTC/local-date boundary day.',
    },
    {
      table: 'routine_streak_carries',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'One compact streak counter per member preserves the current streak without retaining daily history.',
    },
    {
      table: 'ai_usage_events',
      retentionClass: 'hot-summarize-delete',
      hotDays: windows.aiUsageEventsHotDays,
      summarizeAfterDays: windows.aiUsageEventsHotDays,
      notes: 'Keep recent raw events for rolling 7-day Oracle and 24-hour forum limits; atomically roll older events into daily request/token totals before deletion.',
    },
    {
      table: 'ai_usage_daily_summaries',
      retentionClass: 'hot-delete',
      hotDays: windows.aiUsageDailySummaryDays,
      deleteAfterDays: windows.aiUsageDailySummaryDays,
      notes: 'Per-member UTC day, kind, and model totals; missing-token counters distinguish unreported usage from zero.',
    },
    {
      table: 'ai_threads',
      retentionClass: 'hot-delete',
      hotDays: windows.chatArchivedDays,
      deleteAfterDays: windows.chatArchivedDays,
      notes: `Delete only threads with archivedAt older than ${windows.chatArchivedDays}d. Active threads remain until account deletion; total conversations are capped at 50 per member.`,
    },
    {
      table: 'ai_messages',
      retentionClass: 'canonical',
      hotDays: null,
      notes: 'Keep messages while their thread exists. Delete only through the parent thread cascade.',
    },
    {
      table: 'leads',
      retentionClass: 'legal',
      hotDays: windows.leadsUnconvertedDays,
      deleteAfterDays: windows.leadsUnconvertedDays,
      notes: 'Unconverted leads: anonymize email after the window. Converted rows follow the account.',
    },
    {
      table: 'support_tickets',
      retentionClass: 'legal',
      hotDays: null,
      notes: 'Member support intake. Keep while the account exists; do not TTL.',
    },
    {
      table: 'session',
      retentionClass: 'auth-managed',
      hotDays: null,
      notes: 'Self-hosted Better Auth sessions. Do not TTL from app code; Better Auth owns expiry.',
    },
    {
      table: 'verification',
      retentionClass: 'auth-managed',
      hotDays: null,
      notes: 'Better Auth ephemeral tokens. Leave expiry to Better Auth / autovacuum.',
    },
    {
      table: 'neon_auth.session',
      retentionClass: 'auth-managed',
      hotDays: null,
      notes: 'Leftover Managed Auth. Do not TTL. Drop after CoS disables neon_auth.',
    },
    {
      table: 'neon_auth.verification',
      retentionClass: 'auth-managed',
      hotDays: null,
      notes: 'Leftover Managed Auth ephemeral tokens. Leave to autovacuum until cutover is complete.',
    },
  ]
}

export function cutoffDate(now: Date, days: number): Date {
  const next = new Date(now.getTime())
  next.setUTCDate(next.getUTCDate() - days)
  return next
}

export function cutoffDateString(now: Date, days: number): string {
  return cutoffDate(now, days).toISOString().slice(0, 10)
}

export function isPastCutoff(createdAt: Date, now: Date, days: number): boolean {
  return createdAt.getTime() < cutoffDate(now, days).getTime()
}

export type StorageHeadroom = {
  usedBytes: number
  limitBytes: number
  usedRatio: number
  status: 'ok' | 'warn' | 'critical'
  remainingBytes: number
}

export function evaluateStorageHeadroom(
  usedBytes: number,
  limitBytes: number = NEON_FREE_BRANCH_LIMIT_BYTES
): StorageHeadroom {
  const usedRatio = limitBytes <= 0 ? 1 : usedBytes / limitBytes
  const status: StorageHeadroom['status'] =
    usedRatio >= STORAGE_CRITICAL_RATIO ? 'critical' : usedRatio >= STORAGE_WARN_RATIO ? 'warn' : 'ok'
  return {
    usedBytes,
    limitBytes,
    usedRatio,
    status,
    remainingBytes: Math.max(0, limitBytes - usedBytes),
  }
}

export type NotificationDeleteEligibility = {
  readAt: Date | null
  createdAt: Date
  simulated?: boolean
}

export function isNotificationEligibleForDelete(
  row: NotificationDeleteEligibility,
  now: Date,
  windows: RetentionWindows
): boolean {
  if (row.simulated) {
    return isPastCutoff(row.createdAt, now, windows.simulatedTelemetryDays)
  }
  if (row.readAt) {
    return isPastCutoff(row.readAt, now, windows.notificationsReadDays)
  }
  return isPastCutoff(row.createdAt, now, windows.notificationsUnreadDays)
}

export type FriendRequestDeleteEligibility = {
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled'
  createdAt: Date
  respondedAt: Date | null
}

export function isClosedFriendRequestEligibleForDelete(
  row: FriendRequestDeleteEligibility,
  now: Date,
  windows: RetentionWindows
): boolean {
  if (row.status === 'pending') return false
  const closedAt = row.respondedAt ?? row.createdAt
  return isPastCutoff(closedAt, now, windows.friendRequestClosedDays)
}

export function archiveObjectKey(kind: 'ai-thread' | 'routine-day', parts: {
  at: Date
  userId: string
  id: string
}): string {
  const year = parts.at.toISOString().slice(0, 4)
  const month = parts.at.toISOString().slice(5, 7)
  return `archives/${kind}/${year}/${month}/${parts.userId}/${parts.id}.jsonl`
}
