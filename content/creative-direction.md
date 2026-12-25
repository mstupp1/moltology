# Moltology creative direction

Shared by every visual content skill: reels, Swipe Lab, carousels and single posts. The
[writing playbook](writing-playbook.md) decides what a piece says. This file decides what it
looks like, which story it belongs to, and whether a thumb stops for it.
[STYLE_GUIDE.md](../STYLE_GUIDE.md) still owns voice and bans; `BRAND_BIBLE.md` owns names and
lore. Where a skill gives a channel-specific number (reel subtitle size, slide count), the
skill wins.

A piece can have great artwork and still fail here. The usual misses are:

- text that looks fine at full size and turns to grey dust in the feed;
- a pretty scene where nothing is happening;
- the same hardhat lobster standing next to every topic;
- posts that never refer to each other, so the account reads as a stack of unrelated ads.

## 1. Series first

Every piece belongs to a standing series or is labelled a one-off. A series gives the
audience a reason to come back and gives each run a starting point, so nothing starts from a
blank page. Keep one-offs to at most one in four pieces.

| Series | Promise to the viewer | Formats | Lead cast | Look | Accent |
| --- | --- | --- | --- | --- | --- |
| **Field Notes** | Nell Quill observes office humans like wildlife, deadpan, with one useful trick at the end | Nature documentary, observation played straight, day in the life | `lobster_nell_quill` as the field researcher, a human seen from behind or in silhouette | Documentary photography: natural window light, shallow depth of field, slightly cool grade | Cyan |
| **Shell Check** | A judge rates your habits and you laugh at yourself | Tier list, red flags, rate it, starter pack, myth vs fact, stop doing X | `lobster_vera_drift` as the unimpressed judge, `crab_bo_pebble` keeping score | Type-led, hard flat colour blocks, stamps and scores, high contrast | Crimson |
| **Ask the Oracle** | One letter, one dry observation and one thing the writer can do | [Weekly video mailbag](../.agents/skills/ask-the-oracle/SKILL.md) pairing the live 3D Core with rotating 3D cast character cutouts (`cast:render`) or short acted 3D clips (`anim:create`). Static advice decks remain on demand. | The app’s Synaptic Oracle answers in video alongside a rotating 3D cast character (`moss`, `nell`, `bo`, `kit`, etc.). | An illustrated hook (often with a 3D cast face), a cream letter above the listening Core, then sea glass against the deep. The Core turns toward its cast/prop illustration. | Amber |
| **The Molt Log** | A running workplace story with the same characters, one small win per episode | POV, fake group chat, expectation vs reality, story, before and after | The Log crew (section 2): the same three characters every episode | Illustrated deep-sea office, warm practicals, recurring set (the same desk, the same window, the same plant) | Lavender |
| **Codex Lessons** | One Codex passage turned into a fast 2-character comedy-conflict short (never a solo host lecture on social) | 18–24s animated conflict shorts ([animated-lessons](../.agents/skills/animated-lessons/SKILL.md)): immediate character friction in `codex-study` or `abyssal-court`, 1-sentence plain rule, hard punchline cut (`outro: "none"` default) | Rotating cast (`moss`, `sol`, `otto`, `cora`, `maris`, `nell`, `kit`), avoiding overused `juno`/`vera` when flagged by continuity | `codex-study` or `abyssal-court` set, warm lamp light, cast conflict front and centre | Amber |
| **Crab Logic** | Pure deadpan crab and lobster micro-comedy with zero productivity tips and a hard cut on the punchline (~50–60% core-pillar comedy on focus, work, AI/tech, and bad self-improvement; ~40–50% literal crab / everyday absurdism) | 12–18s 3D ensemble sketches ([benthic-comedy-shorts](../.agents/skills/benthic-comedy-shorts/SKILL.md)): Surface Confusion, Literal Crab Logic, Reef Breakroom Drama; zero cast names in viewer-facing copy | Rotating 2–3 cast ensembles (`bo`, `vera`, `otto`, `sol`, `nell`, `moss`, `kit`, `juno`) rendered by the site's 3D character code | Custom native-image-gen 9:16 backdrops + `scene.overlay` gag props, or permanent comedy sets (`reef-breakroom`, `surface-window`, `abyssal-court`, `reef-office`, `open-water`); fast cuts, no promo outro | Cyan |
| **Molt Pod** | Tight highlight clips from a podcast that sounds like two friends who actually do the practice: one honest clash, one sharp takeaway | Podcast highlight clips ([animated-lessons](../.agents/skills/animated-lessons/SKILL.md#molt-pod)): 18–24s (up to ~30s with a strong monitor exhibit) cut from "the episode", cold open on the best line, optional 16:9 `scene.monitorImage` exhibit or a costumed guest, `outro: "none"` | `crab_juno_marsh` and `lobster_vera_drift` host at the desk; guests rotate from the cast | The `podcast-studio` set: desk, broadcast mics on boom arms, studio headphones, optional `monitorImage` screen exhibit (`960×540`), warm practicals and lit emblem behind | Amber |
| **Molt Pod Forum** | Juno and Vera pull real Moltology forum threads and standout member replies onto the studio monitor, drop deadpan advice, and cut to quick visual gags | 20–36s mailbag & community spotlight shorts ([molt-pod-forum](../.agents/skills/molt-pod-forum/SKILL.md)): programmatic `scene.forumCard` (`post`, `reply`, `versus`) + optional 3–4s Gemini Omni 1.2 `brollVideo` / `monitorVideo` cutaway, direct thread URL CTA | `crab_juno_marsh` (`left`) and `lobster_vera_drift` (`right`), optional `center` guest (`moss`, `otto`, `maris`) | `podcast-studio` set with dark-HUD `forumCard` inside the `960×540` studio monitor, cutting full-screen for optional Omni B-roll | Cyan |
| **Molt Pod Reacts** | Two podcast crustaceans react deadpan to YouTube clips strictly inside the 4 core pillars: self-improvement, focus, AI, and tech (especially bad or over-engineered versions) | 28–36s tight studio reaction shorts ([molt-pod-reacts](../.agents/skills/molt-pod-reacts/SKILL.md)): `hookMode: "title-card"` with clear Scene 1 setup, prefer 1 strong 4–9s source clip (2 max for a real twist), natural disagreement cut, stance-based caption question with zero cast names | `crab_juno_marsh` (`left`) and `lobster_vera_drift` (`right`) | `podcast-studio` set with 16:9 dark-slate/amber studio monitor card (`960×540`) above the desk | Amber |
| **MoltMatch** | Retro dating game show where one crustacean on a stool behind a divider wall asks three podium bachelors Moltology-meets-dating questions | 22–34s game-show shorts ([moltmatch-show](../.agents/skills/moltmatch-show/SKILL.md)): cold open question, Rule-of-Three answers ending with #3's spicy curveball, wide divider-wall reveal, host quip, studio SFX (`applause-short`, `ding`, `audience-ooh`, `buzzer`, `match-chime`) | `crab_juno_marsh` (`host`), `lobster_vera_drift` / rotating bachelorette (`stool`), `otto` / `sol` / `bo` (`podium-1..3`), plus gender flips | `moltmatch-stage` set: velvet cocktail stool, gold-framed frosted divider wall, 3 numbered buzzer podiums, overhead `MOLTMATCH` marquee | Crimson |
| **Abyssal Court** *(3D Format Lab)* | Otto sentences petty modern human habits in an underwater court | 15–22s trial banter ([benthic-format-lab](../.agents/skills/benthic-format-lab/SKILL.md)): hard cut on `"Guilty."` / 1–3 word verdict, optional verdict stamp `scene.overlay` | `crab_otto_basalt` (judge) + 1–2 cast members | `abyssal-court` set, warm brass banker's lamp & arched deep-sea windows | Amber |
| **Shell Check 3D** *(3D Format Lab)* | Vera and Bo argue over a spicy tier list or red-flag scorecard inside the podcast monitor | 20–30s 3D scorecard debate ([benthic-format-lab](../.agents/skills/benthic-format-lab/SKILL.md)): 16:9 native-image-gen tier card in `scene.monitorImage`, comment-bait disagreement | `lobster_vera_drift` + `crab_bo_pebble` | `podcast-studio` set with 16:9 `monitorImage` scorecard (`960×540`) | Crimson |
| **3D Field Notes** *(3D Format Lab)* | Off-screen wildlife narrator tracks active crustaceans investigating or reenacting human rituals with foreground prop exhibits | 18–25s deadpan nature doc ([benthic-format-lab](../.agents/skills/benthic-format-lab/SKILL.md)): narrator tracking active cast pantomime (walks, scuttles, physical comedy bits, optional spoken button) + foreground `scene.overlay` prop reveals | `lobster_nell_quill` (+ `bo` / `sol`) | Physically coherent room set (`reef-breakroom`, `open-water`, `surface-window`, or realistic Path A plate) + crisp foreground `scene.overlay` prop layers (never giant objects stuffed into blurred windows) | Cyan |
| **Claw Club** | A dance-floor joke told in six eight-counts | Instrumental EDM with a reluctant lead or delayed copycats | Rotating trio of lobsters and crabs | Beat-driven lights and tiled dance floor | Rotating |
| **Costumed Ad Parody** *(3D Format Lab)* | Cast dropped straight into a commercial archetype, played deadpan with zero reveal | 15–20s spoof ([benthic-format-lab](../.agents/skills/benthic-format-lab/SKILL.md)): Path A+ backdrop from [costumes.md](costumes.md) + optional `scene.overlay` prop | Rotating 2–3 cast ensembles | Costume backdrop (`costumes.md`) + matching set floor light | Coral |

Rules:

- **Name and number.** Record `series` and `episode` in the draft. For portrait 3D shorts keep
  them off the opening frame. Elsewhere show both small on the cover or first second ("Field Notes · 07").
- **Same cover system per series.** Each series keeps one cover layout (headline zone, where
  the character sits, the accent colour, the series tag). Covers change their scene and line,
  never their system. This is what makes the grid read as one account.
- **Callback.** Each episode carries one small callback to an earlier one in the same series:
  a prop that stays on the desk, a running joke, a character's habit, "last week the crab
  gave this a C". Record it as `callback`.
- **Rotate series.** Don't run the same series twice in a row on one channel unless it's a
  two-part story. Check the ledger (section 7).
- **New series.** Propose a new series only with three episode ideas ready. Add it to this
  table in the same change. Ask the Oracle video ideas include a forty-minute Christmas goodbye, wrapping the scissors and muting the family chat. Molt Pod started with: "Is a morning routine just a phone with
  extra steps?", "The energy drink rep" (a can-costume guest pitches, the hosts talk them down to
  a noon reset) and "Vera rates Juno's to-do list". Codex Lessons started with: the Daily Shedding Routine (SCR-030),
  the Nightly Molt Audit and the Isolation Protocols. Crab Logic started with: Walking Forward,
  Six Alarms, and The Cold Box. Molt Pod Forum started with: "Renaming the Draft Instead of Writing" (Advice Desk + Omni cutaway), "The Reply That Ended the Thread" (Top Reply Spotlight), and "5 AM Alarm vs Sleep-First" (Two Replies, One Winner). MoltMatch started with: "2 AM Buzzing Phone Test", "47 Open Tabs Red Flag Check", and "Early Buzzer on Bachelor 2".

### Costumes

Any series can wear one of the benefit-page [costumes](costumes.md) for an episode: a Shell Check
tier list in the can look, a Molt Pod guest from the seminar, a Field Notes cover set like a
lookbook. The series tag, cast and callback stay; the type, colours and props change. At most one
piece in three wears a costume, never the same costume twice in a row, and every costumed piece
ends in the house look on the real feature. Record `costume` and `benefit` in the draft.

## 2. Cast

Characters are a cast with jobs, not stickers. [Character casting](character-casting.md) is the procedure for choosing them (story fit first, then recent usage); for a series, the table below is its established story cast and the first shortlist. A mascot appears because it does something
in the frame: reacts, judges, demonstrates, fails, wins.

All characters are the 3D content cast ([characters/README.md](characters/README.md)); render them with `npm run cast:render`.

| Character | Job | Running bit | Use for |
| --- | --- | --- | --- |
| `crab_juno_marsh` (Juno) | Host | Always lands on one thing to do today | Codex Lessons, explainers, default when nothing fits better |
| `lobster_kit_shallows` (Kit) | The new hire | Shy, asks what everyone wonders, often right | Codex Lessons, Molt Log viewpoint, learning |
| `lobster_nell_quill` (Nell) | Researcher | Takes earnest notes on mundane behaviour; has a footnote for everything | Field Notes, Codex quotes, Ask the Oracle |
| `lobster_vera_drift` (Vera) | The judge, the skeptic | Never impressed until the evidence is good | Shell Check, myth vs fact, hot takes |
| `crab_bo_pebble` (Bo) | Scorekeeper, comic relief | Holds up the chart at the worst moment; trips over the obvious lesson first | Shell Check, any real or in-world number, before and after |
| `crab_moss_tern` (Moss) | Calm elder | Answers chaos with one plain sentence | Ask the Oracle, rest and boundaries, payoffs |
| `lobster_sol_ember` (Sol) | The striver, the fixer | Solves the wrong problem with great intensity first | Molt Log, moltmaxxing, overwork jokes |
| `crab_otto_basalt` (Otto) | Veteran coach | Says one word where others say ten; rings the bell for breaks nobody takes | Molt Log, routines, training and discipline |

**The Log crew** for The Molt Log: Kit (the new hire, our viewpoint), Sol (the fixer) and
Otto (the routine keeper). Keep them in the same set and roles every episode.

Rules:

- **Cast names stay internal.** Cast names (`Juno`, `Vera`, `Sol`, `Otto`, etc.) are
  internal casting IDs, not viewer-facing copy. Keep them out of spoken lines, hooks,
  captions, and YouTube titles unless a gag genuinely requires a name (`allowCastNames: true`).
- **No default mascot.** Pick the character whose job fits the beat. A character next to an
  inbox joke with nothing to do is a badge, not a cast member.
- **Same character, same look.** Use the character's own 3D render every time (see
  [character casting](character-casting.md#using-the-3d-characters-in-artwork)). Pose, mood and
  angle change freely; the look never does.
- **The 3D characters, unchanged.** The character in the frame is the 3D render; image models
  paint the world around it and match its light, perspective and contact shadow. No sticker
  borders, cel outlines or redrawn characters unless the shot needs a pose the rig can't make
  (then the character's reference sheet is the identity reference).
- **Faces carry the joke.** Give each appearance an expression from the beat: deadpan stare,
  slow horror, smug calm, exhausted, triumphant. Record it in `characterRole`.
- **One main character per frame.** A second character only when they're reacting to the
  first.

## 3. Visual language

### Frame

- **One focal point.** The eye lands on one thing first: the character's face, the absurd
  object, or the headline. Decide which before prompting and say it in the prompt.
- **Fill the frame.** The main subject takes 40 to 60 percent of the frame. Small characters
  floating in a large empty sea read as wallpaper.
- **Caught mid-action.** Something is happening at the moment of the picture: a claw
  mid-swipe, papers mid-air, a mug tipping. Avoid standing, waving and posing.
- **Eye contact on covers.** On a cover, the character looks into the lens or directly at
  the thing the headline names.
- **Leave the type a home.** Plan the headline's zone (top third or bottom third) before
  generating and keep it calm: a wall, sky, shadow or desk surface, not busy detail.

### Shot list

Pick shots per frame or scene and record them in `visualDirection`. Vary at least two kinds of
shot across a deck or reel.

| Shot | Use it for |
| --- | --- |
| **Extreme close-up of the absurd object** (the 47 tabs, the calendar with barnacles) | Covers and hooks: the object is the joke |
| **Reaction close-up** (face fills a third of the frame) | The turn, the punchline, the judge's verdict |
| **Over the shoulder at desk level** | POV, Molt Log, anything the viewer should feel is theirs |
| **Top-down flat lay** | Starter packs, cheat sheets, before and after |
| **Wide establishing at depth** | Once per piece at most, to set the world; never the cover |
| **Split frame** | This or that, expectation vs reality, before and after |

For 3D video, [the lesson format](../.agents/skills/animated-lessons/references/lesson-format.md#camera-moves) has the camera moves, picture styles and direction report. In short:

- **Change the picture every 2 to 4 seconds,** with a new size, angle or person. Go wide to close as the pressure rises, and save the closest shot for the turn.
- **Cut to whoever the line lands on.** The listener's face usually holds the laugh.
- **One loud camera move for one loud moment.** A whip or a crash zoom on every line is the same as none.
- **A picture style needs a reason in the script:** noir for an interrogation over a missing snack, VHS for a fake training tape. One per video, and rare enough to be noticed.

### Light and grade

Each series has its look (section 1). Inside a piece, keep one light direction and one
grade on every frame, so the slides look like the same place on the same day. Use the
glowing navy abyss only for Field Notes wides and the Oracle's study. On every series,
avoid the default of a navy haze, cyan rim light and floating particles behind a panel.

### Brand colour

Navy `#01060e`, cyan `#00c3ff` and crimson `#ff453a` stay the brand. Each series adds its one
accent from the table. Use the accent on the series tag, the highlighted word and one prop.
Use no more than three colours that compete for attention on one frame.

## 4. Type for phones

Feeds show a 1080-wide post at about 390 points wide on a phone, so everything shrinks to
about a third. Sizes are CSS pixels on the 1x 1080-wide canvas the composite renderer uses.

| Role | Minimum | Typical | Words |
| --- | --- | --- | --- |
| Cover headline | 96px | 110–160px | 3–10 |
| Slide headline | 64px | 72–96px | Up to 12 |
| Body line | 40px | 42–52px | Up to 25 per slide |
| Labels, pills, series tag, URL, source | 30px | 30–36px | Up to 5 |
| Reel on-screen headline (1080×1920) | 80px | 88–120px | Under 14 |
| Reel subtitles | Per the reels skill (64px) | | 2–3 per card |

- **Total words.** At most 12 on a cover and 40 on any other frame, all text counted.
- **Weight and contrast.** Headlines in Space Grotesk bold (700) or heavier. Text needs at least
  4.5:1 contrast against what's behind it at every point. Over artwork, use a soft shade or a
  solid block behind it, not a glow.
- **Shorten, don't shrink.** When a line doesn't fit, cut words. Set `minSize` on every
  text layer that can auto-fit so the renderer can't shrink it below these minimums. The
  renderer warns when a layer can fall under them.
- **Portrait 3D video openings.** Default to the deterministic 6-style [`hookTitle` system](../.agents/skills/animated-lessons/references/lesson-format.md#opening-sticker) (`poster` with optional `behindCast: true` depth layering, `highlight-bars`, `editorial`, `podcast-chyron`, `notification`, `stamp`) paired with varied Scene 1 camera angles (`hero-low`, `wide-close`, `dutch`, `two-angled`, `security`, and `front-*`/`back-*` depth stagger). Keep custom sculpted `hookSticker` lettering optional (~1 in 4 posts) and ban rounded-rectangle bumper stickers with tiny corner icons.
- **For other formats, exact text goes through the renderer.** Headlines, lists, scripts and numbers are drawn
  by the composite renderer. The image generator may draw text that's part of the scene (a sticky note,
  a sign), and that text is decoration, never the message. Check it for gibberish.
- **One highlight per line.** One word in the accent colour, never a whole sentence.
- **Safe zones.** Keep text out of the outer 5 percent on feed posts. The profile grid
  crops to a centred 3:4, so keep cover text away from the top and bottom edges. On reels,
  the hook headline stays inside the safe box in the reels skill's production notes, and
  nothing sits in the bottom 20 percent or the right 12 percent, where the app's buttons sit.

## 5. Stoppers

Each cover or first second carries at least one stopper, recorded as `stopper` in the draft.
A good line isn't a stopper by itself; the picture also needs one.

| Stopper | Example |
| --- | --- |
| **Scale break** | A sticky note the size of a door; a tiny lobster under a giant inbox counter |
| **One wrong object** | Barnacles on a calendar; a bell on a laptop; a snorkel in a meeting |
| **Eye contact** | The judge crab staring straight into the lens, shield half raised |
| **Caught mid-disaster** | The mug tipping, the tower of files leaning, papers in the air |
| **A real number** | "47 tabs", "9:58 pm", "3 unread from 2023" set huge |
| **Colour break** | The accent colour on one object in an otherwise muted frame |
| **Unfinished pattern** | 4 of 5 boxes ticked; a ranking with the top slot covered |
| **Familiar format, wrong cast** | A tier list judged by a crab; a group chat between deep-sea workers |

Inside the deck or reel, add one small detail per frame that rewards a second look (a
sticky note with a dry joke, a calendar entry, a book title). Record the best one as
`easterEgg`; it's what people comment on.

## 6. Creative brief

Fill this before pitching, after reading the ledger. Put it in the draft as `creativeBrief`.

```json
{
  "series": "Shell Check",
  "episode": 4,
  "callback": "Vera's C-minus for 'quick question' from episode 2 is pinned behind the desk",
  "cast": ["lobster_vera_drift", "crab_bo_pebble"],
  "focalPoint": "Vera's unimpressed face, one claw raised",
  "shots": ["reaction close-up", "top-down flat lay"],
  "stopper": "Eye contact plus a huge 'D' stamp",
  "easterEgg": "The tier list's S row holds one item: 'logging off'",
  "accent": "crimson",
  "coverSystem": "Shell Check cover: headline top third, judge bottom right, series tag top left"
}
```

The writing playbook's pitch-three step happens inside this brief: all three pitches use the
same series unless a one-off is justified.

## 7. Continuity ledger

`content/social/instagram-post-history.json` and `instagram-reel-history.json` record
`series`, `episode`, `format`, `cast`, `stopper`, `callback`, `loudness`, `costume` and `benefit` from the
reviewed draft when a piece is queued. Before the brief, run:

```bash
npm run social:continuity
```

It prints the last pieces on each channel, the latest episode of each series, which
characters have been overused, and repeated hooks. Use it to:

- continue the series that is due, with the next episode number;
- pick a callback from the last episode of that series;
- avoid repeating a hook, format or lead character from the last three pieces on that channel;
- keep costumes to one piece in three and rotate them (the report warns).

## 8. Phone proof

Run it before queueing, after the writing playbook's boredom check. Make a contact sheet of
the finished frames, scaled so each frame is 390px wide (for reels, stills of frame zero, the
hook's last word and the outro), and judge that sheet. For portrait 3D shorts also inspect the 120px-wide sticker crops at actual size:

- [ ] The cover headline reads in under two seconds at this size, with no squinting.
- [ ] All body text is readable at this size. If you have to zoom, it fails.
- [ ] One focal point per frame; the eye knows where to go.
- [ ] The cover has a stopper you can name.
- [ ] Characters are doing their job and look like themselves on every frame.
- [ ] The frames look like one place: same light, grade and accent.
- [ ] The cover system and any series tag match the earlier episodes, so it would sit in the grid
      next to them without looking like it came from another account.
- [ ] Hide the text: every frame still shows something happening.

Fix every "no" with a targeted change (cut words, re-crop, regenerate one frame, swap the
character), then make the sheet again. Save it beside the draft as `phone-proof.png`.

## 9. What each skill adds

Active automated social distribution runs exclusively on 3D character video (`benthic-comedy-shorts`, `molt-pod-reacts`, `benthic-format-lab`, and `animated-lessons`) paired with native image generation for sets, backdrops, overlays, and `monitorImage` exhibits. Image-only social skills (`benthic-swipe-lab`, `instagram-carousel-creator`, `instagram-post-creator`) and Gemini Omni reels (`reels-and-shorts-creator`) are paused and retained for on-demand use only.

| Skill | Usual series | Notes |
| --- | --- | --- |
| [Benthic comedy shorts](../.agents/skills/benthic-comedy-shorts/SKILL.md) | Crab Logic | **Active (2×/wk · Tue & Sat 18:30 EST):** 12–18s pure 3D comedy (~50–60% core-pillar focus/work/AI/self-improvement, ~40–50% literal crab / everyday absurdism); zero cast names in viewer-facing copy, hard cut on punchline, cached seasonal permanent 3D sets or custom Path A 9:16 backdrops, `scene.overlay` gag props, dedicated comedy queue (`6b00c2052c18af30956c81c9`) |
| [Molt Pod Reacts](../.agents/skills/molt-pod-reacts/SKILL.md) | Molt Pod Reacts | **Active (2×/wk · Mon & Thu 18:30 EST):** 28–36s tight fair-use YouTube commentary locked to self-improvement, focus, AI, and tech (especially bad/over-engineered versions); `hookMode: "title-card"`, prefer 1 strong clip, natural disagreement cut, stance-based caption with zero cast names, dedicated queue (`6b0a417a494a7f556edd91b9`) |
| [Molt Pod Forum](../.agents/skills/molt-pod-forum/SKILL.md) | Molt Pod Forum | **Active (Lab / Sun rotation):** 20–36s community mailbag & top-reply spotlight on `podcast-studio` using `npm run anim:forum`, `scene.forumCard` (`post`, `reply`, `versus`), and optional Gemini Omni 1.2 `brollVideo`/`monitorVideo` cutaways |
| [MoltMatch](../.agents/skills/moltmatch-show/SKILL.md) | MoltMatch | **Active (1×/wk · Wed 18:30 EST):** 22–34s 3D dating game show on `moltmatch-stage` with stool, divider wall, 3 numbered buzzer podiums, `MOLTMATCH` marquee, timed studio SFX, and `/moltmatch` CTA |
| [Claw Club](../.agents/skills/claw-club/SKILL.md) | Instrumental EDM, dance and pose cutaways | **Active (Bi-weekly · Sun 18:30 EST, alternating with Molt Pod / Codex):** Produced Sat 09:00 EST via Moltology Claw Club (`6b220a2e375622287eccc272`) |
| [Benthic Format Lab](../.agents/skills/benthic-format-lab/SKILL.md) | Abyssal Court, Shell Check 3D, 3D Field Notes, Costumed Ad Parody | **Active (1×/wk · Fri 18:30 EST):** Weekly rotating 3D format experiment (~50–60% core-pillar premises + ~40–50% everyday/crustacean comedy, zero cast names) using native image gen (`monitorImage`, Path A/A+ plates, `scene.overlay`), dedicated Lab queue (`6b10f0a6904f9044c99cc13c`) |
| [Animated lessons](../.agents/skills/animated-lessons/SKILL.md) | Molt Pod, Codex Lessons | **Active (Bi-weekly · Sun 18:30 EST, alternating with Claw Club):** 18–24s comedy-first `Molt Pod` clips (`podcast-studio` + optional `monitorImage` or costumed guests) or 2-character comedy-conflict Codex shorts with `outro: "none"` (`6a84b7702421e968ac81f5bd`) |
| [Reels and shorts](../.agents/skills/reels-and-shorts-creator/SKILL.md) | Field Notes, The Molt Log | *Paused / on-demand only* (Omni AI video) |
| [Benthic Swipe Lab](../.agents/skills/benthic-swipe-lab/SKILL.md) | Shell Check, The Molt Log | *Paused / on-demand only* (image carousels) |
| [Carousels](../.agents/skills/instagram-carousel-creator/SKILL.md) | Ask the Oracle, Field Notes | *Paused / on-demand only* (image carousels) |
| [Single posts](../.agents/skills/instagram-post-creator/SKILL.md) | Any; lead magnets use Ask the Oracle | *Paused / on-demand only* (static single images) |
