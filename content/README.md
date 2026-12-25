# Content workflows and ingestion

Read the shared prerequisites and matching skill before any content pipeline, including supporting artwork, reference ingestion, research, drafts, and chained skills.

## Shared prerequisites

- Read [BRAND_BIBLE.md](../BRAND_BIBLE.md) and [STYLE_GUIDE.md](../STYLE_GUIDE.md) before user-facing copy. Every writing skill uses the [writing playbook](writing-playbook.md) for voice, loudness, hooks, and the boredom check.
- Follow [content worktree hygiene](../docs/content-worktree-hygiene.md): record starting Git state, commit all intentional run-owned changes (including ledgers and skill updates), and verify final status. A clean start must finish clean. Preserve and report unrelated or concurrent work. This applies to drafts, chained skills, and partial failures too.
- Read the [annual content calendar](annual-content-calendar.md) before choosing topics, copy, or artwork. Use the intended publication date and channel timezone; follow seasonal lead-in and expiry. News and release claims still require actual sources and shipped work. Supporting asset skills inherit the campaign brief without changing canonical identities or factual screenshots.
- For artwork featuring characters, follow [character casting](character-casting.md) before choosing characters or writing image prompts. Match characters to the written story first; use recent usage and randomization to choose among equally strong matches across the full cast. Characters are the 3D content cast in [characters/](characters/README.md), rendered with `npm run cast:render`.
- Follow [asset workflows](../docs/assets-and-media.md), including the shared [native image provider order](../docs/assets-and-media.md#native-image-provider) (**ChatGPT ImageGen first via `codex exec` in every local session, including Antigravity and Claude Code** — never fall back to Antigravity's image subagent just because `image_gen` is not in your own tool list), and the [social archive procedure](../docs/social-archive.md). Archive finished social files in Google Drive before queueing; website/blog media, character sources, and reusable templates stay on Neon S3. Preserve final files after failures.
- When a piece wears a benefit-page costume (a telehealth, energy drink, retreat... look), follow [costumes](costumes.md) and start from `npm run costumes:brief`.
- Queue and publish through repo CLI scripts only, never Zernio MCP tools. [Publishing storage](../docs/social-publishing-storage.md) explains Zernio uploads and retries.

For TikTok short videos, use the same reviewed export and the [TikTok queueing procedure](../docs/social-publishing-storage.md#queue-a-short-video-to-tiktok).

## Choose the matching skill

Active automated social distribution is **3D character video** (`Ask the Oracle`, `Crab Logic`, `Molt Pod Reacts`, `Molt Pod` / comedy-conflict `Codex Lessons`) paired with native image gen (Codex / Antigravity) for backdrops, overlays, `scene.monitorImage` exhibits, and Monday blog dispatches (`blog-creator`). Image-only social tasks (`instagram-post-creator`, `instagram-carousel-creator`, `benthic-swipe-lab`) and standalone Gemini Omni reels (`reels-and-shorts-creator`) are **paused / on-demand only**.

| Task | Required skill / source | Status / Cadence |
| --- | --- | --- |
| Social media optimization loop | [social-media-manager](../.agents/skills/social-media-manager/SKILL.md) | Active · Bi-weekly review & optimization loop |
| Codex scriptures | [codex-sync](../.agents/skills/codex-sync/SKILL.md); sources in [codex/](../codex/README.md) | On demand |
| Academy courses and tracks | [academy-course-creator](../.agents/skills/academy-course-creator/SKILL.md); Markdown in [academy/](academy/README.md), ingested with `npm run academy:ingest` | On demand |
| Question of the day batches | [daily-question-creator](../.agents/skills/daily-question-creator/SKILL.md); JSON batches in [daily-questions/](daily-questions/README.md), ingested with `npm run qotd:ingest` | Active · 1×/wk (Sun 19:00) |
| Ask the Oracle (3D video mailbag) | [ask-the-oracle](../.agents/skills/ask-the-oracle/SKILL.md), `npm run oracle:short` and `npm run reel:create`, queue `6b1f837521343cd0481af232` | Weekly · T3 Tue 14:00, Zernio Wed 18:30 America/New_York |
| Benthic comedy shorts (Crab Logic) | [benthic-comedy-shorts](../.agents/skills/benthic-comedy-shorts/SKILL.md), `npm run anim:create`; `Moltology Comedy Shorts` queue (`6b00c2052c18af30956c81c9`) | Active · 2×/wk (Tue & Sat 18:30 EST) |
| Molt Pod Reacts (YouTube commentary) | [molt-pod-reacts](../.agents/skills/molt-pod-reacts/SKILL.md), `npm run anim:clip` + `npm run anim:create`; `Molt Pod Reacts` queue (`6b0a417a494a7f556edd91b9`) | Active · 2×/wk (Mon & Thu 18:30 EST · self-improvement, focus, AI, tech) |
| Molt Pod Forum (forum mailbag & reply spotlights) | [molt-pod-forum](../.agents/skills/molt-pod-forum/SKILL.md), `npm run anim:forum` + `npm run anim:create` (+ optional `gemini-omni-1.2-flash` cutaways) | Active (Lab / Sun rotation) |
| MoltMatch (3D dating game show) | [moltmatch-show](../.agents/skills/moltmatch-show/SKILL.md), `npm run anim:create` on `moltmatch-stage` (`--cta-goal moltmatch`) | Active · 1×/wk (Wed 18:30 EST) |
| Claw Club (3D music videos) | [claw-club](../.agents/skills/claw-club/SKILL.md), `npm run anim:dance`, Moltology Claw Club queue (`6b220a2e375622287eccc272`) | Active · Bi-weekly Sun 18:30 EST (alternates with 3D Molt Pod / Codex; T3 Sat 09:00) |
| 3D Format Lab (rotating experiments) | [benthic-format-lab](../.agents/skills/benthic-format-lab/SKILL.md), `npm run anim:create`; `Moltology 3D Format Lab` queue (`6b10f0a6904f9044c99cc13c`) | Active · 1×/wk (Fri 18:30 EST) |
| 3D Molt Pod & Codex conflict shorts | [animated-lessons](../.agents/skills/animated-lessons/SKILL.md), `npm run anim:create`; `Moltology Reels & Shorts` queue (`6a84b7702421e968ac81f5bd`) | Active · Bi-weekly Sun 18:30 EST (alternates with Claw Club; T3 Sat 09:00) |
| Blog dispatches | [blog-creator](../.agents/skills/blog-creator/SKILL.md) | Active · 1×/wk (Mon 09:00 EST) |
| Cast stills, poses and reference sheets | [character-creator](../.agents/skills/character-creator/SKILL.md), `npm run cast:render`; cast in [characters/cast.json](characters/cast.json) | On demand |
| Long-form YouTube topic validation | [youtube-research](../.agents/skills/youtube-research/SKILL.md) | On demand |
| Long-form narrated Academy and YouTube videos | [long-form-video-creator](../.agents/skills/long-form-video-creator/SKILL.md), `npm run longform:create`; episodes in [academy/videos/](academy/videos/) | On demand (Wed/Fri YT safe) |
| Single Instagram posts | [instagram-post-creator](../.agents/skills/instagram-post-creator/SKILL.md) | Paused / on-demand only |
| Instagram carousels | [instagram-carousel-creator](../.agents/skills/instagram-carousel-creator/SKILL.md) | Paused / on-demand only |
| Loud, format-led carousels | [benthic-swipe-lab](../.agents/skills/benthic-swipe-lab/SKILL.md) | Paused / on-demand only |
| Omni video Reels and Shorts | [reels-and-shorts-creator](../.agents/skills/reels-and-shorts-creator/SKILL.md) | Paused / on-demand only |
| Composite layouts from references | [composite-reference-library](../.agents/skills/composite-reference-library/SKILL.md), `npm run refs`; JSON specs in [composite-layouts/](composite-layouts/README.md) | On demand |

Composites render through `scripts/lib/composite-renderer.ts` using `npm run composite:render`.

## Automated Blog Creation Process (Agent SOP)

Use [blog-creator](../.agents/skills/blog-creator/SKILL.md) for research, drafting, illustration, ingestion, and companion social handoffs. It owns the current workflow, including autonomous topic scouting by default and Google Drive input when explicitly requested. Do not maintain a second production SOP here.

## Ingestion reference

Structured Markdown and JSON sources are published to Neon PostgreSQL with `scripts/ingest.ts`. The commands and frontmatter below document ingestion; follow the matching skill for production.

## Directory Structure

```
content/
├── news/               # Blog posts / MoltNation news dispatches (upserts to blog_posts)
│   ├── template.md     # Reference template for blog posts
│   └── *.md
└── changelogs/         # System changelogs & version releases (upserts to changelogs)
    ├── template.md     # Reference template for changelogs
    └── *.md
```

---

## CLI Usage Guide

### Single File Ingestion
```bash
# Ingest a single news article (defaults to PRODUCTION database)
npx tsx scripts/ingest.ts content/news/my-article.md

# Target DEVELOPMENT / local branch database
npx tsx scripts/ingest.ts content/news/my-article.md --dev

# Or via package.json script
npm run db:ingest -- content/news/my-article.md
```

### Batch Directory Ingestion
```bash
# Ingest all articles in content/news/ (Production)
npx tsx scripts/ingest.ts --dir content/news/

# Ingest all content across all subfolders (Development)
npx tsx scripts/ingest.ts content/ --dev
```

### Dry Run (Validation Mode)
Validate frontmatter and schema without writing to the database:
```bash
npx tsx scripts/ingest.ts content/news/my-article.md --dry-run
```

### Database Environment Resolution
- **Default (Production)**: Reads `PROD_DATABASE_URL` or `DATABASE_URL_PROD` or `DATABASE_URL`.
- **Development (`--dev`)**: Reads `DEV_DATABASE_URL` or `DATABASE_URL`.
- **Explicit Connection (`--db <url>`)**: Connects to the provided Postgres connection string directly.
```bash
# Ingest directly into custom database URL
npx tsx scripts/ingest.ts content/news/my-article.md --db "postgresql://user:pass@ep-custom.neon.tech/neondb?sslmode=require"
```

---

## Frontmatter Field Reference

### 1. Blog / News (`content/news/*.md`)
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `title` | string | **Yes** | `Title: Subtitle` (colon). The news HUD splits at the first colon. No separate subtitle field. |
| `slug` | string | No | URL slug (auto-generated from title if omitted) |
| `summary` | string | No | Brief excerpt (auto-extracted from body if omitted) |
| `category` | string | No | Default: `SACRED DOCTRINE` |
| `tags` | string[] | No | Array of tags, e.g. `['AI Learning', 'Telemetry']` |
| `authorName` | string | No | Default: `High Ascendant Carcinus` |
| `authorRole` | string | No | Default: `Stage 4 Ascendant` |
| `authorAvatar` | string | No | Default: `/images/order_emblem.png` |
| `coverImageUrl`| string | No | URL / path to cover image |
| `readTimeMinutes` | number | No | Estimated read time (auto-calculated if omitted) |
| `isFeatured` | boolean | No | Default: `false` |
| `isPublished` | boolean | No | Default: `true` |
| `publishedAt` | ISO date | No | Defaults to current timestamp |

### 2. Changelogs (`content/changelogs/*.md`)
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `version` | string | **Yes** | Semantic version string, e.g. `v1.5.0` |
| `title` | string | **Yes** | Release title |
| `category` | string | No | `FEATURE`, `TRANSMUTATION`, `CHASSIS_UPGRADE`, `SECURITY_ISOLATION`, `BUG_PURGE` |
| `summary` | string | No | Excerpt of the release highlights |
| `isPublished` | boolean | No | Default: `true` |
| `releasedAt` | ISO date | No | Release timestamp |
