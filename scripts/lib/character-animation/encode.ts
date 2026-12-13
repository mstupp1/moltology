import { execFileSync } from 'node:child_process'

/** All animation scenes share this format so they can be joined without transcoding.
 * Convert RGB to video levels with the same matrix we declare to players. */
export const ANIMATION_YUV = 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
export const ANIMATION_COLOR = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
export const SCENE_ENCODE = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', ...ANIMATION_COLOR]

/** Check the actual upload file, including the last mux. A successful encoder
 * exit alone won't catch a truncated caption stream or inherited PNG tags. */
export function checkAnimationMaster(file: string, frames: number) {
  const output = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file], { encoding: 'utf8' })
  const { streams } = JSON.parse(output) as { streams: Record<string, string | number>[] }
  const video = streams.find((s) => s.codec_type === 'video')
  const audio = streams.find((s) => s.codec_type === 'audio')
  const expected = {
    codec_name: 'h264', width: 1080, height: 1920, pix_fmt: 'yuv420p', nb_frames: String(frames),
    avg_frame_rate: '30/1', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709', color_range: 'tv',
  }
  const errors = Object.entries(expected)
    .filter(([key, value]) => video?.[key] !== value)
    .map(([key, value]) => `${key} expected ${value}, got ${video?.[key]}`)
  if (audio?.codec_name !== 'aac') errors.push('missing AAC audio')
  if (errors.length) throw new Error(`Animation master check failed for ${file}. ${errors.join('. ')}`)
}
