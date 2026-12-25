import { and, desc, eq, gte, inArray, ne, notInArray, or, sql } from 'drizzle-orm'
import { getDb } from '../../db'
import {
  friendRequests,
  friendships,
  gemTransactions,
  memberBonds,
  moltmatchSwipes,
  profiles,
  suggestionDismissals,
  userStats,
  type MoltmatchSwipeDirection,
} from '../../db/schema'
import type { EquippedAppearance } from '../character-appearance'
import { EQUIP_SLOT_IDS, type EquipSlotId } from '../chassis-loadout'
import { getStageLabel } from '../connections'
import { GEAR_CATALOG } from '../equipment-seed-data'
import type { LobsterAvatarConfig } from '../lobster-avatar'
import { resolveMemberPublicName } from '../member-handle'
import {
  MOLTMATCH_DECK_LIMIT,
  blendMoltmatchDeck,
  buildMoltmatchSharedSignals,
  matchesMoltmatchFilter,
  moltmatchPassCutoff,
  parseMoltmatchFilter,
  resolveMoltmatchLookMeta,
  type MoltmatchCard,
  type MoltmatchDeckResponse,
  type MoltmatchFilter,
  type MoltmatchGearChip,
  type MoltmatchSwipeResult,
} from '../moltmatch'
import { presentBondLabel } from '../simulation-social'
import { resolveVectorBase } from '../vectors'
import {
  acceptPendingFriendRequest,
  createPendingFriendRequest,
  publicAvatarConfig,
  resolveRelationship,
} from './db-services'
import { sendPoke } from './pokes'
import { resolveWriteAuth, type WriteAuthContext } from './write-auth'

type Db = ReturnType<typeof getDb>

const GEAR_BY_KEY = new Map(
  GEAR_CATALOG.map((item) => [item.appearanceKey || item.slug, item]),
)

function buildGearIcons(
  equipped: EquippedAppearance | null | undefined,
  equipmentVersion: number | null | undefined,
): MoltmatchGearChip[] {
  if (equipmentVersion !== 1 || !equipped) return []
  const icons: MoltmatchGearChip[] = []
  for (const slot of EQUIP_SLOT_IDS) {
    const entry = equipped[slot]
    if (!entry?.visualKey) continue
    const catalog = GEAR_BY_KEY.get(entry.visualKey)
    icons.push({
      slot: slot as EquipSlotId,
      appearanceKey: entry.visualKey,
      name: catalog?.name ?? entry.visualKey,
      rarity: entry.rarity ?? catalog?.rarity ?? 'common',
    })
  }
  return icons
}

type CandidateRow = {
  id: string
  larvaId: string
  handle: string | null
  stage: number
  xp: number
  avatarConfig: LobsterAvatarConfig | null
  equippedAppearance: EquippedAppearance | null
  equipmentVersion: number
  simulatedPersona: {
    bio?: string
    traits?: Array<{ id: string; label: string }>
  } | null
  isPremium: boolean
  createdAt: Date
  updatedAt: Date
  moltmaxScore: number | null
  moltmaxClearance: string | null
  moltmaxDimensionScores: Record<string, number> | null
  moltmaxCompletedAt: Date | null
}

function hydrateMoltmatchCard(
  row: CandidateRow,
  viewerMeta: { stage: number; race: 'lobster' | 'crab'; shellId: string },
  bondsByUserId: Map<string, Array<{ label: string }>>,
): MoltmatchCard {
  const avatarConfig = (row.avatarConfig as LobsterAvatarConfig | null) ?? null
  const lookMeta = resolveMoltmatchLookMeta(avatarConfig)
  const gearIcons = buildGearIcons(row.equippedAppearance, row.equipmentVersion)
  const vectorBase = resolveVectorBase(
    {
      moltmaxDimensionScores: row.moltmaxDimensionScores,
      moltmaxCompletedAt: row.moltmaxCompletedAt,
    },
    row.id,
  )
  const stageLabel = getStageLabel(row.stage)
  const traits = (row.simulatedPersona?.traits ?? []).map((t) => ({
    id: t.id,
    label: t.label,
  }))
  const sharedSignals = buildMoltmatchSharedSignals(viewerMeta, {
    stage: row.stage,
    stageLabel,
    race: lookMeta.race,
    shellId: lookMeta.shellId,
    shellLabel: lookMeta.shellLabel,
    gearCount: gearIcons.length,
    moltmaxClearance: row.moltmaxClearance,
    traits,
  })

  return {
    id: row.id,
    larvaId: row.larvaId,
    handle: row.handle?.trim() || null,
    displayName: resolveMemberPublicName({
      userId: row.id,
      handle: row.handle,
      larvaId: row.larvaId,
    }),
    stage: row.stage,
    stageLabel,
    avatarConfig,
    bio: row.simulatedPersona?.bio?.trim() || null,
    traits,
    race: lookMeta.race,
    raceLabel: lookMeta.raceLabel,
    shellId: lookMeta.shellId,
    shellLabel: lookMeta.shellLabel,
    finishLabel: lookMeta.finishLabel,
    gearCount: gearIcons.length,
    gearIcons,
    moltmax: {
      score: row.moltmaxScore ?? null,
      clearance: row.moltmaxClearance ?? null,
      shellHardness: vectorBase.values.shellHardness,
      pincerTorque: vectorBase.values.pincerTorque,
      depth: vectorBase.values.depthTolerance,
    },
    memberSince: row.createdAt.toISOString(),
    isPremium: row.isPremium === true,
    sharedSignals,
    bonds: bondsByUserId.get(row.id) ?? [],
  }
}

async function loadCandidateBonds(
  dbClient: Db,
  userIds: string[],
): Promise<Map<string, Array<{ label: string }>>> {
  const result = new Map<string, Array<{ label: string }>>()
  if (userIds.length === 0) return result

  const bondRows = await dbClient
    .select({
      fromUserId: memberBonds.fromUserId,
      toUserId: memberBonds.toUserId,
      kind: memberBonds.kind,
    })
    .from(memberBonds)
    .where(or(inArray(memberBonds.fromUserId, userIds), inArray(memberBonds.toUserId, userIds)))
    .limit(60)

  const counterpartIds = [
    ...new Set(bondRows.flatMap((row) => [row.fromUserId, row.toUserId])),
  ].filter((id) => !userIds.includes(id))

  const allNeededIds = [...new Set([...userIds, ...counterpartIds])]
  const nameRows =
    allNeededIds.length > 0
      ? await dbClient
          .select({
            id: profiles.id,
            handle: profiles.handle,
            larvaId: profiles.larvaId,
          })
          .from(profiles)
          .where(inArray(profiles.id, allNeededIds))
      : []

  const nameById = new Map(
    nameRows.map((row) => [
      row.id,
      resolveMemberPublicName({ userId: row.id, handle: row.handle, larvaId: row.larvaId }),
    ]),
  )

  const targetSet = new Set(userIds)
  for (const row of bondRows) {
    if (row.kind === 'brought_in') continue
    if (targetSet.has(row.fromUserId)) {
      const list = result.get(row.fromUserId) ?? []
      if (list.length < 3) {
        const other = nameById.get(row.toUserId)
        if (other) list.push({ label: presentBondLabel(row.kind, other, true) })
        result.set(row.fromUserId, list)
      }
    }
    if (targetSet.has(row.toUserId)) {
      const list = result.get(row.toUserId) ?? []
      if (list.length < 3) {
        const other = nameById.get(row.fromUserId)
        if (other) list.push({ label: presentBondLabel(row.kind, other, false) })
        result.set(row.toUserId, list)
      }
    }
  }

  return result
}

export const getMoltmatchDeckHandler = async ({
  data,
  context,
}: {
  data?: {
    token?: string
    userId?: string
    filter?: MoltmatchFilter
    excludeIds?: string[]
    limit?: number
  }
  context?: WriteAuthContext
}): Promise<MoltmatchDeckResponse> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to open Moltmatch.')

  const dbClient = auth.dbClient
  const viewerId = auth.userId
  const filter = parseMoltmatchFilter(data?.filter)
  const limit = Math.min(Math.max(data?.limit ?? MOLTMATCH_DECK_LIMIT, 1), 30)
  const passCutoff = moltmatchPassCutoff()

  const [[viewerRow], friendRows, pendingRows, dismissalRows, swipeRows] = await Promise.all([
    dbClient
      .select({
        id: profiles.id,
        larvaId: profiles.larvaId,
        handle: profiles.handle,
        stage: profiles.stage,
        avatarConfig: publicAvatarConfig,
      })
      .from(profiles)
      .where(eq(profiles.id, viewerId))
      .limit(1),
    dbClient
      .select({ userAId: friendships.userAId, userBId: friendships.userBId })
      .from(friendships)
      .where(or(eq(friendships.userAId, viewerId), eq(friendships.userBId, viewerId))),
    dbClient
      .select({
        senderId: friendRequests.senderId,
        recipientId: friendRequests.recipientId,
      })
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.status, 'pending'),
          or(eq(friendRequests.senderId, viewerId), eq(friendRequests.recipientId, viewerId)),
        ),
      ),
    dbClient
      .select({ dismissedUserId: suggestionDismissals.dismissedUserId })
      .from(suggestionDismissals)
      .where(eq(suggestionDismissals.viewerId, viewerId)),
    dbClient
      .select({
        targetId: moltmatchSwipes.targetId,
        direction: moltmatchSwipes.direction,
        createdAt: moltmatchSwipes.createdAt,
      })
      .from(moltmatchSwipes)
      .where(eq(moltmatchSwipes.viewerId, viewerId)),
  ])

  const viewerStage = viewerRow?.stage ?? 1
  const viewerAvatar = (viewerRow?.avatarConfig as LobsterAvatarConfig | null) ?? null
  const viewerLookMeta = resolveMoltmatchLookMeta(viewerAvatar)
  const viewerMeta = {
    stage: viewerStage,
    race: viewerLookMeta.race,
    shellId: viewerLookMeta.shellId,
  }

  const excluded = new Set<string>([viewerId])
  for (const row of friendRows) {
    excluded.add(row.userAId === viewerId ? row.userBId : row.userAId)
  }
  const incomingIds: string[] = []
  for (const row of pendingRows) {
    if (row.senderId === viewerId) {
      excluded.add(row.recipientId)
    } else {
      incomingIds.push(row.senderId)
    }
  }
  for (const row of dismissalRows) {
    excluded.add(row.dismissedUserId)
  }

  let remainingPassesCount = 0
  for (const row of swipeRows) {
    if (row.direction === 'pass') {
      if (row.createdAt >= passCutoff) {
        remainingPassesCount += 1
        excluded.add(row.targetId)
      }
    } else {
      excluded.add(row.targetId)
    }
  }

  for (const id of data?.excludeIds ?? []) {
    if (id) excluded.add(id)
  }

  const eligibleIncomingIds = incomingIds.filter((id) => !excluded.has(id))
  const selectFields = {
    id: profiles.id,
    larvaId: profiles.larvaId,
    handle: profiles.handle,
    stage: profiles.stage,
    xp: profiles.xp,
    avatarConfig: publicAvatarConfig,
    equippedAppearance: profiles.equippedAppearance,
    equipmentVersion: profiles.equipmentVersion,
    simulatedPersona: profiles.simulatedPersona,
    isPremium: profiles.isPremium,
    createdAt: profiles.createdAt,
    updatedAt: profiles.updatedAt,
    moltmaxScore: userStats.moltmaxScore,
    moltmaxClearance: userStats.moltmaxClearance,
    moltmaxDimensionScores: userStats.moltmaxDimensionScores,
    moltmaxCompletedAt: userStats.moltmaxCompletedAt,
  }

  const clientExcludeIds = (data?.excludeIds ?? []).filter(Boolean)

  const [incomingRows, generalRows] = await Promise.all([
    eligibleIncomingIds.length > 0
      ? dbClient
          .select(selectFields)
          .from(profiles)
          .leftJoin(userStats, eq(profiles.id, userStats.userId))
          .where(inArray(profiles.id, eligibleIncomingIds))
          .orderBy(
            sql`CASE WHEN (${profiles.avatarConfig}->>'seed') IS NOT NULL THEN 0 ELSE 1 END`,
            desc(profiles.updatedAt),
          )
          .limit(20)
      : Promise.resolve([] as CandidateRow[]),
    dbClient
      .select(selectFields)
      .from(profiles)
      .leftJoin(userStats, eq(profiles.id, userStats.userId))
      .where(
        and(
          ne(profiles.id, viewerId),
          clientExcludeIds.length > 0 ? notInArray(profiles.id, clientExcludeIds) : undefined,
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
          sql`NOT EXISTS (
            SELECT 1 FROM friend_requests fr
            WHERE fr."status" = 'pending'
              AND (
                (fr."senderId" = ${viewerId} AND fr."recipientId" = ${profiles.id})
                OR (fr."recipientId" = ${viewerId} AND fr."senderId" = ${profiles.id})
              )
          )`,
          sql`NOT EXISTS (
            SELECT 1 FROM moltmatch_swipes ms
            WHERE ms."viewerId" = ${viewerId}
              AND ms."targetId" = ${profiles.id}
              AND (ms."direction" <> 'pass' OR ms."createdAt" >= ${passCutoff.toISOString()})
          )`,
        ),
      )
      .orderBy(
        sql`CASE WHEN (${profiles.avatarConfig}->>'seed') IS NOT NULL THEN 0 ELSE 1 END`,
        sql`CASE
          WHEN ${profiles.stage} = ${viewerStage} THEN 0
          WHEN abs(${profiles.stage} - ${viewerStage}) = 1 THEN 1
          ELSE 2
        END`,
        desc(profiles.updatedAt),
        desc(profiles.xp),
      )
      .limit(80),
  ])

  const incomingSet = new Set(eligibleIncomingIds)
  const configuredIncoming: CandidateRow[] = []
  const configuredStageClose: CandidateRow[] = []
  const configuredWildcards: CandidateRow[] = []
  const fallbackIncoming: CandidateRow[] = []
  const fallbackStageClose: CandidateRow[] = []
  const fallbackWildcards: CandidateRow[] = []

  const filterMatch = (row: CandidateRow) => {
    const meta = resolveMoltmatchLookMeta((row.avatarConfig as LobsterAvatarConfig | null) ?? null)
    return matchesMoltmatchFilter({ stage: row.stage, race: meta.race }, filter, viewerStage)
  }

  const hasConfiguredAvatar = (row: CandidateRow) =>
    Boolean((row.avatarConfig as LobsterAvatarConfig | null)?.seed)

  for (const row of incomingRows as CandidateRow[]) {
    if (!filterMatch(row)) continue
    ;(hasConfiguredAvatar(row) ? configuredIncoming : fallbackIncoming).push(row)
  }

  for (const row of generalRows as CandidateRow[]) {
    if (incomingSet.has(row.id) || !filterMatch(row)) continue
    const configured = hasConfiguredAvatar(row)
    if (Math.abs(row.stage - viewerStage) <= 1) {
      ;(configured ? configuredStageClose : fallbackStageClose).push(row)
    } else {
      ;(configured ? configuredWildcards : fallbackWildcards).push(row)
    }
  }

  const primaryBlended = blendMoltmatchDeck({
    incoming: configuredIncoming,
    stageClose: configuredStageClose,
    wildcards: configuredWildcards,
    limit,
  })
  const blended =
    primaryBlended.length < limit
      ? [
          ...primaryBlended,
          ...blendMoltmatchDeck({
            incoming: fallbackIncoming,
            stageClose: fallbackStageClose,
            wildcards: fallbackWildcards,
            limit: limit - primaryBlended.length,
          }),
        ]
      : primaryBlended

  const bondsByUserId = await loadCandidateBonds(
    dbClient,
    blended.map((row) => row.id),
  )

  const cards = blended.map((row) => hydrateMoltmatchCard(row, viewerMeta, bondsByUserId))

  return {
    cards,
    remainingPassesCount,
    viewer: {
      id: viewerId,
      displayName: resolveMemberPublicName({
        userId: viewerId,
        handle: viewerRow?.handle,
        larvaId: viewerRow?.larvaId,
      }),
      stage: viewerStage,
      avatarConfig: viewerAvatar,
    },
  }
}

export const swipeMoltmatchHandler = async ({
  data,
  context,
}: {
  data?: {
    targetId: string
    direction: MoltmatchSwipeDirection
    token?: string
    userId?: string
  }
  context?: WriteAuthContext
}): Promise<MoltmatchSwipeResult> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to swipe in Moltmatch.')
  const targetId = data?.targetId?.trim()
  const direction = data?.direction
  if (!targetId) throw new Error('Missing target member.')
  if (direction !== 'like' && direction !== 'pass' && direction !== 'super') {
    throw new Error('Invalid swipe direction.')
  }
  if (targetId === auth.userId) {
    throw new Error('You cannot swipe on your own profile.')
  }

  const dbClient = auth.dbClient
  const [[viewer], [target]] = await Promise.all([
    dbClient
      .select({
        id: profiles.id,
        larvaId: profiles.larvaId,
        handle: profiles.handle,
        stage: profiles.stage,
        avatarConfig: publicAvatarConfig,
      })
      .from(profiles)
      .where(eq(profiles.id, auth.userId))
      .limit(1),
    dbClient
      .select({
        id: profiles.id,
        larvaId: profiles.larvaId,
        handle: profiles.handle,
        stage: profiles.stage,
        avatarConfig: publicAvatarConfig,
        equippedAppearance: profiles.equippedAppearance,
        equipmentVersion: profiles.equipmentVersion,
        simulatedPersona: profiles.simulatedPersona,
      })
      .from(profiles)
      .where(eq(profiles.id, targetId))
      .limit(1),
  ])

  if (!target) throw new Error('That member could not be found.')

  const now = new Date()
  await dbClient
    .insert(moltmatchSwipes)
    .values({
      viewerId: auth.userId,
      targetId,
      direction,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: [moltmatchSwipes.viewerId, moltmatchSwipes.targetId],
      set: { direction, createdAt: now },
    })

  if (direction === 'pass') {
    return {
      ok: true,
      direction,
      targetId,
      matched: false,
      requestId: null,
      poked: false,
    }
  }

  const { relationship, pendingRequestId } = await resolveRelationship(
    dbClient,
    auth.userId,
    targetId,
  )

  let matched = false
  let requestId: string | null = pendingRequestId
  let firstFriendGemUnlocked = false

  if (relationship === 'pending_received' && pendingRequestId) {
    const [hadFriendGem] = await dbClient
      .select({ id: gemTransactions.id })
      .from(gemTransactions)
      .where(and(eq(gemTransactions.userId, auth.userId), eq(gemTransactions.sourceKey, 'first:friend')))
      .limit(1)

    await acceptPendingFriendRequest(
      dbClient,
      { id: pendingRequestId, senderId: targetId, recipientId: auth.userId },
      { id: auth.userId, handle: viewer?.handle, larvaId: viewer?.larvaId },
    )
    matched = true

    if (!hadFriendGem) {
      const [hasFriendGem] = await dbClient
        .select({ id: gemTransactions.id })
        .from(gemTransactions)
        .where(and(eq(gemTransactions.userId, auth.userId), eq(gemTransactions.sourceKey, 'first:friend')))
        .limit(1)
      firstFriendGemUnlocked = Boolean(hasFriendGem)
    }
  } else if (relationship === 'none') {
    const created = await createPendingFriendRequest(
      dbClient,
      { id: auth.userId, handle: viewer?.handle, larvaId: viewer?.larvaId },
      targetId,
    )
    requestId = created.requestId
  }

  let poked = false
  if (direction === 'super') {
    try {
      await sendPoke(dbClient, { pokerId: auth.userId, targetId, action: 'bump' })
      poked = true
    } catch {
      // Turn limits or daily poke caps must never block the friend request or match.
      poked = false
    }
  }

  if (!matched) {
    return {
      ok: true,
      direction,
      targetId,
      matched: false,
      requestId,
      poked,
    }
  }

  const viewerMeta = resolveMoltmatchLookMeta((viewer?.avatarConfig as LobsterAvatarConfig | null) ?? null)
  const targetMeta = resolveMoltmatchLookMeta((target.avatarConfig as LobsterAvatarConfig | null) ?? null)
  const targetStageLabel = getStageLabel(target.stage)
  const gearCount = buildGearIcons(target.equippedAppearance, target.equipmentVersion).length
  const traits = (target.simulatedPersona?.traits ?? []).map((t) => ({ label: t.label }))

  return {
    ok: true,
    direction,
    targetId,
    matched: true,
    requestId,
    poked,
    firstFriendGemUnlocked,
    matchCard: {
      id: target.id,
      displayName: resolveMemberPublicName({
        userId: target.id,
        handle: target.handle,
        larvaId: target.larvaId,
      }),
      handle: target.handle?.trim() || null,
      larvaId: target.larvaId,
      stage: target.stage,
      stageLabel: targetStageLabel,
      avatarConfig: (target.avatarConfig as LobsterAvatarConfig | null) ?? null,
      sharedSignals: buildMoltmatchSharedSignals(
        {
          stage: viewer?.stage ?? 1,
          race: viewerMeta.race,
          shellId: viewerMeta.shellId,
        },
        {
          stage: target.stage,
          stageLabel: targetStageLabel,
          race: targetMeta.race,
          shellId: targetMeta.shellId,
          shellLabel: targetMeta.shellLabel,
          gearCount,
          traits,
        },
      ),
    },
  }
}

export const undoMoltmatchSwipeHandler = async ({
  data,
  context,
}: {
  data?: { targetId: string; token?: string; userId?: string }
  context?: WriteAuthContext
}): Promise<{ ok: true; undone: boolean; cancelledRequest: boolean }> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to undo a swipe.')
  const targetId = data?.targetId?.trim()
  if (!targetId) throw new Error('Missing target member.')

  const dbClient = auth.dbClient
  const [existing] = await dbClient
    .select({ id: moltmatchSwipes.id, direction: moltmatchSwipes.direction })
    .from(moltmatchSwipes)
    .where(and(eq(moltmatchSwipes.viewerId, auth.userId), eq(moltmatchSwipes.targetId, targetId)))
    .limit(1)

  if (!existing) {
    return { ok: true, undone: false, cancelledRequest: false }
  }

  await dbClient.delete(moltmatchSwipes).where(eq(moltmatchSwipes.id, existing.id))

  let cancelledRequest = false
  if (existing.direction === 'like' || existing.direction === 'super') {
    const cancelled = await dbClient
      .update(friendRequests)
      .set({ status: 'cancelled', respondedAt: new Date() })
      .where(
        and(
          eq(friendRequests.senderId, auth.userId),
          eq(friendRequests.recipientId, targetId),
          eq(friendRequests.status, 'pending'),
        ),
      )
      .returning({ id: friendRequests.id })
    cancelledRequest = cancelled.length > 0
  }

  return { ok: true, undone: true, cancelledRequest }
}

export const resetMoltmatchPassesHandler = async ({
  data,
  context,
}: {
  data?: { token?: string; userId?: string }
  context?: WriteAuthContext
}): Promise<{ ok: true; cleared: number }> => {
  const auth = await resolveWriteAuth({ data, context })
  if (!auth) throw new Error('Unauthenticated: Authentication required to stir the trench.')

  const deleted = await auth.dbClient
    .delete(moltmatchSwipes)
    .where(and(eq(moltmatchSwipes.viewerId, auth.userId), eq(moltmatchSwipes.direction, 'pass')))
    .returning({ id: moltmatchSwipes.id })

  return { ok: true, cleared: deleted.length }
}

export function clearExpiredPassesWhere(now: Date = new Date()) {
  return and(eq(moltmatchSwipes.direction, 'pass'), gte(moltmatchSwipes.createdAt, moltmatchPassCutoff(now)))
}
