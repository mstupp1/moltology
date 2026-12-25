import { describe, expect, it } from 'vitest'
import {
  BIG_H,
  BRICK_Y,
  JUMP_SPEED,
  PLAYER_X,
  POINTS,
  SMALL_H,
  SPEED_MAX,
  SPEED_START,
  buildReef,
  createReefRush,
  stepReefRush,
  type ReefState,
  type Solid,
} from './reef-rush-sim'
import { ARCADE_GAMES, isPlausibleScore } from '../arcade'

const DT = 1 / 120
const idle = { jump: false, jumpHeld: false }

/** Holds for a press: none, a tap, a medium jump, a full jump. */
const HOLDS = [-1, 0.06, 0.18, 0.6]
const SEGMENT = 0.1
const HORIZON = 1.3

/** Play one press (or none) for at least a segment. Returns false if the run ends (or, if strict, the shell or much ground is lost). */
function play(state: ReefState, hold: number, strict: boolean): boolean {
  const steps = Math.round(Math.max(SEGMENT, hold) / DT)
  const big = state.big
  for (let i = 0; i < steps; i++) {
    const t = i * DT
    stepReefRush(state, DT, { jump: hold >= 0 && i === 0, jumpHeld: hold >= 0 && t < hold })
    if (state.phase === 'dead') return false
    if (strict && big && !state.big) return false
    // A good player does not stand against a wall until the current nearly has them.
    if (strict && state.camX + PLAYER_X - state.x > 1.5) return false
  }
  return true
}

/** Depth-first: the first press that keeps the run going to the horizon. */
function search(state: ReefState, left: number, strict: boolean): number | null {
  if (left <= 0) return state.y > -0.2 ? -1 : null
  for (const hold of HOLDS) {
    const copy = structuredClone(state)
    if (!play(copy, hold, strict)) continue
    if (search(copy, left - Math.max(SEGMENT, hold), strict) !== null) return hold
  }
  return null
}

/** Plays well by looking ahead: it never knowingly loses its shell or its run. */
function autopilot(state: ReefState, seconds: number) {
  stepReefRush(state, DT, { jump: true, jumpHeld: false })
  while (state.phase === 'playing' && state.time < seconds) {
    const hold = search(state, HORIZON, true) ?? search(state, HORIZON, false) ?? -1
    play(state, hold, false)
  }
}

function solidsOf(state: ReefState, kind: Solid['kind']) {
  return state.solids.filter((s) => s.kind === kind)
}

describe('reef rush sim', () => {
  it('waits for the first jump, then runs and scrolls', () => {
    const state = createReefRush(1)
    for (let i = 0; i < 240; i++) stepReefRush(state, DT, idle)
    expect(state.phase).toBe('ready')
    expect(state.camX).toBe(0)
    stepReefRush(state, DT, { jump: true, jumpHeld: true })
    expect(state.phase).toBe('playing')
    expect(state.vy).toBeGreaterThan(JUMP_SPEED - 0.5)
    for (let i = 0; i < 120; i++) stepReefRush(state, DT, idle)
    expect(state.camX).toBeGreaterThan(SPEED_START * 0.9)
    expect(state.x).toBeCloseTo(state.camX + PLAYER_X, 5)
  })

  it('starts small, and the first bricks hold a fresh shell', () => {
    const state = createReefRush(2)
    expect(state.big).toBe(false)
    const geodes = solidsOf(state, 'geode')
    expect(geodes.some((g) => g.holds === 'shell')).toBe(true)
  })

  it('a held jump goes higher than a tap', () => {
    const peak = (held: boolean) => {
      const state = createReefRush(3)
      state.solids = state.solids.filter((s) => s.kind === 'ground')
      let top = 0
      stepReefRush(state, DT, { jump: true, jumpHeld: held })
      for (let i = 0; i < 90; i++) {
        stepReefRush(state, DT, { jump: false, jumpHeld: held })
        top = Math.max(top, state.y)
      }
      return top
    }
    expect(peak(true)).toBeGreaterThan(peak(false) + 1)
    // Held, a small runner reaches the bricks overhead.
    expect(peak(true) + SMALL_H).toBeGreaterThan(BRICK_Y)
  })

  it('molts bigger from a geode shell and sheds it on a hit', () => {
    const state = createReefRush(4)
    state.phase = 'playing'
    state.solids = state.solids.filter((s) => s.kind === 'ground')
    const geode = { id: 999, kind: 'geode', x: state.x + 0.5, y: BRICK_Y, w: 1, h: 1, holds: 'shell', bump: 0, variant: 0 } as Solid
    state.solids.push(geode)
    // Jump straight up into it.
    stepReefRush(state, DT, { jump: true, jumpHeld: true })
    let shellOut = false
    let grew = false
    for (let i = 0; i < 360 && !grew; i++) {
      const e = stepReefRush(state, DT, { jump: false, jumpHeld: true })
      shellOut ||= e.shellOut
      grew ||= e.grew
    }
    expect(shellOut).toBe(true)
    expect(geode.spent).toBe(true)
    expect(grew).toBe(true)
    expect(state.big).toBe(true)
    // Run into a snail: the shell goes, the run does not.
    state.things = []
    state.things.push({ id: 1000, kind: 'snail', x: state.x + 0.2, y: state.y, w: 0.8, h: 0.65, vx: 0, vy: 0, active: true, grounded: true, age: 0, variant: 0 })
    const e = stepReefRush(state, DT, idle)
    expect(e.shrank).toBe(true)
    expect(state.big).toBe(false)
    expect(state.phase).toBe('playing')
    // The grace lets it pass through, then the next hit ends the run.
    for (let i = 0; i < 30; i++) stepReefRush(state, DT, idle)
    expect(state.phase).toBe('playing')
    state.grace = 0
    state.things = [{ id: 1001, kind: 'urchin', x: state.x + 0.2, y: state.y, w: 0.8, h: 0.62, vx: 0, vy: 0, active: true, grounded: true, age: 0, variant: 0 }]
    stepReefRush(state, DT, idle)
    expect(state.phase).toBe('dead')
    expect(state.cause).toBe('hit')
  })

  it('a big runner breaks bricks from below; a small one only bumps them', () => {
    for (const big of [false, true]) {
      const state = createReefRush(5)
      state.phase = 'playing'
      state.big = big
      state.solids = state.solids.filter((s) => s.kind === 'ground')
      const brick = { id: 999, kind: 'brick', x: state.x + 0.5, y: BRICK_Y + (big ? 0.7 : 0), w: 1, h: 1, bump: 0, variant: 0 } as Solid
      state.solids.push(brick)
      stepReefRush(state, DT, { jump: true, jumpHeld: true })
      let bonked = false
      for (let i = 0; i < 60; i++) bonked ||= stepReefRush(state, DT, { jump: false, jumpHeld: true }).bonked
      expect(bonked).toBe(true)
      expect(Boolean(brick.broken) || !state.solids.includes(brick)).toBe(big)
    }
    expect(BIG_H).toBeLessThan(BRICK_Y)
  })

  it('stomps a snail from above and bounces', () => {
    const state = createReefRush(6)
    state.phase = 'playing'
    state.solids = state.solids.filter((s) => s.kind === 'ground')
    state.things = [{ id: 1, kind: 'snail', x: state.x + 0.1, y: 0, w: 0.8, h: 0.65, vx: 0, vy: 0, active: true, grounded: true, age: 0, variant: 0 }]
    state.y = 0.5
    state.vy = -3
    state.grounded = false
    const e = stepReefRush(state, DT, idle)
    expect(e.stomped).toBe(true)
    expect(state.vy).toBeGreaterThan(0)
    expect(state.bonus).toBe(POINTS.stomp)
  })

  it('ends the run in the first pit, or against the first wall, when nobody jumps', () => {
    const state = createReefRush(7)
    stepReefRush(state, DT, { jump: true, jumpHeld: false })
    for (let i = 0; i < 120 * 60 && state.phase !== 'dead'; i++) stepReefRush(state, DT, idle)
    expect(state.phase).toBe('dead')
    expect(state.cause).not.toBeNull()
  })

  it('speeds up to its top speed and no further', () => {
    const state = createReefRush(8)
    stepReefRush(state, DT, { jump: true, jumpHeld: false })
    state.solids = []
    state.genX = Infinity
    for (let i = 0; i < 120 * 200; i++) {
      state.y = 0
      state.vy = 0
      state.grounded = true
      stepReefRush(state, DT, idle)
    }
    expect(state.speed).toBe(SPEED_MAX)
  })

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])(
    'can be played for two minutes, and every score passes the server check (reef %i)',
    (seed) => {
      const game = ARCADE_GAMES['reef-rush']
      const state = createReefRush(seed * 7919)
      // Half the runs play the whole way in the big shell.
      state.big = seed % 2 === 0
      autopilot(state, 120)
      expect(state.phase, `seed ${seed} ended (${state.cause}) at ${Math.floor(state.camX)} m`).toBe('playing')
      expect(state.score).toBeGreaterThan(state.camX)
      expect(isPlausibleScore(game, state.score, state.time * 1000)).toBe(true)
    },
    60_000,
  )

  it('never offers more points than the server allows, even to a run that takes every one', () => {
    const game = ARCADE_GAMES['reef-rush']
    for (let seed = 1; seed <= 40; seed++) {
      const state = createReefRush(seed)
      // Every bonus built so far, as the camera moves on at top speed from the start.
      state.phase = 'playing'
      let points = 0
      const counted = new Set<number>()
      const tally = () => {
        for (const t of state.things) {
          if (counted.has(t.id)) continue
          counted.add(t.id)
          points += t.kind === 'pearl' ? POINTS.pearl : t.kind === 'snail' ? POINTS.stomp : t.kind === 'shell' ? POINTS.shell : 0
        }
        for (const s of state.solids) {
          if (counted.has(s.id)) continue
          counted.add(s.id)
          points += s.kind === 'brick' ? POINTS.brick : s.kind === 'geode' ? (s.holds === 'shell' ? POINTS.shell : POINTS.pearl) : 0
        }
      }
      tally()
      for (let t = 0; t < 180; t += 0.25) {
        state.camX = t * SPEED_MAX
        // Built up to here: reachable no sooner than the runner can get there.
        buildReef(state)
        tally()
        const reachableAt = Math.max(0, (state.genX - PLAYER_X) / SPEED_MAX)
        expect(isPlausibleScore(game, Math.floor(state.genX) + points, reachableAt * 1000 + 2000), `seed ${seed} at ${Math.floor(state.genX)} m`).toBe(true)
      }
    }
  })
})
