import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ARMS } from '../../../src/lib/avatar3d/motion'
import { rehearse } from '../../../src/lib/avatar3d/rehearse'
import { danceSpec, danceTimeline } from './dance'
import { MOVES, ROUTINES, routines, type Count } from './dance-moves'

const spec = danceSpec.parse({ ...JSON.parse(fs.readFileSync('content/animation/examples/claw-club-dad.json', 'utf8')), cutaways: [] })

describe('dance moves', () => {
  it('fills eight counts with arm shapes the rig knows, and brings the feet home', () => {
    for (const [name, move] of Object.entries(MOVES)) {
      for (const who of [0, 1, 2]) {
        const counts = Array.from({ length: 8 }, (_, n) => move.count(n, who) as Count)
        const arms = counts.flatMap((c) => [...(c.arms ?? []), ...(c.and ?? [])])
        for (const shape of arms) expect(ARMS, `${name} ${shape}`).toHaveProperty(shape)
        for (const c of counts) if (c.step) expect(Math.hypot(...c.step), name).toBeLessThan(0.6)
        expect(counts.some((c) => c.arms || c.step || c.jump), name).toBe(true)
      }
    }
  })

  it('puts the jumps on the fifth eight in every routine', () => {
    for (const routine of Object.values(ROUTINES)) {
      expect(routine.moves).toHaveLength(6)
      expect(routine.moves[4]).toBe('jumps')
    }
    expect(danceSpec.safeParse({ ...spec, moves: ['disco', 'disco', 'disco', 'disco', 'disco', 'disco'] }).success).toBe(false)
  })

  it('lands jumps on the beat and sends arms off early enough to hit it', () => {
    const { cues } = danceTimeline(spec, 360)
    const beat = 60 / spec.bpm
    for (const c of cues) if (c.jump) expect((c.t + c.jump.seconds) / beat).toBeCloseTo(Math.round((c.t + c.jump.seconds) / beat), 5)
    const hits = cues.filter((c) => c.arms && c.t > beat).map((c) => (c.t + 0.53 * c.arms!.seconds!) / beat)
    const near = hits.filter((h) => Math.abs(h * 2 - Math.round(h * 2)) < 0.12)
    expect(near.length / hits.length).toBeGreaterThan(0.85)
  })

  it('keeps every routine free of parts passing through each other', () => {
    for (const routine of routines) expect(rehearse(danceTimeline({ ...spec, routine }, 360)).slice(0, 2), routine).toEqual([])
  }, 40_000)
})
