/**
 * One-time backfill for existing simulated members (strictly `isSimulated = true`):
 * - Assigns varied `activityCadence` (50% low / 38% normal / 12% high), `focus`, and `writingStyle`
 * - Rolls realistic stage-correlated Moltmax Audit scores for ~75% missing `moltmaxScore`
 * - Rolls 3D `avatarConfig` and starter gear for any simulated member missing an avatar
 *
 * Dry-run by default; pass `--apply` to write. Never touches real members.
 */
import 'dotenv/config'
import { eq } from 'drizzle-orm'
import { fileURLToPath } from 'node:url'
import { getDb } from '../src/db'
import { profiles, userStats, type SimulatedPersonaConfig } from '../src/db/schema'
import { seededRandom } from '../src/lib/avatar/traits'
import { rollSimulatedAvatarConfig } from '../src/lib/simulated-avatar'
import {
  sampleActivityCadence,
  sampleFocus,
  sampleWritingStyle,
} from '../src/lib/simulation-social'
import { MOLTMAX_AUDIT_ADOPTION_RATE, rollSimulatedMoltmaxAudit } from '../src/lib/server/simulation-features'
import { dressNewSimulatedMember } from '../src/lib/server/simulation-wardrobe'

export interface BackfillMemberRow {
  id: string
  handle: string | null
  stage: number
  isSimulated: boolean
  avatarConfig: Record<string, unknown> | null
  simulatedPersona: SimulatedPersonaConfig | null
  moltmaxScore: number | null
}

export interface PlannedMemberBackfill {
  id: string
  handle: string | null
  personaChanged: boolean
  nextPersona: SimulatedPersonaConfig
  needsAvatar: boolean
  audit: ReturnType<typeof rollSimulatedMoltmaxAudit> | null
}

export function planSimulatedMemberBackfill(rows: BackfillMemberRow[]): PlannedMemberBackfill[] {
  const plans: PlannedMemberBackfill[] = []
  for (const row of rows) {
    if (!row.isSimulated) continue
    const rng = seededRandom(`backfill:${row.id}`)
    const base: SimulatedPersonaConfig = row.simulatedPersona ?? {
      archetype: 'Acolyte',
      tone: 'Grounded, concise',
    }
    const nextCadence = sampleActivityCadence(rng)
    const nextFocus = base.focus || sampleFocus(rng)
    const nextStyle = base.writingStyle || sampleWritingStyle(rng)
    const personaChanged =
      base.activityCadence !== nextCadence ||
      base.focus !== nextFocus ||
      base.writingStyle !== nextStyle
    const nextPersona: SimulatedPersonaConfig = {
      ...base,
      activityCadence: nextCadence,
      focus: nextFocus,
      writingStyle: nextStyle,
    }
    const needsAvatar = !row.avatarConfig
    const audit =
      row.moltmaxScore == null && rng() < MOLTMAX_AUDIT_ADOPTION_RATE
        ? rollSimulatedMoltmaxAudit(row.stage, rng)
        : null

    if (personaChanged || needsAvatar || audit) {
      plans.push({
        id: row.id,
        handle: row.handle,
        personaChanged,
        nextPersona,
        needsAvatar,
        audit,
      })
    }
  }
  return plans
}

async function main() {
  const apply = process.argv.includes('--apply')
  const db = getDb()
  const targetHost = (() => {
    try {
      return new URL(process.env.DATABASE_URL || '').hostname
    } catch {
      return 'unknown'
    }
  })()

  const simProfiles = await db
    .select({
      id: profiles.id,
      handle: profiles.handle,
      stage: profiles.stage,
      isSimulated: profiles.isSimulated,
      avatarConfig: profiles.avatarConfig,
      simulatedPersona: profiles.simulatedPersona,
    })
    .from(profiles)
    .where(eq(profiles.isSimulated, true))

  const statsRows = await db
    .select({ userId: userStats.userId, moltmaxScore: userStats.moltmaxScore })
    .from(userStats)
  const scoreByUserId = new Map(statsRows.map((s) => [s.userId, s.moltmaxScore]))

  const input: BackfillMemberRow[] = simProfiles.map((p) => ({
    id: p.id,
    handle: p.handle,
    stage: p.stage,
    isSimulated: p.isSimulated,
    avatarConfig: (p.avatarConfig as Record<string, unknown> | null) ?? null,
    simulatedPersona: p.simulatedPersona ?? null,
    moltmaxScore: scoreByUserId.get(p.id) ?? null,
  }))

  const plans = planSimulatedMemberBackfill(input)
  const cadenceCounts = { low: 0, normal: 0, high: 0 }
  for (const p of input) {
    const planned = plans.find((x) => x.id === p.id)
    const c = (planned?.nextPersona.activityCadence ?? p.simulatedPersona?.activityCadence ?? 'normal') as keyof typeof cadenceCounts
    cadenceCounts[c] = (cadenceCounts[c] ?? 0) + 1
  }

  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    targetHost,
    totalSimulated: simProfiles.length,
    plannedUpdates: plans.length,
    personaUpdates: plans.filter((p) => p.personaChanged).length,
    avatarBackfills: plans.filter((p) => p.needsAvatar).length,
    moltmaxAuditsAdded: plans.filter((p) => p.audit !== null).length,
    cadenceDistribution: cadenceCounts,
    sample: plans.slice(0, 6).map((p) => ({
      handle: p.handle,
      cadence: p.nextPersona.activityCadence,
      focus: p.nextPersona.focus,
      writingStyle: p.nextPersona.writingStyle,
      needsAvatar: p.needsAvatar,
      moltmax: p.audit ? `${p.audit.moltmaxScore} (${p.audit.moltmaxClearance})` : null,
    })),
  }, null, 2))

  if (!apply) {
    console.log('Dry-run only. Pass --apply to write changes.')
    return
  }

  for (const plan of plans) {
    if (plan.personaChanged) {
      await db
        .update(profiles)
        .set({ simulatedPersona: plan.nextPersona, updatedAt: new Date() })
        .where(eq(profiles.id, plan.id))
    }
    if (plan.needsAvatar) {
      const avatarConfig = rollSimulatedAvatarConfig()
      await db
        .update(profiles)
        .set({ avatarConfig, updatedAt: new Date() })
        .where(eq(profiles.id, plan.id))
      await dressNewSimulatedMember(db, plan.id)
    }
    if (plan.audit) {
      await db
        .insert(userStats)
        .values({
          userId: plan.id,
          pincerTorque: plan.audit.pincerTorque,
          shellHardness: plan.audit.shellHardness,
          processingPower: plan.audit.processingPower,
          durability: plan.audit.durability,
          clawStrength: plan.audit.clawStrength,
          submergenceDepthRating: plan.audit.submergenceDepthRating,
          moltmaxScore: plan.audit.moltmaxScore,
          moltmaxClearance: plan.audit.moltmaxClearance,
          moltmaxStage: plan.audit.moltmaxStage,
          moltmaxDimensionScores: plan.audit.moltmaxDimensionScores,
          moltmaxCompletedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userStats.userId,
          set: {
            pincerTorque: plan.audit.pincerTorque,
            shellHardness: plan.audit.shellHardness,
            processingPower: plan.audit.processingPower,
            durability: plan.audit.durability,
            clawStrength: plan.audit.clawStrength,
            submergenceDepthRating: plan.audit.submergenceDepthRating,
            moltmaxScore: plan.audit.moltmaxScore,
            moltmaxClearance: plan.audit.moltmaxClearance,
            moltmaxStage: plan.audit.moltmaxStage,
            moltmaxDimensionScores: plan.audit.moltmaxDimensionScores,
            moltmaxCompletedAt: new Date(),
            updatedAt: new Date(),
          },
        })
    }
  }
  console.log(`✓ Backfilled ${plans.length} simulated member(s). Real members untouched.`)
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[backfill-simulated-members] failed:', err)
      process.exit(1)
    })
}
