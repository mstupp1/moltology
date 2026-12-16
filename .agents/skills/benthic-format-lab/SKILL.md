---
name: benthic-format-lab
description: >-
  Write and produce weekly rotating experimental 3D character video formats (Abyssal Court,
  Shell Check 3D, 3D Field Notes, Costumed Ad Parody, Claw Club) for Instagram Reels and YouTube Shorts
  using Three.js + Fish Audio (npm run anim:create) paired with native image gen (monitorImage
  exhibits, custom 9:16 backdrops, or scene.overlay props), then archive and queue strictly to
  the dedicated Moltology 3D Format Lab Zernio queue (6b10f0a6904f9044c99cc13c, Fri 18:30 EST).
  Use whenever running the 3D Format Lab or testing a new experimental 3D video format.
---

# Benthic 3D Format Lab

Before starting, read and follow [content worktree hygiene](../../../docs/content-worktree-hygiene.md). Commit all intentional run-owned changes and sync content/ledger updates back to `main` (auto-merge PR when touching only `content/**`, normal PR for review if adding code or reusable sets in `src/`). Preserve and report unrelated work.

The **3D Format Lab** tests new 3D character video formats cheaply (`~$0.005`/episode via `npm run anim:create`, or `~$0.28` when adding a 4s `gemini-omni-1.2-flash` `brollVideo`/`monitorVideo` cutaway) plus $0.10 per new Lyria score in one dedicated Friday evening slot (**Fri 18:30 EST**, produced Thu 14:00 EST) to find high-comment, high-share winners that can graduate into permanent weekly slots. Use [molt-pod-forum](../molt-pod-forum/SKILL.md) when testing **Molt Pod Forum** episodes (`forumCard`, `brollVideo`, `monitorVideo`) in the Friday Lab slot.

Read before writing:

- `STYLE_GUIDE.md` (voice and bans, especially BAN 6: commit to the bit, never wink) and `BRAND_BIBLE.md` (world rules and cast).
- The [writing playbook](../../../content/writing-playbook.md): loudness 4–5, concrete hooks, boredom check, cut list.
- **Spoken formats require an [opening sticker](../animated-lessons/references/lesson-format.md#opening-sticker).** Write 3–6 everyday words without cast names or lore. Generate one scenario-specific transparent `hookSticker` with oversized lettering, measure the smallest letters and inspect all `checks/hook-120x*.png` crops at actual size before queueing.
- The [creative direction](../../../content/creative-direction.md) playbook: series voice, cast jobs, phone readability.
- [Lesson format](../../animated-lessons/references/lesson-format.md): exact JSON fields (`monitorImage`, `overlay`, `backdrop`, `speaker: "narrator"`, shots, reactions, clipping checks).
- [Reels production reference](../../reels-and-shorts-creator/references/production.md) for caption/disclosure/archive/queue guardrails.
- [Annual content calendar](../../../content/annual-content-calendar.md#3d-character-video-adaptations-3-dial-system): seasonal 3-dial rules and cast wardrobe personalities.
- `npm run social:continuity`: inspect the latest episodes AND the live **Seasonal & 3D Wardrobe Brief** so no two consecutive weeks run the same Lab format, lead cast, or hook.

---

## 1. Rotating Experimental Slate (Strict Rotation)

Always check `npm run social:continuity` and pick the **next format in rotation** (or the least-recently-run format) so no two consecutive Fridays use the same series:

**Rotation order:** `Abyssal Court` → `Shell Check 3D` → `3D Field Notes` → `Costumed Ad Parody` → `Claw Club` → repeat.

### 1. `Abyssal Court` (15–22s · Petty Habit Trials)
- **Settings:** `series: "Abyssal Court"`, `format: "sketch"`, `set: "abyssal-court"`, `outro: "none"`, `turnGap: 0.14`, `tail: 0.3`, `bgVolume: 0`, `loudness: 4`–`5`, `queueId: "6b10f0a6904f9044c99cc13c"`.
- **Cast:** `otto` (`crab_otto_basalt`, `"center"` or `"left"`) presiding as judge, plus 1–2 cast members arguing a petty modern human "crime" (*"replying to a text in your head and forgetting for four days"*, *"sending 'quick question' with zero question"*).
- **Shape:** Fast trial banter → Otto cuts dead on a 1–3 word verdict (`"Guilty."`, `"Weak."`, `"Life."`). Optionally paint a transparent `"GUILTY."` / stamp `scene.overlay` via [chroma-key-studio](../chroma-key-studio/SKILL.md).
- **Engagement hook:** Ask viewers to take a side in the caption (e.g., *"Guilty or innocent?"*). Zero productivity preaching.

### 2. `Shell Check 3D` (20–30s · Podcast Tier Lists & Red-Flag Scorecards)
- **Settings:** `series: "Shell Check 3D"`, `format: "sketch"` (or `"short"` if >65 words), `set: "podcast-studio"`, `outro: "none"`, `turnGap: 0.16`, `tail: 0.35`, `bgVolume: 0`, `loudness: 4`, `queueId: "6b10f0a6904f9044c99cc13c"`.
- **Cast:** `vera` (`left`) and `bo` (`right`) (or `juno` + `vera`) at the `podcast-studio` desk.
- **Visual centerpiece (`scene.monitorImage`):** Generate a clean, high-contrast **16:9 tier list, red-flag scorecard, or comparison graphic** using the [native image provider order](../../../docs/assets-and-media.md#native-image-provider) (keep text legible at phone scale, zero gibberish) and mount it inside the studio monitor on scenes 2+ via `"monitorImage": { "path": "tmp/anim-next/tier-card.png", "label": "Shell Check · Tier List" }`.
- **Shape:** Sticker hook (`scene 1`, no `monitorImage`) → display the `monitorImage` scorecard while Vera and Bo argue over **one intentionally spicy/debatable placement** → hard cut on Vera's final verdict.
- **Engagement hook:** Designed to spark *"No way X is C-tier"* comments.

### 3. `3D Field Notes` (18–25s · Off-Screen Wildlife Narrator)
- **Settings:** `series: "3D Field Notes"`, `format: "sketch"`, `set: "surface-window"` (or `"open-water"` / `"reef-breakroom"` with custom Path A 9:16 plate), `outro: "none"`, `turnGap: 0.18`, `tail: 0.35`, `bgVolume: 0`, `loudness: 3`–`4`, `queueId: "6b10f0a6904f9044c99cc13c"`.
- **Cast:** `nell` (`lobster_nell_quill`) plus optional `bo` or `sol`. Every scene uses `"speaker": "narrator"` (off-screen dry wildlife documentary voice) while the 3D cast acts silently on stage (`pose`, `react`, `look`, `turn`, silent physical bits) observing a surface-human ritual through the window or in the wild.
- **Shape:** Immediate frame-1 wildlife observation (`hookHeadline` spoken by `narrator`), rising absurdity as the crustacean reacts silently, deadpan documentary sign-off cut.

### 4. `Costumed Ad Parody` (15–20s · Deadpan Commercial Spoofs)
- **Settings:** `series: "Costumed Ad Parody"`, `format: "sketch"`, `outro: "none"`, `turnGap: 0.14`, `tail: 0.3`, `bgVolume: 0`, `loudness: 4`–`5`, `queueId: "6b10f0a6904f9044c99cc13c"`.
- **Visual centerpiece (`Path A+`):** Pick a fresh commercial archetype from [costumes](../../../content/costumes.md) (energy drink shoot, biohacker retreat lobby, telehealth ad, productivity seminar stage) via `npm run costumes:brief -- --list`, paint a **9:16 costume backdrop (`backdrop`)** via native image gen (no text/logos in the plate), and match `"set"` floor lighting. Optionally add a fake product stamp/price-tag `scene.overlay` via [chroma-key-studio](../chroma-key-studio/SKILL.md).
- **Cast:** 2–3 cast members playing the commercial completely straight—then puncturing the premise with literal crustacean biology. Never break character, never reveal an actual Moltology pitch.

---

### 5. Claw Club (instrumental dance videos)

Use the existing Thursday T3 production run and Friday Lab queue. Pitch three visual jokes. Rotate the lead, two backup dancers, wardrobe, lighting hue and EDM style. The movement should tell the joke with the sound off. A reluctant chaperone takes over a bass house drop. A laggy video call turns a liquid drum and bass lesson into a delayed canon. Try a synchronized warmup gone wrong over UK garage next.

**Choose a timely opening.** Before pitching, check the calendar for the actual Friday slot, then run `npm run anim:trends -- "dance challenge #shorts"`. The separate short-video search uses YOUTUBE_API_KEY or an eligible GEMINI_API_KEY and saves a dated report in `tmp/claw-club/`. It samples US search results from the past seven days, up to 60 seconds long. Views per day help surface leads. A single high-view title cannot establish a trend. Check multiple independent creators before calling something viral.

Pitch a calendar joke, a challenge inspired by recent clips and a current-event or evergreen alternative. For TikTok or news, check original public posts or reliable reporting and verify dates. Record sources, check date and expiry in the working brief. Recheck before scheduling. Use a seasonal or evergreen idea when research is unavailable or the joke will expire. Keep the score, choreography and wording original. No celebrity likenesses or recycled audio.

Write a short opening that the dance answers. A holiday party gives Dad a reason to break his promise. “Who missed the beat?” invites a replay when the trio jumps in sequence. Match the cast, props and movement to the premise. Check the solo close-ups, footwork insert, landing shadows and final reaction at phone size.

For this format use the following steps in place of the spoken lesson, Fish voice, sticker and rehearsal commands. The renderer draws its own opening line. Check that it reads at phone size.

1. Copy [the bass house example](../../../content/animation/examples/claw-club-dad.json) or [the drum and bass example](../../../content/animation/examples/claw-club-lag.json) to `tmp/anim-next/dance.json`. Assign a fresh id and episode. Replace or remove the example’s `holidayOrEvent` and `themeSource` (original URL) for the new brief. Use three cast IDs in lead, left, right order. Optional head and face gear use catalog keys. Write six shot descriptions for the archive. The `reluctant` lead joins on beat 17. In `copycat`, each dancer follows two beats late.
2. Put the genre, BPM, instrumental-only requirement and musical gag in `prompt`. Run `npm run anim:dance -- --episode tmp/anim-next/dance.json --music-only` with GEMINI_API_KEY. This makes one paid Lyria request on a cache miss. Keep the prompt and id unchanged to reuse the audio. Stop on audio failure.
3. Inspect the returned MP3. Set `offset` in seconds to the first downbeat of the chosen 48 beats. For a reluctant lead subtract `16 * 60 / bpm` from the actual drop time. The examples' offsets describe the original takes. Measure each new generation and adjust bpm to the actual pulse. Run again with `--preview` instead of `--music-only`. Watch the full preview, check sync and inspect every cut.
4. Omit both flags to render the 1080×1920 master and draft. If encoding was interrupted after all frames were drawn, use `--reuse-frames` with the same cast, timing and direction. The flag checks dimensions and frame count only. Inspect `tmp/anim-<id>/final.mp4` for framing, contact, readable opening, audio levels and payoff. Follow section 3 from the dry run onward with that directory. Keep YouTube synthetic media enabled for generated music. Archive and queue only on an authorized production run.

## 2. Pitch Three, Author & Rehearse

1. Run `npm run social:continuity` to confirm which of the 5 Lab formats is up next, avoid repeating recent casts or hooks, and read the **Seasonal & 3D Wardrobe Brief** for the Friday slot date:
   - **Apply all 3 seasonal dials where natural:** Dress cast in `cast[].equipment` (`head` + `face` + `carapace`/`belt`, e.g., Otto in a deadpan `santa-hat` for `Abyssal Court` or Vera/Bo in festive sweaters for `Shell Check 3D`), apply `"setVariant"` on recurring sets (or seasonal Path A plates for `3D Field Notes` / `Costumed Ad Parody`, festive `monitorImage` tier cards for `Shell Check 3D`), and weave seasonal habits into the premise during active windows.
   - **Self-evolving seasonal set plates:** If `social:continuity` flags `<set>@<variant>` as **missing** for your chosen set (`abyssal-court`, `podcast-studio`, `surface-window`), generate/import/inspect/upload it once with `npm run anim:art -- <prompts|generate|import|upload> --set <set> --variant <variant>` and commit `content/animation/sets/manifest.json`.
2. Pitch three concrete hooks/premises for that format in `tmp/anim-next/pitches.md`, scoring each 1–5 on **Stop**, **Laugh**, **Debate/Comment**, **Share**, and **Fresh**. Rewrite any pitch under 3 on Stop or Laugh; build the highest score.
3. Generate any required native-image-gen assets (`monitorImage` 16:9 exhibit, Path A / A+ `backdrop` 9:16 plate, or `scene.overlay` transparent PNG) into `tmp/anim-next/` and inspect them visually for zero gibberish text and clean framing. For any Path A / A+ `backdrop`, paint a **wide room with a flat back wall parallel to the camera** (no narrow converging corridors, no tiny scale-breaking baseboard props) with the baseboard around **55–60% down** and the **bottom 40–45%** an open, empty floor (`anim:create` automatically drops the permanent floor disc for a shadow-catcher floor and samples room lighting from the plate; if a custom plate has risky horizon geometry, use `medium`/`close` instead of full-body `two`/`wide`).
4. Author `tmp/anim-next/lab.json` with `"queueId": "6b10f0a6904f9044c99cc13c"`, `ctaGoal: "homepage"`, sentence-case `caption`, max 3 hashtags, `firstComment: "More crustacean logic: https://moltology.org"`, and seasonal metadata (`"holidayOrEvent"`, `"seasonalTreatment"`, optional `"setVariant"`). Start every cast member **already in frame on their marks** (reserve `from` / `walk` entrances strictly for beats where an arrival is the point, entering silently before speaking), and set explicit `<cast id>`, `"other"`, or `"camera"` `look` targets (especially on 3-cast `Abyssal Court`) so eyes never drift randomly into empty space.
5. Run schema and clipping checks:
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/lab.json --silent --check
   ```

---

## 3. Render, Inspect & Queue

1. **Voice + full 1080×1920 render:**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/lab.json
   ```
2. **Inspect before queueing:**
   - Check `tmp/anim-<id>/grounding.json` and open all `tmp/anim-<id>/checks/*.jpg` (every `scene-*.jpg`, plus `checks/monitor-1.jpg` whenever `scene.monitorImage` is used).
   - **Mandatory Grounding Gate (every full-body `two`/`wide` scene):**
     1. Painted floor is clearly visible *behind and above* every standing character's heels (never feet over walls, doors, or baseboards).
     2. Crisp dark contact shadow sits directly under *each* foot.
     3. No mismatched 3D floor disc fogging across a custom `backdrop`.
     4. Cast brightness, exposure, and rim light match the room's color and mood.
   - Confirm: cast start already in frame on `frame-zero` (unless a silent arrival is the bit), eye direction in every `checks/scene-*.jpg` cleanly targets the intended speaker, `<cast id>`, monitor, or camera (never drifting sideways into empty space), headline clears faces/antennae, `monitorImage` sits crisply inside the monitor frame with zero gibberish text, `scene.overlay` clears faces/subtitles, no claw clipping, and hard cut lands cleanly without promo outro.
   - Check audio levels (`ffmpeg -i final.mp4 -af volumedetect -f null -`) and duration (`ffprobe`).
   - Boredom check: *Would a stranger who knows nothing about Moltology laugh, argue in the comments, or send this to a friend?*
3. **Dry-run & queue strictly to `Moltology 3D Format Lab` (`6b10f0a6904f9044c99cc13c`, Fri 18:30 EST):**
   Never queue into `Moltology Comedy Shorts`, `Molt Pod Reacts`, or `Moltology Reels & Shorts`. Never pass `--publish-now` without explicit user instruction.
   ```bash
   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
     --queue-id 6b10f0a6904f9044c99cc13c --dry-run

   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
     --queue-id 6b10f0a6904f9044c99cc13c --commit
   ```
4. **Verify Zernio & sync Git:**
   - Confirm via `GET /posts/<postId>` that `status` is `scheduled`, `queueId` is `6b10f0a6904f9044c99cc13c`, Instagram `isAiGenerated: false`, YouTube `containsSyntheticMedia: true` for generated music or `false` for unscored animation (default for deterministic 3D renders; opt in via lesson JSON or `--ai-label` / `--youtube-synthetic-media` if a `Costumed Ad Parody` plate or exhibit uses photorealistic AI visuals), and native `firstComment` entries match.
   - Sync committed `content/**` updates back to `main` via PR per `docs/content-worktree-hygiene.md`.

---

## 4. Graduation & Kill Rules

During the bi-weekly **Social performance review**, evaluate every Lab format with ≥2 published episodes against `Crab Logic` and `Molt Pod Reacts` on IG/YT median views, IG skip rate (`≤55%`), watch %, shares, and real viewer comments:
- **Graduate:** A format that beats baseline or drives consistent comments/shares gets promoted to a dedicated queue or replaces a weaker slot.
- **Kill / Rotate out:** A format that lags behind across 2–3 episodes is retired from the slate and replaced with a new experimental 3D format idea.
