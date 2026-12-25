/**
 * Deterministic, zero-LLM-cost feature participation for simulated members:
 * - Moltmax Audit scores computed with the real quiz math (stage-correlated)
 * - Poke reciprocation (real-member pokes answered ~80% of the time) + light sim-to-sim pokes
 * - Casual arcade runs across all four games (usually modest, rarely decent, always beatable)
 * - Question of the Day answers (stage-correlated accuracy, ledger-backed XP & Gems)
 */
import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm'
import type { getDb } from '../../db'
import {
  arcadeRuns,
  dailyQuestionAttempts,
  dailyQuestions,
  friendships,
  pokes,
  profiles,
  userStats,
  xpTransactions,
  type SimulatedPersonaConfig,
} from '../../db/schema'
import {
  ARCADE_GAME_IDS,
  ARCADE_GAMES,
  ARCADE_RUN_MAX_MS,
  ARCADE_XP_PER_RUN,
  ARCADE_XP_RUNS_PER_DAY,
  arcadeDay,
  isPlausibleScore,
  type ArcadeGameId,
} from '../arcade'
import { dailyQuestionRewards, dailyQuestionSourceKey } from '../daily-question'
import { MOLTMAX_QUESTIONS, computeMoltmaxResult, type QuizAnswers } from '../moltmax-quiz'
import { POKE_ACTION_IDS, type PokeActionId } from '../pokes'
import { actorSelectionWeight, rollChance } from '../simulation-social'
import { syncUserProgression } from './db-services'
import { awardGems } from './gems'
import { sendPoke } from './pokes'

type DbClient = ReturnType<typeof getDb>
type Rng = () => number

export const DEFAULT_ARCADE_RUNS_PER_TICK = 4
export const DEFAULT_QOTD_PARTICIPANTS_PER_TICK = 5
export const DEFAULT_MAX_SIM_POKES_PER_TICK = 4
export const MOLTMAX_AUDIT_ADOPTION_RATE = 0.75

function stableHashInt(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Generates a realistic stage-correlated Moltmax Audit using the real quiz scoring math.
 */
export function rollSimulatedMoltmaxAudit(stage: number, rng: Rng = Math.random) {
  const clampedStage = Math.min(4, Math.max(1, Math.round(stage || 1)))
  const targetByStage: Record<number, number> = {
    1: 56,
    2: 67,
    3: 78,
    4: 87,
  }
  const baseTarget = targetByStage[clampedStage] ?? 56
  const memberBias = (rng() - 0.5) * 18
  const answers: QuizAnswers = {}

  for (const question of MOLTMAX_QUESTIONS) {
    const desired = Math.min(100, Math.max(10, baseTarget + memberBias + (rng() - 0.5) * 26))
    const ranked = [...question.options].sort(
      (a, b) => Math.abs(a.score - desired) - Math.abs(b.score - desired),
    )
    const pick = rng() < 0.75 || ranked.length < 2 ? ranked[0] : ranked[1]
    answers[question.id] = pick.id
  }

  const result = computeMoltmaxResult(answers)
  return {
    moltmaxScore: result.score,
    moltmaxClearance: result.clearance,
    moltmaxStage: result.stage,
    moltmaxDimensionScores: result.dimensionScores,
    pincerTorque: Math.min(100, Math.max(35, result.dimensionScores.pincerTorque)),
    shellHardness: Math.min(100, Math.max(35, result.dimensionScores.shellHardness)),
    processingPower: Math.min(100, Math.max(35, result.dimensionScores.neuralLatency)),
    durability: Math.min(100, Math.max(35, Math.round((result.dimensionScores.shellHardness + result.dimensionScores.ecdysisDiscipline) / 2))),
    clawStrength: Math.min(100, Math.max(35, Math.round((result.dimensionScores.pincerTorque + result.dimensionScores.depthTolerance) / 2))),
    submergenceDepthRating: result.biometrics.submergenceDepth,
  }
}

export type ArcadeSkillTier = 'casual' | 'mid' | 'decent'

const ARCADE_SCORE_RANGES: Record<ArcadeGameId, Record<ArcadeSkillTier, readonly [number, number]>> = {
  riptide: { casual: [1, 9], mid: [10, 19], decent: [20, 32] },
  'current-runner': { casual: [45, 190], mid: [195, 380], decent: [390, 650] },
  'vent-hopper': { casual: [55, 210], mid: [215, 420], decent: [430, 700] },
  'reef-rush': { casual: [80, 290], mid: [300, 580], decent: [590, 950] },
}

export function resolveBotArcadeSkillTier(userId: string, game: ArcadeGameId): ArcadeSkillTier {
  const bucket = stableHashInt(`${userId}:${game}`) % 100
  if (bucket < 70) return 'casual'
  if (bucket < 92) return 'mid'
  return 'decent'
}

export function sampleSimulatedArcadeRun(
  userId: string,
  gameId: ArcadeGameId,
  rng: Rng = Math.random,
): { score: number; elapsedMs: number; tier: ArcadeSkillTier } {
  const game = ARCADE_GAMES[gameId]
  const tier = resolveBotArcadeSkillTier(userId, gameId)
  const [min, max] = ARCADE_SCORE_RANGES[gameId][tier]
  const raw = min + Math.floor(rng() * (max - min + 1))
  const score = Math.min(game.maxScore, Math.max(min, raw))
  const minSeconds = game.leadInSeconds + score * game.minSecondsPerPoint
  const factor = 1.45 + rng() * 0.95
  const elapsedMs = Math.min(ARCADE_RUN_MAX_MS - 60_000, Math.max(3_000, Math.round(minSeconds * factor * 1000)))
  // Guarantee plausibility against the real anti-cheat ceiling.
  if (!isPlausibleScore(game, score, elapsedMs)) {
    return {
      score: Math.max(1, Math.floor((elapsedMs / 1000 - game.leadInSeconds) / game.minSecondsPerPoint) - 1),
      elapsedMs,
      tier,
    }
  }
  return { score, elapsedMs, tier }
}

function pickWeightedMembers<T extends { id: string; simulatedPersona?: SimulatedPersonaConfig | null }>(
  members: T[],
  count: number,
  nowMs: number,
  rng: Rng,
): T[] {
  const pool = [...members]
  const chosen: T[] = []
  while (chosen.length < count && pool.length > 0) {
    const weights = pool.map((m) =>
      actorSelectionWeight(
        {
          id: m.id,
          lastSimulatedAt: m.simulatedPersona?.lastSimulatedAt,
          activityCadence: m.simulatedPersona?.activityCadence,
        },
        nowMs,
      ),
    )
    const total = weights.reduce((sum, w) => sum + w, 0)
    let cursor = rng() * (total || pool.length)
    let pickedIdx = 0
    for (let i = 0; i < pool.length; i++) {
      cursor -= total > 0 ? weights[i]! : 1
      if (cursor <= 0) {
        pickedIdx = i
        break
      }
    }
    chosen.push(pool.splice(pickedIdx, 1)[0]!)
  }
  return chosen
}

function pickPokeAction(rng: Rng): PokeActionId {
  return POKE_ACTION_IDS[Math.floor(rng() * POKE_ACTION_IDS.length)] ?? 'tap'
}

export interface SimulatePokesResult {
  reciprocatedReal: number
  reciprocatedSim: number
  freshSim: number
  dryRun: boolean
}

/**
 * Reciprocates incoming pokes (real members prioritized) and sends 1-2 light sim-to-sim pokes.
 * Never cold-pokes real members who did not initiate.
 */
export async function simulatePokes(
  dbClient: DbClient,
  options: { dryRun?: boolean; at?: Date; maxPokes?: number; rng?: Rng } = {},
): Promise<SimulatePokesResult> {
  const rng = options.rng ?? Math.random
  const now = options.at ?? new Date()
  const dryRun = Boolean(options.dryRun)
  const maxPokes = options.maxPokes ?? DEFAULT_MAX_SIM_POKES_PER_TICK

  const simMembers = await dbClient
    .select({ id: profiles.id, isSimulated: profiles.isSimulated })
    .from(profiles)
    .where(eq(profiles.isSimulated, true))
  if (simMembers.length === 0) {
    return { reciprocatedReal: 0, reciprocatedSim: 0, freshSim: 0, dryRun }
  }
  const simIds = simMembers.map((m) => m.id)
  const simSet = new Set(simIds)

  let reciprocatedReal = 0
  let reciprocatedSim = 0
  let freshSim = 0
  let sentTotal = 0

  const pokeRows = await dbClient
    .select({
      userAId: pokes.userAId,
      userBId: pokes.userBId,
      lastPokerId: pokes.lastPokerId,
      updatedAt: pokes.updatedAt,
    })
    .from(pokes)
    .where(or(inArray(pokes.userAId, simIds), inArray(pokes.userBId, simIds)))
    .orderBy(desc(pokes.updatedAt))
    .limit(40)

  // Priority 1: answer pending pokes where it is the bot's turn (real members first).
  const pending = (pokeRows || [])
    .filter((row) => {
      const botId = simSet.has(row.userAId) && row.lastPokerId !== row.userAId
        ? row.userAId
        : simSet.has(row.userBId) && row.lastPokerId !== row.userBId
          ? row.userBId
          : null
      return Boolean(botId)
    })
    .sort((a, b) => {
      const aReal = !simSet.has(a.lastPokerId) ? 0 : 1
      const bReal = !simSet.has(b.lastPokerId) ? 0 : 1
      return aReal - bReal
    })

  for (const row of pending) {
    if (sentTotal >= maxPokes) break
    const botId = row.lastPokerId === row.userAId ? row.userBId : row.userAId
    const targetId = row.lastPokerId
    if (!simSet.has(botId)) continue
    const targetIsReal = !simSet.has(targetId)
    if (!rollChance(targetIsReal ? 0.8 : 0.45, rng)) continue
    const action = pickPokeAction(rng)
    if (!dryRun) {
      try {
        await sendPoke(dbClient, { pokerId: botId, targetId, action, now })
      } catch {
        continue
      }
    }
    sentTotal += 1
    if (targetIsReal) reciprocatedReal += 1
    else reciprocatedSim += 1
  }

  // Priority 2: 1-2 light fresh sim-to-sim pokes between connected bots.
  const freshBudget = Math.min(2, maxPokes - sentTotal)
  if (freshBudget > 0 && simIds.length >= 2) {
    const existingPairs = new Set((pokeRows || []).map((r) => `${r.userAId}|${r.userBId}`))
    const friendRows = await dbClient
      .select({ userAId: friendships.userAId, userBId: friendships.userBId })
      .from(friendships)
      .where(and(inArray(friendships.userAId, simIds), inArray(friendships.userBId, simIds)))
      .limit(50)

    const freshCandidates = (friendRows || []).filter((f) => !existingPairs.has(`${f.userAId}|${f.userBId}`))
    for (let i = 0; i < freshBudget && freshCandidates.length > 0; i++) {
      const idx = Math.floor(rng() * freshCandidates.length)
      const pair = freshCandidates.splice(idx, 1)[0]!
      const flip = rng() < 0.5
      const pokerId = flip ? pair.userAId : pair.userBId
      const targetId = flip ? pair.userBId : pair.userAId
      if (!dryRun) {
        try {
          await sendPoke(dbClient, { pokerId, targetId, action: pickPokeAction(rng), now })
        } catch {
          continue
        }
      }
      freshSim += 1
      sentTotal += 1
    }
  }

  return { reciprocatedReal, reciprocatedSim, freshSim, dryRun }
}

export interface SimulateArcadeResult {
  runs: Array<{ userId: string; game: ArcadeGameId; score: number; tier: ArcadeSkillTier; xp: number }>
  dryRun: boolean
}

/**
 * Plays a small batch of realistic, beatable arcade sessions across all four games.
 */
export async function simulateArcadeRuns(
  dbClient: DbClient,
  options: { dryRun?: boolean; at?: Date; runCount?: number; rng?: Rng } = {},
): Promise<SimulateArcadeResult> {
  const rng = options.rng ?? Math.random
  const now = options.at ?? new Date()
  const dryRun = Boolean(options.dryRun)
  const runCount = options.runCount ?? DEFAULT_ARCADE_RUNS_PER_TICK

  const members = await dbClient
    .select({
      id: profiles.id,
      simulatedPersona: profiles.simulatedPersona,
    })
    .from(profiles)
    .where(eq(profiles.isSimulated, true))
  if (members.length === 0 || runCount <= 0) {
    return { runs: [], dryRun }
  }

  const chosen = pickWeightedMembers(members, runCount, now.getTime(), rng)
  const dayStart = new Date(`${arcadeDay(now)}T00:00:00Z`)
  const runs: SimulateArcadeResult['runs'] = []

  for (let i = 0; i < chosen.length; i++) {
    const member = chosen[i]!
    const gameId = ARCADE_GAME_IDS[(i + Math.floor(rng() * ARCADE_GAME_IDS.length)) % ARCADE_GAME_IDS.length]!
    const game = ARCADE_GAMES[gameId]
    const sample = sampleSimulatedArcadeRun(member.id, gameId, rng)
    const finishedAt = now
    const startedAt = new Date(finishedAt.getTime() - sample.elapsedMs)
    const seed = Math.floor(rng() * 0x7fffffff)

    let xp = 0
    if (!dryRun) {
      const [insertedRun] = await dbClient
        .insert(arcadeRuns)
        .values({
          userId: member.id,
          game: gameId,
          seed,
          score: sample.score,
          startedAt,
          finishedAt,
        })
        .returning({ id: arcadeRuns.id })

      if (insertedRun?.id && sample.score >= game.minRewardScore) {
        const [{ count }] = await dbClient
          .select({ count: sql<number>`count(*)::int` })
          .from(xpTransactions)
          .where(
            and(
              eq(xpTransactions.userId, member.id),
              eq(xpTransactions.source, 'arcade'),
              gte(xpTransactions.createdAt, dayStart),
            ),
          )
        if ((Number(count) || 0) < ARCADE_XP_RUNS_PER_DAY) {
          const insertedXp = await dbClient
            .insert(xpTransactions)
            .values({
              userId: member.id,
              amount: ARCADE_XP_PER_RUN,
              source: 'arcade',
              sourceKey: `arcade:run:${insertedRun.id}`,
              description: `${game.title}: scored ${sample.score}`,
              createdAt: finishedAt,
            })
            .onConflictDoNothing()
            .returning({ id: xpTransactions.id })
          if (insertedXp.length > 0) {
            xp = ARCADE_XP_PER_RUN
            try {
              await syncUserProgression(dbClient, member.id)
            } catch {
              // Non-fatal
            }
          }
        }
      }
    } else if (sample.score >= game.minRewardScore) {
      xp = ARCADE_XP_PER_RUN
    }

    runs.push({ userId: member.id, game: gameId, score: sample.score, tier: sample.tier, xp })
  }

  return { runs, dryRun }
}

export interface SimulateDailyQuestionsResult {
  answered: number
  correct: number
  date: string | null
  dryRun: boolean
}

const QOTD_ACCURACY_BY_STAGE: Record<number, number> = {
  1: 0.58,
  2: 0.68,
  3: 0.78,
  4: 0.86,
}

/**
 * Has a handful of simulated members answer the published Question of the Day for `at`.
 */
export async function simulateDailyQuestions(
  dbClient: DbClient,
  options: { dryRun?: boolean; at?: Date; participantCount?: number; rng?: Rng } = {},
): Promise<SimulateDailyQuestionsResult> {
  const rng = options.rng ?? Math.random
  const now = options.at ?? new Date()
  const dryRun = Boolean(options.dryRun)
  const participantCount = options.participantCount ?? DEFAULT_QOTD_PARTICIPANTS_PER_TICK
  const targetDate = now.toISOString().slice(0, 10)
  const minDateObj = new Date(now.getTime() - 2 * 86_400_000)
  const minDate = minDateObj.toISOString().slice(0, 10)

  const [question] = await dbClient
    .select({
      id: dailyQuestions.id,
      date: dailyQuestions.date,
      choices: dailyQuestions.choices,
      correctIndex: dailyQuestions.correctIndex,
    })
    .from(dailyQuestions)
    .where(
      and(
        eq(dailyQuestions.status, 'published'),
        lte(dailyQuestions.date, targetDate),
        gte(dailyQuestions.date, minDate),
      ),
    )
    .orderBy(desc(dailyQuestions.date))
    .limit(1)

  if (!question) {
    return { answered: 0, correct: 0, date: null, dryRun }
  }

  const choices = Array.isArray(question.choices) ? question.choices : []
  if (choices.length < 2) {
    return { answered: 0, correct: 0, date: question.date, dryRun }
  }

  const [members, existingAttempts] = await Promise.all([
    dbClient
      .select({
        id: profiles.id,
        stage: profiles.stage,
        simulatedPersona: profiles.simulatedPersona,
      })
      .from(profiles)
      .where(eq(profiles.isSimulated, true)),
    dbClient
      .select({ userId: dailyQuestionAttempts.userId })
      .from(dailyQuestionAttempts)
      .where(eq(dailyQuestionAttempts.questionId, question.id)),
  ])

  const answeredSet = new Set((existingAttempts || []).map((row) => row.userId))
  const eligible = members.filter((m) => !answeredSet.has(m.id))
  const chosen = pickWeightedMembers(eligible, participantCount, now.getTime(), rng)

  let answered = 0
  let correctCount = 0

  for (const member of chosen) {
    const accuracy = QOTD_ACCURACY_BY_STAGE[member.stage] ?? 0.6
    const correct = rollChance(accuracy, rng)
    const wrongIndices = choices.map((_, idx) => idx).filter((idx) => idx !== question.correctIndex)
    const selectedIndex = correct
      ? question.correctIndex
      : wrongIndices[Math.floor(rng() * wrongIndices.length)] ?? 0
    const { xp, gems } = dailyQuestionRewards(correct)

    if (!dryRun) {
      const inserted = await dbClient
        .insert(dailyQuestionAttempts)
        .values({
          userId: member.id,
          questionId: question.id,
          date: question.date,
          selectedIndex,
          correct,
          xpAwarded: xp,
          gemsAwarded: gems,
          answeredAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: dailyQuestionAttempts.id })

      if (inserted.length === 0) continue

      const sourceKey = dailyQuestionSourceKey(question.date)
      const description = correct ? 'Question of the day (correct)' : 'Question of the day'
      await dbClient
        .insert(xpTransactions)
        .values({
          userId: member.id,
          amount: xp,
          source: 'daily_question',
          sourceKey,
          description,
          createdAt: now,
        })
        .onConflictDoNothing()

      if (gems > 0) {
        await awardGems(dbClient, member.id, [
          { amount: gems, source: 'daily_question', sourceKey, description },
        ])
      }

      try {
        await syncUserProgression(dbClient, member.id)
      } catch {
        // Non-fatal
      }
    }

    answered += 1
    if (correct) correctCount += 1
  }

  return { answered, correct: correctCount, date: question.date, dryRun }
}
