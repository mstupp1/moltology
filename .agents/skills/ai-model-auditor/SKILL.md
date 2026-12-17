---
name: ai-model-auditor
description: >-
  Audit and update Moltology's AI model inventory (docs/ai-models.md) across the app and workflows:
  reconcile the list against the codebase, check live provider catalogs and docs for newer same-family
  versions, apply safe drop-in updates with tests and Logic Atlas sync, open a PR with auto-merge for
  clean drop-ins, and stop for human input when a vendor switch, price increase, privacy change, or
  breaking API change requires a decision. Use on the monthly schedule or whenever asked to audit or
  update AI models.
---

# AI Model Auditor

Keep [`docs/ai-models.md`](../../../docs/ai-models.md) and Moltology's hardcoded AI model identifiers up to date without silently changing vendors, privacy guarantees, or spending tiers.

---

## 1. Starting State & Branch Setup

1. Follow [`docs/content-worktree-hygiene.md`](../../../docs/content-worktree-hygiene.md): inspect `git status --porcelain=v1 --untracked-files=all` first and preserve any unrelated edits.
2. For scheduled runs or clean checkouts, fetch `origin/main` and create a fresh branch off `origin/main` (for example `chore/ai-model-audit-YYYY-MM`). Never commit directly to `main`.
3. If the starting checkout already has unrelated uncommitted edits, do not mix or discard them — create an isolated worktree from `origin/main` or report the blocker.

---

## 2. Step 1 — Reconcile `docs/ai-models.md` Against the Codebase

Read [`docs/ai-models.md`](../../../docs/ai-models.md), [`content/README.md`](../../../content/README.md), [`docs/assets-and-media.md`](../../../docs/assets-and-media.md), [`AGENTS.md`](../../../AGENTS.md), and [`.env.example`](../../../.env.example).

Search `src/`, `scripts/`, `.github/`, and `.agents/skills/` for model constants and AI API/SDK callers (`generateText`, `streamText`, `experimental_evaluate`, `experimental_decide`, `generativelanguage.googleapis.com`, `api.fish.audio`, `DEFAULT_ORACLE_MODEL_ID`, `PREMIUM_ORACLE_MODEL_ID`, `DEFAULT_DECISION_MODEL_ID`, `DEFAULT_FISH_TTS_MODEL`, `DEFAULT_VIDEO_MODEL`, `DEFAULT_IMAGE_MODEL`, `DIRECTOR_MODELS`, `lyria-`).

Verify whether any model was added, removed, switched between **Active in Code**, **Harness-Managed**, and **Legacy / Paused / Backup-Only**, or had its callers change since `Last audited`.

---

## 3. Step 2 — Check Live Catalogs & Provider Docs

1. **Vercel AI Gateway models** (`Oracle Lite`, `Oracle MAX`, `Gemini Decision 2`):
   - Query live metadata:
     ```bash
     curl -sS https://ai-gateway.vercel.sh/v1/models
     curl -sS https://ai-gateway.vercel.sh/v1/models/<provider>/<model>/endpoints
     ```
   - Check release dates, active endpoints (`status: 0`), pinned provider availability (`deepinfra` for Oracle Lite, `anthropic` for Oracle MAX), `has_no_training` / `has_zdr`, token pricing, and supported parameters (`reasoning: 'none'`, tool use, caching).
2. **Fish Audio TTS (`s3-pro`):**
   - Check official `fish.audio` / `docs.fish.audio` docs for newer production TTS releases, deprecations, `/v1/tts/stream/with-timestamp` + `reference_id` compatibility, and pricing parity (`$15.00/M` UTF-8 bytes).
3. **Google Gemini Media & Text (`lyria-4`, `gemini-omni-1.2-flash`, legacy `gemini-nano-banana-3` and `DIRECTOR_MODELS`):**
   - Check `ai.google.dev` / `google.dev` / `blog.google` for newer Lyria, Gemini Omni video, Nano Banana image, and Gemini Flash text versions, deprecations, and API parameter changes (`Api-Revision`, `responseModalities`, `temperature` support).
4. **Harness / Codex Delegation (`AGENTS.md`, skills):**
   - Check whether Codex CLI's default Sol model (`gpt-6.2-sol`) or lightweight imagegen model (`gpt-6-luna`) changed.

---

## 4. Step 3 — Classify Safe Drop-In Updates vs. Needs Decision

### Safe Drop-In (Apply & Auto-Merge)
An update is a safe drop-in only when **all** of these hold:
- Same vendor and same model tier/family (e.g., newer DeepSeek V4.1 Flash checkpoint, newer Claude Haiku, newer Google Gemini Decision version, newer Fish S-Pro, newer Lyria, newer Gemini Omni Flash, newer Nano Banana, newer Gemini Flash fallback).
- Verified live endpoint and compatible request/response schema (including required headers/parameters).
- Preserved privacy guarantees (`has_no_training: true` on any route using `disallowPromptTraining: true`).
- Same or lower cost (no meaningful price increase).
- Inventory-only corrections in `docs/ai-models.md` when code or workflow cadence genuinely drifted.

### Needs Human Decision (Do NOT Auto-Merge)
Stop and hold for Myles's decision if any of these apply:
- Switching vendors or model tiers (e.g., swapping Google Gemini Decision to another vendor, switching Oracle MAX off Haiku, switching Fish `s3-pro` to `drama-3` or `s3-pro-free`).
- Meaningful price increase or billing-model change.
- Privacy/training regression (`has_no_training: false` on a `disallowPromptTraining: true` route).
- Breaking API, schema, or parameter change (endpoint migration, dropped `temperature`, changed response shape, or voice ID incompatibility).
- Deprecation/shutdown without a drop-in same-family successor.
- Changing harness-managed provider priority (`docs/assets-and-media.md`).

---

## 5. Step 4 — Apply, Sync Logic Atlas, and Verify

- **If nothing changed** (inventory is accurate, all models are current, and there are no decision items): do **not** open a no-op PR just to bump `Last audited`. Report the clean audit and stop.
- **If safe drop-in updates or real inventory fixes exist:**
  1. Update the affected model constants, comments, `.env.example` (when a default changes), unit tests, and [`docs/ai-models.md`](../../../docs/ai-models.md) (updating `Last audited: YYYY-MM-DD`).
  2. Whenever Oracle or moderation models change (`src/lib/ai/oracle-models.ts`, `src/lib/quality/decision.ts`), update [`docs/logic/domains/oracle.md`](../../../docs/logic/domains/oracle.md), [`docs/logic/domains/forum.md`](../../../docs/logic/domains/forum.md), or [`docs/logic/domains/signup.md`](../../../docs/logic/domains/signup.md) and run:
     ```bash
     npm run logic:sync -- --accept <touched-rule-ids>
     ```
     Never blindly `--accept` unrelated pre-existing drifted anchors.
  3. Run verification:
     ```bash
     npm run typecheck
     npm run test:file -- \
       src/lib/ai/ src/lib/quality/ \
       src/lib/server/oracle-chat-settings.test.ts \
       src/lib/server/simulation-engine.test.ts \
       src/components/ai/AIChatPanel.test.tsx \
       src/components/ai-elements/prompt-input.test.tsx \
       scripts/generate-image.test.ts \
       scripts/generate-video.test.ts \
       scripts/create-reel.test.ts \
       scripts/lib/reel-director.test.ts \
       scripts/lib/tts-engine.test.ts
     npm run test:scripts
     npm run logic:check
     ```
     Confirm zero typecheck errors, zero test failures, zero Logic Atlas validation errors, an up-to-date generated atlas, and zero drift on any touched rule.

---

## 6. Step 5 — Open PR & Auto-Merge (or Hold for Decisions)

- **Only safe drop-in updates / inventory fixes (all checks pass):**
  1. Stage explicit run-owned paths (never blanket `git add -A`) and commit:
     ```bash
     git add -- <explicit-paths>
     git commit -m "chore(ai): monthly AI model audit (YYYY-MM)"
     ```
  2. Push the branch, open a PR into `main` with a before/after summary (pricing, privacy, verification), and enable auto-merge so `main`'s required `Asset Budget Guard + Typecheck` check gates the merge cleanly:
     ```bash
     git push -u origin HEAD
     gh pr create --base main --title "chore(ai): monthly AI model audit (YYYY-MM)" --body "<summary>"
     gh pr merge --auto --squash --delete-branch
     ```
     If `link_pull_request` is available, link the PR URL.
- **Mixed (both safe drop-ins AND decision items):**
  - Apply, verify, PR, and auto-merge **only** the safe drop-in updates, and report the remaining decision items clearly in the thread with options, pricing, and privacy tradeoffs.
- **Decision-only findings:**
  - Do not open an auto-merged PR; report the findings and concrete options directly in the thread.

Whenever a default model changes, remind Myles to check local `.env`, Vercel environment variables, and GitHub Actions variables/secrets (`FISH_TTS_MODEL`, `MODERATION_MODEL_ID`, `SIMULATION_MODEL_ID`, `SIMULATION_FALLBACK_MODEL_IDS`, `REEL_DIRECTOR_MODEL`) so pinned overrides do not mask the updated default.
