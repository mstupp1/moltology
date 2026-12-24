/** The page behind molt-preview.ts: the live stage with a molt button, or a stepped one for capture. */
import { createStage, type Stage } from '../../src/lib/avatar3d'
import { MOLT_BEATS, moltSounds } from '../../src/lib/avatar3d/molt'
import type { HuskEnding } from '../../src/lib/avatar3d/molt-endings'
import { scheduleMoltSound } from '../../src/lib/avatar3d/molt-sound'
import { baselineLook, type Avatar3DLook } from '../../src/lib/avatar3d/look'
import { SHELL_PALETTE_MAP } from '../../src/lib/avatar/traits'
import { STARTER_CHARACTER_EQUIPMENT } from '../../src/lib/avatar/starter-equipment'

declare global {
  interface Window {
    __molt: { stage: Stage; show: (race: 'crab' | 'lobster', palette: string, gear: boolean) => void; track: (ending: HuskEnding) => Promise<number[]> }
  }
}

const query = new URLSearchParams(location.search)
const manual = location.hash === '#manual' || query.has('manual')
const canvas = document.querySelector('canvas')!
const stage = createStage(canvas, {
  interactive: !manual,
  manual,
  molt: true,
  preserveDrawingBuffer: manual,
  lighting: 'cinematic',
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
})
const look: Avatar3DLook = baselineLook('crab')
const show = (race: 'crab' | 'lobster', palette: string, gear: boolean) => {
  Object.assign(look, baselineLook(race), { palette: SHELL_PALETTE_MAP[palette] }, gear ? { equipment: STARTER_CHARACTER_EQUIPMENT } : {})
  stage.setLook({ ...look }, true)
}
new ResizeObserver(() => stage.resize()).observe(canvas)

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const refresh = () => show(by<HTMLSelectElement>('race').value as 'crab' | 'lobster', by<HTMLSelectElement>('colour').value, by<HTMLInputElement>('gear').checked)
for (const id of ['race', 'colour', 'gear']) by(id).addEventListener('change', refresh)
window.__molt = {
  stage,
  show(race, palette, gear) {
    by<HTMLSelectElement>('race').value = race
    by<HTMLSelectElement>('colour').value = palette
    by<HTMLInputElement>('gear').checked = gear
    refresh()
  },
  /** The whole soundtrack as 16-bit mono samples at 44.1 kHz, for the video. */
  async track(ending) {
    const ctx = new OfflineAudioContext(1, Math.ceil(44100 * MOLT_BEATS.end), 44100)
    const out = ctx.createGain()
    out.gain.value = 0.42
    out.connect(ctx.destination)
    for (const { at, sound, amount } of moltSounds(ending)) scheduleMoltSound(ctx, out, sound, at, amount)
    const data = (await ctx.startRendering()).getChannelData(0)
    return Array.from(data, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767))
  },
}
refresh()
by('molt').addEventListener('click', () => stage.molt((by<HTMLSelectElement>('ending').value || undefined) as HuskEnding | undefined))
by('clear').addEventListener('click', () => stage.clearMolt())
