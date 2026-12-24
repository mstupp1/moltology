/** Shared camera geometry for the live stage, film sets and grounding checks. */
import type { Vector3 } from 'three'

export const STAGE_FOV = 26

/** Shared home camera math so the stage and automated grounding checks stay in lockstep. */
export function homeFraming(characterHeight: number, aspect: number, fovDeg = STAGE_FOV) {
  const tall = characterHeight + 0.62
  const wide = 2.3
  const vfov = (fovDeg * Math.PI) / 180
  const distTall = tall / 2 / Math.tan(vfov / 2)
  const distWide = wide / 2 / (Math.tan(vfov / 2) * Math.max(aspect, 1e-4))
  const dist = Math.max(distTall, distWide) * 1.06
  const centre = tall / 2 - 0.06
  return { dist, centre, positionY: centre + 0.18, lookY: centre }
}

export const ZOOM_MAX = 2.4
export const TILT_MIN = -0.12
export const TILT_MAX = 0.6
export const FOV_MIN = 20
export const FOV_MAX = 54
export const AZIMUTH_MAX = 0.56
export const ROLL_MAX = 0.2

export interface FrameShotOptions {
  azimuth?: number
  fov?: number
  targetZ?: number
}

/** Move from the full figure to the selected actor's head as the lens
 * closes in. Write into the stage's scratch vectors on the render path. */
export function frameShot(
  home: ReturnType<typeof homeFraming>,
  headY: number,
  zoom: number,
  tilt: number,
  pan: number,
  lift: number,
  position: Vector3,
  aim: Vector3,
  options?: FrameShotOptions,
) {
  zoom = Math.max(0.25, Math.min(3, zoom))
  tilt = Math.max(TILT_MIN, Math.min(TILT_MAX, tilt))
  const azimuth = Math.max(-AZIMUTH_MAX, Math.min(AZIMUTH_MAX, options?.azimuth ?? 0))
  const fov = Math.max(FOV_MIN, Math.min(FOV_MAX, options?.fov ?? STAGE_FOV))
  const targetZ = options?.targetZ ?? 0
  const near = Math.min(1, Math.max(0, (zoom - 1) / (ZOOM_MAX - 1)))
  const fovScale = Math.tan((STAGE_FOV * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360)
  const dist = (home.dist / zoom) * fovScale
  const rise = (home.positionY - home.lookY) / zoom
  aim.set(pan, home.lookY + (headY - home.lookY) * near + lift, targetZ)
  const horiz = dist * Math.cos(tilt)
  position.set(
    pan + horiz * Math.sin(azimuth),
    aim.y + rise + dist * Math.sin(tilt),
    targetZ + horiz * Math.cos(azimuth),
  )
}
