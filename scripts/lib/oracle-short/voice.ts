import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { generateVoiceover, type TTSGenerationResult } from '../tts-engine'
import { DEFAULT_FISH_TTS_MODEL, FISH_VOICE_CATALOG } from '../tts-providers/fish-audio'
import { invitation, type Reply } from './timing'

async function take(dir: string, voice: 'Hannah' | 'OracleCore', text: string) {
  const id = createHash('sha256').update(JSON.stringify([text, FISH_VOICE_CATALOG[voice], process.env.FISH_TTS_MODEL || DEFAULT_FISH_TTS_MODEL])).digest('hex').slice(0, 16)
  const cache = path.join(dir, id + '.json')
  const audioPath = path.join(dir, id + '.mp3')
  let data: TTSGenerationResult
  if (fs.existsSync(cache) && fs.existsSync(audioPath)) {
    data = JSON.parse(fs.readFileSync(cache, 'utf8'))
  } else {
    data = await generateVoiceover(text, { outputDir: dir, outputFilename: id + '.mp3', voice, provider: 'fish', rate: '+0%' })
    fs.writeFileSync(cache, JSON.stringify(data, null, 2))
  }
  const ms = Math.ceil(1000 * Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=nk=1:nw=1', audioPath], { encoding: 'utf8' })))
  if (!ms || !data.words.length) throw Error('Invalid Fish take')
  return { audioPath, ms, words: data.words }
}

export async function record(dir: string, reply: Reply) {
  const reader = await take(dir, 'Hannah', reply.question)
  const oracle = await take(dir, 'OracleCore', reply.answer)
  const close = await take(dir, 'OracleCore', invitation)
  const start = reader.ms + 280
  const outro = start + oracle.ms + 180
  const end = outro + Math.max(2500, close.ms + 400)
  const mix = path.join(dir, 'mix.wav')
  // Keep the reader dry. Two quiet, short reflections give the Core its own room.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', reader.audioPath, '-i', oracle.audioPath, '-i', close.audioPath,
    '-filter_complex', `[1:a]adelay=${start}:all=1[a];[2:a]adelay=${outro}:all=1[b];` +
      '[a][b]amix=inputs=2:normalize=0,aecho=0.92:0.92:53|109:0.15|0.08[core];' +
      `[0:a][core]amix=inputs=2:normalize=0,alimiter=limit=0.92:level=0,apad=whole_dur=${end}ms`,
    '-ar', '48000', mix])
  return { reader, oracle, start, outro, end, mix }
}
