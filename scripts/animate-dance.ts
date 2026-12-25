import 'dotenv/config'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { rehearse } from '../src/lib/avatar3d/rehearse'
import { danceArtBrief, danceArtFiles } from './lib/character-animation/dance-art'
import { danceDraft, danceSpec, danceTimeline } from './lib/character-animation/dance'
import { renderHudWatermarkCard } from './lib/reel-compositor'
import { instrumental } from './lib/character-animation/lyria'
import { renderFrames, checkCachedFrames, FILM_SAMPLES } from './lib/character-animation/render'
import { ANIMATION_YUV, SCENE_ENCODE, checkAnimationMaster } from './lib/character-animation/encode'

/** A kick on every beat and a tick on the first of each eight. */
function clickTrack(dir: string, bpm: number, seconds: number) {
  const file = path.join(dir, 'click.wav')
  const beat = 60 / bpm
  const kick = `0.6*sin(2*PI*(55+90*exp(-mod(t,${beat})*40))*mod(t,${beat}))*exp(-mod(t,${beat})*18)`
  const tick = `0.25*sin(2*PI*1600*t)*exp(-mod(t,${beat * 8})*60)`
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='${kick}+${tick}':d=${seconds}:s=44100`, file])
  return file
}

async function main() {
  const { values } = parseArgs({
    options: {
      episode: { type: 'string' },
      preview: { type: 'boolean' },
      /** A preview to a metronome, before any music is made. */
      click: { type: 'boolean' },
      'reuse-frames': { type: 'boolean' },
      'art-brief': { type: 'boolean' },
      'music-only': { type: 'boolean' },
    },
  })
  if (!values.episode) throw Error('Pass --episode content/animation/examples/claw-club-dad.json')
  if (values.click) values.preview = true
  const spec = danceSpec.parse(JSON.parse(fs.readFileSync(values.episode, 'utf8')))
  if (values['art-brief']) {
    console.log(JSON.stringify(danceArtBrief(spec), null, 2))
    return
  }
  const timeline = danceTimeline(spec, values.preview ? 360 : 1080)
  timeline.samples = values.preview ? 1 : FILM_SAMPLES
  timeline.dance.art = await danceArtFiles(spec, values.episode)
  const clips = rehearse(timeline)
  if (clips.length) throw Error('Dance clipping at ' + JSON.stringify(clips.slice(0, 3)))
  const dir = path.resolve('tmp', 'anim-' + spec.id)
  fs.mkdirSync(dir, { recursive: true })
  const duration = timeline.frames / timeline.fps
  const music = values.click ? clickTrack(dir, spec.bpm, duration) : await instrumental(dir, spec.prompt, duration + spec.offset)
  console.log(music)
  if (values['music-only']) return
  // The shared reel helper permits a blank fallback. Claw Club requires the real emblem.
  const emblemPath = path.resolve('public/images/order_emblem.png')
  fs.accessSync(emblemPath, fs.constants.R_OK)
  const watermark = await renderHudWatermarkCard(path.join(dir, 'hud-watermark.png'), { emblemPath })
  const frames = path.join(dir, values.preview ? 'preview-frames' : 'frames')
  const stamp = frames + '.sha256'
  const fingerprint = createHash('sha256').update(JSON.stringify(timeline)).digest('hex')
  if (values['reuse-frames']) {
    if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== fingerprint) {
      throw Error('Missing or changed dance timeline or artwork. Render without --reuse-frames.')
    }
    checkCachedFrames(frames, timeline)
  } else {
    fs.rmSync(stamp, { force: true })
    await renderFrames(timeline, { outDir: frames, onProgress: (n, total, ms) => console.log(n, total, ms.toFixed(0)) })
    fs.writeFileSync(stamp, fingerprint)
  }
  const file = path.join(dir, values.click ? 'click.mp4' : values.preview ? 'preview.mp4' : 'final.mp4')
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-framerate',
    String(timeline.fps),
    '-i',
    path.join(frames, '%05d.png'),
    '-ss',
    String(values.click ? 0 : spec.offset),
    '-i',
    music,
    '-i',
    watermark,
    '-t',
    String(duration),
    '-filter_complex',
    `[2:v]scale=${timeline.width}:${timeline.height}:flags=lanczos[mark];[0:v][mark]overlay=0:0:format=rgb:repeatlast=1,${ANIMATION_YUV}[out]`,
    '-map',
    '[out]',
    '-map',
    '1:a',
    '-af',
    `afade=t=in:d=0.012,afade=t=out:st=${duration - 0.09}:d=0.09,volume=-1.5dB`,
    ...SCENE_ENCODE,
    '-c:a',
    'aac',
    '-b:a',
    '256k',
    '-movflags',
    '+faststart',
    file,
  ])
  if (!values.preview) {
    checkAnimationMaster(file, timeline.frames)
    const checksDir = path.join(dir, 'checks')
    fs.mkdirSync(checksDir, { recursive: true })
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-frames:v', '1', '-q:v', '2', path.join(checksDir, 'frame-zero.jpg')])
    fs.writeFileSync(path.join(dir, 'art.json'), JSON.stringify(spec.art ?? {}, null, 2))
    fs.writeFileSync(path.join(dir, 'draft.json'), JSON.stringify(danceDraft(spec), null, 2))
  }
  console.log(file)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
