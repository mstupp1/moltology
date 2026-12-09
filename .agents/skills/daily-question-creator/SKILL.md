---
name: daily-question-creator
description: >-
  Plan, write, validate, ingest, and commit weekly 7-day batches of Moltology Question of the Day
  multiple-choice questions (content/daily-questions/<YYYY-MM-DD>.json) ingested with
  npm run qotd:ingest. Use on the weekly Sunday schedule or whenever the user asks to generate or
  update daily questions.
---

# Daily question creator

Read [content worktree hygiene](../../../docs/content-worktree-hygiene.md),
[BRAND_BIBLE.md](../../../BRAND_BIBLE.md), [STYLE_GUIDE.md](../../../STYLE_GUIDE.md), and
[content/annual-content-calendar.md](../../../content/annual-content-calendar.md) before drafting.
Record starting Git state, preserve unrelated work, and commit every intentional change made by
the run.

Format reference: [content/daily-questions/README.md](../../../content/daily-questions/README.md).
Ingest CLI: `npm run qotd:ingest`.

## 1. Determine the target week and avoid repeats

1. List existing batch files in `content/daily-questions/` (excluding `README.md` and files starting
   with `_` or `.`).
2. Read the most recent batch file(s) so no question prompt, slug, or central angle repeats within
   recent weeks.
3. Choose the next unscheduled Monday–Sunday 7-day window (`weekOf: YYYY-MM-DD` on Monday) unless
   the user named a specific week or date.

## 2. Scout fresh material across the 6 buckets

Aim for a balanced 7-day mix across the week — never seven identical trivia questions in a row:

1. **Recent blog dispatches (`blog`)**: Read the latest files in `content/news/*.md` (check
   `publishedAt`) and craft 1–2 questions from real technical findings, tradeoffs, or stories,
   linking `source` to `/news/<slug>`.
2. **Real-world news (`news`)**: Search recent AI, robotics, cognitive focus, or marine biology
   news from the past 7–14 days (`search_web` if available). Only state facts backed by a real
   source and set `source.href` to the verified `https://...` URL.
3. **Recent Moltology changes (`platform`)**: Read the latest `content/changelogs/*.md` files
   and shipped features so members learn real capabilities (Practice Days, Arcade, Academy, Gear),
   linking to `/changelog` or the feature route.
4. **General Moltology doctrine (`moltology`)**: Draw from `codex/**/*.md`, stages, liturgies,
   and `BRAND_BIBLE.md` — always pairing lore with its practical human habit (`STYLE_GUIDE §1.1`).
5. **Crab & lobster biology humor (`humor`)**: Real crustacean biology, carcinization, molting,
   depth pressure, or dry deadpan observations played completely straight in-world.
6. **Mixtures (`mix`)**: Blend a real-world dispatch or scientific fact with a Moltology lens
   (for example, connecting embodied recovery errors to Pincer Torque).

## 3. Writing standards

- **Voice:** Warm, deadpan, sincere inside the ocean cosmology (`STYLE_GUIDE §1`). Never break the
  bit (`BAN 6`) and never punch down at the member.
- **Length & clarity:**
  - `prompt`: 1–2 crisp sentences, max 280 characters.
  - `choices`: 4 distinct, plausible options (3 minimum), max 140 characters each. Wrong options
    should sound believable, never silly filler. Vary `correctIndex` across the week (`0`–`3`).
  - `explanation`: 1–2 sharp sentences, max 420 characters, teaching *why* the answer works.
- **Strict bans:** Zero emoji (`BAN 3`), zero diamond glyphs or double-slash title separators
  (`BAN 1`, `BAN 8`), zero invented statistics or unverified quotes (`BAN 7`), and zero leaked
  internal tech stack names (`BAN 5`).
- **Source link (required for referenced material):** Whenever a question references a blog
  dispatch, web article, Codex scripture, Academy lesson, or changelog (`blog`, `news`, `moltology`,
  `platform`, or `mix` with a reference), attach an exact deep `source: { label, href }` (such as
  `/news/<slug>`, `https://...`, `/codex/<id>`, `/academy/courses/<slug>`, or `/changelog/<slug>`).
  The quiz UI renders this link directly under the question prompt so members can look up the
  source before or after answering.

## 4. Validate, ingest, and commit

1. Write `content/daily-questions/<YYYY-MM-DD>.json` keyed by Monday's date.
2. Validate without touching any database:
   ```bash
   npm run qotd:ingest -- --dry-run --dev <YYYY-MM-DD>
   ```
   Fix every `✗` issue until validation passes cleanly.
3. Ingest:
   - For local/feature testing: `npm run qotd:ingest -- --dev <YYYY-MM-DD>`
   - For scheduled production runs (or when explicitly asked to publish to prod):
     `npm run qotd:ingest -- <YYYY-MM-DD>` (and `--dev` too if keeping dev fresh).
4. Run `npm run test:file -- src/lib/ingest/daily-questions-sync.test.ts src/lib/copy-slash-pair.test.ts`
   if desired, check `git status`, commit only run-owned files under `content/daily-questions/`,
   and follow [content worktree hygiene](../../../docs/content-worktree-hygiene.md) to push/open PR
   when running in an isolated scheduled worktree.
