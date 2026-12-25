---
name: moltmatch-show
description: >-
  Write and produce 22-to-34-second 3D dating game-show shorts (MoltMatch) starring a cast
  contestant on the velvet stool behind an art-deco divider wall questioning three podium
  bachelors with a quick host quip and timed studio SFX (applause, dings, buzzers, audience
  ooh/laugh, match chime): render via npm run anim:create on the moltmatch-stage set and
  queue with --cta-goal moltmatch for the Wednesday 18:30 EST slot. Use for any MoltMatch
  episode or dating-show comedy clip.
---

# MoltMatch (3D Dating Game Show)

Before starting, read and follow [content worktree hygiene](../../../docs/content-worktree-hygiene.md). Commit all intentional run-owned changes (skills, docs, examples, ledgers) and sync back to `main` per hygiene rules. Never commit raw or rendered `tmp/` media files.

**MoltMatch** is a retro-luxe underwater TV dating game-show parody tied directly to the live `/moltmatch` member discovery deck. One contestant sits elevated on a velvet cocktail `stool` separated by a frosted-glass divider wall from three bachelors behind numbered buzzer podiums (`podium-1`, `podium-2`, `podium-3`), plus an optional `host` on stage for fast quips and verdicts.

Read before writing:

- `STYLE_GUIDE.md` (Rule 6: roast habits/bad takes, never people; BAN 6: deadpan sincere, never wink).
- `BRAND_BIBLE.md` (cast voices, ≤ 2 Moltology terms per short).
- The [writing playbook](../../../content/writing-playbook.md): loudness 4, concrete hooks, boredom check.
- **Required [opening title](../animated-lessons/references/lesson-format.md#opening-sticker).** Default to deterministic `hookTitle` (`poster` with `crimson`/`gold` accent and `behindCast: true`, or `highlight-bars`), opening on a tight `hero-low` or `angle-left` on the contestant before cutting to `podium-1..3`. Inspect all `checks/hook-120x*.png` crops at actual size before queueing.
- The [creative direction](../../../content/creative-direction.md) playbook: MoltMatch series row and phone readability.
- [Lesson format](../../animated-lessons/references/lesson-format.md): `moltmatch-stage`, marks (`stool`, `podium-1..3`, `host`), `focus: "bachelors"`, and `scene.sfx`.
- [Annual content calendar](../../../content/annual-content-calendar.md#3d-character-video-adaptations-3-dial-system) + `npm run social:continuity`: check recent casts, hooks, and active seasonal wardrobe.

---

## 1. Cast Lineup & Rotating Formats

- **Default lineup:** `juno` (`at: "host"`), rotating questioner (`vera`, `cora`, `kit`, `nell`, or `maris` at `"stool"`), and 3 podium answers (`otto` at `"podium-1"` stoic baseline, `sol` at `"podium-2"` try-hard striver, `bo` at `"podium-3"` unhinged wildcard).
- **Keep it fresh across weeks:**
  - **Rule of Three (Default):** Sensible #1 → over-engineered #2 → chaotic/spicy #3 → divider-wall reveal & pick.
  - **Early Buzzer:** Questioner hits `buzzer` mid-answer on Bachelor #2.
  - **Wall Peek:** Bachelor #3 tries a sideways `walk` (`style: "sideways"`) past the divider wall until the host shuts it down.
  - **Role Flip:** Put `otto` or `bo` on `stool` questioning three bachelorettes (`vera`, `cora`, `nell`) behind `podium-1..3`.
  - **Comment-Bait Split:** End on `"Who gets the shell—1, 2, or 3?"` so viewers vote in comments.

---

Full voiced renders automatically score `series: "MoltMatch"` with Lyria. Give the verdict scene `musicRest: true` for a clean pause. Keep `bgVolume: 0` for a dry fallback. Preserve the generated draft’s YouTube music disclosure.

## 2. Script Shape & Studio SFX (`scene.sfx`)

Target **22–34 seconds** (**55–85 words** across **6–9 scenes**) with `"format": "short"`, `"set": "moltmatch-stage"`, `"outro": "none"`, `"turnGap": 0.16`, `"tail": 0.45`, `"bgVolume": 0`, `"loudness": 4`, and `"ctaGoal": "moltmatch"`.

1. **Cold open (Scene 1 & Seconds 0–4 Stranger Test):** Open straight on the `stool` contestant asking a familiar dating question (`line === hookHeadline`, 3–6 words, or use `"hookMode": "title-card"` with a crisp setup sentence). No "Welcome back to MoltMatch" preamble—drop `applause-short` under Scene 1 so it feels clipped straight from live TV.
   **Zero cast names in viewer-facing copy:** Refer to cast as `"Bachelor one/two/three"` and `"the host"` in spoken lines, captions, and YouTube titles/descriptions (never `"Vera puts Otto, Sol, and Bo..."`).
2. **Podium 1 (`medium`, `move: "cut"`):** Baseline sensible answer + `ding` at end.
3. **Podium 2 (`medium`, `move: "cut"`):** Try-hard Moltology/routine overkill + `audience-laugh` or `buzzer` at end.
4. **Podium 3 (`shot: "two"`, `focus: "bachelors"`, `move: "cut"`):** Keeps all 3 podiums in frame so #1 and #2 react (`doubletake` / `recoil` / `jawdrop`) as #3 drops the spiciest answer + `audience-ooh` (or `record-scratch`) on the twist word.
5. **Verdict (`close` on `stool`):** Questioner reacts and picks (`match-chime` or `buzzer`).
6. **Wide Reveal (`shot: "wide"`, `focus: "all"`):** Pulls back to show the divider wall, `MOLTMATCH` marquee, stool, and all 3 podiums while `applause-short` lands.
7. **Host Sign-Off (`close` on `host`, `move: "cut"`):** Quick quip + `"Find your match at moltology.org/moltmatch."`, followed by a hard cut (`outro: "none"`).

Available built-in cues for `scene.sfx`: `game-show-sting`, `applause-short`, `audience-ooh`, `audience-laugh`, `buzzer`, `ding`, `match-chime`, `record-scratch`, `drumroll-short`. Optional `{ at?: "start" | "end", word?: number, delay?: number, volume?: number }`.

---

## 3. Set Art, Render, Inspect & Queue (Wednesday 18:30 EST)

1. **First-time set art setup (if `moltmatch-stage` is missing from `content/animation/sets/manifest.json`):**
   ```bash
   npm run anim:art -- prompts --set moltmatch-stage
   # Generate plate.png & floor.png via Codex Luna, then:
   npm run anim:art -- import --set moltmatch-stage
   npm run anim:art -- upload --set moltmatch-stage
   ```
   Commit `content/animation/sets/manifest.json` once approved.
2. **Rehearse & silent visual check:**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/lesson.json --silent --check
   npm run anim:create -- --lesson tmp/anim-next/lesson.json --silent --scale 0.5
   ```
   Inspect `checks/scene-*.jpg` to verify the divider wall separates `stool` from `podium-1..3`, podium numerals `1/2/3` and `MOLTMATCH` marquee read cleanly, cast start in frame on their marks with intentional eye direction (`"camera"`, `"other"`, or `<cast id>`—never looking off into empty space), and no claws clip through podiums.
3. **Full voiced render + queue to the Wednesday 18:30 EST slot:**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/lesson.json
   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal moltmatch \
     --scheduled-for <NEXT_WEDNESDAY_18:30_EST_ISO> --dry-run
   ```
   `reel:create` queues Instagram Reels, YouTube Shorts, and TikTok (`@moltologyhq`) together by default. Follow the [TikTok queueing procedure](../../../docs/social-publishing-storage.md#queue-a-short-video-to-tiktok) for caption and schedule checks.
   Once a dedicated `MoltMatch` Zernio queue is configured, pass `--queue-id <moltmatchQueueId>` instead of `--scheduled-for`. Confirm `firstComment` links directly to `https://moltology.org/moltmatch` and verify platform schedule plus `isAiGenerated: false` (Instagram) and the draft’s YouTube `containsSyntheticMedia` value (true with generated music) via `GET /posts/<postId>?include=platformOptions`.
