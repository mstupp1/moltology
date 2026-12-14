#!/usr/bin/env node
/** Run npm run oracle:bake after changing the live core's lighting or geometry. */
import { build } from 'esbuild'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('./oracle.entry.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Oracle',
})
const executablePath = [
  process.env.COMPOSITE_CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/opt/pw-browsers/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((path) => path && existsSync(path))
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const layers = await page.evaluate(() => Oracle.bakeOracle())
  const widths = { body: 288, orbits: 208, mini: 176 }
  for (const [name, image] of Object.entries(layers)) {
    const path = fileURLToPath(new URL(`../../public/images/oracle-core-${name}.webp`, import.meta.url))
    const { size } = await sharp(Buffer.from(image.split(',')[1], 'base64'))
      .resize(widths[name])
      .webp({ quality: 78, alphaQuality: 78, effort: 6 })
      .toFile(path)
    console.log(`${name}: ${(size / 1024).toFixed(1)} KB`)
  }
} finally {
  await browser.close()
}
