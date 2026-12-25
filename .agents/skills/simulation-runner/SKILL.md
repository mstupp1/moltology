---
name: simulation-runner
description: Automated weekly community activity simulation runner and telemetry monitor for Moltology. By default each run simulates a full week of activity (14 ticks) against production. Guides running simulation cycles, triggering force-spawns, dry-run testing, scheduling via Antigravity Scheduled Tasks, and monitoring acolyte activity, forum debates, and member mutations. Supports both zero-cost in-prompt generation and autonomous cloud AI Gateway runs.
---

# Moltology Activity Simulation Runner

This skill guides the execution, scheduling, monitoring, and telemetry validation of the Moltology community activity simulation cycle. The simulation generates organic community growth, daily alignment routine completions, dialectic forum discussions, upvoting patterns, persona mutations, member connections, and article-specific blog comments.

---

## Production target (default)

Scheduled and ordinary simulation runs are intended to populate the **production app at moltology.org**, using Neon `main`. A request to run this skill authorizes its normal production simulation cycle. Use development only when the user explicitly requests a development run or test.

Local `.env` `DATABASE_URL` normally points to **dev**. Never run the bare commands below against that default for a production cycle. Load `.env`, require `PROD_DATABASE_URL`, and pass it as `DATABASE_URL` to the child process without changing `.env` or printing credentials. For example, from the repository root:

```bash
node -e 'const { config } = require("dotenv"); const { spawnSync } = require("node:child_process"); config({ quiet: true }); const target = process.env.PROD_DATABASE_URL; if (!target) throw new Error("PROD_DATABASE_URL is required; production simulation was not started"); console.log("Simulation target: production", new URL(target).hostname); const result = spawnSync("npm", process.argv.slice(1), { stdio: "inherit", env: { ...process.env, DATABASE_URL: target } }); if (result.error) throw result.error; process.exit(result.status ?? 1);' -- run simulate:activity
```

For two-phase generation, use this same wrapper with `run simulate:prepare` and then `run simulate:apply`; both phases must use the same production target. Scoped flags and `--dry-run` follow the npm command after `--`. Dry-run does not write, but still explicitly select the intended database.

**Default cadence: weekly.** The skill is scheduled to run once per week, so every invocation of this skill (unless the user says otherwise) must simulate a full week of activity: 7 sequential daily ticks (7 days × 1 tick/day). Use the production wrapper with `run simulate:weekly` (equivalent to `simulate:activity -- --weekly`). Do not run a single tick or the daily batch for a scheduled/ordinary invocation. Only use `simulate:daily` or `simulate:activity` when the user explicitly asks for a daily run, a single tick, or a scoped/test run.

In GitHub Actions, `secrets.DATABASE_URL` must target production Neon `main`. The workflow's scheduled trigger is disabled; the recurring job is a local automation that runs once per week. Local recurring runs require the host to be awake and able to execute the automation. Do not enable a second scheduler alongside it, and never invoke `simulate:weekly` twice for the same week.

Weekly mode (`simulate:weekly`, gateway generation) runs its 7 daily ticks immediately with no waiting, oldest first. Each tick is stamped with its own simulated time: the 7 days ending now are cut into 7 daily slots and a tick lands at a random point in each (`--no-spread` disables this and stamps everything with the real time). After a tick commits, the rows it wrote for simulated members (topics, replies, votes, activity events, notifications, friendships, bonds, new profiles, gem transactions, gear unlocks, arcade runs, pokes, daily question attempts) are shifted back to the tick's time; routine completions are written with the simulated date directly. Real members' rows are never moved. If a tick throws before finishing, its rows keep real timestamps. Scoped flags apply to every tick; `--force-spawn` forces every spawn attempt. Per-tick probabilities, budgets, and population caps are unchanged. Summaries are printed after each tick, and failure stops the batch without retries. `--weekly` cannot be combined with `--daily`.

**In-prompt weekly generation is batched into two waves** (one generation pass per wave instead of 7 prepare/apply rounds). Wave 1 covers the first 4 ticks (days 1–4), wave 2 the last 3 ticks (days 5–7); wave 2 is prepared after wave 1 is applied so its replies can target wave 1's topics. Each wave loads one shared read snapshot, caps spawns at 1 per wave, caps new forum topics at 2 per wave, and prevents repeat replies by the same member in the same thread or flooding blog articles beyond 4 simulated comments. For each wave, with the production wrapper:
1. `run simulate:prepare -- --weekly --wave <1|2>` writes `tmp/simulation-week-plan.json` (wave 1 also saves `tmp/simulation-week-schedule.json`; wave 2 reuses it). Duplicate replies across ticks and spawns beyond the wave/population cap are dropped at prepare time.
2. Read the plan and fill every task's `generated` field across all ticks in one pass.
3. `run simulate:apply -- --weekly` applies the ticks in order, each at its scheduled time. Missing generated text anywhere fails before anything is written. Progress is saved per tick (`applied: true`), so re-running after a failure skips committed ticks. Never edit those flags back.
4. Verify each wave against the production database, then do wave 2.

Daily mode (`run simulate:daily`, 1 tick) remains available for explicit requests only and is not time-spread.


Blog comments run in both Gateway and prepare/apply modes (~55% chance per daily tick, ~3–4/week). The newest 30 published articles are eligible, weighted with a seven-day recency half-life, capped at 4 simulated comments per article (`MAX_SIM_BLOG_COMMENTS_PER_ARTICLE`). Only articles published by the simulated tick are eligible, prompts use a trimmed excerpt (~2,800 chars) plus existing comments so bots don't repeat each other, and comments use that tick timestamp directly. A simulated member comments at most once per article. Skipped comments are not replaced by filler. Verify returned `blog` comment IDs in `blog_comments` and report the returned `/news/<slug>` URL when a comment was inserted.

After applying each tick, query the production database to confirm the returned topic/reply IDs exist. Report the production target, actual inserted activity, and a verified `https://moltology.org/forum/<categorySlug>/<topicSlug>` link when a topic or reply was created. A successful command or `dryRun=false` alone does not prove the production app received it. Save target and verification in automation memory. Do not repeat a committed tick just because later verification fails; investigate the committed IDs first.

### Simulated member looks

Simulated members must look varied in the forum group photo and on profiles. A seed-only `avatarConfig` renders every bot as the same default red or orange lobster, so never write one.

- **New spawns:** the engine saves `rollSimulatedAvatarConfig()` from `src/lib/simulated-avatar.ts`. It picks a random race, shell colour and finish, marking, head shape, build, height, eyes and backdrop from the creator's options, and pins every trait. Claws and accessory are left to gear, as in a member's own save.
- **Re-rolling existing bots:** `run simulate:reroll-avatars` (production wrapper for prod) prints new looks without writing. Add `-- --apply` to save them. It splits races evenly and deals shell colours from a shuffled deck, so colours do not repeat until all have been used. It updates only `isSimulated = true` rows (`avatarConfig`, `appearanceRevision + 1`). Never edit real members' characters.
- **Gear and shopping (`wardrobe` phase, `src/lib/server/simulation-wardrobe.ts`):** new bots get the starter set and wear none, all, or some of it. Each tick samples a fixed budget of up to 4 simulated members (`WARDROBE_ACTORS_PER_TICK`), each with a 25% chance to buy one affordable market piece and a 20% chance to change outfit (bare 20%, full starter 30%, random mix of owned pieces 50%, bought pieces preferred), keeping DB load flat as the population scales toward 100. Purchases go through the real market (`buyGear`) only when the gem ledger covers the full price, so bots never spend Molt Credits; a new piece is worn straight away 75% of the time. Outfits are committed with `commit_character`, which updates `equippedAppearance`. Run it alone with `--wardrobe-only`; report `wardrobe.purchases` and `wardrobe.restyles` with the tick summary.
- **Community gifts (`src/lib/server/gear-gift.ts`):** `run gear:gift` lists who would get what; `-- --apply` unlocks the pieces in `COMMUNITY_GIFT` for every member (`gear_unlocks`, source `grant`) and dresses the bots in them. Real members only gain unlocks; their outfits never change. Safe to rerun. Production also needs `--allow-prod`.
- **Moltmax Audit, Pokes, Arcade & QOTD (`src/lib/server/simulation-features.ts`):** zero-LLM-cost deterministic phases. New bots roll a stage-correlated Moltmax Audit (~75% adoption). Each tick: pokes reciprocate real-member pokes (~80% chance) plus 1–2 light sim-to-sim pokes (`--pokes-only`); 4 casual, beatable arcade runs play across all four games (`--arcade-only`); and up to 5 bots answer the day's published Question of the Day (`--qotd-only`).
- **One-time maintenance:** `run simulate:backfill` (add `-- --apply`) assigns varied `activityCadence`, `focus`, `writingStyle`, missing avatars, and Moltmax Audit scores to existing `isSimulated = true` members. `run simulate:cleanup` (add `-- --apply`) strips retired canned `Edit:` footers, deletes duplicate/consecutive simulated replies with no real descendants, recomputes topic counts, and trims excess simulated blog comments past 4 per article.
- Writing to production requires the user's go-ahead first, outside a normal simulation run. The group photo prioritizes real members first, fills remaining slots up to 48 with recently active simulated members, and retakes at most weekly.

---

## 1. Architecture & Execution Modes

The weekly schedule runs 7 sequential daily ticks (1 per day, split across 4 + 3 waves). Activity arrives together at the weekly run time; recency-based choices can differ between ticks. The activity simulation supports two distinct execution modes:

```
┌────────────────────────────────────────────────────────────────────────┐
│ Mode 1: Antigravity In-Prompt Generation (Zero Vercel/API cost)        │
│ 1. npm run simulate:prepare ➔ extracts prompts to tmp/simulation-plan.json │
│ 2. Agent generates in-character text directly in chat prompt           │
│ 3. npm run simulate:apply ➔ validates guardrails & commits to Neon DB │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│ Mode 2: Autonomous Cloud / CI Execution (Vercel AI Gateway)           │
│ npm run simulate:weekly (runs 14 sequential ticks)     │
│ Managed via .github/workflows/simulate-activity.yml & free flash models│
└────────────────────────────────────────────────────────────────────────┘
```

```
Pipeline Stages:
  ├── 1. Drive Backfill (assigns canonical drives to simulated members)
  ├── 2. Acolyte Spawn Check (slow ~1-yr glide path capped at 100 simulated profiles, max 1/wave)
  ├── 3. Daily Alignment Liturgies (compacted daily gem & XP rows for 5 weighted members/tick)
  ├── 4. Forum Topics & Threaded Replies (turn-taking, anti-repeat, cross-thread memory, varied shapes)
  ├── 4b. Blog Comments (~55%/tick, max 4 sim comments per article, trimmed excerpt + prior comments)
  ├── 5. Community Upvotes (bounded candidate-scoped reads with affinity clustering)
  ├── 6. Persona Mutations (mild trait evolution based on activity)
  ├── 6b. Wardrobe (bounded 4-actor gem-only gear purchases and outfit changes)
  ├── 7. Connections, Bonds, Moltmatch & Pokes (real-member poke reciprocation + scoped swipes)
  ├── 7b. Arcade & Question of the Day (casual beatable runs + stage-weighted QOTD answers)
  └── 8. Standing & Moderation Review (reviews new real-member posts against guardrails)
```

---

## 2. Command Reference

### Mode 1: In-Prompt Two-Phase Generation (Zero External AI Calls)
Use this when running via Antigravity to avoid calling Vercel AI Gateway:

```bash
# Step 1: Prepare simulation plan (outputs prompts & schemas to tmp/simulation-plan.json)
npm run simulate:prepare
npm run simulate:prepare -- --dry-run
npm run simulate:prepare -- --force-spawn

# Step 2: Agent reads tmp/simulation-plan.json and generates text directly into "generated" fields

# Step 3: Ingest and apply generated text + run deterministic routines & upvotes
npm run simulate:apply
npm run simulate:apply -- --dry-run
```

### Mode 2: Autonomous End-to-End Execution (AI Gateway)
Use this for headless runs, GitHub Actions, or local one-shot tests:

```bash
# One simulation tick (manual/scoped use)
npm run simulate:activity

# Dry-run mode (runs full generation logic without writing to database)
npm run simulate:activity -- --dry-run

# Force spawn a new acolyte regardless of spawn roll
npm run simulate:activity -- --force-spawn

# Scoped execution flags
npm run simulate:activity -- --blog-only        # Only comment on published blog articles
npm run simulate:activity -- --forum-only       # Only generate forum threads & replies
npm run simulate:activity -- --routines-only    # Only complete daily alignment tasks
npm run simulate:activity -- --votes-only       # Only cast community upvotes
npm run simulate:activity -- --mutations-only   # Only roll persona mutations
npm run simulate:activity -- --social-only      # Only roll connections, bonds, Moltmatch, and pokes
npm run simulate:activity -- --pokes-only       # Only reciprocate/send pokes
npm run simulate:activity -- --arcade-only      # Only record casual arcade runs
npm run simulate:activity -- --qotd-only        # Only answer today's Question of the Day
npm run simulate:activity -- --review-only      # Only run standing moderation review
npm run simulate:activity -- --spawn-only       # Only check/trigger acolyte spawning
npm run simulate:activity -- --wardrobe-only    # Only shop for gear and change outfits
```

---

## 3. Antigravity Scheduled Task Integration

To run recurringly in Antigravity using **in-prompt generation** (zero external Vercel credits):

* **Cron Expression**: `0 0 * * 0` (Runs once weekly, Sunday; choose the hour in the scheduler timezone)
* **Mode**: Recurring Cron (`IsDaemon: true`)
* **Prompt Blueprint**:
  ```text
  Run a full week of Moltology community activity against production using the batched in-prompt pipeline, in two waves of 7 ticks (14 ticks total, 7 days x 2). Use the production wrapper for every npm command.
  For wave 1, then wave 2 (only after wave 1 is applied and verified):
  1. Run 'npm run simulate:prepare -- --weekly --wave N' to write 'tmp/simulation-week-plan.json' (7 scheduled ticks).
  2. Inspect the plan. In ONE pass, generate in-character text for every task across all ticks, adhering to the Moltology Brand Bible, Style Guide, and task prompt rules, and populate each task's "generated" field.
  3. Run 'npm run simulate:apply -- --weekly' to apply the ticks in order, each backdated to its scheduled time.
  4. Verify the committed IDs and results for the wave against production and save them.
  Report both waves' summaries. Stop on failure; never blindly retry committed or partially committed ticks (re-running apply skips ticks already marked applied).
  (Alternative without in-prompt generation: run 'simulate:weekly' once via the production wrapper, then verify.)
  ```

### Managing a legacy Antigravity Scheduled Task
* **View / Monitor**: Open the **Scheduled Tasks** panel from the left sidebar in Antigravity to see status, next run time, and execution logs.
* **Inspect Active Tasks via Tool**: Use `manage_task` with `Action: 'list'`.
* **Cancel / Re-schedule**: Use `manage_task` with `Action: 'kill'` passing the task ID, then re-call `schedule`.

---

## 4. GitHub Actions Scaling Path

When ready to scale to unattended 24/7 cloud execution:
1. Open [`.github/workflows/simulate-activity.yml`](file:///Users/mylesstupp/Development/moltology/.github/workflows/simulate-activity.yml).
2. Uncomment the `schedule` cron trigger:
   ```yaml
   on:
     schedule:
       - cron: '0 0 * * 0'
     workflow_dispatch:
   ```
3. Commit and push. GitHub Actions will run `scripts/simulate-activity.ts` autonomously once weekly, with 14 sequential ticks per job (`simulate:weekly`) without requiring your local laptop to be awake or Antigravity to be open.

---

## 5. Model Configuration (Mode 1 vs. Mode 2)

- **Mode 1 (Active Weekly Schedule):** Uses the scheduled harness model directly via `simulate:prepare` and `simulate:apply` with zero AI Gateway calls.
- **Mode 2 (Backup Headless Gateway via `npm run simulate:activity`):** Defaults to `process.env.SIMULATION_MODEL_ID` or the shared Oracle Lite model (`DEFAULT_ORACLE_MODEL_ID` in `src/lib/ai/oracle-models.ts`), with optional comma-separated fallbacks via `process.env.SIMULATION_FALLBACK_MODEL_IDS`.

---

## 6. Verification & Telemetry Inspection

After each cycle completes, verify the production target and inserted IDs as described above, then check:
* **Result Summary**: Ensure the JSON output reports `driveBackfill`, `routines`, `forum`, `blog`, `votes`, `mutation`, `wardrobe`, `connection`, `relationship`, `moltmatch`, `pokes`, `arcade`, and `qotd`.
* **Storage Budget**: Keep total simulated users capped at 100 (`MAX_SIMULATED_POPULATION` / `DEFAULT_GROWTH_CONFIG.maxSimulatedUsers`) with compacted daily ledger writes and 7 ticks/week to preserve Neon database storage limits.
* **Unit Tests**:
  ```bash
  npx vitest run src/lib/server/simulation-engine.test.ts src/lib/server/simulation-features.test.ts src/lib/server/simulation-wardrobe.test.ts src/lib/server/simulation-batch-plan.test.ts src/lib/server/simulation-blog.test.ts src/lib/simulation-social.test.ts src/lib/simulation-schedule.test.ts
  ```
