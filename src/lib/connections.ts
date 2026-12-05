import type { FriendRequestStatus, NotificationKind } from '../db/schema'
import { STAGE_PIPELINE_DATA } from './codexStages'
import { resolveMemberPublicName } from './member-handle'

export type RelationshipState =
  | 'none'
  | 'pending_sent'
  | 'pending_received'
  | 'friends'
  | 'self'

export type PublicMoltmaxSummary = {
  score: number | null
  clearance: string | null
  stage: string | null
} | null

export type PublicProfileBond = {
  kind: string
  label: string
  memberId: string
  memberName: string
  memberHandle: string | null
}

export type PublicProfileView = {
  id: string
  larvaId: string
  handle: string | null
  displayName: string
  stage: number
  stageLabel: string
  avatarConfig: (Omit<import('./lobster-avatar').LobsterAvatarConfig, 'style'> & { style: string }) | null
  memberSince: string
  moltmax: PublicMoltmaxSummary
  relationship: RelationshipState
  pendingRequestId: string | null
  bio: string | null
  traits: Array<{ id: string; label: string }>
  joinStory: string | null
  referredBy: { id: string; displayName: string; handle: string | null } | null
  bonds: PublicProfileBond[]
  isPremium: boolean
  /** Signed-in viewers only: whose turn it is to poke (see src/lib/pokes.ts). */
  poke?: import('./pokes').PokeState
}

export type ConnectionMemberSummary = {
  id: string
  larvaId: string
  handle: string | null
  displayName: string
  stage: number
  stageLabel: string
  avatarConfig: (Omit<import('./lobster-avatar').LobsterAvatarConfig, 'style'> & { style: string }) | null
  requestId?: string
  since?: string
}

export type ConnectionsListView = {
  /** One page of friends, newest friendship first. */
  friends: ConnectionMemberSummary[]
  /** All of the member's friends, not just this page. */
  friendCount?: number
  /** Offset of the next friends page, or null when every friend is loaded. */
  nextFriendsOffset?: number | null
  incoming: ConnectionMemberSummary[]
  outgoing: ConnectionMemberSummary[]
  /** Present when Connections asked for Synaptic nearby. Omitted on hub/search reads. */
  suggested?: ConnectionMemberSummary[]
}

export const SYNAPTIC_NEARBY_LIMIT = 5
export const SYNAPTIC_NEARBY_TITLE = 'Synaptic nearby'
export const SYNAPTIC_NEARBY_HINT =
  'Initiates close in carcinization stage, recently stirring in the trench.'
export const SYNAPTIC_NEARBY_DISMISS_LABEL = 'Hide this suggestion'
export const SYNAPTIC_NEARBY_DISMISS_TOAST = 'Suggestion hidden.'

export type SynapticNearbyCandidate = {
  id: string
  stage: number
  updatedAt?: string | Date | null
  createdAt?: string | Date | null
  xp?: number | null
}

export function synapticNearbyExcludedIds(input: {
  viewerId: string
  friendIds?: Iterable<string>
  pendingIds?: Iterable<string>
  dismissedIds?: Iterable<string>
}): Set<string> {
  const excluded = new Set<string>([input.viewerId])
  for (const id of input.friendIds ?? []) excluded.add(id)
  for (const id of input.pendingIds ?? []) excluded.add(id)
  for (const id of input.dismissedIds ?? []) excluded.add(id)
  return excluded
}

/** 0 = same stage, 1 = adjacent (±1), 2 = fill. Missing viewer stage still fills. */
export function synapticNearbyStageRank(
  viewerStage: number | null | undefined,
  candidateStage: number,
): number {
  if (viewerStage == null || !Number.isFinite(viewerStage)) return 2
  if (candidateStage === viewerStage) return 0
  if (Math.abs(candidateStage - viewerStage) === 1) return 1
  return 2
}

function timestampMs(value: string | Date | null | undefined): number {
  if (!value) return 0
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isFinite(ms) ? ms : 0
}

export function compareSynapticNearby(
  a: SynapticNearbyCandidate,
  b: SynapticNearbyCandidate,
  viewerStage: number | null | undefined,
): number {
  const stageDelta =
    synapticNearbyStageRank(viewerStage, a.stage) - synapticNearbyStageRank(viewerStage, b.stage)
  if (stageDelta !== 0) return stageDelta
  const recencyDelta = timestampMs(b.updatedAt) - timestampMs(a.updatedAt)
  if (recencyDelta !== 0) return recencyDelta
  const newerAccountDelta = timestampMs(b.createdAt) - timestampMs(a.createdAt)
  if (newerAccountDelta !== 0) return newerAccountDelta
  const xpDelta = (b.xp ?? 0) - (a.xp ?? 0)
  if (xpDelta !== 0) return xpDelta
  return a.id.localeCompare(b.id)
}

export function rankSynapticNearby<T extends SynapticNearbyCandidate>(
  candidates: T[],
  opts: {
    viewerId: string
    viewerStage?: number | null
    friendIds?: Iterable<string>
    pendingIds?: Iterable<string>
    dismissedIds?: Iterable<string>
    limit?: number
  },
): T[] {
  const excluded = synapticNearbyExcludedIds(opts)
  const limit = opts.limit ?? SYNAPTIC_NEARBY_LIMIT
  return candidates
    .filter((row) => !excluded.has(row.id))
    .sort((a, b) => compareSynapticNearby(a, b, opts.viewerStage))
    .slice(0, Math.max(0, limit))
}

export type MemberSearchResult = {
  id: string
  larvaId: string
  handle: string | null
  displayName: string
  stage: number
  stageLabel: string
  avatarConfig: (Omit<import('./lobster-avatar').LobsterAvatarConfig, 'style'> & { style: string }) | null
  /** Set by search so friends past the loaded friends page still read as friends. */
  isFriend?: boolean
}

export function relationshipForMember(
  connections: ConnectionsListView | null | undefined,
  memberId: string,
  isFriend?: boolean,
): { relationship: RelationshipState; pendingRequestId: string | null } {
  if (!connections) return { relationship: isFriend ? 'friends' : 'none', pendingRequestId: null }

  // Search marks friends server-side; only trust that flag when the loaded friends
  // page is partial; a complete list is fresher after an add or remove.
  const friendsPartial = connections.nextFriendsOffset != null
  if (connections.friends.some((row) => row.id === memberId) || (isFriend && friendsPartial)) {
    return { relationship: 'friends', pendingRequestId: null }
  }

  const incoming = connections.incoming.find((row) => row.id === memberId)
  if (incoming) {
    return { relationship: 'pending_received', pendingRequestId: incoming.requestId ?? null }
  }

  const outgoing = connections.outgoing.find((row) => row.id === memberId)
  if (outgoing) {
    return { relationship: 'pending_sent', pendingRequestId: outgoing.requestId ?? null }
  }

  return { relationship: 'none', pendingRequestId: null }
}

export const CONNECTIONS_TABS = ['friends', 'incoming', 'sent'] as const
export type ConnectionsTab = (typeof CONNECTIONS_TABS)[number]

export const CONNECTIONS_INCOMING_EMPTY = 'No incoming requests. The trench is quiet.'
export const CONNECTIONS_FRIENDS_EMPTY = 'No friends yet. Search above to find members.'
export const CONNECTIONS_SENT_EMPTY = 'No sent requests waiting.'

export function isConnectionsTab(value: unknown): value is ConnectionsTab {
  return value === 'friends' || value === 'incoming' || value === 'sent'
}

export function parseConnectionsTab(value: unknown): ConnectionsTab | undefined {
  return isConnectionsTab(value) ? value : undefined
}

/** Explicit tab wins. With no tab, pending Incoming is the live chamber. */
export function resolveConnectionsTab(
  tab: ConnectionsTab | undefined,
  incomingCount: number,
): ConnectionsTab {
  if (tab) return tab
  return incomingCount > 0 ? 'incoming' : 'friends'
}

export function connectionsPageLocation(tab: ConnectionsTab = 'friends'): {
  to: '/profile'
  search: { tab: ConnectionsTab }
} {
  return { to: '/profile', search: { tab } }
}

/** Hub CTA: Incoming when anything is pending, otherwise Friends. */
export function connectionsHubLocation(incomingCount: number) {
  return connectionsPageLocation(incomingCount > 0 ? 'incoming' : 'friends')
}

export type ConnectionsHubPreviewKind = 'incoming' | 'sent' | 'friend'

export type ConnectionsHubPreviewItem = ConnectionMemberSummary & {
  kind: ConnectionsHubPreviewKind
}

export const CONNECTIONS_HUB_PREVIEW_LIMIT = 3
export const CONNECTIONS_HUB_CIRCLE_LIMIT = 5

function friendSinceTime(row: ConnectionMemberSummary): number {
  if (!row.since) return 0
  const ms = new Date(row.since).getTime()
  return Number.isFinite(ms) ? ms : 0
}

function newestFirst(rows: ConnectionMemberSummary[]): ConnectionMemberSummary[] {
  return [...rows].sort((a, b) => friendSinceTime(b) - friendSinceTime(a))
}

/** Incoming requests, then sent, then newest friends. Hub cards show at most `limit`. */
export function pickConnectionsHubPreview(
  connections: ConnectionsListView | null | undefined,
  limit = CONNECTIONS_HUB_PREVIEW_LIMIT,
): ConnectionsHubPreviewItem[] {
  if (!connections || limit <= 0) return []

  const incoming = connections.incoming.map((row) => ({ ...row, kind: 'incoming' as const }))
  const sent = connections.outgoing.map((row) => ({ ...row, kind: 'sent' as const }))
  const friends = newestFirst(connections.friends).map((row) => ({ ...row, kind: 'friend' as const }))

  return [...incoming, ...sent, ...friends].slice(0, limit)
}

/** Newest friends for the hub avatar stack. */
export function pickConnectionsHubCircle(
  connections: ConnectionsListView | null | undefined,
  limit = CONNECTIONS_HUB_CIRCLE_LIMIT,
): ConnectionMemberSummary[] {
  if (!connections || limit <= 0) return []
  return newestFirst(connections.friends).slice(0, limit)
}

export function relationshipForHubPreview(item: ConnectionsHubPreviewItem): {
  relationship: RelationshipState
  pendingRequestId: string | null
} {
  if (item.kind === 'incoming') {
    return { relationship: 'pending_received', pendingRequestId: item.requestId ?? null }
  }
  if (item.kind === 'sent') {
    return { relationship: 'pending_sent', pendingRequestId: item.requestId ?? null }
  }
  return { relationship: 'friends', pendingRequestId: null }
}

const STAGE_SHORT_LABELS: Record<number, string> = {
  1: 'Larval Initiate',
  2: 'Soft-Shed',
  3: 'Exoshell Born',
  4: 'Ascendant',
}

export function getStageLabel(stage: number): string {
  if (STAGE_SHORT_LABELS[stage]) return STAGE_SHORT_LABELS[stage]
  const fromPipeline = STAGE_PIPELINE_DATA.find((s) => s.stageNum === stage)
  if (fromPipeline) {
    return fromPipeline.stageTitle.replace(/^STAGE \d+:\s*/i, '').replace(/^THE\s+/i, '')
  }
  return `Stage ${stage}`
}

/** Always store friendship pairs with userAId < userBId lexicographically. */
export function normalizeFriendPair(a: string, b: string): [string, string] {
  if (a === b) {
    throw new Error('Cannot create a friendship with yourself.')
  }
  return a < b ? [a, b] : [b, a]
}

const VALID_TRANSITIONS: Record<FriendRequestStatus, FriendRequestStatus[]> = {
  pending: ['accepted', 'rejected', 'cancelled'],
  accepted: [],
  rejected: [],
  cancelled: [],
}

export function canTransitionFriendRequest(
  from: FriendRequestStatus,
  to: FriendRequestStatus
): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false
}

export function assertCanSendFriendRequest(senderId: string, recipientId: string): void {
  if (!senderId || !recipientId) {
    throw new Error('Both members are required for a friend request.')
  }
  if (senderId === recipientId) {
    throw new Error('You cannot send a friend request to yourself.')
  }
}

export function buildFriendNotificationCopy(
  kind: NotificationKind,
  actorPublicName: string
): { title: string; detail: string } {
  switch (kind) {
    case 'friend_request':
      return {
        title: 'Friend request',
        detail: `${actorPublicName} sent you a friend request.`,
      }
    case 'friend_accepted':
      return {
        title: 'Friend request accepted',
        detail: `${actorPublicName} accepted your friend request.`,
      }
    case 'friend_rejected':
      return {
        title: 'Friend request declined',
        detail: `${actorPublicName} declined your friend request.`,
      }
    default:
      return {
        title: 'Connection update',
        detail: 'Something changed in your connections.',
      }
  }
}

const FRIEND_NOTIFICATION_KINDS = new Set<NotificationKind>([
  'friend_request',
  'friend_accepted',
  'friend_rejected',
])

/** Live public name + copy for Activity Center rows. Never bake larva unit in when a handle exists. */
export function presentFriendNotification(
  kind: NotificationKind,
  actor: {
    userId?: string | null
    handle?: string | null
    larvaId?: string | null
  },
): { title: string; detail: string; actorPublicName: string } {
  const actorPublicName = resolveMemberPublicName(actor)
  if (!FRIEND_NOTIFICATION_KINDS.has(kind)) {
    return {
      title: 'Connection update',
      detail: 'Something changed in your connections.',
      actorPublicName,
    }
  }
  return {
    ...buildFriendNotificationCopy(kind, actorPublicName),
    actorPublicName,
  }
}

export function toMemberSummary(row: {
  id: string
  larvaId: string
  handle?: string | null
  stage: number
  avatarConfig: (Omit<import('./lobster-avatar').LobsterAvatarConfig, 'style'> & { style: string }) | null
  requestId?: string
  since?: string | Date | null
}): ConnectionMemberSummary {
  const handle = row.handle?.trim() || null
  return {
    id: row.id,
    larvaId: row.larvaId,
    handle,
    displayName: resolveMemberPublicName({
      userId: row.id,
      handle,
      larvaId: row.larvaId,
    }),
    stage: row.stage,
    stageLabel: getStageLabel(row.stage),
    avatarConfig: row.avatarConfig ?? null,
    requestId: row.requestId,
    since: row.since
      ? typeof row.since === 'string'
        ? row.since
        : row.since.toISOString()
      : undefined,
  }
}

/**
 * Your profile (/profile) holds your page, your activity feed, your friends,
 * friend requests, and Moltmatch discovery. Its `tab` search value picks one of those.
 */
export const PROFILE_PAGE_TABS = ['profile', 'activity', 'requests', 'moltmatch', ...CONNECTIONS_TABS] as const
export type ProfilePageTab = (typeof PROFILE_PAGE_TABS)[number]
export type ProfilePageSection = 'profile' | 'activity' | 'friends' | 'requests' | 'moltmatch'

export const PROFILE_PAGE_DESCRIPTION = 'Your profile, your activity, your friends, friend requests, and Moltmatch.'

/**
 * Reads the tab from the address. `feed` is the old name of Activity on /friends.
 * `requests` is the Requests tab; the older `incoming` still opens it.
 */
export function parseProfilePageTab(value: unknown): ProfilePageTab | undefined {
  if (value === 'feed') return 'activity'
  if (value === 'match') return 'moltmatch'
  return value === 'profile' || value === 'activity' || value === 'requests' || value === 'moltmatch' || isConnectionsTab(value)
    ? value
    : undefined
}

/** Profile is the default; Incoming and Sent both live under Requests. */
export function profilePageSection(tab: ProfilePageTab | undefined): ProfilePageSection {
  if (tab === 'activity') return 'activity'
  if (tab === 'friends') return 'friends'
  if (tab === 'requests' || tab === 'incoming' || tab === 'sent') return 'requests'
  if (tab === 'moltmatch') return 'moltmatch'
  return 'profile'
}

export function moltmatchLocation(): {
  to: '/profile'
  search: { tab: 'moltmatch' }
} {
  return { to: '/profile', search: { tab: 'moltmatch' } }
}
