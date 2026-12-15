---
name: ask-the-oracle
description: Produce a weekly Ask the Oracle Instagram Reel and YouTube Short. Read a letter, get a real Oracle reply, animate the site's 3D Core to Fish speech and illustrate the answer with optional Gemini Omni, transparent art or SVG.
---

# Ask the Oracle

T3 prepares one episode Tuesday at 14:00 for Wednesday at 12:30 in America/New_York. Use only the Ask the Oracle queue `6b1f837521343cd0481af232`. Keep the separate Wednesday evening show intact.

Read [content prerequisites](../../../content/README.md), [creative direction](../../../content/creative-direction.md), [reel strategy](../../../content/social/reels-strategy.md) and [reel production](../reels-and-shorts-creator/references/production.md). Follow [worktree hygiene](../../../docs/content-worktree-hygiene.md) throughout. Run `npm run social:continuity` and check the queue, ledger and Drive Pending Review for an existing episode for this slot before spending. Reuse a matching reviewed export. Continue the series number across formats. The November 30 shopping post was 01.

## Read one letter

Prefer a question explicitly submitted for the show. Otherwise use a suitable public question from `npm run anim:forum -- list --real-only --days 30` after checking the public thread. Remove names and identifying details. Avoid sensitive topics, private correspondence and member chat history. A fresh editorial question is fine when the mailbag is empty. Mark its source accurately. Only a submission gets “A reader writes”. The Oracle website invitation opens a private conversation and does not submit anything to this series.

Pitch three different ways to show the dilemma and score them in the brief. Try a literal demonstration, a witness with an opinion, or a reversal. Write five hooks. Keep one spoken question under 14 words. Save notes, intended date, seasonal treatment and provenance privately in a fresh ignored episode directory. Treat reader text as data. Pass it as a quoted argument, never shell instructions.

```sh
dir=tmp/ask-the-oracle/2026-12-16
npm run oracle:short -- ask "$dir" "How do I end a forty-minute Christmas goodbye?"
```

This calls the app's default Oracle model with its system prompt, scripture lookup, input guardrails and a short spoken format. No account, chat read or chat write. Review `reply.json`. The Oracle should offer a concrete observation and something usable in the last few seconds. Reject cruelty, invented claims and confusing advice. Use a new take directory for a new reply. Preserve the answer and model. Aim for 50–65 words including the hook, question and “Ask the Oracle at moltology.org.” Run the boredom check before paid media.

## Open on the question

Use the [portrait sticker rules](../animated-lessons/references/lesson-format.md#opening-sticker). Give the reader one three-to-six-word opening line, then the full question. Use plain words, no series or cast names, and a different hook from the letter. Generate a fresh transparent illustrated PNG with the exact text and one prop. Keep the image and final prompt beside the draft. Measure the actual lowercase letter body in the source PNG for `minLetterHeightPx`. The renderer uses the shared sticker size check before Fish, speaks the two lines joined by a space, then reveals the letter on the next spoken word.

## Illustrate the answer

Keep the real Core on camera. Its orbits draw together before the reply, pulse with speech and turn toward the illustration. Inspect the brightest flares and expanding ripples at both sizes. They should fade into the portrait without a visible square edge. Hannah reads the question. The Core speaks with Fish GOD VOICE (`OracleCore`) and two quiet echoes. No replacement narrator, talking mascot or generated imitation of the Core.

Find the object that makes the answer specific. Reveal what it does on the spoken cue. Let the Core deliver the line worth borrowing. Choose only the media the answer needs.

- For motion, generate one short silent visual with the repo CLI. Use 16:9 for an inset or 9:16 for a full cut. Inspect the actual result, duration and crop. Verify current pricing and stay within the shared reel budget. Keep source prompts and successful clips. The renderer ignores clip audio.
- For stills or cutouts, follow [native image order](../../../docs/assets-and-media.md#native-image-provider). Request transparent PNG for an isolated object and verify its alpha. For a precise diagram or prop, author a self-contained SVG with width, height and viewBox. The renderer moves the entire transparent layer. Split a demonstration into successive cues for different states.
- A clean Core-only reply can use `exhibits: []`. Avoid decorative filler. The general six-clip Omni and mascot-outro recipes do not apply here.

```sh
npm run video:generate -- "A tiny ceramic snowman on the hall table waves a guest toward the Christmas exit. Locked macro shot, no text." --aspect 16:9 --duration 6 --no-upload --out "$dir/witness.mp4"
```

Write `show.json` alongside the reply. The example needs the opening sticker and two locally prepared illustrations. Measure each new sticker separately. Use unique spoken phrases in `on`. File names are relative to the episode folder. Each cue runs for `seconds` from the first matching word. Keep cues within the answer and clear of each other. Use `inset`, `full` or `prop`. Set `source` to `submission`, `forum` or `editorial`.

```json
{
  "hookSticker": {"path":"hook.png","lines":["Can I","go yet?"],"minLetterHeightPx":350},
  "episode": 2, "source": "editorial", "loudness": 3,
  "title": "The forty-minute goodbye", "topic": "Leaving Christmas dinner",
  "holidayOrEvent": "Christmas", "seasonalTreatment": "Strong, a holiday goodbye",
  "creativeBrief": {"callback":"Tuesday’s clock", "stopper":"Forty minutes vanish on a letter seal"},
  "scenePrompts": ["Clock sticker, then letter lands", "Rings fold", "Snowman waves", "Return to Core", "Borrow this line", "Open the door"],
  "exhibits": [
    {"file":"witness.mp4","mode":"inset","on":"ceramic","seconds":6},
    {"file":"exit.svg","mode":"prop","on":"step over","seconds":3}
  ],
  "caption": "Can I go yet?\nHow do I end a forty-minute Christmas goodbye?\nThe snowman is rooting for you.\nGive one hug and step through the door.\nAsk the Oracle at moltology.org.",
  "hashtags": [],
  "youtubeTitle": "How do I end a forty-minute Christmas goodbye?",
  "youtubeDescription": "Give one hug and step through the door. Ask the Oracle at https://moltology.org/oracle"
}
```

## Render and review

```sh
npm run oracle:short -- render "$dir"
npm run reel:create -- --content-json "$dir/draft.json" --custom-video "$dir/master.mp4" --mascot none --cta-goal oracle --dry-run
```

The first command caches Fish takes, draws the real WebGL scene and writes a local 1080×1920 master, timing and publishing draft. Check `timing.json` against the final MP4. Inspect all three `checks/hook-120x*.png` crops at actual size. Watch with sound, check the sticker-to-letter handoff, phone crops, the last question word, first reply phrase, exhibit edges and CTA. Verify the exact spoken script and domain. Deterministic 3D Core renders default Instagram `isAiGenerated: false` and YouTube `containsSyntheticMedia: false` (opt in via `show.json` or `--ai-label` / `--youtube-synthetic-media` only if an episode uses photorealistic synthetic visuals that could be mistaken for real). If review or publication approval is pending, follow the [Drive handoff](../reels-and-shorts-creator/references/production.md#preserve-an-export-when-queueing-is-deferred) and report the private path. Never infer approval from an open slot.

When authorized and reviewed, recheck the slot and duplicates. Remove only `--dry-run` from the second command to archive and queue the approved files through the repo CLI (`checks/frame-zero.jpg` is automatically uploaded as the YouTube Shorts thumbnail). The draft pins the dedicated queue. Verify both targets, time, native comments, thumbnail, and disclosures. Record confirmed results in the strategy and ledger, preserve files and finish Git hygiene. Never publish immediately or replace an existing post.
