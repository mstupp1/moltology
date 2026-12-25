import { describe, expect, it } from 'vitest'
import { MAX_STEP, createFrameSmoother, createResolutionGovernor, stepsFor } from './frame-pacing'

describe('frame pacing', () => {
  it('evens out jitter without drifting from real time', () => {
    const smoother = createFrameSmoother()
    let real = 0
    let played = 0
    const out: number[] = []
    for (let i = 0; i < 1200; i++) {
      const ms = 1000 / 60 + (i % 2 ? 1.4 : -1.4)
      real += ms
      const next = smoother.next(ms)
      played += next
      if (i > 120) out.push(next)
    }
    expect(Math.max(...out) - Math.min(...out)).toBeLessThan(0.6)
    expect(Math.abs(played - real)).toBeLessThan(20)
  })

  it('slows down rather than leaping after a stall', () => {
    const smoother = createFrameSmoother()
    for (let i = 0; i < 30; i++) smoother.next(16.7)
    expect(smoother.next(900)).toBeLessThanOrEqual(50)
  })

  it('keeps a dropped frame at its real length', () => {
    const smoother = createFrameSmoother()
    for (let i = 0; i < 30; i++) smoother.next(16.7)
    expect(smoother.next(33.4)).toBeCloseTo(33.4)
  })

  it('cuts any refresh rate into whole, short steps', () => {
    for (const hz of [30, 50, 60, 72, 90, 120, 144, 165, 240]) {
      const { count, dt } = stepsFor(1 / hz)
      expect(count * dt).toBeCloseTo(1 / hz, 9)
      expect(dt).toBeLessThanOrEqual(MAX_STEP * 1.02)
    }
    expect(stepsFor(1 / 60).count).toBe(2)
    expect(stepsFor(0).count).toBe(0)
  })

  it('leaves the picture sharp on a device that keeps up', () => {
    const governor = createResolutionGovernor(2, 1)
    for (let i = 0; i < 2000; i++) governor.frame(16.7)
    expect(governor.ratio()).toBe(2)
  })

  it('draws fewer pixels when that buys frames', () => {
    const governor = createResolutionGovernor(2, 1)
    for (let i = 0; i < 2000; i++) governor.frame(10 + governor.ratio() ** 2 * 5)
    expect(governor.ratio()).toBeLessThan(2)
    expect(10 + governor.ratio() ** 2 * 5).toBeLessThan(20.6)
  })

  it('stays sharp when the rate is capped by the device, not the picture', () => {
    const governor = createResolutionGovernor(2, 1)
    for (let i = 0; i < 2000; i++) governor.frame(33.3)
    expect(governor.ratio()).toBe(2)
  })
})
