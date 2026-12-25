---
name: molt-pod-reacts
description: >-
  Write and produce 28-to-36-second 3D podcast commentary shorts (Molt Pod Reacts) on the
  podcast-studio set reacting deadpan in-world to core-pillar YouTube clips (self-improvement,
  focus, AI, tech — especially bad or over-engineered versions): scout clips by lane with
  npm run anim:clip, extract short music-free fair-use clips strictly into tmp/, voice and
  composite with the studio monitor overlay via npm run anim:create, and archive/queue to the
  dedicated Molt Pod Reacts Zernio queue (6b0a417a494a7f556edd91b9, Mon & Thu 18:30 EST). Use
  whenever producing a Molt Pod reaction or YouTube commentary short.
---

# Molt Pod Reacts

Before starting, read and follow [content worktree hygiene](../../../docs/content-worktree-hygiene.md). Commit all intentional run-owned changes (skills, docs, examples, ledgers) and sync back to `main` per hygiene rules. Never commit raw or trimmed third-party video files (`tmp/` is gitignored and ephemeral).

Molt Pod Reacts puts two podcast crustaceans (`juno` at `left`, `vera` at `right` — **internal casting IDs only, never named in spoken lines, captions, or titles**) at the `podcast-studio` desk reacting deadpan in-world to recent YouTube clips strictly inside Moltology's 4 core pillars: **self-improvement, focus, AI, and tech** (especially bad, absurd, or over-engineered versions of them). The humor comes from two earnest crustaceans diagnosing recognizable modern habits and hype through plain ocean logic, then ending on a **sharp, natural disagreement** right into the hard cut so viewers have a real stance to argue in the comments.

Read before writing:

- `STYLE_GUIDE.md` (especially Rule 6: roast the habit/idea, never the person; and BAN 6: never wink or break the bit).
- `BRAND_BIBLE.md` (world terms and cast voices).
- The [writing playbook](../../../content/writing-playbook.md): loudness 3–4, concrete hooks, boredom check, cut list.
- **Required [opening title](../animated-lessons/references/lesson-format.md#opening-sticker).** Default to deterministic `hookTitle` using **`podcast-chyron`** (default `"HOT TAKE"` kicker), rotating with **`highlight-bars`** or **`editorial`**. Reserve custom sculpted `hookSticker` art for rare accents (never rounded-rect stickers). Inspect all `checks/hook-120x*.png` crops at actual size before queueing.
- The [creative direction](../../../content/creative-direction.md) playbook: Molt Pod series rules and phone readability.
- [Lesson format](../../animated-lessons/references/lesson-format.md): camera shots, poses, reactions, acting, and clipping checks.
- [Reels production reference](../../reels-and-shorts-creator/references/production.md) for caption/disclosure/archive/queue guardrails.
- [Annual content calendar](../../../content/annual-content-calendar.md#3d-character-video-adaptations-3-dial-system): seasonal 3-dial rules for `Molt Pod Reacts` and cast wardrobe personalities.
- `npm run social:continuity`: check recent episodes, hooks, topics, AND the live **Seasonal & 3D Wardrobe Brief**.

---

## 1. Sourcing & Core Pillar Lock

Every `Molt Pod Reacts` episode must stay inside Moltology's **4 core lanes** (roasting bad, absurd, or over-engineered versions — never random food, gift, or holiday banter). Use `npm run anim:clip` (`scripts/fetch-reaction-clip.ts`) to browse lanes, scout videos, and inspect transcripts before writing:

```bash
npm run anim:clip -- lanes
npm run anim:clip -- search --lane ai-tech --seed 0 --limit 6
npm run anim:clip -- search --lane self-improvement --seed 1 --limit 6
npm run anim:clip -- transcript <youtube-url> --from 0 --to 300
```

| Lane (`--lane`) | Target clips |
| --- | --- |
| `self-improvement` | Over-engineered morning routines, extreme biohacking protocols, dopamine detoxes, tracker/supplement theater, grindset bro advice |
| `focus` | Screen time, phone addiction, dumbphones, quitting social media, focus gadgets, attention-span debates |
| `ai-tech` | Always-on AI wearables/pendants, AI companions or coaches, overhyped gadgets, smart-home absurdities, spicy AI takes |
| `productivity` | Notion/"second brain" overbuilding, app hoarding, absurd meeting/inbox culture, hustle-CEO takes, over-engineered task apps |

- **Off-pillar ban:** Skip random food rankings, holiday decor, movie/TV chatter, wrapping-paper debates, or unrelated comedy-podcast bits unless the clip directly lands in one of the 4 lanes above (e.g., *"AI gift gadgets"*, *"unhinged Jan 1 morning routines"*, *"holiday burnout advice"*). Keep seasonal atmosphere on **wardrobe + `podcast-studio` `setVariant`** instead of chasing random holiday clips.
- **Fresh first (default):** Pick videos uploaded within the **last 30–90 days** (`FRESH <=90d`, or at most `RECENT <=1yr`) when reacting to creators, podcasts, press tours, or tech reviews.
- **1+ year exception:** Only use a video older than 1 year (`CLASSIC >1yr`) if it is a genuinely iconic touchstone inside one of the 4 core pillars (10M+ views or universally recognizable moment).
- **Avoid Content ID traps:** Prefer creator-owned channels, public podcasts, and interviews **with zero commercial background music** under the clipped speech. Skip movie trailers, TV networks, sports broadcasts, late-night music segments, and major media docs (BBC/NatGeo/Netflix).
- **Target the claim or absurdity, never the person:** Lightly roast the extreme protocol, corporate buzzword, or absurd habit (`STYLE_GUIDE.md` §1.1 Rule 6). Never mock bodies, health struggles, finances, or private individuals.

---

## 2. Fair-Use & Platform Guardrails (Enforced in Code)

`npm run anim:clip` and `npm run anim:create` enforce these rules automatically:

1. **Prefer 1 strong self-contained clip (4.0–9.0s):** Giving one crisp clip room to breathe leaves space for a clear plain-English setup and sharp back-and-forth banter. Only use a **2nd clip** (still `1.5s–9.5s` each, `2` clips max) when Clip 2 is a genuine twist or reversal — **never** waste a beat on filler bridges like `"Wait. Hear what he says..."` or `"Hold on, let him finish."`. Enter clip 1 right after the clear Scene 1 setup (first ~3–5 seconds) so pacing never drags.
2. **Total clip budget:** Keep total `sourceClip` duration **≤ 12.0s** (hard code cap `16.0s`) and **≤ 35–38% of total runtime** (the rest is original commentary), locking total episode runtime to **28–36s** (never let episodes bloat to 45s+, where completion drops in half).
3. **Transformative commentary + optional `monitorImage` exhibits:** Every `sourceClip` must be explicitly referenced and analyzed/satirized by the very next line. Never use third-party clips as decorative B-roll. When a visual comparison or joke payoff works better as an original 16:9 native-image-gen graphic, chart, or illustration inside the same studio monitor, attach `scene.monitorImage: { path, label? }` on a spoken scene.
4. **Studio monitor + visible credit:** Clips always render inside the 16:9 Molt Pod studio monitor frame (`960×540` at `(60, 304)`) above the desk with a readable `Source: <Channel · Title>` bar (`<= 90` chars). Floating top-left corner pills are disabled (`tag` is disallowed). Never upload full-screen raw re-uploads.
5. **Organic social only:** Never run or boost a `Molt Pod Reacts` episode as a paid ad.
6. **Ephemeral local storage only:** Save downloaded/trimmed clips strictly inside `tmp/` (e.g. `tmp/molt-pod-ep01/clip-1.mp4`). Never put third-party clips in `public/`, `content/`, `src/`, or Neon S3.

---

## 3. Pitch Three & Write the Reaction Episode

1. Run `npm run social:continuity` and check recent `Molt Pod Reacts` episodes plus the **Seasonal & 3D Wardrobe Brief** for the intended slot date:
   - **Wardrobe & studio set are always seasonal-eligible:** Even when reacting to an evergreen core-pillar clip, dress the cast in seasonal `cast[].equipment` matching their personalities (`head` hats + `face` eyewear + `carapace`/`belt`; `podcast-studio` automatically routes studio headphones behind hats) and set `"setVariant"` (plus `"holidayOrEvent"` and canonical `"seasonalTreatment"`: `"evergreen" | "season-only" | "restrained" | "strong" | "reset"`) during active windows.
   - **Self-evolving studio plates:** If `social:continuity` flags `podcast-studio@<variant>` as **missing**, generate/import/inspect/upload it once with `npm run anim:art -- <prompts|generate|import|upload> --set podcast-studio --variant <variant>` and commit `content/animation/sets/manifest.json`.
   - **Seasonal clips only when on-pillar:** Pick a seasonal clip only when it *also* fits `self-improvement`, `focus`, `ai-tech`, or `productivity` (e.g., New Year routine overkill, AI gift gadgets, holiday burnout advice). Never force an off-pillar holiday clip.
2. Pitch three hooks/targets in `tmp/anim-next/pitches.md` and score 1–5 on **Stop**, **Laugh**, **Pull**, **Keep**, and **Fresh**. Rewrite any pitch under 3 on Stop or Laugh.
3. Fetch the winning clip(s) into `tmp/molt-pod-ep<n>/` and verify clean word boundaries, video stream, and audio levels:
   ```bash
   npm run anim:clip -- fetch <url> --start <sec> --duration <sec> --out tmp/molt-pod-ep<n>/clip-1.mp4
   ```
4. Author `tmp/anim-next/reaction.json` (see `content/animation/examples/heated-eyelid-protocol.json` for a complete structure):
   - `"format": "reaction"`, `"loudness": 4` (or `3`), `"set": "podcast-studio"`, `"series": "Molt Pod Reacts"`, `"episode": <n>`, `"outro": "none"`, `"turnGap": 0.22`, `"tail": 0.35`, `"bgVolume": 0`, `"queueId": "6b0a417a494a7f556edd91b9"` (do not include `"tag"`).
   - **Cast:** `host: "juno"`, `cast: [{ "id": "juno", "at": "left" }, { "id": "vera", "at": "right" }]` (optionally add a `center` guest if the bit needs three).
   - **Scene 1 (Default `hookMode: "title-card"`):** Set `"hookMode": "title-card"` and `"hookDuration": 1.4..1.8` so the crisp 2–5 word `hookTitle` card stops the scroll (e.g., `"110° heated eyelids?"`) while Scene 1's spoken `line` delivers a clear **1-sentence plain-English setup** naming *what* the clip is about and *why* it's absurd before Clip 1 plays. Alternate `two-angled`, `angle-left`/`angle-right`, or `dutch` instead of flat dead-center `two` every episode. Scene 1 can never be a `sourceClip`.
   - **Zero cast names in viewer-facing copy:** Treat `juno` and `vera` strictly as internal casting IDs. Never say `"Relax, Vera"` or `"To be fair, Vera"` in dialogue, and never write `"Team Vera or Team Juno"` or `"Juno and Vera react to..."` in captions, hooks, or YouTube titles. `lessonProblems` rejects cast names on finished shorts unless `allowCastNames: true` is explicitly justified.
   - **Clip scenes (`sourceClip`):** `line: ""`, `shot: "two"` (or `"wide"`), `sourceClip: { path, start: 0, duration, attribution, url, publishedAt, transcript }`. Cast defaults to `look: "up"` watching the studio monitor below it (`y > 920`). Put `"vera": { "acting": "none", "pose": "rest" }` or subtle reaction in `act` so she watches deadpan.
   - **Commentary beat (45–80 spoken words total across 5–8 scenes, strictly 28–36s runtime):** Alternate crisp `close` shots reacting directly to what just played, with faces (`skeptical`, `deadpan`, `shocked`) on whoever listens and reactions on the punchline words (`doubletake`, `jawdrop`, `sigh`, `stare`, `snap`). **Skip empty bridges** (`"Wait. Hear what..."`, `"Hold on, let him finish"`). **No robotic `"Team X. ... Team Y."` spoken sign-offs:** end on a sharp, natural disagreement right into the hard cut, never a mild productivity tip or recited poll label.
   - **Copy:** Sentence-case `caption` opening line 1 with a **stance-based binary question** strangers can answer immediately (*"Wear an AI wire to dinner, or pass the gravy?"* — zero cast names, no keyword-comment or DM asks), credit the clip naturally, max 3 hashtags, `firstComment: "More crustacean logic: https://moltology.org"`, `ctaGoal: "homepage"`, and clean YouTube title/description with `#shorts`.

---

## 4. Rehearse, Render, Inspect, and Queue

1. **Schema & clipping rehearsal (fast, silent):**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/reaction.json --silent --check
   ```
2. **Full 1080×1920 voiced render:**
   ```bash
   npm run anim:create -- --lesson tmp/anim-next/reaction.json
   ```
   `anim:create` automatically runs loudnorm (`-16 LUFS`) + steep smooth audio/visual entrance and exit fades (`50ms`/`180ms` qsin audio fades + `140ms`/`180ms` monitor overlay fades) on every YouTube clip, seats the cast behind the broadcast desk with studio chairs, keeps cast mouths shut during `sourceClip` scenes, enforces the fair-use runtime cap, and captures check stills including `checks/clip-1.jpg`, `checks/clip-2.jpg`, etc.
3. **Inspect every check still & audio:**
   - Open `tmp/anim-<id>/checks/*.jpg` (every `scene-*.jpg`, `frame-zero`, `mid-hook`, `clip-1`, `first-body-phrase`, `clip-2`, `later`, `outro`) and verify `tmp/anim-<id>/grounding.json` reports clean framing.
   - Confirm: the studio monitor frame (`y: 288..920`) never overlaps Juno or Vera's heads/antennae, eye direction across `checks/scene-*.jpg` cleanly faces the speaker (`<cast id>` / `"other"`), monitor (`"up"`), or `"camera"` (never wandering into empty space), YouTube frames are crisp and non-black, `Source: ...` attribution is readable, no corner pill appears, cast lighting/exposure matches the warm studio backdrop with zero stray foot shadows below seated hosts, subtitles sit cleanly below faces on spoken scenes and are absent during clip scenes.
   - Check `tmp/anim-<id>/direction.json` for script-craft warnings (empty clip bridges, `"Team X / Team Y"` closers, short spoken reaction opener without `hookMode: "title-card"`, or cast names).
   - Check audio balance between TTS and YouTube clip (`ffmpeg -i tmp/anim-<id>/final.mp4 -af volumedetect -f null -`) and duration (`ffprobe`, strictly **28–36s**).
   - Run the playbook's boredom check + **Seconds 0–4 Stranger Test**: *Reading only Scene 1 + Clip 1 cold, can a stranger immediately name what tech/AI/focus/self-improvement claim this is about and why it's absurd? Would someone send this to a friend who saw the original clip?*
4. **Dry-run & queue to `Molt Pod Reacts` (`6b0a417a494a7f556edd91b9`, Mon & Thu 18:30 EST; produced Sun & Wed 14:00 EST):**
   Never queue into `Moltology Reels & Shorts` (`6a84b7702421e968ac81f5bd`) or `Moltology Comedy Shorts` (`6b00c2052c18af30956c81c9`). Never pass `--publish-now` without explicit user instruction.
   ```bash
   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
     --queue-id 6b0a417a494a7f556edd91b9 --dry-run

   npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
     --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
     --queue-id 6b0a417a494a7f556edd91b9 --commit
   ```
5. **Verify Zernio & sync Git:**
   - `reel:create` queues Instagram Reels, YouTube Shorts, and TikTok (`@moltologyhq`) together by default. Follow the [TikTok queueing procedure](../../../docs/social-publishing-storage.md#queue-a-short-video-to-tiktok) for caption and schedule checks.
   - Confirm `GET /posts/<postId>` returns `status: "scheduled"`, `queueId: "6b0a417a494a7f556edd91b9"`, Instagram `isAiGenerated: false`, YouTube `containsSyntheticMedia: false` (default for deterministic 3D renders; override via lesson JSON or `--ai-label` / `--youtube-synthetic-media` only if an episode uses photorealistic AI visuals), and both native `firstComment` entries match.
   - Check YouTube Studio once uploaded/scheduled if any Content ID warning flags appear before it goes public.
   - Sync committed `content/**` updates back to `main` per `docs/content-worktree-hygiene.md`.
