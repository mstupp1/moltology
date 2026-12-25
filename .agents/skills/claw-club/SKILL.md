---
name: claw-club
description: Produce the weekly Claw Club instrumental EDM videos with the 3D cast, Lyria, beat-synced dance and music video cutaways. Use for Claw Club episodes, theme research, renders and authorized queue runs.
---

# Claw Club

Follow [shared prerequisites](../../../content/README.md), [casting](../../../content/character-casting.md) and [content worktree hygiene](../../../docs/content-worktree-hygiene.md). Claw Club runs bi-weekly on **Sunday at 18:30 America/New_York** (alternating weekly inside the unified Sat 09:00 T3 rotation task with `3D Molt Pod & Codex Shorts`: **Sun Dec 20 = Claw Club**, **Sun Dec 27 = Molt Pod & Codex**, etc.). This series has its own Zernio queue, `Moltology Claw Club` (`6b220a2e375622287eccc272`).

## Check the slot

Run `npm run social:continuity` and check the upcoming Sunday across both Sunday 18:30 queues (`6b220a2e375622287eccc272` and `6a84b7702421e968ac81f5bd`) and the history ledger before generating music. Skip if this Sunday is a Molt Pod / Codex week or is already covered on either queue. If the next slot is missing, unexpected or more than seven days away, stop and report it.

```sh
npx tsx -e "import { getNextQueueSlot, QUEUE_IDS } from './scripts/lib/zernio-client'; getNextQueueSlot(QUEUE_IDS.CLAW_CLUB).then(console.log)"
```

## Choose and render

Pitch three visual jokes. Rotate the lead, two backup dancers, wardrobe, lighting hue and EDM style. The movement should tell the joke with the sound off. A reluctant chaperone takes over a bass house drop. A laggy video call turns a liquid drum and bass lesson into a delayed canon. Try a synchronized warmup gone wrong over UK garage next.

**Choose a timely opening.** Before pitching, check the calendar for the actual Sunday slot, then run `npm run anim:trends -- "dance challenge #shorts"`. The separate short-video search uses YOUTUBE_API_KEY or an eligible GEMINI_API_KEY and saves a dated report in `tmp/claw-club/`. It samples US search results from the past seven days, up to 60 seconds long. Views per day help surface leads. A single high-view title cannot establish a trend. Check multiple independent creators before calling something viral.

Pitch a calendar joke, a challenge inspired by recent clips and a current-event or evergreen alternative. For TikTok or news, check original public posts or reliable reporting and verify dates. Record sources, check date and expiry in the working brief. Recheck before scheduling. Use a seasonal or evergreen idea when research is unavailable or the joke will expire. Keep the score, choreography and wording original. No celebrity likenesses or recycled audio.

Write a short opening that the dance answers. A holiday party gives Dad a reason to break his promise. “Who missed the beat?” invites a replay when the trio jumps in sequence. **Zero cast names in viewer-facing copy:** never put internal cast names (`Maris`, `Kit`, `Moss`, etc.) in the headline, caption, or YouTube title/description — describe who does what plainly so a stranger gets the setup in seconds 0–4. Match the cast, props and movement to the premise. Check the solo close-ups, footwork insert, landing shadows and final reaction at phone size.

Skip Fish voice and the lesson title. The renderer draws a condensed `Anton` poster headline with a soft scrim centered safely below Instagram's top-right Play icon and inside the 3:4 grid crop. Check that it reads at phone size.

1. Copy [the bass house example](../../../content/animation/examples/claw-club-dad.json) or [the drum and bass example](../../../content/animation/examples/claw-club-lag.json) to `tmp/anim-next/dance.json`. Assign a fresh id and episode. Replace or remove the example’s `holidayOrEvent` and `themeSource` (original URL) for the new brief. Use three cast IDs in lead, left, right order. Optional head and face gear use catalog keys. Write six shot descriptions for the archive. The `reluctant` lead joins on beat 17. In `copycat`, each dancer follows two beats late. `unison` is a tight crew number from the first beat, and in `battle` the crew throws down, the lead answers, then they finish together.
   Each routine is six eight-counts of moves. To choreograph your own, set `moves` to six of `shuffle`, `disco`, `floss`, `pump`, `wave`, `jumps`, `robot`, `vogue`, `stomp` and `twirl` (described in `scripts/lib/character-animation/dance-moves.ts`); the fifth must be `jumps`. Steps, turns and arms set off early so they land on the beat. An optional `style` gives the picture a look ([Picture styles](../animated-lessons/references/lesson-format.md#picture-styles)).
   Use `cutaways` for four-beat breaks starting at count 12 or 28 (count 0 is the opening). Choose a `location` of `rooftop`, `marquee` or `club`. Choose `action` from `cover` (album-cover poses), `paparazzi` (flex, then victory pose) or `strut` (walk out and back). Use at least one contrasting location in the weekly video. Return to the club on the beat. The camera moves the whole set. The headline and shared Moltology emblem stay fixed on screen.
2. Generate a custom backdrop for the club each week. Run `npm run anim:dance -- --episode tmp/anim-next/dance.json --art-brief` for one prompt per active location. Give the setting a visual joke that rewards a replay. Add separate artwork for a rooftop or marquee cutaway when it helps the story. Follow the [native image provider order](../../../docs/assets-and-media.md#native-image-provider), ChatGPT ImageGen first, then Antigravity. If neither is available, report it and use the built-in sets. Leave the performers, floor, headline and watermark to the renderer.

   Save and inspect each opaque square PNG, JPEG or WebP (at least 1024 pixels per side) beside the episode JSON. Add an `art` entry per generated location with the actual provider, relative file path and complete prompt. For example:

   ```json
   {
     "art": {
       "club": {
         "path": "club.png",
         "provider": "ChatGPT ImageGen",
         "prompt": "Square underwater holiday concert hall. Glowing jellyfish tangled in fairy lights over a distant city. Leave the lower center dark. No floor, performers, lettering or logos."
       }
     }
   }
   ```

   **Optional Omni loop.** When a moving detail helps the joke, animate one approved wall with the existing paid video generator. Give each episode a fresh output path because the CLI reuses existing files. For example:

   ```sh
   npm run video:generate -- "Locked camera. The jellyfish pulse gently in place and the fairy lights twinkle. Keep the skyline still. No cuts, lettering or new subjects." \
     --image tmp/anim-next/club.png --aspect 16:9 --duration 4 --resolution 720p \
     --no-upload --out tmp/anim-next/club-lights.mp4
   ```

   Inspect the center crop. Add `"motion": { "path": "club-lights.mp4", "model": "gemini-omni-1.2-flash", "prompt": "…" }` inside `art.club`, recording the exact prompt. The renderer uses up to six seconds of muted footage and plays it forward for eight beats and backward for eight. Choose reversible movement such as swaying kelp or pulsing lights. Check both turns and the return from each cutaway. If generation fails, the camera drifts or the movement distracts from the cast, omit `motion` and keep the still.

   Keep the source files and episode JSON with the working draft. The master render records the artwork details in `art.json`. Check that details survive the portrait crop, move with the zoom and leave the cast readable in side close-ups and after the drop.
   **Check the dance before paying for music.** `npm run anim:dance -- --episode tmp/anim-next/dance.json --click` renders a small preview to a metronome, free. Fix the choreography, framing and cutaways here.
3. Put the genre, BPM, instrumental-only requirement and musical gag in `prompt`. Run `npm run anim:dance -- --episode tmp/anim-next/dance.json --music-only` with GEMINI_API_KEY. This makes one paid Lyria request on a cache miss. Keep the prompt and id unchanged to reuse the audio. Stop on audio failure.
4. Inspect the returned MP3. Set `offset` in seconds to the first downbeat of the chosen 48 beats. For a reluctant lead subtract `16 * 60 / bpm` from the actual drop time. The examples' offsets describe the original takes. Measure each new generation and adjust bpm to the actual pulse. Run again with `--preview` instead of `--music-only`. Watch the full preview, check sync and inspect every cut.
5. Omit both flags to render the 1080×1920 master, `checks/frame-zero.jpg` (automatically attached as the YouTube Shorts thumbnail by `npm run reel:create`), and draft. If encoding was interrupted after all frames were drawn, use `--reuse-frames` with the same cast, timing and direction. The flag checks the timeline, image bytes, dimensions and frame count. Render fresh after renderer changes. Inspect `tmp/anim-<id>/final.mp4` for framing, contact, readable opening, lower-right emblem from opening through final frame, audio levels and payoff. Keep YouTube synthetic media enabled for generated music. Archive and queue only on an authorized production run.

## Archive and queue

For an authorized weekly run only, replace `<id>` with the episode id and inspect the dry run. Confirm Instagram, YouTube, and TikTok (`@moltologyhq`), the dedicated queue, the native first comment and YouTube synthetic media disclosure. Repeat with `--commit` in place of `--dry-run` once. The reel CLI archives the master to Drive before uploading locally to Zernio.

```sh
npm run reel:create -- --content-json tmp/anim-<id>/draft.json \
  --custom-video tmp/anim-<id>/final.mp4 --mascot none --cta-goal homepage \
  --queue-id 6b220a2e375622287eccc272 --dry-run
```

Verify the returned post with the repo Zernio client (`GET /posts/<postId>`). Check scheduled status, date, queue, first comment and platform options. Never use immediate publishing. If any result is uncertain, check the remote post and archive before attempting another upload. Preserve outputs on failure. Record the episode, sync the ledger and report the slot, post id, archive and commit.
