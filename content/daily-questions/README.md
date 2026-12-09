# Question of the Day Batches

Weekly multiple-choice questions live in `content/daily-questions/<YYYY-MM-DD>.json`, keyed by the Monday date of each 7-day batch.

## File schema

```json
{
  "weekOf": "2026-12-07",
  "questions": [
    {
      "date": "2026-12-07",
      "slug": "short-kebab-slug",
      "category": "blog",
      "prompt": "One clear question under 280 characters.",
      "choices": [
        "Plausible distractor one",
        "Clearly correct option",
        "Plausible distractor two",
        "Plausible distractor three"
      ],
      "correctIndex": 1,
      "explanation": "One or two sentences explaining the real insight behind the right answer.",
      "source": {
        "label": "Read: Dispatch Title",
        "href": "/news/slug"
      }
    }
  ]
}
```

## Categories

| Key | UI Label | Focus |
| --- | --- | --- |
| `blog` | `Dispatch` | Questions grounded in published `/news` dispatches |
| `news` | `Real world` | Recent AI, robotics, or marine biology news with a real source |
| `moltology` | `Moltology` | Codex doctrine, liturgies, stages, and world canon |
| `platform` | `What’s new` | Shipped Moltology features and recent changelogs |
| `humor` | `Crustacean logic` | Real crab or lobster biology and deadpan humor |
| `mix` | `Mixed` | Connections blending real-world news, tech, and Moltology ideas |

## Writing rules

- Follow [BRAND_BIBLE.md](../../BRAND_BIBLE.md) and [STYLE_GUIDE.md](../../STYLE_GUIDE.md).
- Keep prompts under 280 characters, choices under 140 characters (3 to 4 distinct choices), and explanations under 420 characters.
- No emoji, no diamond glyphs, no double-slash title separators, and no internal engineering stack names.
- Never invent statistics or fake citations. Real-world claims must cite real sources.
- Whenever a question references a blog dispatch (`/news/<slug>`), web article (`https://...`), Codex scripture (`/codex/<id>`), Academy course (`/academy/courses/<slug>`), or changelog (`/changelog/<slug>`), attach an exact deep `source: { label, href }`. The quiz UI displays the link right under the prompt so members can open it before or after answering.
- Make wrong answers plausible rather than slapstick filler.

## CLI commands

```bash
# Validate all batches without touching a database
npm run qotd:ingest -- --dry-run

# Write a batch to the development database
npm run qotd:ingest -- --dev 2026-12-07

# Write a batch to production (confirm target before running manually)
npm run qotd:ingest -- 2026-12-07
```
