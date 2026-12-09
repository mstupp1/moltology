import { describe, expect, it } from 'vitest'
import { createSpinTracker, SPIN_JOY_DECAY, spinJoyVelocity } from './spin-physics'

const TAU = Math.PI * 2
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

describe('spin-physics', () => {
  it('does not trigger on a slow drag or release', () => {
    const tracker = createSpinTracker()
    tracker.begin(100, 0)
    let triggered = false
    for (let i = 1; i <= 10; i++) {
      const res = tracker.move(100 + i * 18, i * 40) // 4.5 rad/s
      if (res.triggerMidDrag) triggered = true
    }
    const end = tracker.end(420)
    expect(triggered).toBe(false)
    expect(end.triggerRelease).toBe(false)
    expect(Math.abs(end.velocity)).toBeLessThan(6)
  })

  it('triggers on release after a quick flick', () => {
    const tracker = createSpinTracker()
    tracker.begin(100, 0)
    const m1 = tracker.move(145, 25)
    const m2 = tracker.move(195, 50)
    expect(m1.triggerMidDrag).toBe(false)
    expect(m2.triggerMidDrag).toBe(false)
    const end = tracker.end(65)
    expect(end.triggerRelease).toBe(true)
    expect(end.dir).toBe(1)
    expect(end.velocity).toBeGreaterThan(8)
  })

  it('triggers on a short mobile-sized thumb flick while ignoring slow drags', () => {
    const tracker = createSpinTracker()
    tracker.begin(50, 0)
    tracker.move(105, 55)
    const m2 = tracker.move(160, 110) // 110px over 110ms => 10 rad/s, 1.1 rad arc
    expect(m2.triggerMidDrag).toBe(false)
    const end = tracker.end(125)
    expect(end.triggerRelease).toBe(true)
    expect(end.dir).toBe(1)
  })

  it('triggers mid-drag during a sustained fast spin', () => {
    const tracker = createSpinTracker()
    tracker.begin(100, 0)
    let triggered = false
    let dir: 1 | -1 = 1
    for (let i = 1; i <= 6; i++) {
      const res = tracker.move(100 - i * 32, i * 16) // -20 rad/s, reaches -1.92 rad
      if (res.triggerMidDrag) {
        triggered = true
        dir = res.dir
      }
    }
    expect(triggered).toBe(true)
    expect(dir).toBe(-1)
  })

  it('does not trigger on rapid back-and-forth jitter', () => {
    const tracker = createSpinTracker()
    tracker.begin(200, 0)
    const offsets = [20, -20, 22, -21, 19, -19]
    let t = 0
    for (const dx of offsets) {
      t += 16
      const res = tracker.move(200 + dx, t)
      expect(res.triggerMidDrag).toBe(false)
    }
    expect(tracker.end(t + 10).triggerRelease).toBe(false)
  })

  it('zeroes velocity and skips trigger if the user pauses before releasing', () => {
    const tracker = createSpinTracker()
    tracker.begin(100, 0)
    tracker.move(200, 30)
    const end = tracker.end(200) // > STALE_RELEASE_MS (120ms)
    expect(end.velocity).toBe(0)
    expect(end.triggerRelease).toBe(false)
  })

  it('resets accumulated arc on direction reversal', () => {
    const tracker = createSpinTracker()
    tracker.begin(100, 0)
    tracker.move(170, 30)
    tracker.move(240, 60)
    const rev = tracker.move(210, 76)
    expect(rev.signedYaw).toBeLessThan(0)
    expect(rev.signedYaw).toBeCloseTo(-0.3, 5)
    expect(rev.triggerMidDrag).toBe(false)
  })

  it('always lands facing front across arbitrary starting yaws, both directions, and brisk vs mega speeds', () => {
    const starts = [0, 0.4, -1.2, 2.7, -3.1, 4.9, -7.2]
    const speeds = [12, 18, 25, 38]
    for (const startYaw of starts) {
      for (const dir of [1, -1] as const) {
        for (const rawSpeed of speeds) {
          const v0 = spinJoyVelocity(startYaw, dir, rawSpeed)
          expect(Math.sign(v0)).toBe(dir)
          const totalDelta = v0 / SPIN_JOY_DECAY
          expect(totalDelta * dir).toBeGreaterThanOrEqual(1.65 * TAU - 1e-9)
          expect(totalDelta * dir).toBeLessThanOrEqual(3.5 * TAU + 1e-9)
          const endYaw = startYaw + totalDelta
          expect(Math.abs(wrapAngle(endYaw))).toBeLessThan(1e-9)
        }
      }
    }
  })
})
