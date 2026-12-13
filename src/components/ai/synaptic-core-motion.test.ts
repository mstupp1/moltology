import { describe, expect, it } from 'vitest'
import { createOracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'
import { createCoreMotion } from './synaptic-core-motion'

function setup() {
  const motion = createCoreMotion()
  const bridge = createOracleEntityBridge()
  let now = 0
  function advance(seconds: number, reduced = false) {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now += 1000 / 60
      motion.step(bridge.stepFrame(1 / 60, now), 1 / 60, reduced)
    }
  }
  return { bridge, motion, advance }
}

describe('Oracle core motion', () => {
  it('greets once, glances around, aligns and settles back to idle', () => {
    const { motion, advance } = setup()
    advance(0.24)
    expect(motion.burst).toBeCloseTo(1)
    advance(2)
    expect(motion.greeting).toBe(0)
    expect(motion.focus.length()).toBeGreaterThan(0.04)
    advance(3.6)
    expect(motion.alignment).toBeGreaterThan(0.75)
    advance(0.4)
    expect(motion.burst).toBeGreaterThan(0.5)
    advance(2)
    expect(motion.alignment).toBeLessThan(0.01)
    expect(motion.burst).toBe(0)
  })

  it('sends a small wave from a tap and a stronger one from the end of a drag', () => {
    const { motion, advance } = setup()
    advance(2)
    motion.press(-0.4, 0.2)
    motion.release()
    advance(0.23)
    expect(motion.wave.x).toBeCloseTo(-0.4)
    expect(motion.wave.y).toBeCloseTo(0.2)
    expect(motion.burst).toBeLessThan(0.5)
    motion.press(0.2, 0.1)
    motion.point(0.8, -0.4)
    advance(1.2)
    expect(motion.focus.x).toBeGreaterThan(0.3)
    expect(motion.alignment).toBeGreaterThan(0.9)
    motion.release()
    advance(0.23)
    expect(motion.wave.x).toBeCloseTo(0.8)
    expect(motion.wave.y).toBeCloseTo(-0.4)
    expect(motion.burst).toBeGreaterThan(0.9)
  })

  it('ignores cancelled gestures and limits rapid repeated pulses', () => {
    const { motion, advance } = setup()
    advance(2)
    motion.press(0.2, 0)
    motion.cancel()
    motion.release()
    advance(0.3)
    expect(motion.burst).toBe(0)
    motion.press(0.2, 0)
    motion.release()
    advance(0.2)
    motion.press(-0.5, 0)
    motion.release()
    expect(motion.wave.x).toBeCloseTo(0.2)
  })

  it('follows typing and replies, with no flourish after an error', () => {
    const { bridge, motion, advance } = setup()
    advance(2)
    const initialY = motion.focus.y
    bridge.notifyUserTyping(3)
    advance(0.4)
    expect(motion.focus.y).toBeLessThan(initialY)
    expect(motion.focus.y).toBeLessThan(-0.05)
    bridge.notifyStreamStart()
    advance(1)
    expect(motion.alignment).toBeGreaterThan(0.65)
    bridge.ingestStreamText('Hello')
    advance(0.2)
    bridge.notifyStreamEnd(true)
    advance(0.3)
    expect(motion.burst).toBe(0)
    bridge.notifyStreamStart()
    bridge.ingestStreamText('Done')
    advance(0.2)
    bridge.notifyStreamEnd()
    advance(0.3)
    expect(motion.burst).toBeGreaterThan(0.6)
  })

  it('cancels a held pose under reduced motion and does not replay the welcome on resume', () => {
    const { motion, advance } = setup()
    motion.press(0.4, 0.5)
    advance(0.4)
    advance(0.2, true)
    expect(motion.focus.length()).toBe(0)
    expect(motion.alignment).toBe(0)
    expect(motion.burst).toBe(0)
    advance(0.25)
    expect(motion.burst).toBe(0)
    expect(motion.greeting).toBe(0)
  })
})
