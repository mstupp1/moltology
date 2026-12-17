---
name: social-media-manager
description: >-
  Own Moltology's bi-weekly social media performance review and optimization loop across
  Instagram Reels, YouTube Shorts, and TikTok: audit live Zernio + YouTube Data API v3
  telemetry joined with continuity ledgers, strip self-authored firstComments, render an
  inline html_preview -> html_render scorecard, present a scannable brief with 3-5 critical
  decisions for Myles, run 28-day seasonal/gear continuity checks, and apply approved schedule,
  writing, pacing, cast, and skill updates.
---

# Social Media Manager (Bi-Weekly Optimization Loop)

Myles is Creative Director / Idea Guy: he invents new series, validates mechanics, and approves major schedule or creative calls. This skill owns the two-week optimization loop: telemetry auditing, schedule hygiene, writing/pacing polish, cross-platform velocity, and seasonal/asset readiness.

Before modifying any files, read [content prerequisites](../../../content/README.md) and [content worktree hygiene](../../../docs/content-worktree-hygiene.md). Never rewrite historical published entries in `content/social/instagram-reel-history.json` or `content/social/instagram-post-history.json`.

---

## Phase 1 — Read-Only Bi-Weekly Audit

During an automated scheduled review run, **do NOT mutate T3 scheduled tasks, Zernio queues, or repo files** until Myles approves changes.

### 1. Gather Live Telemetry & Join With Ledgers

Resolve `ZERNIO_API_KEY` and `YOUTUBE_API_KEY` from `.env` (if running inside a worktree without `.env`, read `/Users/mylesstupp/Development/moltology/.env`):

1. **Zernio REST v1/v2 (profile `6a7f74b1839bf39ff3b6aaaa`):**
   - `GET https://zernio.com/api/v1/analytics?profileId=6a7f74b1839bf39ff3b6aaaa&fromDate=<90d>&toDate=<today>&limit=40&page=<n>&view=full` (paginate all pages).
   - `GET https://zernio.com/api/v1/analytics/dashboard?profileId=6a7f74b1839bf39ff3b6aaaa&fromDate=<L14>&toDate=<today>` and again for `<P14>` (prior 14 days).
   - `GET https://zernio.com/api/v1/queue/slots?profileId=6a7f74b1839bf39ff3b6aaaa&all=true` (and `GET https://zernio.com/api/v1/posts?profileId=...&status=scheduled&limit=50`).
   - `GET https://zernio.com/api/v1/inbox/comments?profileId=6a7f74b1839bf39ff3b6aaaa&limit=50&view=full` (follow cursor) + `GET /v1/inbox/comments/<postId>?accountId=<accountId>&limit=100&view=full` for every non-YouTube post with `commentCount > 0`.
   - `GET https://zernio.com/api/v1/accounts/follower-stats?profileId=6a7f74b1839bf39ff3b6aaaa&fromDate=<60d>&toDate=<today>&granularity=daily`.
2. **YouTube Data API v3 (`UCm98V7u71vrMA3rX8-Dsg9A`):**
   - `channels?part=snippet,statistics,contentDetails&id=UCm98V7u71vrMA3rX8-Dsg9A`
   - `playlistItems?part=snippet,contentDetails&playlistId=<uploadsPlaylistId>&maxResults=50`
   - `videos?part=snippet,statistics,contentDetails,status&id=<commaIds>` (batches of 50; live YouTube stats take precedence over cached Zernio YT stats).
   - `commentThreads?part=snippet,replies&videoId=<id>&maxResults=100` for every video with `commentCount > 0`.
3. **TikTok (`@moltologyhq`, account `6b232c1ab97f958b8a302def`):** Include TikTok views, watch metrics, shares, saves, likes, follower delta, and stripped viewer comments whenever published TikTok posts exist in Zernio analytics.
4. **Continuity Join:** Join all posts by Zernio post IDs (`zernioPostId`, `zernioInstagramPostId`, `zernioYouTubePostId`, `zernioTikTokPostId`) and `youtubeVideoId` against `content/social/instagram-reel-history.json` and `content/social/instagram-post-history.json`.

### 2. Data Hygiene Rules (Mandatory)

- **Strip self-authored comments:** Exclude every comment/reply authored by `@moltology_org` / `@silas.trench` (IG), channel `UCm98V7u71vrMA3rX8-Dsg9A` (YT), or `@moltologyhq` (TikTok) before reporting viewer comments or calculating true engagement rate.
- **Watch % unit conversion:** Zernio `igReelsAvgWatchTime` is in **milliseconds**. Compute avg watch % as `(igReelsAvgWatchTime / 1000) / durationSeconds * 100`.
- **Sample floor & maturity:** Filter IG `reelsSkipRate` and avg watch % to posts with **`>= 10` IG views** (`igViews >= 10`). Flag any post `<24h` old as immature (compute both all-L14 and mature-only totals when relevant).
- **Exact follower deltas:** Read exact endpoint dates from `follower-stats` daily points (`Dec 2 -> Dec 16`, etc.) so mid-window dips don't inflate `gained`.

### 3. Multi-Dimensional Scoring & Guardrails

Score the last 14 days (against prior 14 days and historical baselines) across:
1. **Format** (`animated-sketch`, `molt-pod-reaction`, `animated-lesson`, `oracle-mailbag`, `nature-documentary`, dance/game-show formats).
2. **Series — explicitly breaking out all 4 3D Format Lab series:**
   - `Abyssal Court`, `Shell Check 3D`, `3D Field Notes`, `Costumed Ad Parody` (note `n=0` if untested in the window)
   - Alongside `Crab Logic`, `Molt Pod Reacts`, `Molt Pod / Codex Lessons`, `Ask the Oracle`, `Claw Club`, `MoltMatch`, `Molt Pod Forum`, and any legacy/one-off formats.
   - Check Format Lab graduation/kill rules from [benthic-format-lab](../benthic-format-lab/SKILL.md#4-graduation--kill-rules) once `>=2` episodes have published outside a YT blackout.
3. **Seasonal vs. Evergreen Treatment:** Group by `holidayOrEvent`, `seasonalTreatment`, `setVariant`, and `wardrobe` presence/count; flag ledger metadata gaps (missing or non-enum `seasonalTreatment` values).
4. **Crab Logic Buckets:** Separate `Bucket 1 (Surface Confusion)`, `Bucket 2 (Literal Crab Logic)`, and `Bucket 3 (Reef Breakroom Drama)`.
5. **Cast Pairing, Set/Backdrop Type, Opener Mode, Subtitles & Runtime:** Group by cast pair/size, permanent base vs seasonal `@variant` plate vs custom Path A 9:16 backdrop vs legacy Omni, `hookMode` (`"spoken"` vs `"title-card"` impact on skip rate, thumbnails & watch %), body subtitle placement cleanliness (`y=1420` standard / `y=1060` monitor lanes, `760px` max width), and runtime band (`15–18s`, `19–27.5s`, `28–33s`, `34–36s+`).
6. **YouTube Shorts Shelf & Queue-Collision Check:**
   - Break out YT Shorts views and `>=20v` / `>=100v` shelf hit rates by series (`Crab Logic` vs `Molt Pod Reacts` vs `3D Format Lab` vs `Molt Pod / Codex` vs `Ask the Oracle` vs `Claw Club`).
   - **Hard Guardrail:** Inspect all active Zernio queue slots + T3 scheduled tasks and **flag any calendar day with `>1` scheduled YouTube upload** (after the Nov 28–Dec 8 YT blackout triggered by 4 uploads in 17h). Recommend keeping `<= 1` YT upload/day and at least 1 breather day/week.
7. **28-Day Seasonal & Gear Continuity:** Run `npm run social:continuity -- --lookahead 28` to report active/upcoming windows, hard seasonal cutoffs, missing seasonal set plates, and 3D gear collection or holiday tentpole gaps 3–4 weeks ahead.

### 4. Mandatory Concise Output Format

Keep the reply short, scannable, and decision-first—never dump giant raw tables when the inline chart already displays them:

1. **Inline Visual Scorecard (`html_preview` -> `html_render`):**
   - Follow T3 visual guidelines (use `:root` theme CSS variables, no outer card/body background, `html_preview` at `728px` first to check layout & `contentHeight`, then `html_render`).
   - Include: (a) 4-card KPI strip, (b) dual-axis Platform Velocity + YT Shelf timeline, (c) Series & 4-Format-Lab scorecard table with Keep/Retest/Tweak/Retire pills, and (d) top 2 creative lever splits (e.g., Crab Logic buckets, runtime & set/backdrop).
2. **Short Written Brief (~30–45 lines max):**
   - **Headlines (3–5 bullets):** Biggest wins, bottlenecks (e.g., 0-comment/share ceiling), and YT/TikTok shelf health.
   - **Critical Decisions for Myles (3–5 numbered choices):** Clear **Yes/No** or **A/B (with Recommended)** calls on schedule slots, series graduations/retirements, seasonal `equipment-set-creator` drops / tentpoles, and high-impact tests.
   - **Ready-to-Apply Polish Queue:** Compact bulleted list of copy, pacing, cast-rotation, bucket-weight, and prompt tweaks ready to execute as soon as Myles gives a green light.
   - **28-Day Seasonal & Asset Radar (3–4 bullets):** Active window, next cutoff date, missing set plates, and 3–4 week gear/tentpole gaps.

---

## Phase 2 — Execute Approved Optimizations

Once Myles approves the brief (or picks options on Decisions 1–5):

1. **Apply Creative & Skill Polishing:** Update the relevant skills (`benthic-comedy-shorts`, `molt-pod-reacts`, `animated-lessons`, `benthic-format-lab`, `ask-the-oracle`, `claw-club`, `moltmatch-show`, `molt-pod-forum`), `content/creative-direction.md`, and `content/README.md`.
2. **Sync T3 Scheduled Tasks:** Update task prompts (and schedules only when explicitly approved) via `schedule_task` (`scheduledTaskId` + changed fields), preserving existing TikTok distribution guardrails on every production task.
3. **Sync Approved Zernio Queue Slots:** Update Zernio queue schedules only via repo client / Zernio v2 queue endpoints when explicitly approved by Myles; verify readback (`GET /v2/profiles/<profileId>/queues/<queueId>`).
4. **Handoff New Asset/Gear/Tentpole Work:** If Myles greenlights a new `equipment-set-creator` drop, missing seasonal set plates (`npm run anim:art`), or holiday greeting tentpole, execute or queue the approved follow-up workflow cleanly.
5. **Verify & Open PR:** Run relevant tests (`npm run test:changed` / `npm run test:file -- ...`) + `npm run typecheck`, commit explicitly by file path per [content worktree hygiene](../../../docs/content-worktree-hygiene.md), push, and open a review PR into `main` (leave open for review when touching skills/code).
