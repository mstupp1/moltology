import fs from 'node:fs'
import path from 'node:path'
import { chromium, type Browser } from 'playwright-core'
import sharp from 'sharp'
import { resolveChromeExecutable } from '../chrome-executable'

export const HOOK_TITLE_STYLES = [
  'poster',
  'highlight-bars',
  'editorial',
  'podcast-chyron',
  'notification',
  'stamp',
] as const
export type HookTitleStyle = (typeof HOOK_TITLE_STYLES)[number]

export const HOOK_TITLE_POSITIONS = ['top', 'upper', 'lower'] as const
export type HookTitlePosition = (typeof HOOK_TITLE_POSITIONS)[number]

export const HOOK_TITLE_ACCENTS = ['amber', 'crimson', 'cyan', 'lime', 'gold', 'ivory'] as const
export type HookTitleAccent = (typeof HOOK_TITLE_ACCENTS)[number]

export const BEHIND_CAST_STYLES = new Set<HookTitleStyle>(['poster', 'editorial', 'stamp'])

export interface HookTitle {
  style: HookTitleStyle
  lines: string[]
  highlight?: string
  kicker?: string
  accent?: HookTitleAccent
  position?: HookTitlePosition
  behindCast?: boolean
}

export interface RenderedHookTitle {
  path: string
  fontSizePx: number
  bounds: { left: number; top: number; width: number; height: number }
}

const ACCENT_HEX: Record<HookTitleAccent, { fg: string; onBg: string; soft: string }> = {
  amber: { fg: '#ffc247', onBg: '#0b0e14', soft: 'rgba(255, 194, 71, 0.2)' },
  crimson: { fg: '#ff453a', onBg: '#fffdf9', soft: 'rgba(255, 69, 58, 0.22)' },
  cyan: { fg: '#38e2ff', onBg: '#06131c', soft: 'rgba(56, 226, 255, 0.2)' },
  lime: { fg: '#c8ff3d', onBg: '#0b1206', soft: 'rgba(200, 255, 61, 0.2)' },
  gold: { fg: '#ffe074', onBg: '#120e05', soft: 'rgba(255, 224, 116, 0.22)' },
  ivory: { fg: '#fff6df', onBg: '#10141c', soft: 'rgba(255, 246, 223, 0.18)' },
}

const STYLE_DEFAULTS: Record<
  HookTitleStyle,
  { accent: HookTitleAccent; position: HookTitlePosition; maxFont: number; maxWidth: number; maxHeight: number; lineHeight: number }
> = {
  poster: { accent: 'amber', position: 'upper', maxFont: 214, maxWidth: 850, maxHeight: 440, lineHeight: 0.94 },
  'highlight-bars': { accent: 'crimson', position: 'top', maxFont: 128, maxWidth: 780, maxHeight: 420, lineHeight: 1.06 },
  editorial: { accent: 'gold', position: 'top', maxFont: 136, maxWidth: 840, maxHeight: 420, lineHeight: 1.0 },
  'podcast-chyron': { accent: 'amber', position: 'top', maxFont: 170, maxWidth: 840, maxHeight: 420, lineHeight: 0.96 },
  notification: { accent: 'cyan', position: 'top', maxFont: 118, maxWidth: 760, maxHeight: 380, lineHeight: 1.05 },
  stamp: { accent: 'amber', position: 'top', maxFont: 176, maxWidth: 810, maxHeight: 420, lineHeight: 0.95 },
}

const BAND_TOP: Record<HookTitlePosition, number> = {
  top: 424,
  upper: 422,
  lower: 1110,
}

const BAND_HEIGHT: Record<HookTitlePosition, number> = {
  top: 400,
  upper: 440,
  lower: 380,
}

const MIN_FONT_PX = 88

const FONT_FILES = {
  anton: 'anton-latin.woff2',
  spaceGrotesk: 'space-grotesk-latin-bold.woff2',
  instrumentSerifItalic: 'instrument-serif-latin-italic.woff2',
  jetbrainsMono: 'jetbrains-mono-latin-500.woff2',
  inter: 'inter-latin.woff2',
} as const

let cachedFonts: Record<keyof typeof FONT_FILES, string> | null = null

export function loadHookTitleFonts(): Record<keyof typeof FONT_FILES, string> {
  if (cachedFonts) return cachedFonts
  const out = {} as Record<keyof typeof FONT_FILES, string>
  for (const [key, filename] of Object.entries(FONT_FILES) as [keyof typeof FONT_FILES, string][]) {
    const file = path.resolve(process.cwd(), 'public/fonts', filename)
    const b64 = fs.readFileSync(file).toString('base64')
    out[key] = `data:font/woff2;base64,${b64}`
  }
  cachedFonts = out
  return out
}

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Wraps the first case-insensitive occurrence of `highlight` across lines in a span. */
function highlightLineHtml(lines: readonly string[], highlight?: string): { html: string; fullMatch: boolean }[] {
  const target = highlight?.trim()
  if (!target) {
    return lines.map((line) => ({ html: escapeHtml(line), fullMatch: false }))
  }
  const re = new RegExp(escapeRegExp(target), 'i')
  let used = false
  return lines.map((line) => {
    const fullMatch = line.trim().toLowerCase() === target.toLowerCase()
    if (!used && re.test(line)) {
      used = true
      if (fullMatch) return { html: `<span class="hl">${escapeHtml(line)}</span>`, fullMatch: true }
      const match = re.exec(line)!
      const before = escapeHtml(line.slice(0, match.index))
      const hit = escapeHtml(match[0])
      const after = escapeHtml(line.slice(match.index + match[0].length))
      return { html: `${before}<span class="hl">${hit}</span>${after}`, fullMatch: false }
    }
    return { html: escapeHtml(line), fullMatch: false }
  })
}

export function hookTitleProblems(
  title: HookTitle,
  headline: string,
  options?: { hookMode?: 'spoken' | 'title-card'; castNames?: Set<string>; jargonPattern?: RegExp },
): string[] {
  const problems: string[] = []
  if (!title || typeof title !== 'object') return ['hookTitle must be an object']
  if (!HOOK_TITLE_STYLES.includes(title.style)) {
    problems.push(`hookTitle.style must be one of ${HOOK_TITLE_STYLES.join(', ')}`)
  }
  const trimmedHeadline = headline.trim()
  const count = trimmedHeadline.split(/\s+/).filter(Boolean).length
  const minWords = options?.hookMode === 'title-card' ? 2 : 3
  if (count < minWords || count > 6) {
    problems.push(`hookHeadline needs ${minWords}–6 everyday words. Move the setup into scene 2.`)
  }
  if (!Array.isArray(title.lines) || title.lines.length < 1 || title.lines.length > 3) {
    problems.push('hookTitle.lines must have 1–3 lines')
  } else {
    if (title.lines.some((line) => typeof line !== 'string' || !line.trim() || /[\r\n]/.test(line) || line.length > 18)) {
      problems.push('hookTitle.lines must each be 1–18 non-empty characters without line breaks')
    } else if (title.lines.join(' ') !== trimmedHeadline) {
      problems.push('hookTitle.lines must match hookHeadline exactly')
    }
  }
  if (title.highlight !== undefined) {
    if (typeof title.highlight !== 'string' || !title.highlight.trim()) {
      problems.push('hookTitle.highlight must be a non-empty string')
    } else if (!trimmedHeadline.toLowerCase().includes(title.highlight.trim().toLowerCase())) {
      problems.push(`hookTitle.highlight "${title.highlight}" must appear in hookHeadline`)
    }
  }
  if (title.kicker !== undefined) {
    if (typeof title.kicker !== 'string' || !title.kicker.trim() || title.kicker.trim().length > 28) {
      problems.push('hookTitle.kicker must be 1–28 characters')
    } else {
      const k = title.kicker.trim()
      if (options?.castNames) {
        const named = k.toLowerCase().split(/[^\p{L}\p{N}]+/u).find((word) => options.castNames!.has(word))
        if (named) problems.push(`hookTitle.kicker mentions cast member "${named}". Keep openers plain.`)
      }
      if (options?.jargonPattern?.test(k)) {
        problems.push('hookTitle.kicker needs plain language a first-time viewer understands')
      }
    }
  }
  if (title.position !== undefined && !HOOK_TITLE_POSITIONS.includes(title.position)) {
    problems.push(`hookTitle.position must be one of ${HOOK_TITLE_POSITIONS.join(', ')}`)
  }
  if (title.accent !== undefined && !HOOK_TITLE_ACCENTS.includes(title.accent)) {
    problems.push(`hookTitle.accent must be one of ${HOOK_TITLE_ACCENTS.join(', ')}`)
  }
  if (title.behindCast !== undefined) {
    if (typeof title.behindCast !== 'boolean') {
      problems.push('hookTitle.behindCast must be a boolean')
    } else if (title.behindCast && !BEHIND_CAST_STYLES.has(title.style)) {
      problems.push(`hookTitle.behindCast is only supported on ${[...BEHIND_CAST_STYLES].join(', ')}`)
    }
  }
  return problems
}

export function buildHookTitleHtml(title: HookTitle, fonts: Record<keyof typeof FONT_FILES, string>): string {
  const defaults = STYLE_DEFAULTS[title.style]
  const accentKey = title.accent ?? defaults.accent
  const accent = ACCENT_HEX[accentKey]
  const position = title.position ?? (title.behindCast ? 'upper' : defaults.position)
  const bandTop = BAND_TOP[position]
  const bandHeight = BAND_HEIGHT[position]
  const renderedLines = highlightLineHtml(title.lines, title.highlight)
  const kickerText = title.kicker?.trim()
  const unreadMatch = kickerText?.match(/\b(\d+)\b/)
  const defaultKicker =
    title.style === 'podcast-chyron'
      ? 'HOT TAKE'
      : title.style === 'notification'
        ? 'MESSAGES'
        : title.style === 'stamp'
          ? 'FIELD NOTE'
          : ''
  const shownKicker = kickerText || defaultKicker
  const behind = Boolean(title.behindCast)

  let innerHtml = ''
  if (title.style === 'poster') {
    const lines = renderedLines.map((l) => `<div class="line">${l.html}</div>`).join('')
    innerHtml = `
      <div class="poster-wrap${behind ? ' is-behind' : ''}">
        <div class="scrim"></div>
        <div class="stack">
          ${kickerText ? `<div class="kicker">${escapeHtml(kickerText)}</div>` : ''}
          <div class="headline">${lines}</div>
        </div>
      </div>`
  } else if (title.style === 'highlight-bars') {
    const lines = renderedLines
      .map((l) => `<div class="line-row"><span class="bar${l.fullMatch ? ' bar-accent' : ''}"><span class="line">${l.html}</span></span></div>`)
      .join('')
    innerHtml = `
      <div class="bars-wrap">
        ${kickerText ? `<div class="kicker">${escapeHtml(kickerText)}</div>` : ''}
        <div class="headline">${lines}</div>
      </div>`
  } else if (title.style === 'editorial') {
    const lines = renderedLines.map((l) => `<div class="line">${l.html}</div>`).join('')
    innerHtml = `
      <div class="editorial-wrap${behind ? ' is-behind' : ''}">
        <div class="scrim"></div>
        <div class="stack">
          ${kickerText ? `<div class="kicker"><span class="rule"></span>${escapeHtml(kickerText)}<span class="rule"></span></div>` : ''}
          <div class="headline">${lines}</div>
        </div>
      </div>`
  } else if (title.style === 'podcast-chyron') {
    const lines = renderedLines.map((l) => `<div class="line">${l.html}</div>`).join('')
    innerHtml = `
      <div class="chyron-wrap">
        <div class="scrim"></div>
        <div class="stack">
          <div class="chyron-pill"><span class="live-dot"></span><span>${escapeHtml(shownKicker)}</span></div>
          <div class="headline">${lines}</div>
          <div class="chyron-bar"></div>
        </div>
      </div>`
  } else if (title.style === 'notification') {
    const lines = renderedLines.map((l) => `<div class="line">${l.html}</div>`).join('')
    const badgeHtml = unreadMatch
      ? `<span class="unread-badge">${escapeHtml(unreadMatch[1])}</span>`
      : `<span class="meta-time">now</span>`
    innerHtml = `
      <div class="notif-card">
        <div class="notif-meta">
          <div class="notif-left">
            <span class="notif-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 6.5C4 5.12 5.12 4 6.5 4h11C18.88 4 20 5.12 20 6.5v8c0 1.38-1.12 2.5-2.5 2.5H10l-4.5 3.5V17H6.5C5.12 17 4 15.88 4 14.5v-8Z" fill="currentColor"/>
              </svg>
            </span>
            <span class="notif-label">${escapeHtml(shownKicker)}</span>
          </div>
          ${badgeHtml}
        </div>
        <div class="headline">${lines}</div>
      </div>`
  } else {
    const lines = renderedLines.map((l) => `<div class="line">${l.html}</div>`).join('')
    innerHtml = `
      <div class="stamp-wrap${behind ? ' is-behind' : ''}">
        <div class="scrim"></div>
        <div class="stamp-body">
          <div class="accent-rail"></div>
          <div class="stamp-copy">
            <div class="stamp-kicker">${escapeHtml(shownKicker)}</div>
            <div class="headline">${lines}</div>
          </div>
        </div>
      </div>`
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @font-face { font-family: 'Anton'; src: url(${fonts.anton}) format('woff2'); font-weight: 400; font-style: normal; }
  @font-face { font-family: 'Space Grotesk'; src: url(${fonts.spaceGrotesk}) format('woff2'); font-weight: 700; font-style: normal; }
  @font-face { font-family: 'Instrument Serif'; src: url(${fonts.instrumentSerifItalic}) format('woff2'); font-weight: 400; font-style: italic; }
  @font-face { font-family: 'JetBrains Mono'; src: url(${fonts.jetbrainsMono}) format('woff2'); font-weight: 500; font-style: normal; }
  @font-face { font-family: 'Inter'; src: url(${fonts.inter}) format('woff2'); font-weight: 600; font-style: normal; }

  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1920px;
    background: transparent;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  .stage {
    position: absolute;
    left: 72px;
    top: ${bandTop}px;
    width: 868px;
    height: ${bandHeight}px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .stack {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
  }
  .headline {
    display: flex;
    flex-direction: column;
    align-items: center;
    font-size: ${defaults.maxFont}px;
    line-height: ${defaults.lineHeight};
  }
  .line {
    white-space: nowrap;
    display: inline-block;
  }

  /* 1. Poster — massive condensed depth-layered display */
  .poster-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .poster-wrap .scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 52% 48% at 50% 50%, rgba(4, 8, 16, ${behind ? '0.38' : '0.58'}) 0%, rgba(4, 8, 16, 0.14) 55%, rgba(4, 8, 16, 0) 95%);
    pointer-events: none;
  }
  .poster-wrap .kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 27px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: ${accent.fg};
    margin-bottom: 10px;
    text-shadow: 0 3px 12px rgba(0, 0, 0, 0.9);
  }
  .poster-wrap .headline {
    font-family: 'Anton', sans-serif;
    letter-spacing: 0.01em;
    color: #fbfaf4;
    text-shadow:
      0 10px 30px rgba(0, 0, 0, 0.84),
      0 3px 8px rgba(0, 0, 0, 0.94);
  }
  .poster-wrap .hl {
    color: ${accent.fg};
  }

  /* 2. Highlight Bars — tight per-line pills, tilted native social look */
  .bars-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    transform: rotate(-1.6deg);
    transform-origin: center;
  }
  .bars-wrap .kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 25px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #fff;
    background: rgba(10, 14, 22, 0.9);
    border: 1.5px solid rgba(255, 255, 255, 0.18);
    padding: 8px 20px;
    border-radius: 999px;
    margin-bottom: 16px;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
  }
  .bars-wrap .headline {
    gap: 10px;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    letter-spacing: -0.025em;
  }
  .bars-wrap .line-row {
    display: flex;
    justify-content: center;
  }
  .bars-wrap .bar {
    display: inline-block;
    background: #fff7ea;
    color: #0d121c;
    padding: 10px 30px 14px;
    border-radius: 20px;
    box-shadow: 0 14px 34px rgba(0, 0, 0, 0.52);
  }
  .bars-wrap .bar-accent {
    background: ${accent.fg};
    color: ${accent.onBg};
  }
  .bars-wrap .bar-accent .hl {
    color: ${accent.onBg};
  }
  .bars-wrap .bar:not(.bar-accent) .hl {
    color: ${accentKey === 'gold' || accentKey === 'ivory' || accentKey === 'amber' ? '#b3301f' : accent.fg};
  }

  /* 3. Editorial — bold sans paired with oversized italic serif punch word */
  .editorial-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .editorial-wrap .scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 52% 48% at 50% 50%, rgba(4, 10, 20, ${behind ? '0.44' : '0.62'}) 0%, rgba(4, 10, 20, 0.18) 58%, rgba(4, 10, 20, 0) 96%);
    pointer-events: none;
  }
  .editorial-wrap .kicker {
    display: flex;
    align-items: center;
    gap: 14px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 26px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: ${accent.fg};
    margin-bottom: 14px;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85);
  }
  .editorial-wrap .rule {
    width: 34px;
    height: 2px;
    background: ${accent.fg};
    opacity: 0.85;
  }
  .editorial-wrap .headline {
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #fbfaf4;
    text-shadow:
      0 8px 26px rgba(0, 0, 0, 0.82),
      0 2px 6px rgba(0, 0, 0, 0.92);
  }
  .editorial-wrap .hl {
    font-family: 'Instrument Serif', serif;
    font-style: italic;
    font-weight: 400;
    font-size: 1.24em;
    letter-spacing: 0.005em;
    color: ${accent.fg};
    line-height: 0.86;
    display: inline-block;
    padding: 0 4px;
  }

  /* 4. Podcast Chyron — live dot kicker pill + Anton headline + slanted accent bar */
  .chyron-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .chyron-wrap .scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 52% 48% at 50% 50%, rgba(6, 10, 18, 0.62) 0%, rgba(6, 10, 18, 0.22) 58%, rgba(6, 10, 18, 0) 96%);
    pointer-events: none;
  }
  .chyron-pill {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 9px 24px;
    border-radius: 999px;
    background: rgba(10, 14, 22, 0.92);
    border: 2px solid ${accent.fg};
    color: #fbfaf4;
    font-family: 'JetBrains Mono', monospace;
    font-size: 26px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    margin-bottom: 16px;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.52);
  }
  .live-dot {
    width: 14px;
    height: 14px;
    border-radius: 999px;
    background: #ff453a;
    box-shadow: 0 0 0 4px rgba(255, 69, 58, 0.25);
  }
  .chyron-wrap .headline {
    font-family: 'Anton', sans-serif;
    letter-spacing: 0.01em;
    color: #ffffff;
    text-shadow:
      0 9px 26px rgba(0, 0, 0, 0.85),
      0 2px 6px rgba(0, 0, 0, 0.95);
  }
  .chyron-wrap .hl {
    color: ${accent.fg};
  }
  .chyron-bar {
    width: 196px;
    height: 11px;
    margin-top: 16px;
    background: ${accent.fg};
    transform: skewX(-16deg);
    border-radius: 3px;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.55);
  }

  /* 5. Notification — sleek dark-glass mobile alert card */
  .notif-card {
    width: 100%;
    max-width: 840px;
    background: rgba(12, 18, 30, 0.93);
    border: 1.5px solid rgba(255, 255, 255, 0.2);
    border-radius: 34px;
    padding: 30px 40px 36px;
    box-shadow:
      0 24px 56px rgba(0, 0, 0, 0.65),
      inset 0 1px 0 rgba(255, 255, 255, 0.14);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
  .notif-meta {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 18px;
  }
  .notif-left {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .notif-icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: ${accent.fg};
    color: ${accent.onBg};
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .notif-label {
    font-family: 'Inter', sans-serif;
    font-size: 28px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: rgba(236, 242, 252, 0.86);
  }
  .meta-time {
    font-family: 'Inter', sans-serif;
    font-size: 26px;
    font-weight: 600;
    color: rgba(206, 218, 236, 0.72);
  }
  .unread-badge {
    min-width: 46px;
    height: 46px;
    padding: 0 12px;
    border-radius: 999px;
    background: #ff453a;
    color: #fff;
    font-family: 'Space Grotesk', sans-serif;
    font-size: 28px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .notif-card .headline {
    align-items: flex-start;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    letter-spacing: -0.028em;
    color: #fbfaf4;
  }
  .notif-card .hl {
    color: ${accent.fg};
  }

  /* 6. Stamp — vertical accent bar + mono kicker + brutalist Anton */
  .stamp-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .stamp-wrap .scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 54% 48% at 44% 50%, rgba(6, 9, 15, ${behind ? '0.58' : '0.72'}) 0%, rgba(6, 9, 15, 0.28) 54%, rgba(6, 9, 15, 0) 96%);
    pointer-events: none;
  }
  .stamp-body {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: stretch;
    gap: 26px;
    width: fit-content;
    max-width: 100%;
    padding: 6px 12px 6px 0;
  }
  .accent-rail {
    width: 14px;
    border-radius: 4px;
    background: ${accent.fg};
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.6);
    flex-shrink: 0;
  }
  .stamp-copy {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
  }
  .stamp-kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 28px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: ${accent.fg};
    margin-bottom: 10px;
    text-shadow: 0 3px 10px rgba(0, 0, 0, 0.9);
  }
  .stamp-wrap .headline {
    align-items: flex-start;
    font-family: 'Anton', sans-serif;
    letter-spacing: 0.01em;
    color: #fbfaf4;
    text-shadow:
      0 9px 26px rgba(0, 0, 0, 0.85),
      0 2px 6px rgba(0, 0, 0, 0.95);
  }
  .stamp-wrap .hl {
    color: ${accent.fg};
  }
</style>
</head>
<body>
  <div class="stage" id="stage">${innerHtml}</div>
  <script>
    window.__fitHookTitle = async () => {
      await document.fonts.ready;
      const headline = document.querySelector('.headline');
      const lines = [...document.querySelectorAll('.headline .line')];
      const maxWidth = ${defaults.maxWidth};
      const maxHeight = ${defaults.maxHeight};
      let size = ${defaults.maxFont};
      const minSize = ${MIN_FONT_PX};
      const fits = () => {
        const widest = Math.max(...lines.map((el) => el.getBoundingClientRect().width), 0);
        const container = document.querySelector('.notif-card, .stamp-body, .bars-wrap, .stack');
        const h = container ? container.getBoundingClientRect().height : headline.getBoundingClientRect().height;
        return widest <= maxWidth && h <= maxHeight;
      };
      headline.style.fontSize = size + 'px';
      while (size > minSize && !fits()) {
        size -= 2;
        headline.style.fontSize = size + 'px';
      }
      return { fontSizePx: size, fits: fits(), widest: Math.max(...lines.map((el) => el.getBoundingClientRect().width), 0) };
    };
  </script>
</body>
</html>`
}

async function measureAlphaBounds(pngPath: string) {
  const { data, info } = await sharp(pngPath).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })
  let left = info.width
  let right = -1
  let top = info.height
  let bottom = -1
  for (let i = 0; i < data.length; i++) {
    if (data[i] < 16) continue
    const x = i % info.width
    const y = Math.floor(i / info.width)
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    if (y > bottom) bottom = y
  }
  if (right < left || bottom < top) return { left: 0, top: 0, width: 0, height: 0 }
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

/** Renders a deterministic 1080×1920 transparent title PNG from the curated high-converting styles. */
export async function renderHookTitle(
  title: HookTitle,
  outPath: string,
  options?: { browser?: Browser },
): Promise<RenderedHookTitle> {
  if (!HOOK_TITLE_STYLES.includes(title.style)) {
    throw new Error(`Unknown hookTitle style "${title.style}"`)
  }
  const fonts = loadHookTitleFonts()
  const html = buildHookTitleHtml(title, fonts)
  const ownsBrowser = !options?.browser
  const browser =
    options?.browser ??
    (await chromium.launch({
      executablePath: resolveChromeExecutable(),
      headless: true,
      args: ['--hide-scrollbars'],
    }))
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 })
    try {
      await page.setContent(html, { waitUntil: 'load' })
      const fitted = await page.evaluate(() =>
        (window as unknown as { __fitHookTitle: () => Promise<{ fontSizePx: number; fits: boolean; widest: number }> }).__fitHookTitle(),
      )
      if (!fitted.fits || fitted.fontSizePx < MIN_FONT_PX) {
        throw new Error(
          `hookTitle "${title.lines.join(' ')}" would shrink to ${fitted.fontSizePx}px (widest ${Math.round(fitted.widest)}px). Shorten or split the lines.`,
        )
      }
      fs.mkdirSync(path.dirname(outPath), { recursive: true })
      await page.screenshot({ path: outPath, omitBackground: true, animations: 'disabled' })
      const bounds = await measureAlphaBounds(outPath)
      return { path: outPath, fontSizePx: fitted.fontSizePx, bounds }
    } finally {
      await page.close()
    }
  } finally {
    if (ownsBrowser) await browser.close().catch(() => undefined)
  }
}
