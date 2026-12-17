import { describe, expect, it } from 'vitest'
import { computeCoreBox } from './SynapticEntityHud'

describe('computeCoreBox', () => {
  it('scales the welcome core with both panel dimensions', () => {
    const desktop = computeCoreBox(756, 580, 'welcome')
    const phone = computeCoreBox(366, 480, 'welcome')
    const floating = computeCoreBox(450, 240, 'welcome')
    expect(desktop.size).toBe(240)
    expect(phone.size).toBeLessThan(desktop.size)
    expect(floating.size).toBeLessThan(phone.size)
  })

  it('makes room for text and ideas without losing the live core', () => {
    const welcome = computeCoreBox(366, 480, 'welcome')
    expect(computeCoreBox(366, 480, 'chat').size).toBeLessThan(welcome.size)
    expect(computeCoreBox(366, 480, 'ideas').size).toBeLessThan(welcome.size)
    expect(computeCoreBox(72, 72, 'chat').size).toBeGreaterThan(computeCoreBox(48, 48, 'chat').size)
    expect(computeCoreBox(72, 72, 'chat').size).toBeGreaterThan(computeCoreBox(52, 52, 'chat').size)
  })

  it('fills the slim header with the core while keeping its orbits inside the slot', () => {
    for (const [width, height] of [[44, 44], [48, 48], [56, 56], [366, 82]]) {
      const { size, side } = computeCoreBox(width, height, 'chat')
      expect(size).toBeGreaterThanOrEqual(35)
      expect(size).toBeLessThanOrEqual(side * 0.8)
      expect(side).toBeLessThanOrEqual(Math.min(width, height))
    }
  })
})
