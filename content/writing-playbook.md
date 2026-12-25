# Moltology writing playbook

Shared by every content skill: reels, Swipe Lab, carousels, single posts, blog dispatches
and YouTube scripts. [STYLE_GUIDE.md](../STYLE_GUIDE.md) still owns the voice, bans and
formatting; this file is how to make that voice worth watching or reading. Each skill
adds its own formats, lengths and CTA rules on top.

A piece that follows every rule and bores the reader has failed. When two drafts both
pass the rules, ship the one people would send to a friend.

## 1. The loudness dial

Set a loudness from 1 to 5 for every piece and record it in the draft as `loudness`.

| Level | Sounds like | Default for |
| --- | --- | --- |
| 1 Quiet | Calm, plain, one dry aside at most | Utility copy, onboarding, help |
| 2 Warm | Deadpan narrator, specific, a few quiet laughs | Blog dispatches, YouTube long-form |
| 3 Loud | A clear comic premise, punchy lines, a light roast | Reels, carousels, single posts |
| 4 Very loud | Escalating bit, big claims played straight, fast turns | Swipe Lab, meme formats, reels testing a bold format |
| 5 Unhinged but kind | Fully absurd premise, committed all the way | Rare, one-off experiments |

Turning it up means sharper premises, stranger specifics and faster rhythm. It never means
more lore vocabulary, shouting in captions, or meanness.

- **Commit to the bit.** Deadpan and sincere, never winking (STYLE_GUIDE BAN 6). The
  narrator believes every word.
- **Absurd specifics.** "The 47 tabs." "A meeting that attached itself in 2023." "Your
  to-do app has a to-do list." Invent office-life details freely; never present an
  invented number as a real result.
- **Roast the habit, not the person.** Light roasting is approved: "your 47 tabs are a cry
  for help." The reader is in on the joke. Never roast bodies, health, money, jobs, or
  anything a struggling person can't change by Friday. If a line would sting someone on a
  bad day, move the target from the person to the object.
- **Lore is seasoning.** At most two Moltology terms in a short piece, each one doing a
  job the plain word couldn't. The humor comes from the observation, not the vocabulary.
- **No recurring catchphrases.** Each piece earns its own lines. Don't carry slogans,
  sign-offs or stock bridges from one piece to the next (see the cut list).
- **Cast names stay off-camera.** Character names (`Juno`, `Vera`, `Sol`, `Otto`, `Bo`,
  `Nell`, `Moss`, `Kit`, `Maris`, `Cora`) are internal casting IDs, not viewer-facing copy.
  Default to zero cast names in spoken lines, hooks, captions, and YouTube titles —
  address each other directly (`"Relax"`, `"You're wearing..."`), describe roles plainly
  (`"the host"`, `"the judge"`, `"the crab in the elf suit"`), and write caption questions
  around stances instead of `"Team Vera or Team Juno?"`. Only set `allowCastNames: true`
  when a gag genuinely requires a name.
- **Plain English before ocean flavor.** Name or visibly show the real-world object,
  app, or habit first so a newcomer registers the premise immediately, then layer
  crustacean logic on top.

## 2. Hooks

The first line, frame or second is most of the piece. Write five candidates and keep the
strongest. A hook names something concrete (an object, a time, a number, a place, a
sentence someone actually says). "Productivity tips" is a topic; "the 47 tabs" is a hook.

Proven shapes:

- **The callout:** "Your calendar has a barnacle problem."
- **The POV or moment:** "POV: you said 'quick question' 40 minutes ago."
- **The observation played straight:** "Here we observe the human, moving one task to tomorrow."
- **The ranking:** "Ranking ways to avoid one email."
- **The hot take:** "Unpopular opinion: your morning routine is too long."
- **The challenge:** "Which deep-sea worker are you?"
- **The steal:** "Steal these 6 lines for saying no."
- **The confession:** "'Work on report' has been on your list since September."

Avoid: mystery-object hooks ("The note you kept"), thesis statements ("Focus is a
practice"), lore openers ("Terrestrial hardware is hitting thermodynamic limits"), and
questions nobody asked ("Ever feel tired?").

## 3. Keep them going

- **Open a loop early and close it late.** A count, an escalation, a ranking, a before and
  after, a reveal. The best item or the punchline goes near the end, never second.
- **One beat per unit.** One joke or idea per slide, scene or paragraph. If it needs two,
  split it or cut one.
- **Turn once.** Halfway through, something changes: the bit escalates, the narrator
  breaks the pattern, the lobster does the thing the human wouldn't.
- **Earn the keep.** Somewhere there is a line worth saving or sending: a usable script, a
  swap, a cheat sheet, or an observation precise enough that someone tags a friend. The
  useful tip is the payoff, not the announcement.
- **Show, don't bridge.** Skip connective lines that announce the turn ("Below, a lobster
  shows another way") or stall before a clip ("Wait. Hear what he says next."). Cut
  straight to the action or state the escalation directly.

## 4. Pitch three, build one

Before drafting, write three concepts, each in a **different** format from the skill's
library, with the hook, a one-line summary and the keep or share trigger. Score each from
1 to 5:

| Score | Question |
| --- | --- |
| Stop | Would the first line or frame make someone stop? Is it a specific moment, not a topic? |
| Laugh | Is there at least one line someone would screenshot or say out loud? |
| Pull | Does each beat make the next feel necessary? |
| Keep | Is there something concrete to save, or precise enough to send to a friend? |
| Fresh | Is the format and angle different from the last five pieces in this channel? |

Build the highest total. A concept under 3 on Stop or Laugh gets rewritten before it can
win. Record all three pitches, their scores and the winner in the draft as `pitchScores`.

## 5. The boredom check

Run it on the finished draft, and again on the finished render where there is one. Answer
honestly; fix every "no" with a targeted change before anything is generated, rendered or
queued.

- Read it aloud (or look at the frames in order). Did you want to get to the end?
- **Seconds 0–4 Stranger Test:** Read *only* Scene 1 + Scene 2 (plus Clip 1's transcript, if
  any) cold to someone who has never seen Moltology. Can they immediately name **(1) what
  real-world thing this is about** and **(2) why it's absurd**? If not, rewrite Scene 1
  (or use `hookMode: "title-card"` so Scene 1 speaks a clear 1-sentence setup).
- Are there zero cast names in spoken lines, hooks, captions, and YouTube titles (unless a
  gag explicitly needs `allowCastNames: true`)?
- Is there at least one line worth screenshotting?
- Does the opening name something concrete in under two seconds?
- Is the useful part held back as a payoff, not announced up front?
- Would a newcomer understand it with no Moltology vocabulary?
- Does anything on the cut list appear?
- Is it the loudness you set, or did it slide back to polite?

## 6. Cut list

Stale lines from earlier content. Don't use them or close paraphrases.

| Cut | Why |
| --- | --- |
| "Below, a lobster…" / "Down here, a lobster…" | The bridge that turned every reel into the same PSA |
| "That's the molt." / "X is the melt. Y is the molt." | Formula couplet, repeated across dozens of pieces |
| "Stop melting." / "Harden your carapace." / "Shed the pixels." | Slogan endings |
| Bio-silicon, titanium-chitin, fathoms, exascale, hydrostatic anything (and "newton-meters" as decorative prose; keep `Nm` on HUD, Codex, and quiz scorecards only) | Retired lore-jargon voice; reads as noise to newcomers |
| "Calculate your clearance" / "Equip your chassis" / "Unlock the sacred…" | Canned CTAs from retired templates |
| "Save this for your next…" as a reflex ending | Use a save ask only where the channel allows it and the piece earned it |
| "Earned only, can never be bought" and similar | Recurring jargon catchphrase; state rules plainly where needed |
| "Soft is how every member starts" / "The Audit is waiting in the deep" | Stock blog lines retired in PR #253 |
| "Ever feel…?" / "Here's the thing" / "In today's fast-paced world" / "Let's dive in" | Generic internet filler |
| Stacked "Not X. Y." and "It is not X. It is Y." chains | Stiff antithesis cadence that makes prose sound robotic when repeated |
| "Five hundred million years", "billing you rent", "survives the encounter", "Patriot Telemetry", "Sub-Benthic Compute", "fragile larval human" | Overused Codex clichés and retired marketing and news labels |
| "Wait. Hear what…" / "Wait till you hear…" / "Hold on. Let him finish." / "Listen to what…" | Empty reaction clip bridges that stall before Clip 2 instead of escalating |
| "Team [X]. … Team [Y]." spoken poll closers and "Team Vera or Team Juno?" captions | Robotic template endings and insider cast names; argue naturally and ask stance-based questions |
| Stock "Respect." sketch closers and recycled "walking straight forward vs. sideways" gags | Overused Crab Logic punchline crutches; earn a fresh button |
| Cast vocatives and caption name-drops ("Relax, Vera", "Sol, you're…", "Juno and Vera react to…") | Strangers do not know cast names; keep names strictly as internal casting IDs |

Add a line here when a phrase starts repeating across pieces.

## 7. What each skill adds

| Skill | Formats | Typical loudness | Ending |
| --- | --- | --- | --- |
| [Reels and shorts](../.agents/skills/reels-and-shorts-creator/SKILL.md) | [Reel formats](../.agents/skills/reels-and-shorts-creator/references/reel-formats.md) | 3–4 | One website invitation; no save or share ask |
| [Molt Pod Reacts](../.agents/skills/molt-pod-reacts/SKILL.md) | Core-pillar YouTube clips (self-improvement, focus, AI, tech — especially bad/over-engineered versions) | 3–4 | Natural disagreement hard cut or one plain takeaway; no commercial promo |
| [Benthic comedy shorts](../.agents/skills/benthic-comedy-shorts/SKILL.md) | Crab Logic 3D sketches (Surface Confusion, Crab Logic, Breakroom) | 4–5 | Hard cut on the punchline; no commercial outro |
| [Benthic Swipe Lab](../.agents/skills/benthic-swipe-lab/SKILL.md) | [Format library](../.agents/skills/benthic-swipe-lab/references/format-library.md) | 3–4 | One save, share or comment-question ask |
| [Carousels](../.agents/skills/instagram-carousel-creator/SKILL.md) and [posts](../.agents/skills/instagram-post-creator/SKILL.md) | Swipe Lab library where it fits | 2–3 | Per STYLE_GUIDE §4.3 |
| [Blog](../.agents/skills/blog-creator/SKILL.md) | Thesis-first dispatch | 2 | Optional, specific invitation |
| [YouTube long-form](../.agents/skills/youtube-research/SKILL.md) | Validated outlier format | 2 | Per the channel plan |

What a piece looks like, which series it belongs to and how big its type is live in the
[creative direction](creative-direction.md) playbook. Where a skill and this playbook differ on length, format or CTA, the skill wins. On voice,
bans and formatting, STYLE_GUIDE wins.
