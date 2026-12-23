/** The page behind stages-preview.ts: today's character and the four stages side by side. */
import { createStage, type Stage } from '../../src/lib/avatar3d'
import { homeFraming, STAGE_FOV } from '../../src/lib/avatar3d/camera'
import { baselineLook, type Avatar3DLook } from '../../src/lib/avatar3d/look'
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
const GAP = 2.55
let far = 10
window.__stages = {
  stage,
  show(who, zoom) {
    count = who.stages.length
    const look = (n: number): Avatar3DLook => ({ ...baselineLook(who.race), palette: SHELL_PALETTE_MAP[who.colour], finish: who.finish as ShellFinish, pose: who.pose as Avatar3DLook['pose'], stage: (n || undefined) as Avatar3DLook['stage'] })
    stage.setCast(who.stages.map((n, i) => ({ look: look(n), x: (i - (count - 1) / 2) * GAP })))
    const { clientWidth, clientHeight } = document.querySelector('canvas')!
    // Wide enough for everyone at the page's shape.
    const aspect = clientWidth / clientHeight
    const home = homeFraming(stage.character()?.height ?? 1.8, aspect).dist
    far = (count * GAP * 1.07) / 2 / (Math.tan((STAGE_FOV * Math.PI) / 360) * aspect)
    stage.setCamera({ zoom: zoom ?? Math.min(3, home / far), cut: true })
    by('names').replaceChildren(...who.stages.map((n) => Object.assign(document.createElement('span'), { textContent: NAMES[n] })))
    window.__stages.turn((Number(by<HTMLInputElement>('turn').value) * Math.PI) / 180)
  },
  turn(yaw) {
    // Each one turned to the camera, so the ends of the row are not seen from the side.
    for (let i = 0; i < count; i++) stage.setMemberYaw(i, yaw - Math.atan(((i - (count - 1) / 2) * GAP) / far))
  },
}
const refresh = () => window.__stages.show({ race: by<HTMLSelectElement>('race').value as 'crab', colour: by<HTMLSelectElement>('colour').value, finish: by<HTMLSelectElement>('finish').value, pose: by<HTMLSelectElement>('pose').value, stages: [0, 1, 2, 3, 4] })
for (const id of ['race', 'colour', 'finish', 'pose']) by(id).addEventListener('change', refresh)
by('turn').addEventListener('input', () => window.__stages.turn((Number(by<HTMLInputElement>('turn').value) * Math.PI) / 180))
refresh()
