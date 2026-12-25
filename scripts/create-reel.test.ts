import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  CTA_GOAL_CONFIGS,
  withReelWebsiteCta,
  getLocalClipPool,
  selectRecycledClipSequence,
  resolveColorGradingPresets,
  buildAntigravityOutroPrompt,
  autoCommitReelPublish,
  checkReelVideoBudget,
  resolveReelSceneFrames,
  resolveReelThumbnailPath,
  shouldExtractFrameZeroThumbnail,
  loadReviewedReelScript,
  reelQueue,
  resolveReelDisclosures,
  resolveReelFirstComment,
  resolveYouTubeCategoryId,
  resolveYouTubeDefaultAudioLanguage,
  resolveYouTubeTags,
} from './create-reel'
import { getImageMimeType } from './generate-video'

describe('Reviewed reel production inputs', () => {
  it('routes old dance drafts to the dedicated queue and leaves other shows alone', () => {
    const lab = '6b10f0a6904f9044c99cc13c'
    const oldDraft = { format: 'instrumental-dance', queueId: lab }
    expect(reelQueue(oldDraft)).toBe('6b220a2e375622287eccc272')
    expect(() => reelQueue(oldDraft, lab)).toThrow('dedicated queue')
    expect(reelQueue({ format: 'animated-sketch', queueId: lab })).toBe(lab)
  })

  it('allows a longer Omni plan inside the budget and stops an expensive plan', () => {
    expect(checkReelVideoBudget([4, 6, 4, 6, 4, 6], 'gemini-omni-1.2-flash')).toBe(2.1)
    expect(() => checkReelVideoBudget([8, 8, 8, 8, 8, 8], 'gemini-omni-1.2-flash')).toThrow('exceeds')
    expect(() => checkReelVideoBudget([4, 4, 4, 4, 4, 4], 'unknown-model')).toThrow('verified video rate')
  })

  it('requires images for all character scenes and preserves authored narration', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-inputs-'))
    try {
      expect(() => resolveReelSceneFrames(directory)).toThrow('scene-4.png')
      for (const n of [4, 5, 6]) fs.writeFileSync(path.join(directory, `scene-${n}.png`), 'image')
      const frames = resolveReelSceneFrames(directory)
      expect(frames.slice(0, 3)).toEqual([undefined, undefined, undefined])
      expect(frames[3]).toBe(path.join(directory, 'scene-4.png'))
      const draft = { title: 'A quiet hour', topic: 'A quiet hour', hookHeadline: 'One more meeting?', narrationScript: 'Close one tab. Finish the task you chose.', caption: 'Let the surface wait.', firstComment: 'Take the audit.', youtubeTitle: 'One more meeting?', youtubeDescription: 'Take the audit.', scenePrompts: Array(6).fill('A concrete shot'), hashtags: ['#Moltology'] }
      const file = path.join(directory, 'draft.json')
      const legacyDraft = {
        ...draft,
        caption: 'Try the audit at moltology.org/quiz.',
        firstComment: 'https://moltology.org/quiz/?utm_source=instagram',
        youtubeDescription: 'Try https://moltology.org/quiz#start or visit https://moltology.org/forum.',
      }
      fs.writeFileSync(file, JSON.stringify(legacyDraft))
      expect(loadReviewedReelScript(file)).toMatchObject({
        narrationScript: draft.narrationScript,
        caption: 'Try the audit at https://moltology.org/moltmax.',
        firstComment: 'https://moltology.org/moltmax?utm_source=instagram',
        youtubeDescription: 'Try https://moltology.org/moltmax#start or visit https://moltology.org/forum.',
      })
      expect(CTA_GOAL_CONFIGS.quiz.url).toBe('https://moltology.org/moltmax')
      expect(CTA_GOAL_CONFIGS.moltmatch.url).toBe('https://moltology.org/moltmatch')
      expect(CTA_GOAL_CONFIGS.moltmatch.firstCommentText).toContain('https://moltology.org/moltmatch')
      expect(CTA_GOAL_CONFIGS.quiz.firstCommentText).toContain(CTA_GOAL_CONFIGS.quiz.url)
      expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(legacyDraft)
      fs.writeFileSync(file, JSON.stringify({ ...draft, scenePrompts: [] }))
      expect(() => loadReviewedReelScript(file)).toThrow('six scene prompts')
      fs.writeFileSync(file, JSON.stringify({ ...draft, isAiGenerated: 'true' }))
      expect(() => loadReviewedReelScript(file)).toThrow('isAiGenerated')
      fs.writeFileSync(file, JSON.stringify({ ...draft, containsSyntheticMedia: 1 }))
      expect(() => loadReviewedReelScript(file)).toThrow('containsSyntheticMedia')
      fs.writeFileSync(file, JSON.stringify({ ...draft, tiktokCommercialContentType: 'sponsored' }))
      expect(() => loadReviewedReelScript(file)).toThrow('tiktokCommercialContentType')
      fs.writeFileSync(file, JSON.stringify({ ...draft, tiktokCoverTimestampMs: -10 }))
      expect(() => loadReviewedReelScript(file)).toThrow('tiktokCoverTimestampMs')
      fs.writeFileSync(file, JSON.stringify({ ...draft, youtubeCategoryId: 'comedy' }))
      expect(() => loadReviewedReelScript(file)).toThrow('youtubeCategoryId')
      fs.writeFileSync(file, JSON.stringify({ ...draft, tiktokCommercialContentType: 'none', tiktokCoverTimestampMs: 0, youtubeCategoryId: '23' }))
      expect(loadReviewedReelScript(file)).toMatchObject({
        tiktokCommercialContentType: 'none',
        tiktokCoverTimestampMs: 0,
        youtubeCategoryId: '23',
      })
    } finally {
      fs.rmSync(directory, { recursive: true, force: true })
    }
  })

  it('resolves AI disclosure defaults and overrides per platform without tying to customVideo', () => {
    expect(resolveReelDisclosures({}, {})).toEqual({ isAiGenerated: true, containsSyntheticMedia: true })

    for (const format of ['animated-lesson', 'animated-sketch', 'molt-pod-reaction', 'oracle-mailbag']) {
      expect(resolveReelDisclosures({}, { format })).toEqual({ isAiGenerated: false, containsSyntheticMedia: false })
    }

    expect(
      resolveReelDisclosures({}, { format: 'animated-sketch', isAiGenerated: true, containsSyntheticMedia: false }),
    ).toEqual({ isAiGenerated: true, containsSyntheticMedia: false })

    expect(
      resolveReelDisclosures(
        { isAiGenerated: true, containsSyntheticMedia: false },
        { format: 'animated-lesson', isAiGenerated: false, containsSyntheticMedia: true },
      ),
    ).toEqual({ isAiGenerated: true, containsSyntheticMedia: false })

    expect(
      resolveReelDisclosures(
        { containsSyntheticMedia: false },
        { isAiGenerated: true, containsSyntheticMedia: true },
      ),
    ).toEqual({ isAiGenerated: true, containsSyntheticMedia: false })
    expect(resolveReelFirstComment({}, { firstComment: 'More crustacean logic: https://moltology.org' })).toBe(
      'More crustacean logic: https://moltology.org',
    )
    expect(resolveReelFirstComment({ noFirstComment: true }, { firstComment: 'More crustacean logic: https://moltology.org' })).toBeUndefined()
  })

  it('auto-discovers checks/frame-zero.jpg and respects explicit overrides and --no-thumbnail', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-thumb-'))
    try {
      const checksDir = path.join(dir, 'checks')
      fs.mkdirSync(checksDir, { recursive: true })
      const frameZero = path.join(checksDir, 'frame-zero.jpg')
      fs.writeFileSync(frameZero, 'jpg')
      const customThumb = path.join(dir, 'custom.png')
      fs.writeFileSync(customThumb, 'png')
      const draftPath = path.join(dir, 'draft.json')
      fs.writeFileSync(draftPath, '{}')
      const videoPath = path.join(dir, 'final.mp4')
      fs.writeFileSync(videoPath, 'mp4')

      expect(resolveReelThumbnailPath({ contentJsonPath: draftPath }, { format: 'animated-sketch' })).toBe(frameZero)
      expect(resolveReelThumbnailPath({ customVideo: videoPath }, { format: 'animated-sketch' })).toBe(frameZero)
      expect(resolveReelThumbnailPath({ contentJsonPath: draftPath, noThumbnail: true }, { format: 'animated-sketch' })).toBeUndefined()
      expect(resolveReelThumbnailPath({ contentJsonPath: draftPath, platform: 'instagram' }, { format: 'animated-sketch' })).toBe(frameZero)
      expect(resolveReelThumbnailPath({ contentJsonPath: draftPath, platform: 'tiktok' }, { format: 'animated-sketch' })).toBe(frameZero)
      expect(resolveReelThumbnailPath({ contentJsonPath: draftPath, thumbnailPath: customThumb }, {})).toBe(customThumb)
      expect(resolveReelThumbnailPath({ contentJsonPath: draftPath }, { thumbnail: './custom.png' })).toBe(customThumb)
      expect(() =>
        resolveReelThumbnailPath({ contentJsonPath: draftPath, thumbnailPath: path.join(dir, 'missing.jpg') }, {}),
      ).toThrow('Thumbnail file not found')

      expect(shouldExtractFrameZeroThumbnail({ platform: 'all' }, undefined, videoPath)).toBe(true)
      expect(shouldExtractFrameZeroThumbnail({}, undefined, videoPath)).toBe(true)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'youtube' }, undefined, videoPath)).toBe(true)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'all', noThumbnail: true }, undefined, videoPath)).toBe(false)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'all' }, frameZero, videoPath)).toBe(false)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'instagram' }, undefined, videoPath)).toBe(true)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'tiktok' }, undefined, videoPath)).toBe(true)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'youtube' }, undefined, 'https://media.zernio.com/video.mp4')).toBe(false)
      expect(shouldExtractFrameZeroThumbnail({ platform: 'youtube' }, undefined, path.join(dir, 'missing.mp4'))).toBe(false)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('resolves YouTube category, audio language, and deduplicated fallback tags cleanly', () => {
    expect(resolveYouTubeCategoryId({ format: 'instrumental-dance' })).toBe('10')
    expect(resolveYouTubeCategoryId({ format: 'animated-lesson' })).toBe('27')
    expect(resolveYouTubeCategoryId({ format: 'oracle-mailbag' })).toBe('27')
    expect(resolveYouTubeCategoryId({ format: 'animated-sketch' })).toBe('23')
    expect(resolveYouTubeCategoryId({ format: 'molt-pod-reaction' })).toBe('24')
    expect(resolveYouTubeCategoryId({ format: 'animated-sketch', youtubeCategoryId: '24' })).toBe('24')
    expect(resolveYouTubeCategoryId({ format: 'animated-sketch', youtubeCategoryId: '24' }, '27')).toBe('27')
    expect(() => resolveYouTubeCategoryId({}, 'abc')).toThrow('Invalid YouTube categoryId')

    expect(resolveYouTubeDefaultAudioLanguage({ format: 'instrumental-dance' })).toBeNull()
    expect(resolveYouTubeDefaultAudioLanguage({ format: 'animated-sketch' })).toBe('en')
    expect(resolveYouTubeDefaultAudioLanguage({})).toBe('en')

    expect(resolveYouTubeTags({ youtubeTags: ['custom'], hashtags: ['#Ignored'] })).toEqual(['custom'])
    expect(resolveYouTubeTags({ youtubeTags: [], hashtags: ['#CrabLogic', '#Moltology'], series: 'Crab Logic' })).toEqual([
      'CrabLogic',
      'Moltology',
      'Crab Logic',
      'shorts',
    ])
  })
})

describe('Reels & Shorts clip recycling and grading', () => {
  it('indexes local clips and selects a non-empty sequence of 6 recycled clips', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-clip-pool-'))
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(directory)
    try {
      fs.mkdirSync(path.join(directory, 'tmp'), { recursive: true })
      // This test checks indexing and selection only, not video decoding.
      fs.writeFileSync(path.join(directory, 'tmp', 'veo-scene-1.mp4'), '')
      fs.writeFileSync(path.join(directory, 'tmp', 'veo-scene-2.mp4'), '')
      const pool = getLocalClipPool()
      expect(pool).toHaveLength(2)
      const sequence = selectRecycledClipSequence(6, 'Test Topic', 'moltmaxxing')
      expect(sequence).toHaveLength(6)
      expect(sequence.every((file) => pool.some((clip) => clip.path === file))).toBe(true)
    } finally {
      cwd.mockRestore()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  })

  it('resolves cohesive contextual color grading presets across 6 scenes', () => {
    // Default 6-scene ecdysis progression: Scenes 1-3 thermal-melt, Scenes 4-6 benthic-cyan
    const defaultPresets = resolveColorGradingPresets('ecdysis', 'Generic Topic', 6)
    expect(defaultPresets).toEqual([
      'thermal-melt',
      'thermal-melt',
      'thermal-melt',
      'benthic-cyan',
      'benthic-cyan',
      'benthic-cyan',
    ])

    // Photonics topics: all photonics-matrix
    const photonicsPresets = resolveColorGradingPresets('moltmaxxing', 'Silicon Photonics and Laser Waveguides', 6)
    expect(photonicsPresets).toEqual(Array(6).fill('photonics-matrix'))

    // Torque & Carapace topics: human-world half thermal-melt, deep-sea half calcified-armor
    const torquePresets = resolveColorGradingPresets('pincer-torque', '800 Nm Pincer Torque Dynamometry', 6)
    expect(torquePresets).toEqual([
      'thermal-melt',
      'thermal-melt',
      'thermal-melt',
      'calcified-armor',
      'calcified-armor',
      'calcified-armor',
    ])

    // Abyssal & Subsea topics: all benthic-cyan
    const abyssalPresets = resolveColorGradingPresets('benthic-depth', 'Subsea Datacenter Cooling', 6)
    expect(abyssalPresets).toEqual(Array(6).fill('benthic-cyan'))

    // Explicit user override
    const overridePresets = resolveColorGradingPresets('ecdysis', 'Generic Topic', 6, 'calcified-armor')
    expect(overridePresets).toEqual(Array(6).fill('calcified-armor'))
  })
})

describe('Antigravity CTA outro elevation', () => {
  it('builds an Antigravity image generator prompt that preserves typography and carries theme and topic', () => {
    const prompt = buildAntigravityOutroPrompt({
      theme: 'ecdysis',
      topic: 'Hydrostatic Cooling',
      headline: 'SUBMIT. SHED. ASCEND.',
      subheadline: 'CALCULATE YOUR MOLT CLEARANCE',
      url: 'moltology.org/quiz',
      actionText: '⚡ TAKE THE 15-STAGE TEST',
    })
    expect(prompt).toContain('3D glassmorphic HUD panel')
    expect(prompt).toContain('Theme: ecdysis')
    expect(prompt).toContain('Topic: Hydrostatic Cooling')
    expect(prompt).toContain('headline "SUBMIT. SHED. ASCEND."')
    expect(prompt).toContain('subheadline "CALCULATE YOUR MOLT CLEARANCE"')
    expect(prompt).toContain('URL "moltology.org/quiz"')
    expect(prompt).toContain('9:16 vertical orientation')
  })

  it('falls back to default benthic theme and standard headlines when omitted', () => {
    const prompt = buildAntigravityOutroPrompt({ topic: 'Deep Trench Cooling' })
    expect(prompt).toContain('Theme: benthic')
    expect(prompt).toContain('Topic: Deep Trench Cooling')
    expect(prompt).toContain('SUBMIT. SHED. ASCEND.')
  })

  it('maps reference image extensions to Veo mime types', () => {
    expect(getImageMimeType('a/frame.png')).toBe('image/png')
    expect(getImageMimeType('a/frame.JPG')).toBe('image/jpeg')
    expect(getImageMimeType('a/frame.jpeg')).toBe('image/jpeg')
    expect(getImageMimeType('a/frame.webp')).toBe('image/webp')
  })
})

describe('autoCommitReelPublish', () => {
  it('handles git staging and commit gracefully without throwing', () => {
    const execSpy = vi.fn()
      .mockReturnValueOnce('')
      .mockReturnValueOnce('content/social/instagram-reel-history.json')
      .mockReturnValueOnce('')
    const res = autoCommitReelPublish('reel-test-123', 'Test Topic', { runGit: execSpy })
    expect(res.success).toBe(true)
    expect(execSpy).toHaveBeenCalledTimes(3)
  })
})


describe('Website invitations', () => {
  it('replaces legacy endings without losing narration, punctuation or decimals', () => {
    const body = 'Pick one task. Work for 2.5 minutes! Close the tab?'
    expect(withReelWebsiteCta(`${body} Comment QUIZ at moltology dot org.`, CTA_GOAL_CONFIGS.codex))
      .toBe(`${body} ${CTA_GOAL_CONFIGS.codex.endingScriptPhrases[0]}`)
    expect(withReelWebsiteCta(`${body} Learn more at moltology.org/quiz.`, CTA_GOAL_CONFIGS.guide))
      .toBe(`${body} ${CTA_GOAL_CONFIGS.guide.endingScriptPhrases[0]}`)
    const rewritten = withReelWebsiteCta(`${body} Save this for Monday.`, CTA_GOAL_CONFIGS.quiz)
    expect(withReelWebsiteCta(rewritten, CTA_GOAL_CONFIGS.quiz)).toBe(rewritten)
  })
})
