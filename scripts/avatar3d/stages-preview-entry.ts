/** The page behind stages-preview.ts: today's character and the four stages side by side, or one of them molting into the next. */
import { createStage, type Stage } from '../../src/lib/avatar3d'
import { homeFraming, STAGE_FOV } from '../../src/lib/avatar3d/camera'
import { baselineLook, type Avatar3DLook } from '../../src/lib/avatar3d/look'
import type { HuskEnding } from '../../src/lib/avatar3d/molt-endings'
import { SHELL_PALETTE_MAP, type ShellFinish } from '../../src/lib/avatar/traits'

type Who = { race: 'crab' | 'lobster'; colour: string; finish: string; pose: string; stages: (0 | 1 | 2 | 3 | 4)[] }
declare global {
  interface Window { __stages: { stage: Stage; show: (who: Who, zoom?: number) => void; turn: (yaw: number) => void } }
}
const manual = location.hash === '#manual'
const stage = createStage(document.querySelector('canvas')!, { interactive: false, manual, preserveDrawingBuffer: manual, lighting: 'cinematic', reducedMotion: false })
new ResizeObserver(() => stage.resize()).observe(document.querySelector('canvas')!)
const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const NAMES = ['Today', '1. Larval', '2. Soft-Shed', '3. Exoshell Born', '4. Full Carcinization']
let count = 0
/** Half the room each stage takes, claws included. */
const ROOM = [1.1, 0.75, 1.05, 1.25, 1.55]
let places: number[] = []
let far = 10
window.__stages = {
  stage,
  show(who, zoom) {
    count = who.stages.length
    const total = who.stages.reduce((sum, n) => sum + ROOM[n] * 2, 0)
    let edge = -total / 2
    places = who.stages.map((n) => (edge += ROOM[n] * 2) - ROOM[n])
    const look = (n: number): Avatar3DLook => ({ ...baselineLook(who.race), palette: SHELL_PALETTE_MAP[who.colour], finish: who.finish as ShellFinish, pose: who.pose as Avatar3DLook['pose'], stage: (n || undefined) as Avatar3DLook['stage'] })
    stage.setCast(who.stages.map((n, i) => ({ look: look(n), x: places[i] })))
    const { clientWidth, clientHeight } = document.querySelector('canvas')!
    // Wide enough for everyone at the page's shape.
    const aspect = clientWidth / clientHeight
    const home = homeFraming(stage.character()?.height ?? 1.8, aspect).dist
    far = (total * 1.04) / 2 / (Math.tan((STAGE_FOV * Math.PI) / 360) * aspect)
    stage.setCamera({ zoom: zoom ?? Math.min(3, home / far), cut: true })
    by('names').replaceChildren(...who.stages.map((n) => {
      const name = Object.assign(document.createElement('span'), { textContent: NAMES[n] })
      name.style.flex = `${ROOM[n]} 0 0`
      return name
    }))
    window.__stages.turn((Number(by<HTMLInputElement>('turn').value) * Math.PI) / 180)
  },
  turn(yaw) {
    // Each one turned to the camera, so the ends of the row are not seen from the side.
    for (let i = 0; i < count; i++) stage.setMemberYaw(i, yaw - Math.atan(places[i] / far))
  },
}
type Grown = 1 | 2 | 3 | 4
/** The stage of the one character on show, or 0 with all of them in a row. */
let alone: 0 | Grown = 0
let busy = false
const picked = (n: Grown): Avatar3DLook => ({ ...baselineLook(by<HTMLSelectElement>('race').value as 'crab'), palette: SHELL_PALETTE_MAP[by<HTMLSelectElement>('colour').value], finish: by<HTMLSelectElement>('finish').value as ShellFinish, pose: by<HTMLSelectElement>('pose').value as Avatar3DLook['pose'], stage: n })
/** Where the next press starts from: a fully grown one goes back to the beginning. */
const from = (): Grown => (alone === 0 || alone === 4 ? 1 : alone)
const label = () => {
  by('molt').textContent = busy ? 'Molting' : alone === 0 ? 'Molt to next stage' : alone === 4 ? 'Start again from Larval' : `Molt into ${NAMES[alone + 1].slice(3)}`
  by<HTMLButtonElement>('molt').disabled = busy
  by('all').hidden = alone === 0
  if (alone) by('names').replaceChildren(Object.assign(document.createElement('span'), { textContent: NAMES[alone] }))
}
const solo = (n: Grown) => {
  alone = n
  count = 1
  places = [0]
  stage.setCast([{ look: picked(n), x: 0 }])
  stage.setCamera({ zoom: 1, cut: true })
  by<HTMLInputElement>('turn').value = '0'
}
by('molt').addEventListener('click', () => {
  if (busy) return
  stage.unlockSound()
  const start = from()
  const next = (start + 1) as Grown
  solo(start)
  busy = true
  label()
  stage.molt((by<HTMLSelectElement>('ending').value || undefined) as HuskEnding | undefined, { into: picked(next), onDone: () => { busy = false; alone = next; label() } })
})
by('all').addEventListener('click', () => refresh())
const refresh = () => { alone = 0; busy = false; label(); window.__stages.show({ race: by<HTMLSelectElement>('race').value as 'crab', colour: by<HTMLSelectElement>('colour').value, finish: by<HTMLSelectElement>('finish').value, pose: by<HTMLSelectElement>('pose').value, stages: innerWidth < 700 ? [1, 2, 3, 4] : [0, 1, 2, 3, 4] }) }
for (const id of ['race', 'colour', 'finish', 'pose']) by(id).addEventListener('change', refresh)
by('turn').addEventListener('input', () => window.__stages.turn((Number(by<HTMLInputElement>('turn').value) * Math.PI) / 180))
refresh()
