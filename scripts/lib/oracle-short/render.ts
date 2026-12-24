import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { resolveChromeExecutable } from '../chrome-executable'
import { ANIMATION_YUV, SCENE_ENCODE, checkAnimationMaster } from '../character-animation/encode'
import { QUEUE_IDS } from '../zernio-client'
import { fps, buildOracleDraft, openingLinesOf, plan, replySchema, showSchema, type Stage } from './timing'
import { renderHookSticker, writeHookProofs } from '../character-animation/hook-sticker'
import { renderHookTitle } from '../character-animation/hook-title'
import { talkFromAudio } from '../character-animation/talk'
import { record } from './voice'

function url(file: string, type: string) {
  return 'data:' + type + ';base64,' + fs.readFileSync(file).toString('base64')
}

function media(dir: string, stage: Stage, temp: string) {
  const assets = new Map<number, () => string>()
  for (const cue of stage.exhibits) {
    const file = path.resolve(dir, cue.file)
    const count = cue.end - cue.start
    if (/\.(mov|mp4|webm)$/i.test(file)) {
      const prefix = path.join(temp, 'shot-' + cue.start + '-')
      execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'fps=' + fps,
        '-frames:v', String(count), '-q:v', '2', prefix + '%d.jpg'])
      if (!fs.existsSync(prefix + count + '.jpg')) throw Error('Shorten the cue to fit ' + file)
      for (let i = 0; i < count; i++) assets.set(cue.start + i, () => url(prefix + (i + 1) + '.jpg', 'image/jpeg'))
    } else {
      const ext = path.extname(file).slice(1).toLowerCase()
      const src = url(file, 'image/' + (ext === 'svg' ? 'svg+xml' : ext === 'jpg' ? 'jpeg' : ext))
      for (let i = cue.start; i < cue.end; i++) assets.set(i, () => src)
    }
  }
  return assets
}

async function frames(dir: string, stage: Stage, temp: string, levels: number[], openingCastPath?: string, titlePosition: 'top' | 'upper' | 'lower' = 'top') {
  const assets = media(dir, stage, temp)
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('./player.ts', import.meta.url))],
    bundle: true, format: 'iife', globalName: 'Mail', write: false, minify: true,
    alias: { '@': path.resolve('src') },
  })
  const browser = await chromium.launch({ executablePath: resolveChromeExecutable(),
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
  try {
    const page = await browser.newPage()
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const font = url('public/fonts/space-grotesk-latin-bold.woff2', 'font/woff2')
    const sticker = url(path.join(dir, 'checks/opening.png'), 'image/png')
    const logo = url('public/images/order_emblem.png', 'image/png')
    const openingCast = openingCastPath
      ? url(openingCastPath, /\.webp$/i.test(openingCastPath) ? 'image/webp' : 'image/png')
      : undefined
    await page.evaluate(async args => {
      const player = window as unknown as { Mail: typeof import('./player'), draw: Awaited<ReturnType<typeof import('./player').setup>> }
      player.draw = await player.Mail.setup(args.stage, args.fps, args.font, args.logo, args.levels, args.sticker, args.openingCast, args.titlePosition)
    }, { stage, fps, font, logo, levels, sticker, openingCast, titlePosition })
    for (let i = 0; i < stage.frames; i++) {
      const jpeg = await page.evaluate(({ i, src }) =>
        (window as unknown as { draw: Awaited<ReturnType<typeof import('./player').setup>> }).draw(i, src),
      { i, src: assets.get(i)?.() })
      fs.writeFileSync(path.join(temp, i + '.jpg'), Buffer.from(jpeg, 'base64'))
      if (i % 150 === 0) console.log('Frame', i, 'of', stage.frames)
    }
  } finally {
    await browser.close()
  }
}

export async function render(dir: string, data: unknown) {
  const reply = replySchema.parse(data)
  const show = showSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, 'show.json'), 'utf8')))
  for (const cue of show.exhibits) fs.accessSync(path.resolve(dir, cue.file))
  const checks = path.join(dir, 'checks')
  fs.mkdirSync(checks, { recursive: true })
  const openingPng = path.join(checks, 'opening.png')
  if (show.hookTitle) {
    await renderHookTitle(show.hookTitle, openingPng)
  } else {
    await renderHookSticker(show.hookSticker!, dir, openingPng)
  }
  const openingCastPath = show.openingCast ? path.resolve(dir, show.openingCast) : undefined
  if (openingCastPath) fs.accessSync(openingCastPath)
  const titlePosition = show.hookTitle?.position ?? (show.hookTitle?.behindCast ? 'upper' : 'top')
  const hookHeadline = openingLinesOf(show).join(' ')
  const letter = hookHeadline + ' ' + reply.question
  const { reader, oracle, start, outro, end, mix } = await record(dir, { ...reply, question: letter })
  const stage = plan(show, reader.words, oracle.words, start, outro, end)
  const temp = fs.mkdtempSync(path.join(dir, 'frames-'))
  const master = path.join(dir, 'master.mp4')
  try {
    await frames(dir, stage, temp, await talkFromAudio(mix, fps), openingCastPath, titlePosition)
    const output = path.join(temp, 'output.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-framerate', String(fps), '-i', path.join(temp, '%d.jpg'),
      '-i', mix, '-vf', ANIMATION_YUV, ...SCENE_ENCODE, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output])
    checkAnimationMaster(output, stage.frames)
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', output, '-frames:v', '1', '-q:v', '2', path.join(checks, 'frame-zero.jpg')])
    await writeHookProofs(checks)
    fs.renameSync(output, master)
    const draft = buildOracleDraft(show, reply, hookHeadline, letter, QUEUE_IDS.ASK_THE_ORACLE)
    fs.writeFileSync(path.join(dir, 'draft.json'), JSON.stringify(draft, null, 2))
    fs.writeFileSync(path.join(dir, 'timing.json'), JSON.stringify(stage, null, 2))
    console.log('Local review only', master)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}
