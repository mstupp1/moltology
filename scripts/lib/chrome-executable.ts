import fs from 'node:fs'
import path from 'node:path'

/** macOS default; override with COMPOSITE_CHROME_PATH. See resolveChromeExecutable. */
export const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

/**
 * Find a Chrome/Chromium binary: COMPOSITE_CHROME_PATH, then the usual macOS and Linux
 * installs, then any Playwright-managed Chromium. Returns undefined when nothing is found.
 */
export function resolveChromeExecutable(): string | undefined {
  const candidates = [
    process.env.COMPOSITE_CHROME_PATH,
    CHROME_PATH,
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean) as string[]

  const pwRoot = process.env.PLAYWRIGHT_BROWSERS_PATH
  if (pwRoot && fs.existsSync(pwRoot)) {
    for (const dir of fs.readdirSync(pwRoot).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
      candidates.push(path.join(pwRoot, dir, 'chrome-linux', 'chrome'))
      candidates.push(path.join(pwRoot, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'))
    }
  }

  return candidates.find((candidate) => fs.existsSync(candidate))
}
