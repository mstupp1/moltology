# AI Models Inventory

Last audited: 2026-12-16

This is the single reference for which AI models actually run in Moltology today, which ones are managed by the agent harness outside repo APIs, and which ones only live in paused or backup scripts.

## Active in Code — App (Vercel AI Gateway)

| Role | Current Model | Where Configured | Callers & Notes |
| :--- | :--- | :--- | :--- |
| **Oracle Lite** (free chat, titles, shared low-cost text) | `deepseek/deepseek-v4.1-flash-1214` | [`src/lib/ai/oracle-models.ts`](../src/lib/ai/oracle-models.ts) (`DEFAULT_ORACLE_MODEL_ID`) | Free-tier Oracle chat & thread titles; pinned to `deepinfra` with `disallowPromptTraining: true` and `reasoning: 'none'`. Also reused by support subject summaries ([`support-triage.ts`](../src/lib/server/support-triage.ts)), [`oracle-short.ts`](../scripts/oracle-short.ts), and Mode 2 simulation backup. |
| **Oracle MAX** (paid chat & titles) | `anthropic/claude-haiku-5.5` | [`src/lib/ai/oracle-models.ts`](../src/lib/ai/oracle-models.ts) (`PREMIUM_ORACLE_MODEL_ID`) | Paid Oracle MAX chat & thread titles; pinned to `anthropic` with `disallowPromptTraining: true`, `caching: 'auto'`, and `reasoning: 'none'`. |
| **Site verification — short inputs** (`<= 1,500` chars) | `convaiinnovations/laya` | [`src/lib/quality/jev.ts`](../src/lib/quality/jev.ts) (`LAYA_GATEWAY_MODEL_ID`, `MODERATION_MODEL_ID` override) | Signup screening ([`signup-screen.ts`](../src/lib/quality/signup-screen.ts)), short forum posts ([`forum-gate.ts`](../src/lib/quality/forum-gate.ts)), support ticket topic/priority ([`support-triage.ts`](../src/lib/server/support-triage.ts)), and custom Oracle instructions ([`oracle-chat-settings.ts`](../src/lib/server/oracle-chat-settings.ts)). `~$0.0105/M` input tokens on gateway endpoint `boundless` (`has_no_training: false`, so callers do not set `disallowPromptTraining`). |
| **Site verification — long inputs** (`> 1,500` chars) | `typesafe-ai/jev-1.14.0` | [`src/lib/quality/jev.ts`](../src/lib/quality/jev.ts) (`JEV_GATEWAY_MODEL_ID`) | Long forum submissions ([`forum-gate.ts`](../src/lib/quality/forum-gate.ts)) up to `12,000` clamped chars; `~$0.042/M` input tokens, `has_no_training: true`, ZDR enabled. |

## Active in Code — Weekly 3D Video Workflows

| Role | Current Model | Where Configured | Callers & Notes |
| :--- | :--- | :--- | :--- |
| **3D cast & narration TTS** | `s3-pro` (Edge TTS fallback) | [`scripts/lib/tts-providers/fish-audio.ts`](../scripts/lib/tts-providers/fish-audio.ts) (`DEFAULT_FISH_TTS_MODEL`, `FISH_TTS_MODEL` override) | Used by `anim:create`, `anim:dance`, `oracle:short`, `longform:create`, and `reel:create` via [`tts-engine.ts`](../scripts/lib/tts-engine.ts) and [`voice.ts`](../scripts/lib/oracle-short/voice.ts). `$15.00/M` UTF-8 bytes (same credit rate as `s2.1-pro`; `< $0.01`/short, commercial/production tier). Override `FISH_TTS_MODEL` with `s3-pro-free` (dev/testing) or `drama-3` (expressive acting) if needed. |
| **Music & underscore** | `lyria-4` | [`scripts/lib/character-animation/lyria.ts`](../scripts/lib/character-animation/lyria.ts) | Used weekly by Claw Club (`anim:dance`) and `anim:create` scores (MoltMatch, 3D Field Notes, Costumed Ad Parody) via Gemini Interactions API (`Api-Revision: 2026-05-20`, `$0.10`/track). |
| **Optional B-roll / motion loops** | `gemini-omni-1.2-flash` | [`scripts/generate-video.ts`](../scripts/generate-video.ts) (`DEFAULT_VIDEO_MODEL`) | Optional video cutaways and motion loops for Ask the Oracle, Claw Club, Molt Pod Forum, and 3D Format Lab (`~$0.07/s` at 720p via Gemini Interactions API). |

## Harness-Managed (Configured Outside App/Script Code)

These workflows rely on the coding/agent harness itself rather than hardcoded API model strings:

- **Weekly Community Simulation (Mode 1):** Scheduled automation runs `npm run simulate:prepare` -> the harness model fills `generated` fields -> `npm run simulate:apply`, with zero Vercel AI Gateway calls. See [`.agents/skills/simulation-runner/SKILL.md`](../.agents/skills/simulation-runner/SKILL.md).
- **Native Image Generation:** Blog artwork, 3D backdrops, overlays, and `monitorImage` exhibits use the harness's built-in image tools in priority order (`ChatGPT ImageGen` via Codex `gpt-6-luna` -> `Antigravity` native image tool). See [`docs/assets-and-media.md`](assets-and-media.md#native-image-provider).
- **Codex CLI Delegation:** [`AGENTS.md`](../AGENTS.md#handing-work-to-the-codex-agent) routes image-gen briefs to `gpt-6-luna` and sweep/audit tasks to `Sol 6.2` (`gpt-6.2-sol`, Codex CLI default).

## Legacy / Paused / Backup-Only (Not in Weekly Runs)

| Role | Current Model | Where Configured | Status |
| :--- | :--- | :--- | :--- |
| **Simulation Mode 2** (headless Gateway backup) | Reuses `DEFAULT_ORACLE_MODEL_ID` (`deepseek/deepseek-v4.1-flash-1214`) | [`src/lib/server/simulation-engine.ts`](../src/lib/server/simulation-engine.ts), [`.github/workflows/simulate-activity.yml`](../.github/workflows/simulate-activity.yml) | Backup only for manual `workflow_dispatch` / `npm run simulate:activity` without `--prepare`/`--apply`. Supports `SIMULATION_MODEL_ID` and `SIMULATION_FALLBACK_MODEL_IDS` overrides. |
| **Direct Gemini Image API** | `gemini-nano-banana-3` | [`scripts/generate-image.ts`](../scripts/generate-image.ts) (`DEFAULT_IMAGE_MODEL`) | Direct `GEMINI_API_KEY` REST script (separate from harness image gen). Only used by paused `create-reel.ts --ai-outro` and explicit placeholder mockups (`merch.ts --provider gemini`). |
| **Gemini Reel Director** | `['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3-flash']` | [`scripts/lib/reel-director.ts`](../scripts/lib/reel-director.ts) (`DIRECTOR_MODELS`, `REEL_DIRECTOR_MODEL` override) | Only runs in paused non-3D `create-reel.ts` flows without `--custom-video`; active 3D shows pass `--custom-video` and skip it. Kept on Gemini 3 Flash because `gemini-4-hydrogen` removes `temperature` support. |

## How to Audit & Update

Run the [ai-model-auditor](../.agents/skills/ai-model-auditor/SKILL.md) skill (scheduled monthly in T3 Code), or follow these checks manually:

1. **Gateway models** (`Oracle Lite`, `Oracle MAX`, `Laya`, `Jev`): inspect live models, release dates, `no_training` / `zdr` flags, and pricing via:
   - `curl -sS https://ai-gateway.vercel.sh/v1/models`
   - `curl -sS https://ai-gateway.vercel.sh/v1/models/<provider>/<model>/endpoints`
2. **Media & TTS models** (`Fish Audio`, `Lyria`, `Gemini Omni`): check Fish Audio API docs (`s3-pro-free` / `s3-pro` / `drama-3`) and Google Gemini API release notes for `lyria` and `gemini-omni`.
3. **Environment overrides:** check local `.env`, Vercel environment variables, and GitHub Actions variables/secrets for `FISH_TTS_MODEL`, `MODERATION_MODEL_ID`, `SIMULATION_MODEL_ID`, `SIMULATION_FALLBACK_MODEL_IDS`, and `REEL_DIRECTOR_MODEL` so pinned overrides do not mask updated defaults.
4. **Logic Atlas sync:** whenever Oracle chat or title models change, update [`docs/logic/domains/oracle.md`](logic/domains/oracle.md) and run `npm run logic:sync -- --accept oracle.model-routing,oracle.model-fallback`.
