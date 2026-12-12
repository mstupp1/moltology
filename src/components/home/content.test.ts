import { describe, expect, it } from 'vitest'
import { HOME_FAQ, HOME_MELT_MOMENTS, HOME_READINGS, HOME_ROUTINE, HOME_STAGES } from './content'
import { litMomentForProgress } from './HomeSections'
import { contourPaths } from './HomeDepth'

describe('homepage content', () => {
  it('uses four real routine tasks in chronological order', () => {
    expect(HOME_ROUTINE.map((task) => task.time)).toEqual(['Morning', 'Noon', 'Afternoon', 'Early evening'])
  })

  it('uses the four stage names in order', () => {
    expect(HOME_STAGES.map((stage) => stage.name)).toEqual(['Larval', 'Soft-Shed', 'Exoshell Born', 'Full Carcinization'])
  })

  it('says each reading in plain words before its name', () => {
    expect(HOME_READINGS.map((r) => r.name)).toEqual(['Shell Hardness', 'Pincer Torque', 'Submergence Depth'])
    expect(HOME_READINGS.every((r) => r.plain.length > 0 && r.body.length > 0)).toBe(true)
  })

  it('mentions what cannot be bought once, in the pricing answer only', () => {
    const mentions = HOME_FAQ.filter((q) => /cannot be bought/.test(q.answer))
    expect(mentions.map((q) => q.question)).toEqual(['Is it really free?'])
  })
})

describe('litMomentForProgress', () => {
  const count = HOME_MELT_MOMENTS.length

  it('holds the first moment until the list reaches the middle of the screen', () => {
    expect(litMomentForProgress(0, count)).toBe(0)
    expect(litMomentForProgress(0.3, count)).toBe(0)
  })

  it('steps through every moment and stops on the last', () => {
    expect(litMomentForProgress(0.45, count)).toBe(1)
    expect(litMomentForProgress(0.62, count)).toBe(3)
    expect(litMomentForProgress(1, count)).toBe(count - 1)
  })
})

describe('contourPaths', () => {
  it('draws closed rings for both seabed rises, the same way every time', () => {
    const paths = contourPaths(10)
    expect(paths).toHaveLength(14)
    expect(paths.every((d) => d.startsWith('M') && d.endsWith('Z') && !d.includes('NaN'))).toBe(true)
    expect(contourPaths(10)).toEqual(paths)
  })
})
