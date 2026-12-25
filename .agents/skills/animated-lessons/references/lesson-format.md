# Lesson format

A lesson is one JSON file. `npm run anim:create` checks it before rendering and stops on problems. Reserve `--silent --force` for rehearsal.

## Fields

| Field | What it is |
| --- | --- |
| `id` | Slug for the output folder, e.g. `codex-scr-030-daily-shedding-routine` |
| `title`, `topic` | For the ledger and review |
| `series`, `episode` | `Codex Lessons` and the next episode number |
| `format` | `short`, `sketch`, `reaction`, or `clip` (`clip` is 16:9 blocks for `longform:create`) |
| `host` | Cast key, first name or alias from `content/characters/cast.json` (`juno`); speaks any line without a `speaker` |
| `cast` | Optional `[{ "id", "at", "from", "equipment" }]` for two or more characters; `at` is a mark: `left`, `center`, `right`, depth-staggered `front-left`/`front-center`/`front-right` (`z: +0.85`) and `back-left`/`back-center`/`back-right` (`z: -0.95`), or (on `moltmatch-stage`) `stool`, `podium-1`, `podium-2`, `podium-3`, `host`. Must include the host. Leave `from` unset by default so characters start already in frame on their marks; `from` (`off-left` or `off-right`) is reserved for intentional narrative or comedy arrivals, and an entering character cannot speak until on stage (see [Walking](#walking)). `equipment` dresses that character for this lesson only, slot by slot over their own gear, with gear keys from `src/lib/gear/pieces.ts`: `{ "head": { "visualKey": "santa-hat", "rarity": "uncommon" }, "face": { "visualKey": "wire-reading-glasses", "rarity": "uncommon" } }` (slots `head` for hats/helmets, `face` for eyewear/visors/headsets, `carapace`, `belt`, `legs`, `antennae`, `claws-1`, `claws-2`). `head` and `face` stack simultaneously, and `podcast-studio` routes studio headphones behind the head when wearing a hat (or defers to `face` headsets) |
| `acting` | Optional `auto` (default), `calm` or `none`: how much the cast acts on their own while talking and listening (see [Acting](#acting)) |
| `coverage` | Optional `auto` (default) or `none`. `auto` covers long lines as an editor would: a tighter angle at a pause, or a glimpse of the listener. See [Covering a line](#covering-a-line) |
| `style` | Optional picture style: `natural` (default), `stop-motion`, `storybook`, `comic`, `noir` or `vhs`. See [Picture styles](#picture-styles) |
| `set` | Optional 3D set: `codex-study`, `reef-office`, `open-water`, `podcast-studio`, `reef-breakroom`, `surface-window`, `abyssal-court` or `moltmatch-stage` (pieces stay behind and beside the marks, except the podcast desk and MoltMatch podiums/divider, which stand in front of the cast on purpose). Its art kit from `content/animation/sets/` is used automatically |
| `setVariant` | Optional seasonal set variant slug (e.g. `"christmas"`, `"winter"`, `"newyear"`, `"autumn"`, `"halloween"`). Loads `<set>@<setVariant>`'s plate from `content/animation/sets/manifest.json` (falling back gracefully to the base set if not cached yet) |
| `holidayOrEvent`, `seasonalTreatment` | Optional calendar anchor label (e.g. `"Christmas (restrained)"`) and intensity (`"evergreen"`, `"season-only"`, `"restrained"`, `"strong"`), forwarded to `draft.json` and the continuity ledger alongside auto-derived `wardrobe` |
| `handheld` | Optional camera drift: `1` (default, a slow handheld float so held shots never look locked off), `0` locked off (Molt Pod reactions and any episode with a monitor scene default to `0` so the monitor stays put), up to `2` for a nervier feel |
| `codex` | `{ id, title, url }` when teaching a passage |
| `forumThread` | Optional `{ url, slug?, board?, title? }` forwarded to `draft.json` when featuring a `/forum` thread |
| `hookHeadline` | All of scene 1 when `hookMode` is `"spoken"` (default, 3–6 words), or an independent opening title when `hookMode` is `"title-card"` (2–6 words). Use everyday words with zero cast names or jargon |
| `hookMode` | Optional `"spoken"` (default — `scenes[0].line === hookHeadline`) or `"title-card"` (**default for `Molt Pod Reacts` and setup-heavy shorts**: decouples the 2–6 word opening title card from `scenes[0].line` so Scene 1 can speak a clear 1-sentence plain-English setup immediately) |
| `allowCastNames` | Optional boolean (default `false`). Cast names (`Juno`, `Vera`, `Sol`, etc.) are internal casting IDs; on portrait shorts with `hookTitle`/`hookSticker` (or `requireHookSticker`), `lessonProblems` rejects cast names in spoken lines, captions, and YouTube titles unless `allowCastNames: true` is set for a gag that genuinely needs one |
| `hookDuration` | Optional seconds (`0.8..3.0`, default `1.6`) to keep a `"title-card"` opener on screen (clamped to end of scene 1) |
| `captionY` | Optional integer (`800..1520`) overriding automatic body subtitle center Y (`1420` standard / `1060` on monitor scenes) |
| `hookTitle` | **Default for finished portrait shorts.** Deterministic high-converting display typography (`poster`, `highlight-bars`, `editorial`, `podcast-chyron`, `notification`, `stamp`), optional `position` (`top`/`upper`/`lower`), `accent`, `kicker`, `highlight`, and `behindCast`. See [Opening title & first-frame variety](#opening-sticker). |
| `hookSticker` | Optional custom-art alternative to `hookTitle` (use at most ~1 in 4 posts; never combine both). See [Optional custom illustrated lettering](#opening-sticker). |
| `backdrop` | Optional 9:16 image, relative to the lesson file; overrides the set's painted plate. When set without `floor`, `anim:create` uses a transparent shadow-catcher floor and samples `'scene'` lighting from the plate |
| `floor` | Optional square floor tile, relative to the lesson file; replaces the set's floor so the ground matches a custom backdrop (snow under a winter plate) |
| `scenes` | Six to ten scenes (`6–12` for multi-cast `short`, `4–10` for `sketch`, `5–12` for `reaction`; below) |
| `caption`, `hashtags`, `firstComment`, `youtubeTitle`, `youtubeDescription`, `youtubeTags`, `ctaGoal` | Platform copy, same rules as reels |
| `isAiGenerated`, `containsSyntheticMedia` | Optional booleans forwarded to `draft.json`; deterministic 3D renders default both to `false` (opt in explicitly only if an episode includes photorealistic synthetic visuals that could be mistaken for real; `containsSyntheticMedia` falls back to `isAiGenerated` when omitted) |
| `outro` | Optional finished outro image; without it the host waves under "Read the full passage at moltology.org" |

## Opening title & first-frame variety {#opening-sticker}

Use deterministic **`hookTitle`** typography (default) for every portrait 3D short, sketch and reaction, including game shows and narrator openings. It replaces the word-by-word headline from frame zero through the last spoken hook word. Regular subtitles begin with the first body word. Long-form clips have no opening title.

### Curated `hookTitle` styles (default)

All six styles render deterministically from `public/fonts/*.woff2` at `1080×1920` with auto-fit >= `88px`, clearing Instagram's top-right Play icon and bottom Reels chrome:

| Style | Look & best fit | Supports `behindCast` |
| --- | --- | --- |
| `poster` | Massive condensed `Anton` type + single accent word + soft atmospheric scrim. **Crab Logic**, **Claw Club** | Yes (default `upper`) |
| `highlight-bars` | Tight per-line `Space Grotesk Bold` cream/accent pills tilted `-1.6°`. **Crab Logic**, **Molt Pod Reacts** | No |
| `editorial` | `Space Grotesk Bold` paired with oversized `Instrument Serif Italic` punch word. **Ask the Oracle**, **Codex Lessons**, **Costumed Ad Parody** | Yes |
| `podcast-chyron` | Live-dot pill `kicker` + huge `Anton` headline + slanted accent bar. **Molt Pod Reacts**, **Molt Pod Forum**, **Shell Check 3D** | No |
| `notification` | Sleek dark-glass message card with unread badge or `now` timestamp. **Ask the Oracle**, **Molt Pod Forum** | No |
| `stamp` | Brutalist vertical accent bar + mono `kicker` + `Anton` headline. **Abyssal Court**, **3D Field Notes**, **Shell Check 3D** | Yes |

Fields: `{ style, lines (1–3 lines, <=18 chars each, joining to hookHeadline), highlight?, kicker? (<=28 chars), accent? ("amber"|"crimson"|"cyan"|"lime"|"gold"|"ivory"), position? ("top"|"upper"|"lower"), behindCast? }`. Vary `position` across consecutive grid posts so titles never form a repetitive horizontal stripe.

```json
{
  "hookHeadline": "Gift cards are homework.",
  "hookTitle": {
    "style": "poster",
    "lines": ["Gift cards are", "homework."],
    "highlight": "homework.",
    "accent": "amber",
    "position": "upper",
    "behindCast": true
  }
}
```

### First-frame variety (stop opening on flat `two` lineups)

- Do **not** open every video on a frontal `two` shot with `hookLift: 0.9`. Rotate tight hero close-ups (`hero-low`, `wide-close`, `dutch`), 3/4 orbits (`angle-left`, `angle-right`, `two-angled`), high-angle `security`, and foreground/background depth stagger (`front-left` + `back-right`). Cut to `two` or `two-angled` on Scene 2 for context.
- Pair `behindCast: true` with tight or depth-staggered openers so hats, antennae, and claws cross in front of the bottom of giant letters.

### Optional custom illustrated lettering (`hookSticker`, max ~1 in 4 posts)

1. **Write for a stranger.** Aim for 3–4 words, six at most (2–6 when using `hookMode: "title-card"`). Name an everyday object or action and give it a twist. Skip cast names, show titles, ranks, community terms, unexplained references and jargon. Move context into scene 2. Use sentence case and one or two lines, at most 16 characters each including spaces and punctuation. When `hookMode` is default `"spoken"`, the entire first line of dialogue must match the sticker; when `hookMode` is `"title-card"`, `scenes[0].line` speaks naturally under the title card and subtitles begin cleanly after frame zero. “Gift cards are homework.” works without knowing who ranked them.
2. **Make pure sculpted/irregular lettering (no rounded-rect card).** Only use `hookSticker` as an occasional visual accent (~1 in 4 posts). **Ban generic rounded-rectangle bumper stickers with a tiny corner icon.** Generate pure sculpted/die-cut lettering (frosting, neon tube, embossed tin lid, carved wood) or an irregular object silhouette via the [native image provider order](../../../../docs/assets-and-media.md#native-image-provider), ideally 1536×768 with a tight margin. Keep the prompt and export with the draft. Example prompt:

   > One wide 2:1 die-cut vinyl sticker on true transparency. A red gift card with a small bow at one end. Print exactly “Gift cards are” above “homework.” Make both lines huge, thick and equally readable, simple open letterforms in warm ivory against deep red. Let lettering fill almost the entire face. Clear word spacing, strong dark keyline, clean white cut edge. Keep the bow small and outside the letters. No other text, logos, characters, busy patterns or background.

3. **Measure the type.** On the source PNG, measure the smallest ordinary lowercase body (such as the height of an “o” on the smaller line) in pixels, excluding outlines, shadows, ascenders and descenders. Use the main body of a digit or capital for a line without lowercase. Supply that actual measurement as `minLetterHeightPx`. The number below is illustrative. Copy the visible lines exactly into `lines`.

   ```json
   {
     "hookHeadline": "Gift cards are homework.",
     "hookSticker": {
       "path": "./gift-card.png",
       "lines": ["Gift cards are", "homework."],
       "minLetterHeightPx": 180
     }
   }
   ```

4. **Check before voicing.** Run `npm run anim:create -- --lesson tmp/anim-next/lesson.json --silent --check` with the sticker attached. The renderer trims transparency and fits the art proportionally inside x=120–900, y=460–900 at 1080×1920. Visible width must reach 720px without upscaling. Aim for 100–110px letter bodies after placement, minimum 90px (10px at 120px tile width). If small, shorten the line, enlarge the type or simplify the prop. Never count the outline or inflate the measurement. Reserve scene 1 for the sticker. Older examples without art can still rehearse silently.
5. **Block queueing on the phone proof.** Read `checks/hook-120x160.png` (profile grid), `hook-120x150.png` and `hook-120x120.png` at actual size without zoom or sound. Every word must read immediately, including small connecting words. Verify spelling and punctuation against the audio and script, high contrast, clean edges and no overlap with faces, antennae or controls. Inspect the full frame, mid-hook, last hook word and first body phrase for a clean handoff. The CLI checks declared measurements and copy, so visually check the actual pixels. Fix failures and repeat before queueing.

## Scene fields

| Field | Values | Notes |
| --- | --- | --- |
| `line` | Spoken text | The lines joined are the soundtrack |
| `speaker` | Cast id or `narrator` | Default: the host. Each speaker uses their own voice from `cast.json`; only the speaker's mouth moves; the narrator is off screen |
| `focus` | Cast id, `all`, or `bachelors` | Who the camera frames. Default: everyone in a `two` shot, otherwise the speaker. `bachelors` frames all `podium-*` marks together |
| `act` | `{ "<cast id>": { pose, face, react, gesture, acting, look, turn } }` | Direction for other characters in this scene. The scene's own `pose`, `face`, `react`, `gesture`, `acting`, `look` and `turn` go to the speaker (or the host when the narrator speaks). Face, reaction and gesture words still count words of this scene's line |
| `description` | One sentence | What the scene shows; stored as the reel's scene prompt |
| `shot` | `wide`, `two`, `two-angled`, `medium`, `close`, `extreme`, `low`, `high`, `hero-low`, `wide-close`, `angle-left`, `angle-right`, `dutch`, `security`, `over-shoulder`, `worm`, `eyes` | Original 7 framing presets, 7 angled/wide-lens comedy shots and 3 story shots: `over-shoulder` (on the speaker past the listener; picks its own side), `worm` (floor level, FOV 48°: small characters look enormous), `eyes` (just the eyes, for one beat of a stare). The angled ones: `hero-low` (low 3/4, FOV 38°, subtle roll), `wide-close` (FOV 44° confession close-up), `angle-left`/`angle-right` (3/4 orbit ±19°), `dutch` (FOV 40° + 5° tilt), `security` (high FOV 44° cam), `two-angled` (3/4 ensemble/desk opener). Optional per-scene overrides: `angle` (-32..32°), `roll` (-11..11°), `fov` (20..54°), `zoom` (0.5..1.8× multiplier), `lift` (-1.0..1.5) |
| `move` | `cut` (default for a new idea), `glide`, `push-in`, `pull-out`, `crash`, `orbit`, `crane`, `drift`, `whip`, `dolly-zoom` | Scene 1 always opens on its shot. What each one says is in [Camera moves](#camera-moves). Crash opens wide and rams into the shot in a fifth of a second with a jolt: for the scene that is the reaction to a bombshell. Glide eases there in half a second; push-in and pull-out creep across the whole scene. On a two-shot, a pull-out opens on the plain two-shot and eases wider, so outer claws never start cropped |
| `punch` | `{ "word", "zoom" }` | A crash zoom on one word of the line: the camera rams in (`zoom` 1.1 to 2.2, default 1.45) with a jolt and holds there. One per short, on the word the joke turns on |
| `cuts` | `[{ "word", "shot", "focus", "move" }]` | New shots during the line, each on a word (1 or later, in order). `focus` can be a listener, for their reaction. With neither `shot` nor `focus` it comes in tighter on the same person. `move` is `cut` (default), `drift`, `push-in` or `crash`. An empty list holds the one shot. Not with `punch`, monitors, clips, B-roll or an `overlay` |
| `walk` | `{ "to", "word", "seconds", "style" }` | The subject walks to a mark (`left`, `center`, `right`) or off stage (`off-left`, `off-right`), starting on `word` (or as the scene starts). `style` is `forward` (default) or `sideways`. Also in `act` for other characters. See [Walking](#walking) |
| `frame` | `center`, `left`, `right` | Where the subject sits in frame; left or right leaves room for the eye to rest |
| `pose` | `rest`, `wave`, `cheer`, `flex`, `think`, `point`, `shrug`, `victory`, `ready`, `strut` | The host blends into it over about half a second. `think` holds a claw over the mouth, so it is for listeners only (the check rejects it on a speaker) |
| `react` | `[{ "kind", "word", "side" }]` | `word` is the 0-based word of this scene's line it lands on; `side` (`1` = viewer's right, `-1` = viewer's left) picks the claw (or, for `doubletake` and `recoil`, the side the thing is on — defaults toward the gaze/partner when omitted). See [Reactions](#reactions) |
| `face` | A face name, or `[{ "face", "word" }]` | The expression the character wears: lids, brows and antennae blend to it in about a quarter of a second (at once on a cut). It carries over into later scenes until changed; `own` goes back to the character's own. A list changes face on words of the line. See [Faces](#faces) |
| `gesture` | `[{ "kind", "word", "side" }]` | Hand-placed talking gestures (below), each landing on a word. Any here replace the automatic acting for that character in this scene |
| `acting` | `auto`, `calm`, `none` | Overrides the lesson's `acting` for this character in this scene. `none` for a frozen beat (a stunned pause), `calm` for a quiet line |
| `look` | `camera` (default), `other`, `<cast id>`, `left`, `right`, `down`, `up`, `wander` | `<cast id>` (e.g. `"sol"`, `"vera"`) or `other` looks directly at that character (`other` targets the current speaker or active dialogue partner and turns the body slightly toward them). `left` and `right` are **viewer-relative** (`left` looks toward the left edge of the screen); in multi-cast dialogues prefer `<cast id>`, `other`, or `camera`, avoid `wander`, and never point an edge character toward empty space (`lessonProblems` rejects `left` when nobody is to the character's viewer-left, or `right` with nobody to their viewer-right) |
| `turn` | Degrees | Turns the whole character (positive turns toward the viewer's right, negative toward the viewer's left); small values (10 to 25) add life to a static shot |
| `spin` | Degrees per second | Slow turntable, for a "look at this" beat |
| `backdrop` | Image path | Overrides the lesson backdrop for this scene (swapped on the 3D back plate at the scene cut) |
| `overlay` | Image path | A full-frame 1080x1920 transparent PNG over this scene, above the characters (a greeting title on a holiday sign-off, or a painted gag prop). Keep it clear of faces and the body subtitle band (`y 1420` standard / `y 1060` monitor lanes) |
| `monitorImage` | `{ path, label? }` | A 16:9 image exhibit (native image gen graphic, chart, etc.) displayed inside the `podcast-studio` studio monitor (`960x540` at `(60, 304)`) while the cast continues speaking below it. Not allowed on scene 1 or combined with other monitor/B-roll fields; keep `path` outside `public/` and `src/` and `label` <= 90 chars |
| `forumCard` | `{ kind: 'post' \| 'reply' \| 'versus', ... }` | Programmatic dark-HUD Moltology forum card (`post`, highlighted `reply`, or 2-column `versus` debate) rendered cleanly inside the `podcast-studio` monitor (`960x540` at `(60, 304)`) while the cast speaks below it. Not allowed on scene 1; scout threads and preview cards via `npm run anim:forum` |
| `monitorVideo` | `{ path, start?, loop?, label? }` | Muted 16:9 B-roll clip (e.g. Gemini Omni 1.2) looped inside the `podcast-studio` monitor (`960x540` at `(60, 304)`) while the cast continues speaking and reacting below it. Not allowed on scene 1; `path` must stay outside `public/` and `src/` |
| `brollVideo` | `{ path, start?, loop? }` | Full-screen 9:16 muted cutaway clip (e.g. Gemini Omni 1.2) played while the cast talks over it (`groundingReport` skips `brollVideo` scenes and cuts cleanly back to studio on the next scene). Allowed on any scene; `path` must stay outside `public/` and `src/` |
| `sfx` | `[{ sound, at?, word?, delay?, volume? }]` | Timed studio/game-show sound effects (`game-show-sting`, `applause-short`, `audience-ooh`, `audience-laugh`, `buzzer`, `ding`, `match-chime`, `record-scratch`, `drumroll-short`) mixed cleanly over the dialogue (`at`: `'start'` or `'end'`, `word`: 0-based word index, `delay`: seconds, `volume`: `0.05..2.0`) |
| `sourceClip` | `{ path, start, duration, attribution, ... }` | Reaction-only YouTube clip (`1.5s–9.5s`) shown inside the `podcast-studio` monitor while the cast watches silently (`line: ""`) |

Word indexes count words as the voice does: hyphenated words split ("check-in" is two words) and "moltology.org" is one.

## Acting

Characters act on their own unless told not to, so nobody stands frozen through a line. The automatic pass (`actingCues` in `scripts/lib/character-animation/lesson.ts`) works from the voice's word timings, and the same lesson always acts the same way:

- **The speaker** gestures on stressed words (long words, numbers, anything said with "!"), at most one every 1.25 seconds (2.4 when `calm`): a `beat` of a claw, `open` (both claws out: "here is the whole idea"), `offer` (a claw held out to the other character), or a `shift` of weight. A sentence ending in "?" gets a head `tilt`. Close shots use smaller gestures, mostly head moves.
- **Some words have their own gesture**: a claw to the chest on "I" or "my" (`me`), a `shrug` on "maybe" or "whatever", a `dismiss` on "fine" or "anyway", a `whisper` on "secret", a `pump` on "finally" or "yes", a flat `stop` on "wait".
- **Listeners** `nod` at the end of most sentences, `tilt` at a question and now and then shift their weight or bring a claw to the `chin`. When the camera cuts to a listener they react, and sometimes catch the viewer's eye.
- **Eyes leave and come back.** At a breath inside a line the speaker glances away to find the next words, then looks back as they arrive.
- **The body talks too**: a breath in before each line, weight settling on one leg and then the other, and the head finding a new angle on each stressed word.
- Nothing automatic lands within about a second of a hand-written reaction, gesture or pose change, so direction always wins.

- **"No" and "you".** A speaker usually shakes its head on a word that says no ("no", "not", "never", "can't", ...), and now and then points a claw on "you": at the other character in a dialogue, at the viewer otherwise.

Hand-placed `gesture` kinds: `beat` (emphasis on a word), `open` (a big idea or a list), `offer` (giving the other character something: an answer, a turn to speak), `tilt` (a question, doubt), `nod` (agreeing), `shift` (a change of thought), `point` (a claw straight out at someone on that side), `jab` (a claw at the viewer: "you"), `headshake` ("no"), `stop` (claw up, flat: "stop right there"), `clap` (claws clack together twice: a win, "perfect"), `wave` (hello or goodbye; pair it with an exit), `shrug` (both claws up: "who knows"), `me` (a claw to the chest), `chin` (a claw to the chin, thinking; for listeners, it sits by the mouth), `dismiss` (waves it away), `whisper` (a claw beside the mouth, leaning in), `pump` (a quick win). `side` 1 is the character's own left claw (the viewer's right when it faces the camera). Use a reaction instead for anything bigger than a gesture (surprise, a win).

Pose changes roll out from the body to the claws (shoulder first, pincers last), and every gesture winds up slightly the other way before it hits, which is what makes the motion read as drawn rather than stiff.

## Faces

Every character is built wearing its own expression from the creator. A `face` swaps it while the video plays, which is what makes a close-up land: the line says one thing, the face says another.

| Face | Reads as | Use it for |
| --- | --- | --- |
| `deadpan` | Heavy lids, flat brows, antennae a touch flat | The unimpressed straight man; the beat before a hard cut |
| `skeptical` | One brow up, eyes narrowed | "Really?" A listener hearing a bad idea |
| `delighted` | Happy eyes, small open grin (while quiet), antennae up | A listener loving it; the payoff |
| `shocked` | Wide eyes, a small round open mouth (while quiet), antennae shot up | The reveal landing on a listener |
| `sad`, `worried` | Brows tipped up in the middle, antennae drooping | Defeat, dread |
| `angry`, `focused` | Brows down, lids lowered | Indignation, determination |
| `smug`, `wink` | One brow cocked / one eye shut | Being right; letting the viewer in on it |
| `open`, `relaxed`, `chill`, `cheerful_squint` | The creator's everyday looks | Resetting to a mood |
| `furious` | Brows slammed down, eyes hard | Rage out of all proportion to the problem |
| `scared` | Eyes huge, brows high, antennae back | Real fear of something small |
| `disgusted` | One eye pinched, mouth pulled aside | A smell, a bad snack, someone's opinion |
| `pleading` | Big soft eyes, brows tipped up | Begging, puppy eyes |
| `sly` | Half lids, a sideways smile | A plan nobody asked for |
| `own` | The character's own expression | Back to normal |

A face's mouth only shows while the character is quiet, so speech is never held open. Faces are the cheapest acting there is: give every listener in a two-shot a face, and change the speaker's face on the word that turns the line.

## Reactions

| Reaction | What happens | Use it for |
| --- | --- | --- |
| `snap` | A claw snap | Emphasis |
| `poke` | A startled little jump, gasp | Surprise, a twist |
| `equip` | Looks itself over | "Check yourself" |
| `celebrate` | Cheer and two hops | The win |
| `doubletake` | Glances at the thing, looks away, then snaps back wide-eyed with a jolt | Hearing something absurd a beat late. `side` is where the thing is (toward the other character) |
| `jawdrop` | Jaw falls open and hangs, eyes wide, claws slack, antennae shoot up then wilt | Disbelief that needs a second to sink in |
| `sigh` | Big breath in, then a full-body slump, lids half shut, antennae drooping | Defeat, patience running out |
| `laugh` | Head bobs on each "ha", squeezed eyes, wide grin, body bouncing | A listener cracking up (keep it on a listener: it holds the mouth open) |
| `recoil` | Leans and slides away, claws up between, wince | Disgust, a bad smell, a terrible idea. `side` is where the thing is |
| `facepalm` | One claw up to the eyes, head drops into it, slow shake | Second-hand embarrassment. Best on a listener: the claw covers the face |
| `eyeroll` | The eyes go up and all the way round, the head lolling after them, then a flat look back | Having heard this before |
| `gasp` | A sharp breath in, claw to the shell, everything held, then let out | Scandal |
| `sideeye` | The head stays, the eyes slide over and hold | Judging someone beside them. `side` is where they are |
| `leanin` | Leans toward the viewer, eyes wide | Looking closer, or sharing something it shouldn't |
| `cringe` | Claws drawn in, teeth set, eyes screwed up, head turning away | Watching someone else get it wrong |
| `stare` | Head comes round to the camera, lids heavy, still, one slow blink | The deadpan look to the viewer before a hard cut |

Reactions are written by hand, never added by the automatic acting, because comic timing is the writer's call. One big reaction per scene reads; two on one character fight. A reaction on the last word of a sketch, followed by the hard cut, is the strongest button.

## Walking

By default, characters start **already in frame on their marks** — do not use `from` or walk characters onto the set at the beginning unless an arrival itself has a clear narrative or comedic reason. Never start a character off stage (`from: "off-left" | "off-right"`) or walking in while already speaking; `lessonProblems` rejects any character speaking while off stage or entering from off stage. When an arrival or move is genuinely needed:

By default a character walks like a person: it turns to face where it is going and walks there heel to toe, hips rocking side to side with the steps, chest turning against the hips and claws swinging opposite the legs, then turns back to the camera (or whoever it was facing) as it arrives. `"style": "sideways"` keeps it facing the camera and scuttles it sideways like a crab, claws held up: save that for a crab joke. Either way the feet step in time and stay planted between steps; the middle legs tuck in on a forward walk and patter on a scuttle. A walk eases in and out, takes about a second per mark at a steady scuttle (`seconds` to change it), and anyone standing in the way is passed round the back. The camera frames where people end up, so an entrance walks into a shot that is waiting for it.

- **Intentional entrance (when the joke or story calls for it):** give the arriving member `"from": "off-left"` (or `"off-right"`) and have them walk in silently (`act.<id>.walk: { "to": "left" }`) while another character or the narrator speaks before the newcomer gets a spoken line. Never speak while entering from off stage.
- **Exit:** `"walk": { "to": "off-right", "word": 3 }` on the character's last on-stage line, then the hard cut. Pair it with a `wave` gesture or a `stare` from whoever is left.
- **Re-blocking:** walk to another mark mid-scene to change the picture without a cut.

The clipping check rehearses walks like everything else.

## Camera moves

Pick the move for what it says, and leave most scenes on `cut`.

| Move | What it does | Use it for |
| --- | --- | --- |
| `cut` | A new shot at once | The default for a new idea or a new speaker |
| `glide` | Eases over from the last shot in half a second | Staying in the same thought |
| `push-in`, `pull-out` | Creeps closer, or wider, across the whole scene | An idea landing; an ending. A two-shot pull-out never crops the outer claws |
| `drift` | Slides slowly past and never stops | A long line that would feel locked off |
| `orbit` | Swings about 20° round the subject | Someone sure of themselves; a small thing treated as grand |
| `crane` | Comes down from above and settles | Arriving somewhere; an opening after the hook |
| `whip` | Flicks over from the last shot in a fifth of a second, all blur | A comeback. The two shots join, so nobody's pose snaps |
| `dolly-zoom` | The subject holds still while the room falls away behind them | The moment of dread. Once in a video at most |
| `crash` | Opens wide and rams in with a jolt | The reaction to a bombshell |

Two loud moves in a short (`crash`, `whip`, `dolly-zoom`, or a `punch`) is plenty.

The painted background is sized for each shot and only changes on a cut, so a wide or angled shot never crops the scenery out of the others.

## Covering a line

A line over about 3.4 seconds gets a second shot on its own: at the best pause near the middle the camera comes in tighter, or, with someone listening and time for it, cuts to them for a beat and comes back closer. It leaves alone the first scene, walks, `punch`, monitor, clip and B-roll scenes, and any scene with a bigger `move`. Write `cuts` to choose the words yourself (put a listener's face on the word that hurts), `"cuts": []` to hold one shot because the stillness is the joke, or `"coverage": "none"` for the whole lesson.

## Picture styles

`"style"` finishes the whole 3D picture in one look. Titles, subtitles and monitor cards stay clean.

| Style | Look | Suits |
| --- | --- | --- |
| `natural` | The plain render: soft background on close shots, motion blur | Everything, by default |
| `stop-motion` | Moves on twos with no blur, a lamp that flickers slightly | Holiday specials, small domestic stories |
| `storybook` | Painted dabs and paper | Fables, Codex tales |
| `comic` | Ink lines, flat colour, printed dots | Hero poses, arguments, tier lists |
| `noir` | Hard black and white, grain | Interrogations, confessions, trivial crimes |
| `vhs` | Colour bleed, scan lines, a torn band now and then | Fake adverts, training tapes, "found" footage |

A style is a joke about the format, so give the script a reason for it and use one per video. Check that a costume's colour isn't the point before choosing `noir`. `--style <name>` tries one without editing the lesson.

## Direction report

Every run, `--check` included, prints the shot list and what looks flat (`🎥 Direction`), and saves it to `direction.json`: still shots over 4 seconds, two scenes cutting to the same framing, too few shot sizes, too many loud moves, speakers who keep one face, listeners nobody directed, and an ending with nothing on it. For non-`clip` scripts it also flags script-craft issues: cast names in drafts without `hookTitle`/`hookSticker`, empty clip bridges (`"Wait. Hear..."` / `"Hold on, let him finish"`), formulaic `"Team X / Team Y"` spoken poll closers, short spoken reaction openers jumping straight into clip 1 without `hookMode: "title-card"`, and overused `"Respect."` sketch closers. It is advice and never stops a render. Fix what is a weakness and leave what is a choice.

## Camera life

Held shots drift slightly, like a handheld camera (`handheld`, default on). `crash` moves and `punch` zooms jolt the camera on arrival and the jolt dies away in about half a second. Use them sparingly: one crash or punch in a short, on the turn of the joke, does more than three.

## Eyes

Eyes move like real eyes on their own: they dart to a new target in a couple of frames, the head turns after them, and a big change of look or a fast turn of the body carries a blink. A `look` change between scenes therefore reads as a thought, not a slide.

## Lip sync

Speaking characters use the classic animator's mouth chart (Preston Blair, the Hanna-Barbera set) in the nine-letter form Rhubarb Lip Sync writes plus four of our own, drawn in the character's own style (`src/lib/avatar3d/mouth-shapes.ts`): X rest (the character's own drawn mouth), A lips pressed (M, B, P), B teeth together (most consonants), C open (EH), D wide open (AA), E round (OH), F pucker (OO, W), G top teeth on the lip (F, V), H tongue up (L), and I wide and narrow (EE), J pushed forward (SH, CH), R half round, T tongue at the teeth (TH).

The words are looked up sound by sound (`phonemes.ts`: an offline dictionary, our own list for in-world names, spelling for the rest), then lined up with the recording itself (`align.ts`), so each shape sits on its own sound. That also gives the true time of every word. The voice service only times whole phrases, so captions, gestures and faces used to land up to a third of a second out; they now follow the true times. Add a name to `OWN` in `phonemes.ts` if its mouth looks wrong.

If the audio doesn't fit the script well enough, the older route takes over. Its shapes come from [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) (free, offline), which listens to each voice take with its script. The renderer fetches it once into `tmp/tools/` (or set `RHUBARB_PATH`) and caches its answer next to each take (`voice/take-*.mouth-*.json`). Without it, and on silent renders, shapes are guessed from the spelling of each word over its timing. The render log says which was used (`👄 Mouth shapes from ...`).

The shapes then get an animator's pass, so each frame reads at phone size and speed:

- **Lead.** The mouth runs 2 frames ahead of the voice (`LEAD_FRAMES` in `scripts/lib/character-animation/lipsync.ts`). A mouth exactly on the sound reads late on screen.
- **Key shapes always show, and only where the script has them.** Lips meeting (A), top teeth on the lip (G) and the pucker (F) get at least one frame, two when the sounds around them can spare it, however short the sound. Rhubarb sometimes hears a close or an F that isn't in the words (a hard TH, a breath); an A or G with no word spelled with M/B/P or F/V/PH around it becomes teeth together (B) instead of twitching. Any other shape that would flash for a single frame between two ordinary ones holds the shape before instead. A one-frame opening between two closes ("mama") stays.
- **Pressed lips are a thin dark line**, not the character's resting smile, so a close mid-word never reads as a quick grin.
- **Size follows stress.** Each word gets a strength from its loudness against the take's typical word and from the word itself (little words light, long words and numbers heavier, `!` stronger). Stressed words open up to about a third bigger, little words smaller. The strongest words, no closer than about two thirds of a second apart, also get an accent: the head dips a touch and the brows lift on the loudest frame.
- **In-betweens only on big changes.** Wide open to shut, or a pucker to a grin, gets one halfway frame when the new shape holds long enough to land after it. Small changes snap. A lip close lands fully shut on its first frame.
- **Pauses.** A gap of up to about a third of a second inside a line relaxes the lips slightly apart. At the end of a line the last shape holds 2 frames, then eases shut over 3.
- **The face joins in.** The open mouth hangs like a jaw (its bottom edge travels more than its top), and wide-open vowels narrow the eyes a little.

All of this is drawn from the per-frame tracks in the timeline (`mouthBy`, `emphasisBy`, `accentBy`); `speechMouthTrack` in `src/lib/avatar3d/mouth-shapes.ts` turns them into the drawn mouth.

### Mouth check

`npm run anim:create -- --lesson <file> --mouth-check` renders the lesson again as face close-ups on whoever is speaking, with each speaker's current shape letter (and the sounds it stands for) at the top and the voice's waveform along the bottom (labels are drawn as images, so any ffmpeg build works), to `<out>/mouth-check/mouth-check.mp4`. Letters are shown on the frames they are drawn, so they sit 2 frames ahead of their sound in the waveform. Use it when a line looks off, or after changing anything in the lip sync. It reuses the cached voice takes. Run it on the Mac (about as long as the main render); in the cloud add `--silent --scale 0.5 --max-seconds 5`.

## Clipping check

Before any frame is drawn, `anim:create` rehearses the whole timeline in Node (a couple of seconds) and checks that no claw, arm or leg passes through its own body or through another character (`src/lib/avatar3d/collide.ts`). Each solid part is stood in for by spheres sitting inside it, so a hit means the parts really cross, not that they touch.

- During the animation itself, a claw that ends up inside something is swung out at the shoulder, and that push carries over from frame to frame and lets go slowly, so touching arms slide past each other instead of twitching.
- Automatic gestures that cause a crossing are halved, then dropped, until the rehearsal is clean (`🦾 Toned down N gestures`).
- A crossing left over comes from hand-written direction: a pose, a reaction or a turn. The run stops and lists each moment, for example `11.10s–11.33s: juno's clawR through kit's forearmL, 56% deep`. Fix it in the lesson (a different pose or reaction side for that scene, a turn away, a `close` shot on one character, or marks further apart), then run again. `--allow-clipping` renders anyway, for tests only.
- `npm run anim:create -- --lesson <file> --check` (add `--silent` for no voice) runs only the voice, plan and rehearsal: use it after every direction change. The report is in `clipping.json` in the output folder.

## Layout facts

- Output is 1080x1920 at 30 fps (or 1920x1080 for 16:9 long-form clips).
- Portrait `two` shots (`zoom: 0.56`, `lift: 0.52` on standing sets, `0.65` in `podcast-studio`) and `two`/`wide` camera tilts (`0.10–0.11` rad) anchor cast feet in the lower floor zone (`~71%` down) so characters stand on the painted floor rather than floating over walls; `anim:create` writes projected foot/plate metrics to `grounding.json` and per-scene stills to `checks/scene-NN.jpg`.
- Scripted clips render with `'scene'` lighting (backdrop-sampled upper sky/rim, floor bounce, key warmth, and exposure, with per-foot contact AO decals and baked AO for every cast member) instead of neon portrait studio rims.
- The [opening title](#opening-sticker) (`hookTitle`, default) or optional `hookSticker` clears Instagram's top-right Play icon and bottom Reels bar; `position: "lower"` sits inside the 3:4 & 1:1 grid crops above bottom chrome, while `behindCast: true` renders on a WebGL depth plane behind the cast. Smart Scene 1 lift scales automatically for tight shots (`hero-low`, `wide-close`, `dutch`), `lower`, and `behindCast` so heroes stay big. Scene 2 always cuts cleanly into its shot.
- Body subtitles use scene-aware safe lanes (`760px` max width to clear right-side IG/YT/TT action icons): `y=1420` (`DEFAULT_CAPTION_Y`, below faces/chests and above the `y=1500+` bottom chrome/watermark zone) on standard shots, automatically shifting to `y=1060` (`MONITOR_CAPTION_Y`) in the clean gap between the monitor (`y=288..920`) and seated hosts' heads on monitor/clip scenes (override per lesson with `captionY`).
- With a cast, everyone shares one key light; a set's lamp adds a warm pool. Marks stand at ±1.05 so two characters' claws have room to gesture without crowding each other; the two shot fits them, and a three-character cast fits too, but tightly.
- On a cut, a character whose pose changes opens the new shot already in it (no blend), so a limb never sweeps across the frame or through a neighbour at the cut. A glide still blends.
- The host's temperament (`lively` for Juno) drives breathing, sway, glances and blinks between cues. Talking adds the mouth shapes, a slow drift of the head, and a head dip with a brow lift on stressed words (see [Lip sync](#lip-sync)); the acting pass adds the gestures.

## Rendering

- Finished renders average 8 drawings per frame for motion blur, smooth edges and a soft background; below 0.75 scale it is 1. `--samples <n>` changes it.
- On the Mac, Chrome draws the 3D on the GPU. Expect well under a second per frame.
- On Linux (the cloud) it falls back to software WebGL at about 1.5 s per frame at half size, so use `--silent --scale 0.5` and `--max-seconds` for tests there.
- `ANIM_CHROME_ARGS` passes extra Chrome flags; `COMPOSITE_CHROME_PATH` picks the Chrome binary.
