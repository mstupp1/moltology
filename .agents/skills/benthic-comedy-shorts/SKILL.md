---
name: benthic-comedy-shorts
description: >-
  Write and produce weekly 12-to-18-second 3D animated crab and lobster micro-comedy shorts
  (Crab Logic) for Instagram Reels, YouTube Shorts, and TikTok: pitch funny or weird character banter
  played completely deadpan inside Moltology's ocean cosmology with zero productivity advice and
  a hard cut on the punchline, generate custom 9:16 backdrops or new 3D sets when the joke
  calls for them, voice each character with Fish Audio, render with Three.js and Rhubarb lip
  sync via npm run anim:create, and archive/queue to the dedicated Moltology Comedy Shorts
  Zernio queue. Use whenever running benthic comedy shorts or making a Crab Logic episode.
---

# Benthic comedy shorts (Crab Logic)

Before starting, read and follow [content worktree hygiene](../../../docs/content-worktree-hygiene.md). Commit all intentional run-owned changes and sync content/ledger updates back to `main` (auto-merge PR when touching only `content/**`, normal PR for review when adding code, skills, or reusable sets in `src/`). Preserve and report unrelated work.

Crab Logic exists for one job: **make people laugh, replay, and send a weird crustacean clip to a friend.** These shorts star the site's 3D cast (`src/lib/avatar3d/`) voiced with their own Fish Audio voices and cartoon lip sync (`npm run anim:create -- --lesson ...`). No paid video model is used, so episodes cost pennies in Fish TTS and ship fast.

Read before writing:

- `STYLE_GUIDE.md` (voice and bans, especially BAN 6: commit to the bit, never wink) and `BRAND_BIBLE.md` (world rules and cast).
- The [writing playbook](../../../content/writing-playbook.md): loudness 4–5, concrete hooks, boredom check, cut list.
- **Required [opening title](../animated-lessons/references/lesson-format.md#opening-sticker).** Default to deterministic `hookTitle` — rotate **`poster` (`behindCast: true`, `upper`)** and **`highlight-bars` (`lower` or `top`)** for Crab Logic! Keep custom sculpted `hookSticker` lettering optional (~1 in 4, never rounded-rect bumper stickers with tiny corner icons). Inspect all `checks/hook-120x*.png` crops at actual size before queueing.
- The [creative direction](../../../content/creative-direction.md) playbook: Crab Logic series, cast jobs, phone readability.
- [Lesson format](../../animated-lessons/references/lesson-format.md): exact JSON fields, shots, moves, poses, reactions, acting, and clipping checks.
- [Reels production reference](../../reels-and-shorts-creator/references/production.md) for caption/disclosure/archive/queue guardrails.
- [Annual content calendar](../../../content/annual-content-calendar.md#3d-character-video-adaptations-3-dial-system): seasonal 3-dial matrix (wardrobe, backdrop/setVariant, writing) and cast wardrobe personalities.
- `npm run social:continuity`: check recent cast usage, episode numbers, hooks, AND the live **Seasonal & 3D Wardrobe Brief** (active window, unlocked seasonal gear keys, cached vs. missing seasonal plates, and recent seasonal share).

## 1. The Anti-Ad Rules (Non-Negotiable)

Why other social posts fail: they smell like a product announcement wearing a lobster costume. Crab Logic fixes that by stripping every commercial tell out of the video itself:

1. **Zero productivity tips or homework turns.** Never pivot a joke into "and that's why you should rename your files" or "put your phone in a drawer." Stay pure comedy or weird crustacean logic from frame 1 to the cut.
2. **Zero commercial CTA in the video.** Never say "Try the audit," "Visit moltology.org," or "Read the Codex" in the script. Never append the 2.5s waving promo outro.
3. **Hard cut dead on the punchline.** Use `"format": "sketch"`, `"outro": "none"`, `"turnGap": 0.14`, `"tail": 0.3`, and `"bgVolume": 0`. Dry deadpan timing + an immediate hard cut drives replays and comment quotes.
4. **Stay 100% in the world.** Deadpan earnest (STYLE_GUIDE BAN 6). Crabs and lobsters treat surface-human habits like baffling wildlife mysteries or treat literal crustacean biology as obvious common sense.
5. **Subtle branding only.** The existing corner emblem watermark in the compositor + a funny, short caption + an understated link in `firstComment` (`More crustacean logic: https://moltology.org`) are the entire funnel.

## 2. Rotating Comedy Buckets, Core Theme Gravity & Cast

Weight episodes across **~50–60% core-pillar comedy** (modern brain-melt, focus, work/meetings, AI/tech, bad self-improvement) and **~40–50% weird literal crab / everyday absurdism**, while keeping the 3 bucket shapes varied (**50% Bucket 2 Literal Crab Logic / 25% Bucket 3 Reef Breakroom Drama / 25% Bucket 1 Surface Confusion**). Don't drift into generic unrelated holiday jokes (casserole, stockings, Elf on the Shelf) that disconnect the account from what Moltology actually is.

| Bucket | Premise | Example |
| --- | --- | --- |
| **2. Literal Crab Logic** *(50% target)* | Applying real crustacean instincts, anatomy, or ocean rules deadpan to focus, tech, or ordinary life | Bragging about throwing away your whole skeleton when life gets awkward; faking a molt to skip a meeting; hiding under a rock as a valid calendar status |
| **3. Reef Breakroom Drama** *(25% target)* | Pure character clash inside the 3D cast with zero surface humans mentioned | Rating work excuses with one word; over-optimizing a pointless app setup while another crab watches; misunderstanding what "deep work" means |
| **1. Surface Confusion** *(25% target)* | Crustaceans analyzing weird everyday human habits — **open on a bizarre first-person reaction or confession** and make the real-world object clear right away | `"I stayed awake watching their cold box twice."`; `"Wait—they bought an AI pin to record dinner?"` |

### Cast jobs (`content/characters/cast.json`)

**Cast names are internal casting IDs only.** Default to **zero cast names** in spoken lines, hooks, captions, and YouTube titles (no `"Sol, you're wearing..."`, no `"Otto took notes"` in captions — address each other directly or use visual descriptions like `"the crab in the elf suit"`). `lessonProblems` rejects cast names on finished shorts unless `allowCastNames: true` is justified.

Prefer **2 characters** unless a 3rd speaker structurally earns its lines — 3 speakers inside 30–40 words leaves almost no room for setup + escalation. Never repeat the same lead two episodes in a row (check `npm run social:continuity`). Actively rotate **`sol`**, **`otto`**, **`cora`**, and **`maris`** in comedy sketches, and keep **`vera` and `juno` out of Crab Logic** whenever `social:continuity` flags them as overused:

- `bo` (`crab_bo_pebble`): Cheerful beanie crab; asks the naive question or tries the human habit earnestly.
- `nell` (`lobster_nell_quill`): Deadpan headset researcher; explains absurd human behavior with dry clinical certainty.
- `vera` (`lobster_vera_drift`): Sharp, unimpressed crimson lobster; punctures nonsense in one sentence.
- `otto` (`crab_otto_basalt`): Huge obsidian armored crab; delivers 1–3 word verdicts (`"Weak."`, `"Respect."`, `"No."`).
- `sol` (`lobster_sol_ember`): Striving tangerine lobster; commits way too hard to a terrible idea first.
- `moss` (`crab_moss_tern`): Halo elder crab; drops weirdly profound, oddly practical crustacean wisdom.
- `kit` (`lobster_kit_shallows`): Shy lagoon lobster; wide-eyed witness who breaks under questioning.
- `juno` (`crab_juno_marsh`): Coral host crab; best played as the overly cheerful straight-man while everyone else spirals.

Keep eye direction intentional on every scene so nobody stares off into empty space: use `"camera"`, `"other"`, or explicit `<cast id>` targets (e.g., `"look": "sol"`, `"look": "otto"`) rather than `"wander"`. Remember `"left"` and `"right"` are viewer-relative (`"left"` looks toward the viewer's left), and when placing **3 characters** on stage (`left`, `center`, `right`), specify explicit `"look"` targets (`<cast id>` or `"camera"`) on every scene so listeners and speakers look at the intended character instead of defaulting ambiguously.

## 3. Custom Sets, Backdrops & Visual Gags (Seasonal Permanent Plates & Path A)

During active seasonal windows, **prefer a cached permanent seasonal 3D set** (`reef-breakroom@<variant>`, `surface-window@<variant>`, `abyssal-court@<variant>`) as the fast, high-retention default, and use **episode-specific 9:16 painted backdrops (Path A via the [native image provider order](../../../docs/assets-and-media.md#native-image-provider))** when a specific visual gag (like a 2 a.m. glowing refrigerator or midnight window) truly requires a custom scene. Reserve plain `open-water` or `reef-office` only when an unadorned stage serves the bit.

Three supported visual layers (all composable with the 3D cast):

### Path A: Episode-specific 9:16 painted backdrop + scene cutaways (default, zero code edits)

1. Match the art style and plate spec in `content/animation/sets/art.json` (`Stylized, soft painterly look of a modern 3D animated feature film...`).
2. **Perspective & floor horizon contract:** Paint a **wide, open room with a flat back wall parallel to the camera** (mild telephoto lens, slight depth-of-field blur) and place the horizontal wall-meets-floor baseboard around **55–60% from the top** so the **bottom 40–45%** is an open, empty receding floor where the 3D cast stands and casts shadows. **Never** generate narrow converging 1-point hallways/corridors, foreground clutter, or tiny baseboard props (baskets, stools, floor vents) that break character scale. **No characters, no creatures, no people, no text, no logos.**
3. Save the 1080×1920 PNG under your working directory (or alongside an example sketch) and set `"backdrop": "./custom-plate.png"` on the lesson JSON. You can also set `"backdrop"` on individual scenes (`scene.backdrop`) for mid-joke 3D plate cutaways—`anim:create` swaps the 3D back plate cleanly across scenes.
4. Keep `"set": "open-water"` (or `"reef-office"` / `"codex-study"` / `"reef-breakroom"` / `"surface-window"` / `"abyssal-court"`). When `lesson.backdrop` is set without `lesson.floor`, `anim:create` automatically omits the permanent set's floor disc and uses a transparent shadow-catcher floor (so shadows land directly on your painted floor with zero mismatched disc smear) and samples ambient/bounce lighting from your backdrop. If an experimental custom backdrop has an awkward perspective or narrow corridor, frame with `medium`/`close` shots instead of full-body `two`/`wide`.

### Path A-Overlay: Painted gag props & reaction stamps (`scene.overlay`)

When a punchline hits harder with a painted prop card, fake receipt, scorecard, or deadpan verdict stamp (`"WEAK."`, `"RESPECT."`), generate a transparent 1080×1920 PNG (or chroma-key via [chroma-key-studio](../../chroma-key-studio/SKILL.md)) and wire `"overlay": "./prop-overlay.png"` on that scene. Keep artwork inside the upper half (`y < 920`) or side margins so it never covers character faces or body subtitles (`y=1420` standard / `y=1060` monitor scenes, `760px` max width).

### Path A+: A costume backdrop

Now and then (at most one episode in five) the joke is the cast stuck inside an ad: a retreat lobby, an energy drink commercial, a game lobby, a fashion shoot. Paint the plate as in Path A using the costume's art direction line from [costumes](../../../content/costumes.md) instead of the ocean style, still with no text and no logos, and play it completely deadpan. The anti-ad rules above still hold: the costume is the setting, never a pitch, and there is no reveal or promo. Record `costume` in the draft.

### Path B: New reusable permanent 3D set (when a comedy venue should recur)

1. Add the set's `plate` (1080×1920) and seamless `floor` (1024×1024) prompts to `content/animation/sets/art.json`.
2. Register the set name, floor tint, and optional warm point light in `src/lib/avatar3d/sets.ts`.
3. Generate or save raw PNGs into `tmp/anim-art/<set>/raw/{plate,floor}.png`, then run:
   ```bash
   npm run anim:art -- import --set <set>
   # Inspect tmp/anim-art/<set>/sheet.jpg, then test with --max-seconds 3 --frames-only
   npm run anim:art -- upload --set <set>
   ```
4. Commit `content/animation/sets/art.json`, `content/animation/sets/manifest.json`, and `src/lib/avatar3d/sets.ts` on a reviewable PR (runs touching `src/` open a normal PR instead of auto-merging).

## 4. Pitch Three, Write Tight

1. Run `npm run social:continuity`. Avoid the last three topics, hooks, and overused leads. Check the **Seasonal & 3D Wardrobe Brief** for your scheduled publication date (especially if a window shift lands within 7 days):
   - **High-fit seasonal dials:** Crab Logic takes full advantage of seasonal wardrobe (`cast[].equipment` across `head` + `face` + `carapace`/`belt`/`claws-1`), seasonal Path A 9:16 backdrops (or `setVariant` on permanent sets), and holiday human-habit jokes (*Surface Confusion* / *Literal Crab Logic*). Target the brief's seasonal share (~60% in `restrained`, ~75–90% in `strong`) while still honoring the `content/animation/holidays/` Dec 24–25 tentpole without duplicating it.
   - **Self-evolving seasonal set plates:** If you use a permanent set with `setVariant` and `social:continuity` lists `<set>@<variant>` as **missing**, generate, import, inspect `sheet.jpg`, and upload it once with `npm run anim:art -- <prompts|generate|import|upload> --set <set> --variant <variant>`, then commit `content/animation/sets/manifest.json`.
2. Write three different premises (across different buckets or casts) to `tmp/anim-next/pitches.md` and score each 1–5 on **Stop**, **Laugh**, **Replay**, **Share**, and **Fresh**. Rewrite any pitch under 3 on Stop or Laugh. Build the highest score.
3. Author `tmp/anim-next/sketch.json` (see `content/animation/examples/walking-forward.json` for a complete working episode):
   - `"format": "sketch"`, `"loudness": 4` (or `5`), `"outro": "none"`, `"turnGap": 0.14`, `"tail": 0.3`, `"bgVolume": 0`, `"queueId": "6b00c2052c18af30956c81c9"`.
   - Record `"holidayOrEvent"`, canonical `"seasonalTreatment"` (`"evergreen" | "season-only" | "restrained" | "strong" | "reset"`), and optional `"setVariant"` whenever seasonal context applies (alongside seasonal `cast[].equipment` keys from the continuity brief).
   - **4 to 8 scenes**, **25 to 55 words total** (~12–18 seconds). Every line earns a cut or reaction.
   - **Scene 1 clarity (`hookMode: "title-card"` option + Seconds 0–4 Stranger Test):** Scene 1 matches `hookHeadline`, OR set `"hookMode": "title-card"` with `"hookDuration": 1.4..1.8` so a crisp 2–6 word thumbnail title card stays punchy while `scenes[0].line` makes the setup unmistakable right away. Put **plain English before ocean flavor** (a stranger should recognize the real-world object or habit inside Scene 1–2 before any crustacean wordplay).
   - **Retire overused crutches:** Stop ending sketches on stock `"Respect."` or recycling *"walking straight forward vs. sideways"*. Earn a fresh button every episode.
   - **Dynamic Scene 1 framing:** Stop opening every sketch on a flat frontal `two` lineup. Rotate `"hero-low"`, `"wide-close"`, `"dutch"`, and depth-staggered `"front-left"` + `"back-right"` marks so Scene 1 stops the scroll, then cut to `"two"` or `"two-angled"` on Scene 2 for the reveal.
   - **Pacing & direction:** Use `"move": "cut"` on snappy banter, `"push-in"` on an awkward pause, `"extreme"` close-up for the deadpan punchline, and reactions timed to the punchline word (`0`-based index): `doubletake` or `jawdrop` on the listener when the absurd line lands, `stare` (deadpan look to camera) or `sigh` as the button before the hard cut, `facepalm`/`recoil`/`laugh` on listeners. Give every listener a `face` (`deadpan`, `skeptical`, `shocked`), and swap the speaker's face on the word that turns the line ([Faces](../../animated-lessons/references/lesson-format.md#faces)). **Start every character already in frame on their mark** by default (use a sharp `pose`, `face`, or frame-1 `react` for opening energy—never have someone walk or run in while already talking). Reserve `from` / `walk` entrances only for beats where an arrival itself has a comedic or story reason, and always have the arriving character enter silently before speaking. Use one `crash` move or `punch` zoom on the turn of the joke, and let a character walk off (`off-right`) with a `wave` for a button when earned; walks are forward by default, `"style": "sideways"` for a crab scuttle ([Walking](../../animated-lessons/references/lesson-format.md#walking)).
   - **Clean copy & debate hook:** Sentence case captions, lead caption line 1 with a quick opinion or side-taking question (*"Valid excuse or firing offense?"*) without any keyword-comment or DM asks, max 3 hashtags, `ctaGoal: "homepage"`, `firstComment: "More crustacean logic: https://moltology.org"`.

## 5. Rehearse, Render, Inspect, and Queue

1. **Clipping & schema check (fast, silent):**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/sketch.json --silent --check
   ```
   Fix any reported hand-written clipping (`clipping.json`) by swapping poses, reaction sides, turns, or camera shots before voicing.

2. **Voice + full 1080×1920 render:**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/sketch.json
   ```
   Only re-renders changed takes on subsequent edits. Run `--mouth-check` if a character's lip sync looks off.

3. **Inspect before queueing:**
   - Check `tmp/anim-<id>/grounding.json` and open `tmp/anim-<id>/checks/*.jpg` (every `scene-*.jpg`, plus `frame-zero`, `mid-hook`, `last-hook-word`, `first-body-phrase`, `later`, `outro` = final punchline frame).
   - **Mandatory Grounding Gate (every full-body `two`/`wide` scene):**
     1. Painted floor is clearly visible *behind and above* every standing character's heels (never feet floating over walls, doors, or baseboards).
     2. Crisp dark contact shadow sits directly under *each* foot (not just one faint central smudge).
     3. No mismatched 3D floor disc or rug fogging across a custom `backdrop`.
     4. Cast brightness, exposure, and rim light match the room's color and mood.
   - Verify cast start **already in frame on `frame-zero`** (unless a silent arrival is explicitly the joke), eye direction makes sense in every `checks/scene-*.jpg` still (every character looks cleanly at the speaker, target `<cast id>`, or camera—never sideways into empty space), the hook headline clears all faces/antennae, subtitles sit cleanly below faces in the safe lane (`y=1420` standard / `y=1060` monitor scenes, `760px` max width), no claws clip, expressions fit the beat, and there is no promo outro.
   - Check audio levels (`ffmpeg -i final.mp4 -af volumedetect -f null -`) and duration (`ffprobe`, target ~12–20s).
   - Run the boredom check: *Would a stranger who knows nothing about Moltology laugh and send this to a friend?* If no, punch up the timing or punchline before queueing.

4. **Dry-run & queue to `Moltology Comedy Shorts` (Tue & Sat 18:30 EST; produced Mon & Fri 14:00 EST):**
   Use `--queue-id 6b00c2052c18af30956c81c9` (also saved in `draft.json` via `sketch.queueId`), `--mascot none`, and `--cta-goal homepage`. **Never** queue into `Moltology Reels & Shorts` (`6a84b7702421e968ac81f5bd`), `Molt Pod Reacts` (`6b0a417a494a7f556edd91b9`), or `Moltology 3D Format Lab` (`6b10f0a6904f9044c99cc13c`). Never pass `--publish-now` without explicit user instruction.

   ```bash
   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
     --queue-id 6b00c2052c18af30956c81c9 --dry-run

   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
     --queue-id 6b00c2052c18af30956c81c9 --commit
   ```

5. **Verify & sync Git:**
   - `reel:create` queues Instagram Reels, YouTube Shorts, and TikTok (`@moltologyhq`) together by default. Follow the [TikTok queueing procedure](../../../docs/social-publishing-storage.md#queue-a-short-video-to-tiktok) for caption and schedule checks.
   - Confirm via Zernio `GET /posts/<postId>` that `status` is `scheduled`, `queueId` is `6b00c2052c18af30956c81c9`, Instagram `isAiGenerated: false`, YouTube `containsSyntheticMedia: false` (default for deterministic 3D renders; opt in via lesson JSON or `--ai-label` / `--youtube-synthetic-media` only if an episode uses photorealistic AI visuals), and both native `firstComment` entries match (or are intentionally omitted when passing `--no-first-comment`, such as the Dec 17–30, 2026 A/B test).
   - Record the episode in `content/social/reels-strategy.md` if testing a comedic/production variable.
   - Sync committed `content/**` updates back to `main` via `gh pr create` + `gh pr merge --auto --squash --delete-branch` per `docs/content-worktree-hygiene.md` (leave open for review if code/sets changed).
