---
id: progression
title: Progression & stages
order: 2
color: '#7cff6b'
summary: Daily liturgies earn XP into an append-only ledger. Stage and clearance are derived from lifetime XP, never set directly.
rules:
  - id: progression.daily-liturgies
    title: Eight daily liturgies
    kind: limit
    statement: Each day has a fixed canonical list of eight alignment tasks. A task key outside that list is rejected by the server.
    anchors:
      - file: src/lib/alignment-tasks.ts
        symbol: CANONICAL_ALIGNMENT_TASKS
    tests: [src/lib/alignment-tasks.test.ts]
  - id: progression.silent-synchronization
    title: Silent synchronization completion
    kind: flow
    statement: Opening the timer does not complete the task. After starting, stopping, dismissing, or reaching the deadline marks it complete. Repeat sessions do not undo completion or award more XP. A session is credited only while its original local date and account still match.
    dependsOn: [progression.daily-liturgies, progression.xp-ledger, economy.red-line]
    anchors:
      - file: src/components/hud/SilentSynchronizationDialog.tsx
        symbol: SilentSynchronizationDialog
      - file: src/hooks/useDailyAlignment.tsx
        symbol: AlignmentProvider
    tests: [src/components/hud/SilentSynchronizationDialog.test.tsx, src/hooks/useDailyAlignment.test.tsx]
  - id: progression.xp-rewards
    title: XP per liturgy and bonuses
    kind: threshold
    statement: Each completed liturgy earns 10 XP. Completing all eight in a day adds 20 XP. Streak milestones at 3, 7, 14, 30, 60, 90, and 180 days add 50 to 5,000 XP.
    dependsOn: [progression.daily-liturgies]
    anchors:
      - file: src/lib/progression.ts
        symbol: XP_CONFIG
    tests: [src/lib/progression.test.ts]
  - id: progression.xp-ledger
    title: XP is an idempotent ledger
    kind: invariant
    statement: Every XP award is a row in xp_transactions with a unique source key per member, such as routine:<task>:<date>. Replays do nothing, and unchecking a liturgy deletes that day's task, all-tasks, and streak rows.
    dependsOn: [progression.xp-rewards]
    anchors:
      - file: src/db/schema.ts
        symbol: xpTransactions
      - file: src/lib/server/db-services.ts
        symbol: toggleDailyAlignmentTaskHandler
    tests: [src/lib/server/daily-alignment.test.ts]
  - id: progression.client-date
    title: Liturgy dates stay near today
    kind: gate
    statement: Checking off a liturgy is accepted only when the date is yesterday, today, or tomorrow in server time. Other dates are rejected. Reading alignment history for older dates is still allowed.
    dependsOn: [progression.xp-ledger]
    anchors:
      - file: src/lib/alignment-tasks.ts
        symbol: isAlignmentDateWritable
      - file: src/lib/server/db-services.ts
        symbol: toggleDailyAlignmentTaskHandler
    tests: [src/lib/server/daily-alignment.test.ts]
  - id: progression.practice-days
    title: Practice days protect streaks
    kind: flow
    statement: Members pick at least 4 practice days (default Mon to Fri). A missed off day is skipped instead of breaking the streak, and a full off day adds one. Off days hide the tasks until Practice anyway. A change applies from the member's tomorrow and is kept as history, so past days keep their schedule. Days before 2026-11-14 were all practice days.
    dependsOn: [progression.daily-liturgies, progression.client-date]
    anchors:
      - file: src/lib/practice-days.ts
        symbol: DEFAULT_PRACTICE_DAYS
      - file: src/lib/practice-days.ts
        symbol: MIN_PRACTICE_DAYS
      - file: src/lib/practice-days.ts
        symbol: PRACTICE_DAYS_START
      - file: src/lib/alignment-tasks.ts
        symbol: computeStreakWithCarry
      - file: src/lib/server/db-services.ts
        symbol: setPracticeDaysHandler
    tests: [src/lib/practice-days.test.ts, scripts/lib/db-retention-completions.test.ts]
  - id: progression.stage-from-xp
    title: Stage is derived from lifetime XP
    kind: invariant
    statement: After every XP change the server sums the ledger and writes profiles.xp and profiles.stage from that total. Stage is never set by hand or bought.
    dependsOn: [progression.xp-ledger, economy.red-line]
    anchors:
      - file: src/lib/server/db-services.ts
        symbol: syncUserProgression
      - file: src/lib/progression.ts
        symbol: calculateStage
    tests: [src/lib/progression.test.ts]
  - id: progression.stage-thresholds
    title: Stage XP thresholds
    kind: threshold
    statement: Stage 2 starts at 2,000 XP, Stage 3 at 10,000, and Stage 4 (Full Carcinization) at 40,000. Stage 4 has no ceiling.
    dependsOn: [progression.stage-from-xp]
    anchors:
      - file: src/lib/progression.ts
        symbol: STAGE_THRESHOLDS
    tests: [src/lib/progression.test.ts]
  - id: progression.clearance-thresholds
    title: Twelve clearance tiers
    kind: threshold
    statement: Each stage splits into three clearances (L, S, E, C). For example, L-2 starts at 500 XP, S-1 at 2,000, and C-3 at 100,000.
    dependsOn: [progression.stage-thresholds]
    anchors:
      - file: src/lib/progression.ts
        symbol: SUB_STAGE_THRESHOLDS
      - file: BRAND_BIBLE.md
        symbol: 3.3 Stages and clearances
    tests: [src/lib/progression.test.ts]
  - id: progression.legacy-stage
    title: Legacy stage backfill
    kind: flow
    statement: When a member has no XP rows but an older stage above 1, the server writes one legacy_stage_migration row worth that stage's minimum XP, so the member keeps their stage.
    dependsOn: [progression.stage-from-xp]
    anchors:
      - file: src/lib/server/db-services.ts
        symbol: syncUserProgression
  - id: progression.vector-stats
    title: Five vector stats
    kind: invariant
    statement: The five Moltmax vectors start at audit scores (0 to 100) or provisional scores from the member id (35 to 65). Gear adds 2, 6, 9, 14 or 19 points from common to legendary. The slot vector gets the primary bonus and any matching secondary bonus. Totals can exceed 100. The rating uses the audit index weights.
    anchors:
      - file: src/lib/vectors.ts
        symbol: resolveVectorBase
      - file: src/lib/vectors.ts
        symbol: buildVectorSheet
      - file: src/lib/vectors.ts
        symbol: SLOT_VECTOR
      - file: src/lib/gear/stats.ts
        symbol: PRIMARY
      - file: src/lib/gear/stats.ts
        symbol: LEAN
      - file: src/lib/gear/stats.ts
        symbol: tierStats
      - file: src/lib/gear-variants.ts
        symbol: variantStats
    tests: [src/lib/vectors.test.ts, src/lib/gear-variants.test.ts]
  - id: progression.referral-rewards
    title: Qualified referral XP
    kind: threshold
    statement: A new member qualifies after a character, username, and first liturgy. The referrer earns 100 XP and 100 Chitin Gems once, capped at five per UTC month of qualification. Clicks, existing accounts, self-referrals, and simulated members earn none. Unchecking a liturgy does not undo qualification. Deleting a referred account keeps its reward slot occupied.
    dependsOn: [social.referrals, progression.xp-ledger, economy.red-line]
    anchors:
      - file: src/lib/referrals.ts
        symbol: REFERRAL_XP
      - file: src/lib/referrals.ts
        symbol: REFERRAL_MONTHLY_CAP
      - file: src/lib/server/referrals.ts
        symbol: qualifyReferral
    tests: [src/lib/server/referrals.integration.test.ts]
  - id: progression.daily-question-xp
    title: Question of the day XP and hard task
    kind: threshold
    statement: Members get one attempt per day within the alignment date window. Submitting any answer earns 10 XP and ticks Learn something hard; a correct answer adds 10 bonus XP.
    dependsOn: [progression.xp-ledger, progression.client-date, progression.daily-liturgies, economy.red-line]
    anchors:
      - file: src/lib/daily-question.ts
        symbol: DAILY_QUESTION_ANSWER_XP
      - file: src/lib/daily-question.ts
        symbol: DAILY_QUESTION_CORRECT_BONUS_XP
      - file: src/lib/server/daily-question.ts
        symbol: submitDailyQuestionHandler
    tests: [src/lib/daily-question.test.ts, src/lib/server/daily-question.test.ts]
---

Progression is the earned half of the economy. The XP ledger is the source of truth, and `profiles.xp` and `profiles.stage` are caches rebuilt from it after every change.
