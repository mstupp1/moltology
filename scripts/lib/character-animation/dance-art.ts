import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { loadImage } from '@napi-rs/canvas'
import path from 'node:path'
import type { Dance } from './dance'
import { locations, type DanceFloor, type Location } from './dance-floor'
import { fileDataUrl } from './set-art'

const settings: Record<Location, string> = {
  club: 'A luminous underwater concert hall. Leave room for neon rings and sweeping stage lights.',
  rooftop: 'A panoramic submerged skyline with distinctive silhouette and a dramatic sky. The railing is added in 3D.',
  marquee: 'A lavish theatrical portrait backdrop. Light columns and a red carpet will be added in 3D.',
}

/** Native generation happens in the producing agent, outside the paid render process. */
export function danceArtBrief(spec: Dance) {
  const used = new Set<Location>(['club', ...spec.cutaways.map((cut) => cut.location)])
  return [...used].map((location) => ({
    location,
    path: location + '.png',
    prompt: [
      'Square, opaque, full-bleed scenic back wall for an original stylized 3D animated music video.',
      settings[location],
      `Visual theme: ${spec.title}. Opening joke: ${spec.headline}. Musical mood: ${spec.genre}. ${spec.holidayOrEvent ?? ''}`,
      'Use one playful visual detail specific to this joke. Rich cinematic lighting and atmospheric depth.',
      'Face the wall straight on. Stage and dancers are added separately. Keep the lower center dark and quiet.',
      'Design for a vertical center crop and side close-ups. Keep the main detail in the middle 60% of the width.',
      'No floor, dancers, characters, typography, logos, borders or watermarks.',
    ].join(' '),
  }))
}

export async function danceArtFiles(spec: Dance, episodeFile: string): Promise<DanceFloor['art']> {
  if (!spec.art) return
  const art: NonNullable<DanceFloor['art']> = {}
  for (const location of locations) {
    const source = spec.art[location]
    if (!source) continue
    if (location !== 'club' && !spec.cutaways.some((c) => c.location === location)) {
      throw Error(`Unused Claw Club art location: ${location}`)
    }
    const file = path.resolve(path.dirname(episodeFile), source.path)
    const url = fileDataUrl(file)
    const { width, height } = await loadImage(url)
    if (Math.min(width, height) < 1024 || Math.abs(width / height - 1) > 0.05) {
      throw Error(`Use square art of at least 1024px for ${location}, received ${width}x${height}`)
    }
    art[location] = source.motion ? motionFrames(path.resolve(path.dirname(episodeFile), source.motion.path)) : url
  }
  return art
}

// Decode offline so browser codec support and render speed cannot affect timing.
// Bound the frame count and image size before sending the timeline to Chrome.
function motionFrames(file: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'club-loop-'))
  try {
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-nostdin',
      '-i',
      file,
      '-an',
      '-vf',
      'fps=24,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1',
      '-frames:v',
      '144',
      '-q:v',
      '2',
      path.join(dir, '%03d.jpg'),
    ])
    const frames = fs.readdirSync(dir).sort()
    if (frames.length < 24) throw Error('Use at least one second of motion for Claw Club')
    return frames.map((name) => fileDataUrl(path.join(dir, name)))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
