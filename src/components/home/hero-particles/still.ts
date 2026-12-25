import { buildLobsterMesh, POINT_FLOATS, samplePoints } from './model'
import { CAMERA } from './shaders'
import { rotation } from './shell-pass'

/**
 * One still picture of the shell, drawn as points on a 2D canvas, for browsers without WebGL 2
 * (or where it would run in software). Nothing animates, and the CSS sea stays underneath.
 */
export function drawStillShell(canvas: HTMLCanvasElement, box: { cx: number; cy: number; scale: number; width: number; height: number }): boolean {
  const ctx = canvas.getContext('2d')
  if (!ctx) return false
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(box.width * ratio)
  canvas.height = Math.round(box.height * ratio)
  ctx.scale(ratio, ratio)
  ctx.globalCompositeOperation = 'lighter'
  const points = samplePoints(buildLobsterMesh(), 9000)
  const m = rotation(0.62, 0.4, 0)
  for (let i = 0; i < points.length; i += POINT_FLOATS) {
    const turn = (at: number, row: number) => m[row] * points[at] + m[3 + row] * points[at + 1] + m[6 + row] * points[at + 2]
    const facing = turn(i + 3, 2)
    // The far side is hidden by the shell itself.
    if (facing < -0.05) continue
    const z = turn(i, 2)
    const k = (CAMERA / (CAMERA - z)) * box.scale
    const moon = Math.max(0, 0.5 * turn(i + 3, 0) + 0.66 * turn(i + 3, 1) + 0.56 * facing)
    const alpha = Math.min(1, 0.26 + moon * 0.6 + points[i + 8] * 0.5)
    ctx.fillStyle = moon > 0.6 ? `rgba(214,232,244,${alpha})` : `rgba(80,205,240,${alpha})`
    ctx.fillRect(box.cx + turn(i, 0) * k, box.cy - turn(i, 1) * k, 1.6, 1.6)
  }
  return true
}
