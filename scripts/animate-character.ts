#!/usr/bin/env tsx
/**
 * Animated lessons with the site's 3D characters: voice, render, compose.
 *
 *   npm run anim:create -- --lesson tmp/anim-next/lesson.json
 *   npm run anim:create -- --lesson content/animation/examples/daily-shedding-routine.json --silent --scale 0.5
 *
 * Writes everything under tmp/anim-<lesson id>/ (or --out-dir): voice.mp3 + words.json,
 * timeline.json, frames/, scene clips, preview stills, final.mp4 and draft.json. Queue the
 * inspected final.mp4 with `npm run reel:create -- --content-json <out>/draft.json --custom-video <out>/final.mp4`.
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { buildTimeline, castLook, castOf, groundingReport, lessonProblems, reelDraftFrom, resolveLessonSfxCues, softenClippingGestures, type Lesson } from './lib/character-animation/lesson'
import { directionReport } from './lib/character-animation/direction'
import { rehearse, type FrameClip } from '../src/lib/avatar3d/rehearse'
import { lessonScore } from './lib/character-animation/lyria'
import { voiceLesson } from './lib/character-animation/voices'
import { mixSfxIntoAudio } from './lib/character-animation/sfx'
import { checkCachedFrames, FILM_SAMPLES, renderFrames } from './lib/character-animation/render'
import { defaultBackdrop, headlineOverlays, normaliseBackdrop, OUT_H, OUT_W, renderBrollPlaceholderCard, renderBrollSceneClip, renderForumMonitorCard, renderHeadlineCards, renderMonitorCard, renderMonitorImageCard, renderMonitorVideoScene, renderOutroText, renderSceneClip, renderSourceClipScene, renderStillSceneClip, setFrameSize } from './lib/character-animation/compose'
import { tokenizeScriptText } from './lib/tts-engine'
import { renderHookSticker, writeHookProofs } from './lib/character-animation/hook-sticker'
import { renderHookTitle } from './lib/character-animation/hook-title'
import { fileDataUrl, sampleBackdropLight, setArtFiles, textureUrls } from './lib/character-animation/set-art'
import { PICTURE_STYLES, SHOTS, type PictureStyle } from '../src/lib/avatar3d/scripted'
import { finishMouthCheck, mouthCheckLabels, mouthCheckLesson } from './lib/character-animation/mouth-check'

/** Same narrator as the reels (scripts/create-reel.ts REEL_NARRATOR_VOICE). */
const NARRATOR = 'BOOK RECORD REGULAR'
const FPS = 30
const OUTRO_SECONDS = 2.5

interface Args {
  lesson: string
  outDir?: string
  silent: boolean
  voice?: string
  rate?: string
  scale: number
  framesOnly: boolean
  reuseFrames: boolean
  force: boolean
  maxSeconds?: number
  art: boolean
  allowClipping: boolean
  check: boolean
  mouthCheck: boolean
  samples?: number
  style?: PictureStyle
}

function parseArgs(argv: string[]): Args {
  const args: Args = { lesson: '', silent: false, scale: 1, framesOnly: false, reuseFrames: false, force: false, art: true, allowClipping: false, check: false, mouthCheck: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--lesson') args.lesson = argv[++i]
    else if (a === '--out-dir') args.outDir = argv[++i]
    else if (a === '--silent') args.silent = true
    else if (a === '--voice') args.voice = argv[++i]
    else if (a === '--rate') args.rate = argv[++i]
    else if (a === '--scale') args.scale = Number(argv[++i])
    else if (a === '--frames-only') args.framesOnly = true
    else if (a === '--reuse-frames') args.reuseFrames = true
    else if (a === '--force') args.force = true
    else if (a === '--max-seconds') args.maxSeconds = Number(argv[++i])
    else if (a === '--no-art') args.art = false
    else if (a === '--allow-clipping') args.allowClipping = true
    else if (a === '--check') args.check = true
    else if (a === '--mouth-check') args.mouthCheck = true
    else if (a === '--samples') args.samples = Number(argv[++i])
    else if (a === '--style') args.style = argv[++i] as PictureStyle
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: npm run anim:create -- --lesson <lesson.json> [options]

  --silent          No voice: estimated word timings, silent audio (cloud tests, layout checks)
  --voice <name>    Narrator's Fish voice (default ${NARRATOR}, same as reels); characters use their cast voice
  --rate <pct>      Voice pace for every take (default +12%; long-form uses +0%)
  --scale <0..1>    Render the 3D at a fraction of 1080x1920 (0.5 for quick tests)
  --max-seconds <n> Only render the first n seconds (motion tests)
  --frames-only     Stop after rendering frames
  --style <name>    Picture style in place of the lesson's (${PICTURE_STYLES.join(', ')})
  --samples <n>     Drawings averaged per frame for motion blur and soft focus (default 8, or 1 below 0.75 scale)
  --reuse-frames    Skip the 3D render and reuse frames/ from the last run
  --out-dir <dir>   Default tmp/anim-<lesson id>
  --no-art          Ignore the set's painted art kit (plain colours, drawn backdrop)
  --force           Allow lesson problems for tests only (use --silent for portrait shorts)
  --check           Voice, plan and rehearse only (acting + clipping report), no frames
  --allow-clipping  Render even if the rehearsal finds body parts passing through each other
  --mouth-check     Lip sync check instead of the lesson: face close-ups on each speaker with the
                    mouth shape letters and the voice waveform, to <out>/mouth-check/mouth-check.mp4`)
      process.exit(0)
    }
  }
  if (!args.lesson) throw new Error('Pass --lesson <lesson.json>')
  if (!(args.scale > 0 && args.scale <= 1)) throw new Error('--scale must be between 0 and 1')
  if (args.samples !== undefined && !(args.samples >= 1 && args.samples <= 32)) throw new Error('--samples must be between 1 and 32')
  if (args.style && !PICTURE_STYLES.includes(args.style)) throw new Error(`--style must be one of ${PICTURE_STYLES.join(', ')}`)
  return args
}

const even = (n: number) => Math.round(n / 2) * 2

/** Stills of the finished file at the moments the reel rules ask to check. */
function previewStills(video: string, outDir: string, moments: Record<string, number>, maxSeconds?: number) {
  fs.mkdirSync(outDir, { recursive: true })
  const ceiling = maxSeconds !== undefined ? Math.max(0, maxSeconds - 0.08) : undefined
  for (const [name, t] of Object.entries(moments)) {
    const clamped = ceiling !== undefined ? Math.min(Math.max(0, t), ceiling) : Math.max(0, t)
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', clamped.toFixed(3), '-i', video, '-frames:v', '1', '-q:v', '3', path.join(outDir, `${name}.jpg`)])
  }
}

/**
 * Rehearses the whole timeline without drawing (a second or two) and makes sure no claw, leg or
 * body passes through another. Automatic gestures that cause it are toned down until it is clean;
 * anything left comes from hand-written direction and stops the render, with the frames listed.
 */
function checkClipping(timeline: Parameters<typeof rehearse>[0], ids: string[], outDir: string, allow: boolean) {
  let clips: FrameClip[] = rehearse(timeline)
  for (let round = 0; clips.length && round < 4; round++) {
    const changed = softenClippingGestures(timeline, clips)
    if (!changed) break
    console.log(`🦾 Toned down ${changed} gesture${changed === 1 ? '' : 's'} that crossed a body part`)
    clips = rehearse(timeline)
  }
  fs.writeFileSync(path.join(outDir, 'clipping.json'), JSON.stringify(clips, null, 2))
  if (!clips.length) {
    console.log('🦾 Clipping check: clean (no parts pass through each other)')
    return
  }
  // One line per run of frames with the same parts.
  const runs: { from: number; to: number; clip: FrameClip }[] = []
  for (const c of clips) {
    const prev = runs.find((r) => r.clip.who === c.who && r.clip.other === c.other && r.clip.parts.join() === c.parts.join() && c.frame - r.to <= 2)
    if (prev) {
      prev.to = c.frame
      if (c.depth > prev.clip.depth) prev.clip = c
    } else runs.push({ from: c.frame, to: c.frame, clip: c })
  }
  const lines = runs.map(({ from, to, clip }) => {
    const whom = clip.who === clip.other ? `${ids[clip.who]}'s ${clip.parts[0]} through its own ${clip.parts[1]}` : `${ids[clip.who]}'s ${clip.parts[0]} through ${ids[clip.other]}'s ${clip.parts[1]}`
    return `   • ${(from / timeline.fps).toFixed(2)}s–${(to / timeline.fps).toFixed(2)}s (frames ${from}–${to}): ${whom}, ${Math.round(clip.depth * 100)}% deep`
  })
  console.log(`⚠️  Clipping check found parts passing through each other:\n${lines.join('\n')}`)
  if (!allow) throw new Error('Fix the direction at those moments (pose, reaction, turn or marks), or pass --allow-clipping for a test render')
}

/** `--mouth-check`: the lesson as face close-ups with the shape letters and waveform (mouth-check.ts). */
async function mouthCheck(
  lesson: Lesson,
  looks: Record<string, ReturnType<typeof castLook>>,
  voice: Awaited<ReturnType<typeof voiceLesson>>,
  o: { width: number; height: number; outDir: string; maxSeconds?: number; art: boolean },
) {
  const { audio, words, talkBy, mouthBy, emphasisBy, accentBy, clipWindows } = voice
  const dir = path.join(o.outDir, 'mouth-check')
  fs.mkdirSync(dir, { recursive: true })
  const { timeline } = buildTimeline(mouthCheckLesson(lesson), looks, words, talkBy, { width: o.width, height: o.height, fps: FPS, tail: 0.8, hookLift: 0, mouthBy, emphasisBy, accentBy, clipWindows })
  if (o.maxSeconds) timeline.frames = Math.min(timeline.frames, Math.ceil(o.maxSeconds * FPS))
  const art = o.art ? await setArtFiles(lesson.set, lesson.setVariant) : {}
  timeline.setArt = textureUrls(art)
  const framesDir = path.join(dir, 'frames')
  fs.rmSync(framesDir, { recursive: true, force: true })
  console.log(`👄 Mouth check: rendering ${timeline.frames} close-up frames...`)
  await renderFrames(timeline, { outDir: framesDir, onProgress: (n, total, ms) => console.log(`   ${n}/${total} frames · ${ms.toFixed(0)} ms/frame`) })
  const backdrop = art.plate ? await normaliseBackdrop(art.plate, path.join(dir, 'backdrop.png')) : await defaultBackdrop(path.join(dir, 'backdrop.png'), lesson.set)
  const clip = await renderSceneClip({ framesDir, fps: FPS, start: 0, count: timeline.frames, backdrop, outPath: path.join(dir, 'close-ups.mp4') })
  const names = castOf(lesson).map((c) => c.id)
  const out = await finishMouthCheck({
    clip,
    audio,
    labels: mouthCheckLabels((timeline.mouthBy ?? []).map((m) => m.slice(0, timeline.frames)), names, FPS),
    fps: FPS,
    outPath: path.join(dir, 'mouth-check.mp4'),
    width: OUT_W,
    height: OUT_H,
  })
  console.log(`✅ Mouth check: ${path.relative(process.cwd(), out)}`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const lessonPath = path.resolve(args.lesson)
  const lesson: Lesson = JSON.parse(fs.readFileSync(lessonPath, 'utf8'))
  const requireHookSticker = lesson.format !== 'clip' && lesson.aspect !== '16:9' &&
    !args.silent && !args.mouthCheck && !args.framesOnly
  const problems = lessonProblems(lesson, { requireHookSticker })
  if (problems.length) {
    console.log(`⚠️  Lesson check:\n${problems.map((p) => `   • ${p}`).join('\n')}`)
    if (!args.force || requireHookSticker) throw new Error('Fix the lesson (use --silent --force for a test render)')
  }
  const outDir = path.resolve(args.outDir ?? path.join('tmp', `anim-${lesson.id}`))
  fs.mkdirSync(outDir, { recursive: true })
  const rel = (p: string) => path.resolve(path.dirname(lessonPath), p)
  // Check the actual title/artwork before spending anything on voice or frames.
  const titleRendered = lesson.hookTitle
    ? await renderHookTitle(lesson.hookTitle, path.join(outDir, 'hook-title.png'))
    : undefined
  const sticker = !titleRendered && lesson.hookSticker
    ? await renderHookSticker(lesson.hookSticker, path.dirname(lessonPath), path.join(outDir, 'hook-sticker.png'))
    : undefined

  const isSketch = lesson.format === 'sketch'
  const isReaction = lesson.format === 'reaction'
  const isClip = lesson.format === 'clip'
  const wide = lesson.aspect === '16:9'
  if (wide) setFrameSize(1920, 1080)
  const turnGap = lesson.turnGap ?? (isSketch ? 0.14 : isReaction ? 0.22 : 0.35)
  const tail = lesson.tail ?? (isSketch ? 0.3 : isReaction ? 0.35 : isClip ? 0.4 : 0.8)
  const noOutro = isClip || lesson.outro === 'none' || ((isSketch || isReaction) && !lesson.outro)
  const ctaDurationSeconds = noOutro ? 0 : OUTRO_SECONDS
  const bgVolume = lesson.bgVolume ?? (isSketch || isReaction ? 0 : undefined)

  const looks = Object.fromEntries(castOf(lesson).map((c) => [c.id, castLook(c.id, undefined, c.equipment)]))
  const look = looks[lesson.host]
  const narratorVoice = args.voice || (process.env.FISH_VOICE_REFERENCE_ID ? '' : NARRATOR)
  const { audio, words, talkBy, mouthBy, emphasisBy, accentBy, clipWindows } = await voiceLesson(lesson, outDir, {
    silent: args.silent,
    fps: FPS,
    narratorVoice,
    turnGap,
    rate: args.rate,
    lessonDir: path.dirname(lessonPath),
  })
  if (clipWindows) {
    const totalClipSec = Object.values(clipWindows).reduce((sum, w) => sum + (w.end - w.start), 0)
    const totalDur = Math.max(0.001, (words.at(-1)?.endMs ?? 0) / 1000, ...Object.values(clipWindows).map((w) => w.end)) + tail
    const ratio = totalClipSec / totalDur
    console.log(`⚖️  Fair-use check: ${totalClipSec.toFixed(1)}s clipped / ${totalDur.toFixed(1)}s total (${Math.round(ratio * 100)}%)`)
    if (ratio > 0.38 && !args.force) {
      throw new Error(`Source clips take ${Math.round(ratio * 100)}% of runtime (max 38%). Trim clips or expand commentary, or pass --force for a test.`)
    }
  }
  const width = even((wide ? 1920 : 1080) * args.scale)
  const height = even((wide ? 1080 : 1920) * args.scale)
  if (args.mouthCheck) {
    await mouthCheck(lesson, looks, { audio, words, talkBy, mouthBy, emphasisBy, accentBy, clipWindows }, { width, height, outDir, maxSeconds: args.maxSeconds, art: args.art })
    return
  }
  const { timeline, windows, hookEnd } = buildTimeline(lesson, looks, words, talkBy, {
    width,
    height,
    fps: FPS,
    tail,
    hookLift: isClip ? 0 : 0.9,
    mouthBy,
    emphasisBy,
    accentBy,
    clipWindows,
  })
  if (args.maxSeconds) timeline.frames = Math.min(timeline.frames, Math.ceil(args.maxSeconds * FPS))
  timeline.style = args.style ?? lesson.style ?? 'natural'
  timeline.samples = args.samples ?? (args.scale >= 0.75 ? FILM_SAMPLES : 1)
  const gestures = timeline.cues.filter((c) => c.gesture)
  console.log(`🎭 Acting: ${gestures.length} gestures (${gestures.filter((c) => c.auto).length} automatic)`)
  checkClipping(timeline, castOf(lesson).map((c) => c.id), outDir, args.allowClipping || args.check)
  const grounding = groundingReport(lesson, looks, timeline, windows)
  fs.writeFileSync(path.join(outDir, 'grounding.json'), `${JSON.stringify(grounding, null, 2)}\n`)
  if (grounding.scenes.length) {
    const summary = grounding.scenes.map((s) => `s${s.scene}:${Math.round(s.footYFrac * 100)}%`).join(' ')
    console.log(`📐 Grounding: ${summary}${grounding.warnings.length ? ` (${grounding.warnings.length} warning${grounding.warnings.length === 1 ? '' : 's'})` : ' (clean)'}`)
    for (const w of grounding.warnings) console.log(`⚠️  Grounding: ${w}`)
  }
  const direction = directionReport(lesson, timeline, windows)
  fs.writeFileSync(path.join(outDir, 'direction.json'), `${JSON.stringify(direction, null, 2)}\n`)
  console.log(`🎥 Direction: ${direction.shots.length} shots, ${direction.averageSeconds.toFixed(1)}s each (${direction.shots.map((s) => `${s.on} ${s.size}`).join(' · ')})`)
  for (const note of direction.notes) console.log(`   • ${note}`)
  const cutawayDurations = lesson.scenes.flatMap((scene, i) => {
    const w = windows[i]
    if (!w || (!scene.brollVideo && !scene.monitorVideo)) return []
    const kind = scene.brollVideo ? 'brollVideo' : 'monitorVideo'
    return [`scene ${i + 1} (${kind}): ${(w.end - w.start).toFixed(1)}s`]
  })
  if (cutawayDurations.length) {
    console.log(`🎬 Cutaway scenes: ${cutawayDurations.join(', ')}`)
  }
  const sfxCues = resolveLessonSfxCues(lesson, words, windows)
  if (sfxCues.length) {
    console.log(`🔊 SFX: ${sfxCues.length} cue${sfxCues.length === 1 ? '' : 's'} (${sfxCues.map((c) => `${c.sound}@${c.t.toFixed(1)}s`).join(', ')})`)
  }
  if (args.check) {
    fs.writeFileSync(path.join(outDir, 'timeline.json'), JSON.stringify({ ...timeline, talk: undefined, talkBy: undefined }, null, 2))
    return
  }
  // The set's painted art kit (content/animation/sets/), if it has one: textures go to the 3D set,
  // the plate becomes the default backdrop.
  const hasCustomBackdrop = Boolean(lesson.backdrop || lesson.scenes.some((s) => s.backdrop))
  const art = args.art ? await setArtFiles(lesson.set, lesson.setVariant) : {}
  // A lesson's own backdrop replaces the set's painted plate in 3D too, or the plate card covers it.
  if (lesson.backdrop) art.plate = rel(lesson.backdrop)
  // And its own floor tile replaces the set's, so the ground matches the painting.
  if (lesson.floor) art.floor = rel(lesson.floor)
  // Custom backdrops without a custom floor use a shadow-catcher-only floor so permanent set floors don't smear over them.
  if (hasCustomBackdrop && !lesson.floor) {
    delete art.floor
    delete art.rug
  }
  const scenePlates: Record<string, string> = {}
  lesson.scenes.forEach((scene, i) => {
    if (!scene.backdrop) return
    const file = rel(scene.backdrop)
    if (!fs.existsSync(file)) throw new Error(`Scene ${i + 1} backdrop not found: ${file}`)
    scenePlates[`scene-${i}`] = fileDataUrl(file)
  })
  if (Object.keys(art).length || Object.keys(scenePlates).length) {
    console.log(`🎨 Set art: ${[...Object.keys(art), ...Object.keys(scenePlates)].join(', ')}`)
  }
  timeline.setArt = {
    ...textureUrls(art),
    ...(hasCustomBackdrop && !lesson.floor ? { shadowOnlyFloor: true } : {}),
    ...(Object.keys(scenePlates).length ? { scenePlates } : {}),
  }
  if (titleRendered && lesson.hookTitle?.behindCast) {
    const hasFrontMark = castOf(lesson).some((c) => c.at.startsWith('front-'))
    const hasBackMark = castOf(lesson).some((c) => c.at.startsWith('back-'))
    timeline.behindCastOverlay = {
      dataUrl: fileDataUrl(titleRendered.path),
      from: 0,
      to: hookEnd,
      depthOffset: hasFrontMark ? 0.42 : hasBackMark ? 1.15 : 0.55,
    }
  }
  const lightPlate = art.plate ?? (lesson.scenes[0]?.backdrop ? rel(lesson.scenes[0].backdrop) : undefined)
  if (lightPlate && fs.existsSync(lightPlate)) {
    timeline.sceneLight = await sampleBackdropLight(lightPlate)
    console.log(`💡 Scene light: sky ${timeline.sceneLight.sky}, ground ${timeline.sceneLight.ground}, exposure ${timeline.sceneLight.exposure}`)
  }
  fs.writeFileSync(path.join(outDir, 'timeline.json'), JSON.stringify({ ...timeline, talk: undefined, talkBy: undefined, setArt: Object.keys(timeline.setArt), windows, hookEnd }, null, 2))
  const setBackdrop = () =>
    lesson.backdrop
      ? normaliseBackdrop(rel(lesson.backdrop), path.join(outDir, 'backdrop.png'))
      : art.plate
        ? normaliseBackdrop(art.plate, path.join(outDir, 'backdrop.png'))
        : defaultBackdrop(path.join(outDir, 'backdrop.png'), lesson.set)

  const framesDir = path.join(outDir, 'frames')
  if (args.reuseFrames) {
    checkCachedFrames(framesDir, timeline)
  } else {
    fs.rmSync(framesDir, { recursive: true, force: true })
    console.log(`🦀 Rendering ${timeline.frames} frames at ${width}x${height} (${(timeline.frames / FPS).toFixed(1)}s)...`)
    const done = await renderFrames(timeline, {
      outDir: framesDir,
      onProgress: (n, total, ms) => console.log(`   ${n}/${total} frames · ${ms.toFixed(0)} ms/frame`),
    })
    console.log(`   done in ${done.seconds.toFixed(0)}s`)
  }
  if (args.framesOnly) return

  // Outro: the host waves goodbye under the website invitation, rendered the same way (skipped for hard-cut sketches).
  const outroLines = ['Read the full passage at', 'moltology.org']
  let outroVideo: string | undefined
  const outroImage = lesson.outro && lesson.outro !== 'none' ? rel(lesson.outro) : undefined
  if (!noOutro && !outroImage && !args.maxSeconds) {
    const outroFrames = Math.ceil(OUTRO_SECONDS * FPS)
    const outroTimeline = {
      ...timeline,
      frames: outroFrames,
      look: { ...look, pose: 'wave' as const },
      talk: [],
      talkBy: undefined,
      cast: undefined,
      cues: [{ t: 0, camera: { ...SHOTS.wide, pan: 0, lift: 0.75, cut: true }, look: { x: 0, y: 0 } }, { t: 0.9, react: { kind: 'snap' as const, side: -1 as const } }],
    }
    const outroDir = path.join(outDir, 'outro-frames')
    if (!args.reuseFrames || !fs.existsSync(outroDir)) {
      fs.rmSync(outroDir, { recursive: true, force: true })
      console.log('👋 Rendering outro...')
      await renderFrames(outroTimeline, { outDir: outroDir })
    } else {
      checkCachedFrames(outroDir, outroTimeline)
    }
    const backdrop = await setBackdrop()
    outroVideo = await renderSceneClip({
      framesDir: outroDir,
      fps: FPS,
      start: 0,
      count: outroFrames,
      backdrop,
      outPath: path.join(outDir, 'outro.mp4'),
      overlays: [{ png: renderOutroText(outroLines, path.join(outDir, 'outro-text.png')), from: 0, to: OUTRO_SECONDS }],
    })
  }

  // Scenes: backdrop, character, and the hook headline over the opening.
  console.log('🎞️  Building scene clips...')
  const defaultSet = await setBackdrop()
  const isTitleCard = lesson.hookMode === 'title-card'
  const hookCount = !isTitleCard && lesson.hookHeadline ? tokenizeScriptText(lesson.hookHeadline).length : 0
  const foregroundHook = titleRendered && !lesson.hookTitle?.behindCast ? titleRendered.path : sticker
  const hookOverlays = foregroundHook
    ? [{ png: foregroundHook, from: 0, to: hookEnd }]
    : !titleRendered && lesson.hookHeadline
      ? isTitleCard
        ? (() => {
            const cards = renderHeadlineCards(lesson.hookHeadline, path.join(outDir, 'headline'))
            const fullCard = cards[cards.length - 1]
            return fullCard ? [{ png: fullCard, from: 0, to: hookEnd }] : []
          })()
        : headlineOverlays(renderHeadlineCards(lesson.hookHeadline, path.join(outDir, 'headline')), words.slice(0, hookCount), hookEnd)
      : []
  const clips: string[] = []
  const durations: number[] = []
  const resolveMediaPath = (rawPath: string) => {
    const fromCwd = path.resolve(process.cwd(), rawPath)
    return fs.existsSync(fromCwd) ? fromCwd : rel(rawPath)
  }
  for (let i = 0; i < lesson.scenes.length; i++) {
    const w = windows[i]
    const first = Math.round(w.start * FPS)
    const last = Math.min(timeline.frames, Math.round(w.end * FPS))
    if (last <= first) break
    const scene = lesson.scenes[i]
    const backdrop = scene.backdrop ? await normaliseBackdrop(rel(scene.backdrop), path.join(outDir, `backdrop-${i + 1}.png`)) : defaultSet
    const baseOverlays = [
      ...(i === 0 ? hookOverlays : []),
      ...(scene.overlay ? [{ png: rel(scene.overlay), from: 0, to: (last - first) / FPS + 1 }] : []),
    ]
    if (scene.sourceClip) {
      const monPng = renderMonitorCard(scene.sourceClip.attribution, path.join(outDir, `monitor-${i + 1}.png`))
      const resolvedClip = resolveMediaPath(scene.sourceClip.path)
      if (fs.existsSync(resolvedClip)) {
        clips.push(
          await renderSourceClipScene({
            framesDir,
            fps: FPS,
            start: first,
            count: last - first,
            backdrop,
            outPath: path.join(outDir, `scene-${i + 1}.mp4`),
            sourceVideo: resolvedClip,
            clipStart: scene.sourceClip.start,
            clipDuration: scene.sourceClip.duration,
            monitorCard: monPng,
            insetOnly: scene.sourceClip.layout === 'inset-only',
            overlays: baseOverlays,
          })
        )
      } else if (args.silent) {
        clips.push(
          await renderSceneClip({
            framesDir,
            fps: FPS,
            start: first,
            count: last - first,
            backdrop,
            outPath: path.join(outDir, `scene-${i + 1}.mp4`),
            overlays: [{ png: monPng, from: 0, to: (last - first) / FPS + 1 }, ...baseOverlays],
          })
        )
      } else {
        throw new Error(`Source clip not found: ${resolvedClip}`)
      }
    } else if (scene.brollVideo) {
      const resolvedBroll = resolveMediaPath(scene.brollVideo.path)
      const sceneOut = path.join(outDir, `scene-${i + 1}.mp4`)
      if (fs.existsSync(resolvedBroll)) {
        clips.push(
          await renderBrollSceneClip({
            sourceVideo: resolvedBroll,
            clipStart: scene.brollVideo.start,
            loop: scene.brollVideo.loop,
            fps: FPS,
            count: last - first,
            outPath: sceneOut,
            overlays: baseOverlays,
          })
        )
      } else if (args.silent) {
        const placeholder = renderBrollPlaceholderCard(
          i + 1,
          (last - first) / FPS,
          scene.description,
          path.join(outDir, `broll-placeholder-${i + 1}.png`),
        )
        clips.push(
          await renderStillSceneClip({
            stillPath: placeholder,
            fps: FPS,
            count: last - first,
            outPath: sceneOut,
            overlays: baseOverlays,
          })
        )
      } else {
        throw new Error(`B-roll video not found: ${resolvedBroll}`)
      }
    } else if (scene.monitorVideo) {
      const monPng = renderMonitorCard(scene.monitorVideo.label ?? '', path.join(outDir, `monitor-vid-${i + 1}.png`), false)
      const resolvedVid = resolveMediaPath(scene.monitorVideo.path)
      const sceneOut = path.join(outDir, `scene-${i + 1}.mp4`)
      if (fs.existsSync(resolvedVid)) {
        clips.push(
          await renderMonitorVideoScene({
            framesDir,
            fps: FPS,
            start: first,
            count: last - first,
            backdrop,
            outPath: sceneOut,
            sourceVideo: resolvedVid,
            clipStart: scene.monitorVideo.start,
            loop: scene.monitorVideo.loop,
            monitorCard: monPng,
            overlays: baseOverlays,
          })
        )
      } else if (args.silent) {
        clips.push(
          await renderSceneClip({
            framesDir,
            fps: FPS,
            start: first,
            count: last - first,
            backdrop,
            outPath: sceneOut,
            overlays: [{ png: monPng, from: 0, to: (last - first) / FPS + 1 }, ...baseOverlays],
          })
        )
      } else {
        throw new Error(`Monitor video not found: ${resolvedVid}`)
      }
    } else {
      let monitorOverlay: { png: string; from: number; to: number }[] = []
      if (scene.monitorImage) {
        const resolvedImg = resolveMediaPath(scene.monitorImage.path)
        const monOut = path.join(outDir, `monitor-img-${i + 1}.png`)
        if (fs.existsSync(resolvedImg)) {
          await renderMonitorImageCard(resolvedImg, scene.monitorImage.label, monOut)
        } else if (args.silent) {
          renderMonitorCard(scene.monitorImage.label?.trim() || 'Exhibit', monOut, false)
        } else {
          throw new Error(`Monitor image not found: ${resolvedImg}`)
        }
        monitorOverlay = [{ png: monOut, from: 0, to: (last - first) / FPS + 1 }]
      } else if (scene.forumCard) {
        const monOut = path.join(outDir, `monitor-forum-${i + 1}.png`)
        renderForumMonitorCard(scene.forumCard, monOut)
        monitorOverlay = [{ png: monOut, from: 0, to: (last - first) / FPS + 1 }]
      }
      clips.push(
        await renderSceneClip({
          framesDir,
          fps: FPS,
          start: first,
          count: last - first,
          backdrop,
          outPath: path.join(outDir, `scene-${i + 1}.mp4`),
          overlays: [...monitorOverlay, ...baseOverlays],
        })
      )
    }
    durations.push((last - first) / FPS)
  }

  const mixedAudio =
    !args.silent && sfxCues.length
      ? await mixSfxIntoAudio(audio, sfxCues, path.join(outDir, 'voice-with-sfx.mp3'))
      : audio

  // A long-form clip stops here: the scenes joined with the voice, and where each scene sits,
  // for create-longform to place in the episode. Captions, music and the outro are its job.
  if (isClip) {
    const list = path.join(outDir, 'scenes.txt')
    fs.writeFileSync(list, clips.map((c) => `file '${c}'`).join('\n'))
    const clipPath = path.join(outDir, 'clip.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', mixedAudio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', clipPath])
    const sceneStarts: number[] = []
    durations.reduce((t, d) => (sceneStarts.push(t), t + d), 0)
    fs.writeFileSync(path.join(outDir, 'clip.json'), JSON.stringify({ clip: clipPath, audio: mixedAudio, fps: FPS, scenes: sceneStarts.map((start, i) => ({ start, seconds: durations[i] })), words }, null, 2))
    console.log(`✅ Clip: ${path.relative(process.cwd(), clipPath)} (${durations.reduce((a, b) => a + b, 0).toFixed(1)}s, ${clips.length} scenes)`)
    return
  }

  const final = path.join(outDir, 'final.mp4')
  const { compositeReel, DEFAULT_CAPTION_Y, MONITOR_CAPTION_Y } = await import('./lib/reel-compositor')
  const captionYForTime = (tSec: number): number => {
    if (lesson.captionY !== undefined) return lesson.captionY
    const idx = windows.findIndex((w) => tSec >= w.start - 0.05 && tSec < w.end + 0.05)
    const s = idx >= 0 ? lesson.scenes[idx] : undefined
    return s && (s.sourceClip || s.monitorImage || s.forumCard || s.monitorVideo)
      ? MONITOR_CAPTION_Y
      : DEFAULT_CAPTION_Y
  }
  const seconds = durations.reduce((sum, d) => sum + d, ctaDurationSeconds)
  const score = args.silent || args.maxSeconds || args.scale !== 1 ? undefined : await lessonScore(lesson, windows, seconds, outDir, mixedAudio)
  const result = await compositeReel({
    videoClips: clips,
    animationScenes: !wide,
    clipDurations: durations,
    voiceoverPath: mixedAudio,
    // In spoken hook mode the big headline owns the opening words; in title-card mode Scene 1 dialogue gets body subtitles cleanly.
    words: words.slice(hookCount),
    captionY: captionYForTime,
    outputPath: final,
    colorGrading: 'none',
    ctaDurationSeconds,
    backgroundAudioVolume: score ? 0.13 : bgVolume,
    backgroundAudioPath: score,
    backgroundAudioOffsetSeconds: score ? 0 : undefined,
    customOutroVideoPath: outroVideo,
    customOutroImagePath: outroImage,
    tempDir: path.join(outDir, 'composite'),
  })
  const firstBody = words[hookCount]?.startMs ?? 0
  const clipMoments: Record<string, number> = {}
  const monitorMoments: Record<string, number> = {}
  const brollMoments: Record<string, number> = {}
  const sceneMoments: Record<string, number> = {}
  let clipIndex = 0
  let monitorIndex = 0
  let brollIndex = 0
  lesson.scenes.forEach((scene, i) => {
    const w = windows[i]
    if (!w) return
    const sceneMid = w.start + Math.min(0.6, Math.max(0, (w.end - w.start) * 0.5))
    if (sceneMid < result.durationSeconds - 0.04) {
      sceneMoments[`scene-${String(i + 1).padStart(2, '0')}`] = sceneMid
    }
    if (scene.sourceClip) {
      clipIndex++
      const t = (w.start + w.end) / 2
      if (t < result.durationSeconds - 0.04) clipMoments[`clip-${clipIndex}`] = t
    } else if (scene.monitorImage || scene.forumCard || scene.monitorVideo) {
      monitorIndex++
      const t = (w.start + w.end) / 2
      if (t < result.durationSeconds - 0.04) monitorMoments[`monitor-${monitorIndex}`] = t
    } else if (scene.brollVideo) {
      brollIndex++
      const t = (w.start + w.end) / 2
      if (t < result.durationSeconds - 0.04) brollMoments[`broll-${brollIndex}`] = t
    }
  })
  const firstBodySec = firstBody / 1000 + 0.2
  previewStills(
    final,
    path.join(outDir, 'checks'),
    {
      'frame-zero': 0,
      'mid-hook': hookEnd / 2,
      'last-hook-word': Math.max(0, hookEnd - 0.1),
      ...(words[hookCount] && firstBodySec < result.durationSeconds - 0.04 ? { 'first-body-phrase': firstBodySec } : {}),
      ...sceneMoments,
      ...clipMoments,
      ...monitorMoments,
      ...brollMoments,
      later: result.durationSeconds * 0.6,
      outro: noOutro ? Math.max(0, result.durationSeconds - 0.12) : result.durationSeconds - 1,
    },
    result.durationSeconds,
  )
  if (titleRendered || sticker) await writeHookProofs(path.join(outDir, 'checks'))
  fs.writeFileSync(path.join(outDir, 'draft.json'), JSON.stringify(reelDraftFrom(score ? { ...lesson, containsSyntheticMedia: true } : lesson), null, 2))
  console.log(`\n✅ ${final} (${result.durationSeconds.toFixed(1)}s)\n   checks: ${path.join(outDir, 'checks')}\n   draft:  ${path.join(outDir, 'draft.json')}`)
  if (args.scale < 1 || args.maxSeconds) {
    console.warn('Preview only. Render without --scale or --max-seconds before uploading.')
  }
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : err}`)
  process.exit(1)
})
