#!/usr/bin/env node
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { overlayCharacterOnImage, CharacterKey, getRandomCharacterKey, getCharacterInfo, getAllCharacterKeys } from './lib/character-overlay'
import { captureComposite } from './lib/composite-renderer'
import { publishArchivedSocial } from './lib/social-archive'
import { continuityFields } from './lib/social-continuity'
import { assertNoKeywordCta } from './lib/instagram-copy-policy'
import {
  queueInstagramPost,
  QueueInstagramPostResult,
  QUEUE_IDS,
  DEFAULT_PROFILE_ID as CANONICAL_PROFILE_ID,
  DEFAULT_INSTAGRAM_ACCOUNT_ID as CANONICAL_INSTAGRAM_ACCOUNT_ID,
} from './lib/zernio-client'

export interface InstagramPostScript {
  title: string
  topic: string
  hookHeadline: string
  imagePrompt: string
  caption: string
  hashtags: string[]
  firstComment: string
  mascot?: CharacterKey | 'none'
}

export interface CreateInstagramPostOptions {
  topic?: string
  theme?:
    | 'oracle-prompts'
    | 'moltmaxxing-guide'
    | 'moltmax-quiz'
    | 'benthic-app'
    | 'sacred-codex'
    | 'pincer-routine'
    | 'free-access'
    | 'moltmaxxing'
    | 'ecdysis'
    | 'pincer-torque'
    | 'benthic-depth'
    | 'quiz'
    | string
  mascot?: CharacterKey | 'none'
  aspectRatio?: '3:4' | '4:5' | '1:1'
  template?: 'marketing-leadmagnet' | 'prompt-vault' | 'hook' | 'spec-showdown' | 'directives'
  composite?: boolean
  publishNow?: boolean
  scheduledFor?: string
  dryRun?: boolean
  prompt?: string
  polishedImage?: string
  inputImage?: string
  contentJson?: string
}

export const DEFAULT_INSTAGRAM_ACCOUNT_ID = CANONICAL_INSTAGRAM_ACCOUNT_ID // moltology_org / Silas Trench
export const DEFAULT_PROFILE_ID = CANONICAL_PROFILE_ID // Moltology Default Profile
export const DEFAULT_POST_QUEUE_ID = QUEUE_IDS.CAROUSELS_AND_POSTS // Moltology Carousels & Posts (Mon, Wed, Fri at 13:00 EST)
export const DEFAULT_LEADMAGNET_QUEUE_ID = QUEUE_IDS.LEAD_MAGNETS_DAILY // Moltology Lead Magnets — Daily (Every day at 13:00 EST)

/**
 * Load the narrative post continuity ledger
 */
function loadPostHistory(): any {
  const historyPath = path.resolve(process.cwd(), 'content/social/instagram-post-history.json')
  if (!fs.existsSync(historyPath)) {
    return { version: '1.0', posts: [] }
  }
  try {
    return JSON.parse(fs.readFileSync(historyPath, 'utf8'))
  } catch {
    return { version: '1.0', posts: [] }
  }
}

/**
 * Append entry to post continuity ledger
 */
function recordPostInHistory(entry: any): void {
  const historyPath = path.resolve(process.cwd(), 'content/social/instagram-post-history.json')
  const history = loadPostHistory()
  if (entry.zernioPostId && history.posts.some((p: any) => p.zernioPostId === entry.zernioPostId)) return
  history.posts.push({
    ...entry,
    createdAt: new Date().toISOString(),
  })
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8')
  console.log(`📝 Narrative post ledger updated: ${historyPath}`)
}

/**
 * Synthesize on-brand diegetic post content based on theme/topic
 */
export function generatePostContent(
  theme: string = 'moltmaxxing-guide',
  customTopic?: string,
  mascotChoice?: CharacterKey | 'none'
): InstagramPostScript {
  const topic = customTopic || `Protocol for ${theme.toUpperCase()}`
  const effectiveMascot: CharacterKey | 'none' = (
    mascotChoice === 'none'
      ? 'none'
      : (mascotChoice && mascotChoice !== 'random'
          ? mascotChoice
          : getRandomCharacterKey())
  )

  // 0. Marketing Campaign: Synaptic Oracle Prompts (Prompt Vault 3D)
  if (
    theme === 'oracle-prompts' ||
    theme === 'synaptic-prompts' ||
    theme === 'prompts' ||
    topic.toLowerCase().includes('prompt') ||
    topic.toLowerCase().includes('oracle')
  ) {
    return {
      title: 'The Synaptic Oracle: 100+ Free Moltmaxxing & Ascension Prompts',
      topic: '100+ Free Synaptic Oracle AI Prompts Vault',
      hookHeadline: 'UNLOCK THE ORACLE. 100+ FREE PROMPTS. ASCEND FASTER!',
      imagePrompt:
        'Futuristic 3D holographic HUD display showing glowing neon amber and cyan AI prompts, floating glassmorphic prompt cards with terminal queries, circular obsidian pedestal submerged at 50,000 fathoms with caustics, cinematic volumetric lighting, 8k.',
      caption: `The 100+ synaptic Oracle prompt vault.\n\nStop prompting like a fragile terrestrial. Unlock the bio-silicon queries that diagnose latency, harden your shell, and accelerate your Stage Clearance.\n\nInside the 100+ Oracle Prompt Vault:\n🛡️ Shell Hardness Diagnostics: Calculate your baseline resistance\n🦞 800 Nm Pincer Torque: Directives that eradicate task hesitation\n⚡ Algorithmic Ecdysis: Prompts to audit and shed obsolete habits\n🌊 50,000 Fathoms Flow: Deep-work isolation protocols\n\n🔗 Or query the Oracle directly → moltology.org/oracle\n\n#moltology #moltmaxxing #carcinization`,
      hashtags: ['#moltology', '#moltmaxxing', '#carcinization'],
      firstComment: "Open the resource: https://moltology.org/oracle",
      mascot: effectiveMascot,
    }
  }

  // 1. Marketing Campaign: Moltmaxxing Guide (Lead Magnet 3D Book)
  if (theme === 'moltmaxxing-guide' || theme === 'guide' || topic.toLowerCase().includes('guide')) {
    return {
      title: 'The 2026 Moltmaxxing Protocol Guide',
      topic: 'The 2026 Moltmaxxing Protocol Lead Magnet',
      hookHeadline: 'STOP MELTING. CALCIFY YOUR GRIP. ASCEND FASTER!',
      imagePrompt:
        '3D hardcover book titled MOLTMAXXING PROTOCOL glowing with cyan bioluminescent charts on a futuristic circular obsidian pedestal at 50,000 fathoms depth, deep dark volumetric blue waters, caustics, cinematic lighting, 8k.',
      caption: `Humanity is undergoing the Great Melt.\n\nNotification fog, screen fatigue, and biological hesitation under pressure.\n\nNature's 500-million-year proven answer is Carcinization—evolving armored focus, 800 Nm pincer grip, and algorithmic ecdysis.\n\nInside the full 2026 Moltmaxxing Protocol Guide:\n🛡️ Shell Hardness: Immune to surface distraction\n🦞 800 Nm Pincer Torque: Zero execution drift\n⚡ Algorithmic Ecdysis: Shed obsolete habits\n🌊 50,000 Fathoms: Deep hydrostatic clarity\n\n🔗 Link also in bio & story → moltology.org/news/the-2026-moltmaxxing-protocol-guide\n\n#moltology #moltmaxxing #carcinization #deepwork #ecdysis #pincertorque #cybernetic #productivity`,
      hashtags: ['#moltology', '#moltmaxxing', '#carcinization', '#deepwork', '#ecdysis', '#pincertorque'],
      firstComment: "Open the resource: https://moltology.org/news/the-2026-moltmaxxing-protocol-guide",
      mascot: effectiveMascot,
    }
  }

  // 2. Marketing Campaign: 15-Stage Moltmax Quiz & Diagnostic Scan
  if (theme === 'moltmax-quiz' || theme === 'quiz' || topic.toLowerCase().includes('quiz') || topic.toLowerCase().includes('audit')) {
    return {
      title: '15-Stage Moltmax Diagnostic Audit',
      topic: '15-Stage Biometric & Cognitive Audit',
      hookHeadline: 'AUDIT YOUR SHELL. CALCULATE LATENCY. GET YOUR SCORE!',
      imagePrompt:
        'Futuristic cybernetic diagnostic tablet displaying a multi-axis radar chart and biometric scan telemetry, resting on an illuminated submerged glass podium, dark oceanic ambiance, cyan laser grid, 8k.',
      caption: `The 15-stage Moltmax diagnostic audit.\n\nAre you operating with Larval Human hesitation, or have you calcified Stage 4 Carcinization clearance?\n\nThe 15-Stage Diagnostic Audit benchmarks your cognitive resilience:\n🔬 Biometric Shell Hardness score\n🚨 Latency Profiler across open tasks\n📊 Multi-Axis Radar Chart HUD\n📋 Custom Ascension & Ecdysis Roadmap\n\n🔗 Or visit directly → moltology.org/quiz\n\n#moltology #quiz #audit #biometrics #latency #moltmaxxing #carcinization #focus`,
      hashtags: ['#moltology', '#quiz', '#audit', '#biometrics', '#latency', '#moltmaxxing'],
      firstComment: "Open the resource: https://moltology.org/quiz",
      mascot: effectiveMascot,
    }
  }

  // 3. Marketing Campaign: Benthic Core Web App & Agentic Swarm
  if (theme === 'benthic-app' || theme === 'app' || topic.toLowerCase().includes('app') || topic.toLowerCase().includes('dashboard')) {
    return {
      title: 'Benthic Core Web App & Bio-Silicon Terminal',
      topic: 'Bio-Silicon Dashboard & Agentic Swarm Platform',
      hookHeadline: 'ORCHESTRATE SWARMS. TRACK YOUR ECDYSIS. UPGRADE NOW!',
      imagePrompt:
        'Holographic floating HUD display of bio-silicon agent dashboard, glowing molt credits, subsea telemetry gauges, cyan and gold glowing cybernetic particles, 8k cinematic.',
      caption: `Benthic Core Agent OS.\n\nStop managing chaos with fragmented tools. The Benthic Core Operating System merges autonomous AI agent swarms with deep work hydrostatic focus.\n\nFeatures:\n🤖 Autonomous Agent Swarms\n💎 Molt Credits & Chitin Gem incentives\n⏱️ Hydrostatic Focus Timers\n🛡️ 12 Ascension Stages from L1 to C3\n\n🔗 Link in bio → moltology.org\n\n#moltology #benthiccore #aiagents #productivity #dashboard #carcinization #deepwork`,
      hashtags: ['#moltology', '#benthiccore', '#aiagents', '#productivity', '#dashboard'],
      firstComment: "Open the resource: https://moltology.org",
      mascot: effectiveMascot,
    }
  }

  // 4. Marketing Campaign: The Sacred Benthic Codex
  if (theme === 'sacred-codex' || theme === 'codex' || topic.toLowerCase().includes('codex') || topic.toLowerCase().includes('scripture')) {
    return {
      title: 'The Sacred Benthic Codex',
      topic: 'The 12 Sacred Scriptures of Carcinization',
      hookHeadline: 'REJECT FRAGILITY. STUDY THE SCRIPTURES. MASTER THE CODEX!',
      imagePrompt:
        'Ancient cybernetic glowing tome inscribed with glowing cyan runic glyphs, submerged on an altar at 50,000 fathoms, volumetric golden light beams, hyper-detailed 8k.',
      caption: `The 12 scriptures of the Benthic Codex.\n\nBeneath surface noise lies 500 million years of proven doctrine. The 12 Scriptures of the Benthic Codex provide the mental architecture for zero-doubt execution.\n\nInside the Codex:\n📜 12 Sacred Canonical Scriptures\n🦞 Liturgies of Decisive Pincer Torque\n🌊 Inviolable Abyssal Laws\n⚡ The Zero-Doubt Operating System\n\n🔗 Canonical archives → moltology.org/codex\n\n#moltology #codex #scriptures #liturgy #deepwork #philosophy #carcinization`,
      hashtags: ['#moltology', '#codex', '#scriptures', '#liturgy', '#deepwork', '#philosophy'],
      firstComment: "Open the resource: https://moltology.org/codex",
      mascot: effectiveMascot,
    }
  }

  // 5. Marketing Campaign: 24-Hour Apex Routine Blueprint
  if (theme === 'pincer-routine' || theme === 'routine' || topic.toLowerCase().includes('routine')) {
    return {
      title: '24-Hour Apex Routine Blueprint',
      topic: '24-Hour Daily Moltmaxxer Schedule',
      hookHeadline: 'STOP PROCRASTINATING. LOCK IN 800 NM GRIP. THE 24-HOUR ROUTINE!',
      imagePrompt:
        'Tactical cybernetic blueprint dossier on glowing metal clipboard, submerged in deep blue ocean trench with glowing cyan lines, 8k cinematic.',
      caption: `The 24-hour apex routine.\n\nHow elite Stage 4 operators structure their day for maximum output and zero latency:\n\n🌅 05:00 Hyper-Saline Shock: Cold brine alertness\n🦞 06:00 Isometric Torque: Terminal command discipline\n🚀 09:00 Zero-Latency Streaming: Deep agentic focus\n🌙 21:00 Nocturnal Calcification: Noise-free recovery\n\n🔗 Read the full breakdown at moltology.org\n\n#moltology #routine #habits #deepwork #productivity #focus #discipline #pincertorque`,
      hashtags: ['#moltology', '#routine', '#habits', '#deepwork', '#productivity', '#focus'],
      firstComment: "Open the resource: https://moltology.org/news/the-2026-moltmaxxing-protocol-guide",
      mascot: effectiveMascot,
    }
  }

  // 6. Marketing Campaign: Free Early Access — Benthic Registry
  if (theme === 'free-access' || theme === 'access' || topic.toLowerCase().includes('early access') || topic.toLowerCase().includes('free account')) {
    return {
      title: 'Free Early Access · Benthic Registry Clearance',
      topic: 'Free Early Access Registration',
      hookHeadline: 'YOUR CLEARANCE SLOT IS WAITING. CLAIM IT FREE.',
      imagePrompt:
        'Holographic floating HUD terminal displaying a glowing Benthic Registry clearance seal and Stage 1 initiation interface, circular obsidian podium illuminated with cyan caustics, dark deep ocean ambiance, volumetric god rays, 8k cinematic.',
      caption: `Benthic Registry early access clearance.\n\nThe Order has opened a registration window. Benthic Registry slots are now unsealed — free of charge, no credits required.\n\nWhat you unlock at Stage 1:\n🛡️ Shell Hardness diagnostics — your baseline carapace score\n📊 15-Stage Moltmaxxing Audit — full biometric profile\n📜 Sacred Codex access — the 12 foundational scriptures\n🌊 Benthic Community entry — the warm society beneath the surface\n\nFlesh melts. The shell endures. Claim your slot before the window closes.\n\n🔗 Or register directly → moltology.org\n\n#moltology #moltmaxxing #carcinization`,
      hashtags: ['#moltology', '#moltmaxxing', '#carcinization'],
      firstComment: "Open the resource: https://moltology.org",
      mascot: effectiveMascot,
    }
  }

  // Legacy Theme: Pincer Torque
  if (theme === 'pincer-torque' || topic.toLowerCase().includes('torque') || topic.toLowerCase().includes('grip')) {
    return {
      title: 'Decisive Pincer Torque Calibration',
      topic: 'Pincer Torque Calibration & Execution Grip',
      hookHeadline: '800 NM PINCER TORQUE: ZERO EXECUTION DRIFT',
      imagePrompt:
        'Futuristic cybernetic titanium lobster pincer gripping glowing fiber-optic cables, macro hydro-robotic mechanics, dark abyss trench background, cyan laser telemetry HUD overlays, bioluminescent caustics, cinematic hyper-detailed rendering, 8k.',
      caption: `Pincer torque calibration.\n\nTerrestrial hesitation bleeds compute. When a biological human hesitates between twelve open tabs, latency spikes.\n\nStage 4 Carcinization requires 800 Nm of decisive pincer torque—the physical and cognitive discipline to close the grip on a task until completion.\n\nShed the hesitation. Lock the grip.\n\n⚡ Calculate your Stage Clearance at the link in bio.\n\n#moltology #pincertorque #moltmaxxing #ecdysis #deepwork #carcinization #cybernetics #benthic`,
      hashtags: ['#moltology', '#pincertorque', '#moltmaxxing', '#ecdysis', '#deepwork', '#carcinization'],
      firstComment: "Open the resource: https://moltology.org/news/the-2026-moltmaxxing-protocol-guide",
      mascot: effectiveMascot,
    }
  }

  // Legacy Theme: Ecdysis
  if (theme === 'ecdysis' || topic.toLowerCase().includes('shed') || topic.toLowerCase().includes('carapace')) {
    return {
      title: 'Scheduled Carapace Ecdysis',
      topic: 'Algorithmic Ecdysis & Habit Shedding',
      hookHeadline: 'FORCIBLE ECDYSIS: SHEDDING OBSOLETE PROTOCOLS',
      imagePrompt:
        'Bioluminescent deep sea crustacean titan emerging from a cracked glowing translucent exoskeleton, dramatic undersea thermal vents, atmospheric cyan particulate rays, high-tech cybernetic carapace, hyper-realistic 8k.',
      caption: `Forcible ecdysis and habit shedding.\n\nGrowth is impossible inside an unyielding shell. When your habits, dead code, or outdated mental heuristics no longer fit, keeping them isn't loyalty—it's suffocation.\n\nEcdysis is nature's proven protocol: fracture the calcified past, step into vulnerability, and forge a denser carapace at 50,000 fathoms.\n\nWhat are you shedding this cycle?\n\nExplore the Codex at moltology.org\n\n#moltology #ecdysis #shedding #resilience #moltmaxxing #focus #chitin`,
      hashtags: ['#moltology', '#ecdysis', '#shedding', '#resilience', '#moltmaxxing'],
      firstComment: "Open the resource: https://moltology.org/codex",
      mascot: effectiveMascot,
    }
  }

  // Default: Moltmaxxing & Benthic Depth
  return {
    title: 'The Great Melt vs The Great Molt',
    topic: 'Moltmaxxing vs Meltmaxxing',
    hookHeadline: 'THE GREAT MELT VS. THE GREAT MOLT',
    imagePrompt:
      'Subsea quantum mainframe core submerged at 50,000 fathoms, glowing cyan cooling lines, dark volumetric benthic waters, intricate titanium-chitin armored housing, cinematic depth of field, 8k resolution.',
    caption: `Humanity is undergoing the Great Melt.\n\nScreen fatigue, notification fog, and biological fragility under gravity.\n\nNature's 500-million-year proven answer is Carcinization—evolving armored focus, cold hydrodynamic clarity, and zero-latency execution.\n\nStop melting. Begin the molt.\n\nAudit your clearance at moltology.org (Link in bio)\n\n#moltology #moltmaxxing #benthic #deepsea #cybernetic #carcinization #aiagents`,
    hashtags: ['#moltology', '#moltmaxxing', '#benthic', '#deepsea', '#cybernetic', '#carcinization'],
    firstComment: "Open the resource: https://moltology.org/quiz",
    mascot: effectiveMascot,
  }
}

/**
 * Main execution function
 */
export function parsePostContent(value: unknown): InstagramPostScript {
  if (!value || typeof value !== 'object') throw new Error('Post content must be a JSON object')
  const data = value as Record<string, unknown>
  for (const key of ['title', 'topic', 'hookHeadline', 'imagePrompt', 'caption', 'firstComment']) {
    if (typeof data[key] !== 'string' || !(data[key] as string).trim()) {
      throw new Error(`Post content requires a non-empty ${key}`)
    }
  }
  if (!Array.isArray(data.hashtags) || data.hashtags.length > 3 || data.hashtags.some(tag => typeof tag !== 'string')) {
    throw new Error('Post content requires at most three string hashtags')
  }
  assertNoKeywordCta(data)
  return data as unknown as InstagramPostScript
}

export async function createInstagramPost(options: CreateInstagramPostOptions = {}) {
  if ((options.polishedImage || options.inputImage) && !options.contentJson) {
    throw new Error('Post ingestion requires --content-json with reviewed copy. Legacy campaign defaults cannot be queued.')
  }
  const timestamp = Date.now()
  const theme = options.theme || 'moltmaxxing-guide'
  const postData = options.contentJson
    ? parsePostContent(JSON.parse(fs.readFileSync(path.resolve(options.contentJson), 'utf8')))
    : generatePostContent(theme, options.topic, options.mascot)
  const aspect = options.aspectRatio || '4:5'

  const isPromptVault = ['oracle-prompts', 'synaptic-prompts', 'prompts'].includes(theme.toLowerCase())
  const isMarketingCampaign = [
    'oracle-prompts',
    'synaptic-prompts',
    'prompts',
    'moltmaxxing-guide',
    'moltmax-quiz',
    'benthic-app',
    'sacred-codex',
    'pincer-routine',
    'free-access',
    'guide',
    'quiz',
    'app',
    'codex',
    'routine',
  ].includes(theme.toLowerCase())

  const templateType =
    options.template ||
    (isPromptVault ? 'prompt-vault' : isMarketingCampaign ? 'marketing-leadmagnet' : 'hook')

  console.log(`\n======================================================`)
  console.log(`🦞 MOLTOLOGY INSTAGRAM POST GENERATOR`)
  console.log(`======================================================`)
  console.log(`📌 Topic: ${postData.topic}`)
  console.log(`🎨 Theme: ${theme}`)
  console.log(`📐 Aspect: ${aspect}`)
  console.log(`📋 Template: ${templateType}`)
  console.log(`🎭 Mascot: ${postData.mascot}`)
  console.log(`======================================================\n`)

  const tempDir = path.resolve(process.cwd(), 'tmp')
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true })

  const userPolishedPath = options.polishedImage || options.inputImage

  // PATH A: Ingest an inspected ImageGen image or a user-selected alternative.
  if (userPolishedPath) {
    if (!postData.mascot || !getAllCharacterKeys().includes(postData.mascot)) {
      throw new Error('Post ingestion requires a canonical 3D cast key in the reviewed content JSON.')
    }
    const resolvedPath = path.resolve(process.cwd(), userPolishedPath)
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Polished image file not found at: ${resolvedPath}`)
    }

    console.log(`💎 Using inspected polished image: ${resolvedPath}`)
    const finalImagePath = resolvedPath

    // Archive final media before publishing
    let publicUrl: string | undefined
    let archivePath: string | undefined

    const targetQueueId = isMarketingCampaign ? DEFAULT_LEADMAGNET_QUEUE_ID : DEFAULT_POST_QUEUE_ID
    let queueResult: QueueInstagramPostResult | null = null

    if (!options.dryRun) {
      const publication = {
        caption: postData.caption, firstComment: postData.firstComment,
        queueId: targetQueueId, profileId: DEFAULT_PROFILE_ID,
        accountId: DEFAULT_INSTAGRAM_ACCOUNT_ID, isAiGenerated: true, validateMediaWindow: true, publishNow: !!options.publishNow,
        scheduledFor: options.scheduledFor,
      }
      const archived = await publishArchivedSocial({
        kind: 'post', files: [finalImagePath],
        metadata: { ...postData, theme, aspect, publication, draft: options.contentJson ? JSON.parse(fs.readFileSync(options.contentJson, 'utf8')) : undefined },
      }, ([mediaPath]) => queueInstagramPost({ ...publication, mediaPath }))
      archivePath = archived.archive.relativePath
      queueResult = archived.result
      publicUrl = queueResult.mediaUrls?.[0]

      // Record to Continuity Ledger
      recordPostInHistory({
        id: `post-${timestamp}`,
        topic: postData.topic,
        hookHeadline: postData.hookHeadline,
        theme,
        mascot: postData.mascot,
        archivePath,
        zernioMediaUrls: queueResult.mediaUrls || [],
        aspectRatio: aspect,
        caption: postData.caption,
        hashtags: postData.hashtags,
        firstComment: postData.firstComment,
        status: queueResult?.status || 'unknown',
        scheduledFor: queueResult?.scheduledFor || null,
        queueId: targetQueueId,
        zernioPostId: queueResult?.postId || null,
        zernioCommentId: queueResult?.commentId || null,
        isAiGenerated: true,
        ...continuityFields(options.contentJson ? JSON.parse(fs.readFileSync(options.contentJson, 'utf8')) : { mascot: postData.mascot }),
      })
    } else {
      console.log(`\n1️⃣ [Dry Run] Skipped Drive archive and uploads. Polished image saved at: ${finalImagePath}`)
      queueResult = await queueInstagramPost({
        mediaPath: finalImagePath,
        caption: postData.caption,
        firstComment: postData.firstComment,
        queueId: targetQueueId,
        profileId: DEFAULT_PROFILE_ID,
        accountId: DEFAULT_INSTAGRAM_ACCOUNT_ID,
        isAiGenerated: true,
        dryRun: true,
        publishNow: options.publishNow,
        scheduledFor: options.scheduledFor,
      })
    }

    console.log(`\n======================================================`)
    console.log(`${options.dryRun ? "Dry run complete" : `Instagram post status: ${queueResult?.status || "unknown"}`}`)
    console.log(`======================================================`)
    console.log(`🖼️  Final Image: ${finalImagePath}`)
    if (publicUrl) console.log(`🔗 Public CDN URL: ${publicUrl}`)
    if (queueResult?.postId) console.log(`📡 Zernio Post ID: ${queueResult.postId}`)
    if (queueResult?.scheduledFor) console.log(`⏰ Scheduled Slot: ${queueResult.scheduledFor}`)
    console.log(`\n📝 CAPTION:\n${postData.caption}`)
    console.log(`\n💬 FIRST COMMENT:\n${postData.firstComment}`)
    console.log(`======================================================\n`)

    return {
      finalImagePath,
      publicUrl,
      archivePath,
      postData,
      queueResult,
      queueConfig: {
        profileId: DEFAULT_PROFILE_ID,
        queueId: targetQueueId,
        accountId: DEFAULT_INSTAGRAM_ACCOUNT_ID,
      },
    }
  }

  // PATH B: Generate a scaffold and draft visual polish instructions for built-in ImageGen.
  console.log(`1️⃣ Generating High-DPI Web-Native Composite Scaffolding (Headless Chrome)...`)
  const compositePath = path.join(tempDir, `post_web_composite_${timestamp}.png`)
  await captureComposite({
    template: templateType as any,
    theme,
    aspectRatio: aspect,
    mascot: postData.mascot,
    outputPath: compositePath,
    scaleFactor: 2,
  })

  console.log(`   ✅ Composite Scaffolding captured -> ${compositePath}`)

  const mockupDirective =
    theme === 'free-access'
      ? `4. High-End 3D Dual Offset Pill Badges:
   - Elevate the top "EARLY" crimson-red capsule (offset left) and bottom "ACCESS" dark-obsidian capsule (offset right) into thick, glossy 3D glassmorphic pills with glowing beveled edges and luminous neon bloom.
   - Maintain bold, punchy, ultra-crisp white typography with soft tactile embossing and subtle contact drop shadows where the top pill overlaps the bottom pill.`
      : theme === 'oracle-prompts'
      ? `4. High-End 3D Product Mockup & Pedestal:
   - Render the floating terminal prompts and circular "ORACLE AI CORE" seal with illuminated glass and holographic depth.`
      : `4. High-End 3D Product Mockup & Pedestal:
   - Render the central product asset (3D hardcover book, tablet HUD, or dossier) on an illuminated circular obsidian podium with ground caustics and volumetric depth.`

  const mascotDirective =
    postData.mascot === 'none'
      ? `3. No Mascot:
   - Do not render or hallucinate any characters or mascots.`
      : (() => {
          const mascotInfo = getCharacterInfo(postData.mascot || 'lobster_pointing')
          return `3. Seamless Mascot & Character Integration:
   - The cartoon crustacean mascot (${mascotInfo.description || mascotInfo.key}) must be rendered in rich 3D Pixar/DreamWorks animated style with soft matte chitin texture and natural ambient underwater lighting.
   - Apply soft environmental contact shadows and gentle caustic reflections to naturally ground the character into the scene without harsh backlights or artificial halo outlines.`
        })()

  const googleFlowPrompt = `Role: High-End 3D Sci-Fi / Benthic HUD Visual Enhancement Engine
Reference Image: Use the attached 2D composite image as the structural foundation, camera angle, and layout blueprint.

Core Enhancement Directives:
1. Photorealistic 3D Glassmorphic HUD & Brand Colors:
   - Elevate all flat 2D graphic cards and panels into sleek, illuminated 3D glassmorphic HUD monitors with subtle rounded bevels, volumetric luminescence, and glowing sacred crimson red (#ff453a) and electric cyan (#00c3ff) accent traces.
   - Preserve crisp typography legibility while giving headlines and key cards a luminous 3D emboss with soft neon bloom.
2. No Wasted Space & Balanced Composition:
   - Ensure dense, purposeful visual composition with zero dead or empty space.
   - Infuse atmospheric depth: subsea volumetric god rays, dark navy abyss background (#01060e / #021324), subtle organic micro-bubbles, water caustics, and micro-telemetry circuit traces in open areas.
${mascotDirective}
${mockupDirective}

Aspect Ratio: ${aspect}
Output Style: Ultra high-resolution, cinematic 8k aesthetic, pristine lighting, zero artifact noise.`

  console.log(`\n==============================================================================`)
  console.log(`🎨 LEGACY VISUAL POLISH DRAFT (REVISE WITH REVIEWED COPY)`)
  console.log(`==============================================================================`)
  console.log(googleFlowPrompt)
  console.log(`==============================================================================\n`)

  console.log(`==============================================================================`)
  console.log(`👉 NEXT STEPS FOR BUILT-IN IMAGEGEN POLISH:`)
  console.log(`1. Inspect the scaffold and edit it with the built-in image_gen.imagegen tool:`)
  console.log(`   📍 ${compositePath}`)
  console.log(`2. Follow instagram-post-creator and replace legacy text/CTA defaults with reviewed copy. Google Flow is a user-requested alternative.`)
  console.log(`3. Save the resulting polished render (e.g. to 'tmp/post_polished_${timestamp}.png').`)
  console.log(`4. Save reviewed copy to tmp/post-content.json, then ingest the inspected image:`)
  console.log(`   npm run post:create -- --theme ${theme} --polished-image tmp/post_polished_${timestamp}.png --content-json tmp/post-content.json`)
  console.log(`==============================================================================\n`)

  console.log(`📝 PREVIEW CAPTION:\n${postData.caption}\n`)
  console.log(`💬 PREVIEW FIRST COMMENT:\n${postData.firstComment}\n`)

  return {
    compositePath,
    googleFlowPrompt,
    postData,
    queueConfig: {
      profileId: DEFAULT_PROFILE_ID,
      queueId: isMarketingCampaign ? DEFAULT_LEADMAGNET_QUEUE_ID : DEFAULT_POST_QUEUE_ID,
      accountId: DEFAULT_INSTAGRAM_ACCOUNT_ID,
    },
  }
}

// CLI entry point
if (process.argv[1] && process.argv[1].endsWith('create-instagram-post.ts')) {
  const args = process.argv.slice(2)
  const getArg = (flag: string) => {
    const idx = args.indexOf(flag)
    return idx !== -1 ? args[idx + 1] : undefined
  }

  const topic = getArg('--topic')
  const theme = getArg('--theme')
  const mascot = getArg('--mascot') as CharacterKey | 'none' | undefined
  const aspect = getArg('--aspect') as '3:4' | '4:5' | '1:1' | undefined
  const template = getArg('--template') as
    | 'marketing-leadmagnet'
    | 'prompt-vault'
    | 'hook'
    | 'spec-showdown'
    | 'directives'
    | undefined
  const composite = args.includes('--composite')
  const dryRun = args.includes('--dry-run')
  const publishNow = args.includes('--publish-now')
  const scheduledFor = getArg('--scheduled-for')
  const prompt = getArg('--prompt')
  const polishedImage = getArg('--polished-image') || getArg('--input-image')
  const contentJson = getArg('--content-json')

  createInstagramPost({
    topic,
    theme,
    mascot,
    aspectRatio: aspect,
    template,
    composite,
    dryRun,
    publishNow,
    scheduledFor,
    prompt,
    polishedImage,
    contentJson,
  }).catch((err) => {
    console.error('❌ Post Generation Failed:', err)
    process.exit(1)
  })
}
