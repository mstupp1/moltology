import { eq, sql } from 'drizzle-orm'
import { profiles, xpTransactions } from '../../db/schema'
import { XP_CONFIG, STAGE_THRESHOLDS } from '../progression'
import { TOTAL_ALIGNMENT_TASKS } from '../alignment-tasks'
import { syncUserProgression } from './db-services'

type Db = Parameters<typeof syncUserProgression>[0]

/**
 * Simulated members earn task XP on the same ledger as real members, compacted to one row per
 * bot-day so permanent ledger growth stays small at 100 bots. Legacy XP is seeded once if a
 * higher-stage simulated member has no XP rows yet.
 */
export async function awardSimulatedTaskXp(
  db: Db,
  userId: string,
  taskKeys: string[],
  date: string,
  at?: Date,
): Promise<void> {
  if (taskKeys.length === 0) return

  // Ensure higher-stage simulated members have their legacy starting XP seeded before the first daily row.
  const [ledger] = await db
    .select({ total: sql<number>`COALESCE(SUM(${xpTransactions.amount}), 0)::int` })
    .from(xpTransactions)
    .where(eq(xpTransactions.userId, userId))
  if ((Number(ledger?.total) || 0) === 0) {
    const [existingProfile] = await db
      .select({ xp: profiles.xp, stage: profiles.stage })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1)
    if (existingProfile && (existingProfile.stage > 1 || existingProfile.xp > 0)) {
      const legacyXp = Math.max(
        existingProfile.xp,
        STAGE_THRESHOLDS.find((s) => s.stage === existingProfile.stage)?.minXp ?? 0,
      )
      if (legacyXp > 0) {
        await db
          .insert(xpTransactions)
          .values({
            userId,
            amount: legacyXp,
            source: 'legacy_stage_migration',
            sourceKey: `legacy_stage:${existingProfile.stage}`,
            description: `Legacy clearance alignment for Stage ${existingProfile.stage}`,
          })
          .onConflictDoNothing()
      }
    }
  }

  const dailyAmount =
    taskKeys.length * XP_CONFIG.taskCompletionXp +
    (taskKeys.length >= TOTAL_ALIGNMENT_TASKS ? XP_CONFIG.allTasksDailyBonusXp : 0)
  const description =
    taskKeys.length >= TOTAL_ALIGNMENT_TASKS
      ? `Daily alignment complete (${taskKeys.length} liturgies)`
      : `Completed ${taskKeys.length} liturgies`

  await db
    .insert(xpTransactions)
    .values({
      userId,
      amount: dailyAmount,
      source: 'task_completion',
      sourceKey: `routine:daily:${date}`,
      description,
      ...(at ? { createdAt: at } : {}),
    })
    .onConflictDoNothing()

  await syncUserProgression(db, userId)
}
