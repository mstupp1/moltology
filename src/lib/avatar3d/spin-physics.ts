/**
 * Pointer spin velocity tracking and joyful spin-landing math for live 3D characters.
 * Kept DOM-free so drag thresholds and front-facing landing invariants can be tested in Node.
 */

export const DRAG_SENSITIVITY = 0.01
export const SAMPLE_WINDOW_MS = 90
export const STALE_RELEASE_MS = 120
export const MAX_DRAG_VELOCITY = 40
export const FAST_SPIN_DRAG_VEL = 11
export const FAST_SPIN_DRAG_ARC = 1.2
export const FAST_SPIN_RELEASE_VEL = 8
export const FAST_SPIN_RELEASE_ARC = 0.6
export const SPIN_JOY_DECAY = 2.4
export const NORMAL_DECAY = 3.0

const TAU = Math.PI * 2
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

export interface SpinMoveResult {
  dx: number
  velocity: number
  signedYaw: number
  triggerMidDrag: boolean
  dir: 1 | -1
}

export interface SpinEndResult {
  velocity: number
  signedYaw: number
  triggerRelease: boolean
  dir: 1 | -1
}

export interface SpinTracker {
  begin: (x: number, now: number) => void
  move: (x: number, now: number) => SpinMoveResult
  end: (now: number) => SpinEndResult
}

export function createSpinTracker(): SpinTracker {
  let samples: { x: number; t: number }[] = []
  let lastX = 0
  let lastT = 0
  let signedYaw = 0
  let velocity = 0

  const dirOf = (v: number, arc: number): 1 | -1 => ((v !== 0 ? Math.sign(v) : Math.sign(arc)) || 1) as 1 | -1

  return {
    begin(x, now) {
      samples = [{ x, t: now }]
      lastX = x
      lastT = now
      signedYaw = 0
      velocity = 0
    },
    move(x, now) {
      const dx = x - lastX
      const prevX = lastX
      const prevT = lastT
      lastX = x
      lastT = now

      const dyaw = dx * DRAG_SENSITIVITY
      if (dyaw !== 0) {
        if (signedYaw !== 0 && Math.sign(dyaw) !== Math.sign(signedYaw)) {
          signedYaw = dyaw
          samples = [{ x: prevX, t: prevT }]
        } else {
          signedYaw += dyaw
        }
      }

      samples.push({ x, t: now })
      const cutoff = now - SAMPLE_WINDOW_MS
      while (samples.length > 2 && samples[1]!.t < cutoff) {
        samples.shift()
      }

      const oldest = samples[0]!
      const newest = samples[samples.length - 1]!
      const dtSec = (newest.t - oldest.t) / 1000
      if (dtSec >= 0.012) {
        velocity = clamp(((newest.x - oldest.x) * DRAG_SENSITIVITY) / dtSec, -MAX_DRAG_VELOCITY, MAX_DRAG_VELOCITY)
      } else {
        velocity = clamp(dx * 0.6, -MAX_DRAG_VELOCITY, MAX_DRAG_VELOCITY)
      }

      const dir = dirOf(velocity, signedYaw)
      const sameDir = velocity !== 0 && signedYaw !== 0 && Math.sign(velocity) === Math.sign(signedYaw)
      const triggerMidDrag = sameDir && Math.abs(velocity) >= FAST_SPIN_DRAG_VEL && Math.abs(signedYaw) >= FAST_SPIN_DRAG_ARC
      return { dx, velocity, signedYaw, triggerMidDrag, dir }
    },
    end(now) {
      if (!samples.length || now - lastT > STALE_RELEASE_MS) {
        velocity = 0
        return {
          velocity: 0,
          signedYaw,
          triggerRelease: false,
          dir: dirOf(0, signedYaw),
        }
      }
      const dir = dirOf(velocity, signedYaw)
      const sameDir = velocity !== 0 && signedYaw !== 0 && Math.sign(velocity) === Math.sign(signedYaw)
      const triggerRelease = sameDir && Math.abs(velocity) >= FAST_SPIN_RELEASE_VEL && Math.abs(signedYaw) >= FAST_SPIN_RELEASE_ARC
      return {
        velocity,
        signedYaw,
        triggerRelease,
        dir,
      }
    },
  }
}

/**
 * Picks an angular velocity that spins the character 2–3 revolutions in `dir` and decays smoothly
 * to rest facing front (`0 mod 2π`).
 */
export function spinJoyVelocity(yaw: number, dir: 1 | -1, rawSpeed: number, decay = SPIN_JOY_DECAY): number {
  const desiredTurns = rawSpeed >= 21 ? 3 : 2
  let targetYaw = Math.round((yaw + dir * desiredTurns * TAU) / TAU) * TAU
  let delta = targetYaw - yaw
  while (delta * dir < 1.65 * TAU) {
    targetYaw += dir * TAU
    delta = targetYaw - yaw
  }
  while (delta * dir > 3.5 * TAU) {
    targetYaw -= dir * TAU
    delta = targetYaw - yaw
  }
  return delta * decay
}
