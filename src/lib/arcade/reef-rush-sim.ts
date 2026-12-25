/**
 * Reef Rush's rules, free of any drawing: a run-and-jump platformer that never stops scrolling.
 * The player's character runs the reef on its own; the player only jumps. It starts small, molts
 * into a bigger shell from a geode's fresh shell, and sheds it on a hit. Sea snails can be stomped,
 * urchins cannot; pits, vent chimneys, rock stairs and coral-brick rows shape the way. The renderer
 * (reef-rush-scene.ts) reads this state each frame; tests drive it directly.
 *
 * World units: one unit is a metre (a block is 1x1). The play field is FIELD_W wide and FIELD_H
 * tall (16:9) on every screen, so no one sees further ahead. x runs left to right in world space
 * (the camera's centre is `camX`), y runs up from the reef floor at 0. The score is metres scrolled
 * plus bonuses for pearls, stomps, broken bricks and shells.
 *
 * Everything in the state is plain data (the random generator is a number), so a test can copy it
 * with structuredClone and look ahead.
 */

export const FIELD_W = 16
export const FIELD_H = 9
/** Where the runner sits, relative to the camera's centre. */
export const PLAYER_X = -4.5
/** Pushed back this far behind its place (held up by a wall), the current sweeps it away. */
export const SWEPT_BEHIND = 3
/** Below this the runner has fallen into a pit. */
export const DEATH_Y = -2.5

/** Hit box: half its width, and its height small and molted big. */
export const PLAYER_HALF_W = 0.3
export const SMALL_H = 0.9
export const BIG_H = 1.6

export const JUMP_SPEED = 12
/** Gravity while the jump is held on the way up (a higher jump)... */
export const GRAVITY_HELD = 24
/** ...and otherwise. */
export const GRAVITY = 46
export const MAX_FALL = 16
/** A press this soon before landing still jumps on landing. */
export const JUMP_BUFFER = 0.12
/** A jump this soon after running off an edge still counts. */
export const COYOTE = 0.08
/** Coming down this little short of a ledge still makes it. */
const STEP_UP = 0.24
/** Bounce off a stomped snail; higher with the jump held. */
export const STOMP_SPEED = 9
export const STOMP_SPEED_HELD = 12.5
/** A steam vent's puff throws whoever stands on it up this fast. */
export const STEAM_SPEED = 15
export const STEAM_PERIOD = 2.6
export const STEAM_ON = 0.9
/** After shedding the big shell, hits pass through for this long. */
export const HURT_GRACE = 1.6

export const SPEED_START = 5.5
/** Units a second gained each second. */
export const SPEED_ACCEL = 0.04
export const SPEED_MAX = 9
/** How fast the runner makes up ground after a wall held it back. */
const CATCH_UP = 2
const CATCH_UP_MAX = 3

/** Points for each bonus. */
export const POINTS = { pearl: 3, stomp: 10, brick: 1, shell: 20 } as const

export type SolidKind = 'ground' | 'rock' | 'brick' | 'geode' | 'vent'

export interface Solid {
  id: number
  kind: SolidKind
  /** Left edge and bottom, width and height. */
  x: number
  y: number
  w: number
  h: number
  /** A geode's prize: pearls, or a fresh shell that molts the runner bigger. */
  holds?: 'pearl' | 'shell'
  /** A geode that has given up its prize. */
  spent?: boolean
  /** A brick a big runner broke. */
  broken?: boolean
  /** Seconds left of the bump a block gives when hit from below (for the renderer). */
  bump: number
  /** A vent that puffs steam now and then: when in its cycle. */
  steam?: number
  variant: number
}

export type ThingKind = 'snail' | 'urchin' | 'pearl' | 'shell'

export interface Thing {
  id: number
  kind: ThingKind
  /** Middle, bottom, width and height. */
  x: number
  y: number
  w: number
  h: number
  vx: number
  vy: number
  /** Snails and shells move once they come into view. */
  active: boolean
  grounded: boolean
  /** A stomped snail, squashed flat: seconds since. */
  squashed?: number
  /** Collected or gone. */
  gone?: boolean
  /** Seconds since it started moving. */
  age: number
  variant: number
}

export type Phase = 'ready' | 'playing' | 'dead'
export type DeathCause = 'pit' | 'hit' | 'swept'

export interface ReefState {
  phase: Phase
  /** Seconds since the run started (the first jump). */
  time: number
  speed: number
  /** The camera's centre; it scrolls at `speed`. Metres scrolled. */
  camX: number
  /** The runner: middle of its feet, upward speed. */
  x: number
  y: number
  vy: number
  grounded: boolean
  /** Seconds since it last stood on something (for the coyote jump). */
  airborne: number
  big: boolean
  /** Molted while under a block: it grows once there is room. */
  growPending: boolean
  /** Seconds of grace left after a hit. */
  grace: number
  bonus: number
  score: number
  pearls: number
  stomps: number
  solids: Solid[]
  things: Thing[]
  /** Where the next stretch of reef is built. */
  genX: number
  /** The kind of the last stretch built. */
  lastChunk: ChunkKind | null
  /** Distance after which a bricks stretch holds a fresh shell. */
  shellAt: number
  /** The next stretch must be flat (a shell is coming down onto it). */
  flatNext: boolean
  nextId: number
  /** Seconds since a jump was pressed that has not been used yet (Infinity for none). */
  buffered: number
  /** How it ended. */
  cause: DeathCause | null
  /** The generator's state. */
  rng: number
}

export interface ReefInput {
  /** A jump press since the last step. */
  jump: boolean
  /** Jump still held (a higher jump, a higher stomp bounce). */
  jumpHeld: boolean
}

export interface StepEvents {
  jumped: boolean
  landed: boolean
  /** Hit a block from below. */
  bonked: boolean
  /** A big runner broke a brick. */
  broke: boolean
  /** A geode gave up a fresh shell. */
  shellOut: boolean
  /** Pearls collected this step (from the water or out of a geode). */
  pearls: number
  stomped: boolean
  /** Molted bigger. */
  grew: boolean
  /** Shed the big shell on a hit. */
  shrank: boolean
  /** Thrown up by a steam vent. */
  launched: boolean
  /** Every 100 metres. */
  milestone: boolean
  died: boolean
}

/* ── Random numbers, kept in the state ───────────────────── */

export function nextRandom(state: { rng: number }): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0
  let t = state.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/* ── Building the reef ───────────────────────────────────── */

export type ChunkKind = 'start' | 'flat' | 'bricks' | 'pit' | 'vents' | 'stairs' | 'snails' | 'urchins' | 'bridge'

/** Size of each thing's hit box. */
export const THING_SIZE: Record<ThingKind, { w: number; h: number }> = {
  snail: { w: 0.8, h: 0.65 },
  urchin: { w: 0.8, h: 0.62 },
  pearl: { w: 0.5, h: 0.5 },
  shell: { w: 0.75, h: 0.7 },
}
const SNAIL_SPEED = 0.9
/** Bricks hang with their bottom this high: a small runner runs under, a big one too. */
export const BRICK_Y = 2.6

/** Which stretches can turn up this far into a run, with their weights. */
export function chunkMix(d: number): [ChunkKind, number][] {
  const mix: [ChunkKind, number][] = [
    ['flat', d < 400 ? 2 : 1],
    ['bricks', 3],
    ['pit', d < 30 ? 0 : 2.5],
    ['urchins', d < 40 ? 0 : 1.5],
    ['vents', d < 50 ? 0 : 2.5],
    ['snails', d < 60 ? 0 : 2],
    ['stairs', d < 90 ? 0 : 1.5],
    ['bridge', d < 300 ? 0 : 1.2],
  ]
  return mix.filter(([, w]) => w > 0)
}

function addSolid(state: ReefState, kind: SolidKind, x: number, y: number, w: number, h: number, extra: Partial<Solid> = {}): Solid {
  const solid: Solid = { id: state.nextId++, kind, x, y, w, h, bump: 0, variant: nextRandom(state), ...extra }
  state.solids.push(solid)
  return solid
}

function ground(state: ReefState, x: number, w: number) {
  addSolid(state, 'ground', x, -4, w, 4)
}

function addThing(state: ReefState, kind: ThingKind, x: number, y: number): Thing {
  const size = THING_SIZE[kind]
  const thing: Thing = { id: state.nextId++, kind, x, y, w: size.w, h: size.h, vx: 0, vy: 0, active: kind !== 'snail' && kind !== 'shell', grounded: false, age: 0, variant: nextRandom(state) }
  state.things.push(thing)
  return thing
}

function pearlLine(state: ReefState, x: number, y: number, count: number, gap = 1) {
  for (let i = 0; i < count; i++) addThing(state, 'pearl', x + i * gap, y)
}

function pickChunk(state: ReefState): ChunkKind {
  const d = state.genX
  if (state.flatNext) return 'flat'
  if (d >= state.shellAt) return 'bricks'
  // Never the same kind twice running, except plain flats.
  const mix = chunkMix(d).filter(([kind]) => kind !== state.lastChunk || kind === 'flat')
  const total = mix.reduce((sum, [, w]) => sum + w, 0)
  let roll = nextRandom(state) * total
  for (const [kind, w] of mix) {
    roll -= w
    if (roll < 0) return kind
  }
  return mix[0][0]
}

/** Build one stretch of reef at `genX` and move `genX` past it. */
function buildChunk(state: ReefState, kind: ChunkKind) {
  const x0 = state.genX
  const d = x0
  const r = () => nextRandom(state)
  let w = 8
  state.flatNext = false
  switch (kind) {
    case 'start': {
      // A clear run-up from behind the screen to a little way ahead.
      w = 14
      ground(state, x0 - 14, w + 14)
      break
    }
    case 'flat': {
      w = 6 + Math.floor(r() * 5)
      ground(state, x0, w)
      if (r() < 0.5) pearlLine(state, x0 + 1.5, 0.45, 3 + Math.floor(r() * 3))
      if (d > 20 && r() < 0.35) addThing(state, 'snail', x0 + w - 1, 0)
      break
    }
    case 'bricks': {
      const holdsShell = d >= state.shellAt
      const n = 4 + Math.floor(r() * 3)
      const start = x0 + 3
      // Room after the row for a fresh shell to settle where the runner will meet it.
      w = 3 + n + 5
      ground(state, x0, w)
      const geode = 1 + Math.floor(r() * (n - 2))
      const second = n >= 6 && r() < 0.5 ? n - 1 : -1
      for (let i = 0; i < n; i++) {
        if (i === geode) addSolid(state, 'geode', start + i, BRICK_Y, 1, 1, { holds: holdsShell ? 'shell' : 'pearl' })
        else if (i === second) addSolid(state, 'geode', start + i, BRICK_Y, 1, 1, { holds: 'pearl' })
        else addSolid(state, 'brick', start + i, BRICK_Y, 1, 1)
      }
      if (r() < 0.6) pearlLine(state, start + 1, BRICK_Y + 1.3, n - 1)
      if (holdsShell) {
        state.shellAt = d + 160 + r() * 90
        state.flatNext = true
      } else if (d > 60 && r() < 0.3) addThing(state, 'snail', x0 + w - 1, 0)
      break
    }
    case 'pit': {
      const lip = 1.5
      const gap = 2 + r() * Math.min(2, d / 220)
      ground(state, x0, lip)
      ground(state, x0 + lip + gap, 2.5)
      if (r() < 0.6) {
        const mid = x0 + lip + gap / 2
        addThing(state, 'pearl', mid - 1, 2)
        addThing(state, 'pearl', mid, 2.6)
        addThing(state, 'pearl', mid + 1, 2)
      }
      w = lip + gap + 2.5
      break
    }
    case 'vents': {
      const count = 2 + (r() < 0.5 ? 1 : 0)
      const heights = d < 150 ? [1.5, 2] : [1.5, 2, 2.5]
      let x = x0 + 2.5
      for (let i = 0; i < count; i++) {
        const h = heights[Math.floor(r() * heights.length)]
        const steam = d > 150 && r() < 0.4 ? r() * STEAM_PERIOD : undefined
        addSolid(state, 'vent', x, 0, 1.6, h, steam === undefined ? {} : { steam })
        // Pearls high above a steam vent, for whoever rides the puff.
        if (steam !== undefined) {
          addThing(state, 'pearl', x + 0.8, h + 3.2)
          addThing(state, 'pearl', x + 0.8, h + 4.2)
        }
        const space = 3.5 + r() * 2
        if (i < count - 1 && d > 80 && r() < 0.35) addThing(state, 'snail', x + 1.6 + space / 2, 0)
        x += 1.6 + space
      }
      w = x - x0
      ground(state, x0, w)
      break
    }
    case 'stairs': {
      const n = d < 250 ? 3 : 4
      ground(state, x0, 1 + n)
      for (let i = 1; i <= n; i++) addSolid(state, 'rock', x0 + i, 0, 1, i)
      if (d > 200 && r() < 0.5) {
        // Off the top over a pit.
        ground(state, x0 + 1 + n + 2, 3)
        w = 1 + n + 2 + 3
      } else {
        for (let i = n; i >= 1; i--) addSolid(state, 'rock', x0 + 1 + n + (n - i), 0, 1, i)
        ground(state, x0 + 1 + n, n + 2)
        w = 1 + 2 * n + 2
      }
      if (r() < 0.6) for (let i = 1; i <= n; i++) addThing(state, 'pearl', x0 + i + 0.5, i + 1)
      break
    }
    case 'snails': {
      w = 12
      ground(state, x0, w)
      const count = d < 200 ? 2 : 2 + (r() < 0.5 ? 1 : 0)
      for (let i = 0; i < count; i++) addThing(state, 'snail', x0 + 4 + i * 2.6, 0)
      break
    }
    case 'urchins': {
      w = 10
      ground(state, x0, w)
      addThing(state, 'urchin', x0 + 3, 0)
      addThing(state, 'pearl', x0 + 3, 2.3)
      if (d > 150 && r() < 0.5) {
        addThing(state, 'urchin', x0 + 7.5, 0)
        addThing(state, 'pearl', x0 + 7.5, 2.3)
      }
      break
    }
    case 'bridge': {
      // A rock slab out over a wide pit.
      const lip = 1.5
      const gap = 2 + r() * 0.4
      ground(state, x0, lip)
      addSolid(state, 'rock', x0 + lip + gap, 0.4, 3, 0.6)
      pearlLine(state, x0 + lip + gap + 0.5, 1.6, 3)
      ground(state, x0 + lip + gap + 3 + gap, 2.5)
      w = lip + gap + 3 + gap + 2.5
      break
    }
  }
  state.genX = x0 + w
  state.lastChunk = kind
}

export function createReefRush(seed: number): ReefState {
  const state: ReefState = {
    phase: 'ready',
    time: 0,
    speed: SPEED_START,
    camX: 0,
    x: PLAYER_X,
    y: 0,
    vy: 0,
    grounded: true,
    airborne: 0,
    big: false,
    growPending: false,
    grace: 0,
    bonus: 0,
    score: 0,
    pearls: 0,
    stomps: 0,
    solids: [],
    things: [],
    genX: PLAYER_X - 3,
    lastChunk: null,
    shellAt: 0,
    flatNext: false,
    nextId: 1,
    buffered: Infinity,
    cause: null,
    rng: seed >>> 0,
  }
  buildChunk(state, 'start')
  // The first bricks hold a shell, so a new run soon molts bigger.
  buildReef(state)
  return state
}

/** Build the reef out to just past the right edge of the view. */
export function buildReef(state: ReefState) {
  while (state.genX < state.camX + FIELD_W / 2 + 10) buildChunk(state, pickChunk(state))
}

export function speedAt(time: number): number {
  return Math.min(SPEED_MAX, SPEED_START + time * SPEED_ACCEL)
}

/* ── Collisions ──────────────────────────────────────────── */

export function playerHeight(state: ReefState): number {
  return state.big ? BIG_H : SMALL_H
}

export function playerBox(state: ReefState) {
  return { left: state.x - PLAYER_HALF_W, right: state.x + PLAYER_HALF_W, bottom: state.y, top: state.y + playerHeight(state) }
}

function solidAt(s: Solid, left: number, right: number, bottom: number, top: number): boolean {
  return !s.broken && right > s.x && left < s.x + s.w && top > s.y && bottom < s.y + s.h
}

/** Whether a steam vent is puffing now. */
export function steamOn(s: Solid, time: number): boolean {
  if (s.steam === undefined) return false
  return (time + s.steam) % STEAM_PERIOD < STEAM_ON
}

/** Things touch the runner with their boxes trimmed a little, so grazes feel fair. */
function touches(state: ReefState, t: Thing, trim: number): boolean {
  const p = playerBox(state)
  return p.right > t.x - t.w / 2 + trim && p.left < t.x + t.w / 2 - trim && p.top > t.y + trim && p.bottom < t.y + t.h - trim
}

/** Move a snail or a fresh shell: it walks, falls, lands and turns at walls. */
function moveWalker(state: ReefState, t: Thing, dt: number, gravity: number, blocks = true) {
  t.vy = Math.max(t.vy - gravity * dt, -MAX_FALL)
  t.x += t.vx * dt
  for (const s of state.solids) {
    if (!blocks && (s.kind === 'brick' || s.kind === 'geode')) continue
    if (!solidAt(s, t.x - t.w / 2, t.x + t.w / 2, t.y, t.y + t.h)) continue
    if (t.y >= s.y + s.h - 0.12) continue
    // Into a wall: back out and turn around.
    t.x = t.vx > 0 ? s.x - t.w / 2 : s.x + s.w + t.w / 2
    t.vx = t.kind === 'shell' ? 0 : -t.vx
  }
  t.y += t.vy * dt
  t.grounded = false
  for (const s of state.solids) {
    if (!blocks && (s.kind === 'brick' || s.kind === 'geode')) continue
    if (!solidAt(s, t.x - t.w / 2, t.x + t.w / 2, t.y, t.y + t.h)) continue
    if (t.vy <= 0) {
      t.y = s.y + s.h
      t.vy = 0
      t.grounded = true
    } else {
      t.y = s.y - t.h
      t.vy = 0
    }
  }
}

function hurt(state: ReefState, events: StepEvents) {
  if (state.grace > 0) return
  if (state.big) {
    state.big = false
    state.growPending = false
    state.grace = HURT_GRACE
    events.shrank = true
    return
  }
  die(state, events, 'hit')
}

function die(state: ReefState, events: StepEvents, cause: DeathCause) {
  state.phase = 'dead'
  state.cause = cause
  events.died = true
  state.grounded = false
  // Knocked up and back on a hit; a fall keeps falling.
  if (cause !== 'pit') state.vy = Math.max(state.vy, 7)
}

function bonk(state: ReefState, s: Solid, events: StepEvents) {
  events.bonked = true
  s.bump = 0.2
  if (s.kind === 'geode' && !s.spent) {
    s.spent = true
    if (s.holds === 'shell') {
      // The fresh shell pops out, sails forward ahead of the runner and settles on the floor.
      const shell = addThing(state, 'shell', s.x + s.w / 2, s.y + s.h)
      shell.active = true
      shell.vy = 3
      events.shellOut = true
    } else {
      state.pearls++
      state.bonus += POINTS.pearl
      events.pearls++
    }
  } else if (s.kind === 'brick' && state.big) {
    s.broken = true
    state.bonus += POINTS.brick
    events.broke = true
  }
}

/* ── The step ────────────────────────────────────────────── */

/**
 * Move the game on by `dt` seconds. Steps should be small (the game runs fixed 1/120 s steps).
 */
export function stepReefRush(state: ReefState, dt: number, input: ReefInput): StepEvents {
  const events: StepEvents = {
    jumped: false,
    landed: false,
    bonked: false,
    broke: false,
    shellOut: false,
    pearls: 0,
    stomped: false,
    grew: false,
    shrank: false,
    launched: false,
    milestone: false,
    died: false,
  }
  for (const s of state.solids) if (s.bump > 0) s.bump = Math.max(0, s.bump - dt)
  if (state.phase === 'ready') {
    if (!input.jump) return events
    state.phase = 'playing'
  }

  if (state.phase === 'dead') {
    // Falls away through everything and off the bottom.
    if (state.y > -8) {
      state.vy = Math.max(state.vy - GRAVITY * 0.6 * dt, -MAX_FALL)
      state.y += state.vy * dt
    }
    return events
  }

  state.time += dt
  state.speed = speedAt(state.time)
  const before = Math.floor(state.camX / 100)
  state.camX += state.speed * dt
  if (Math.floor(state.camX / 100) > before) events.milestone = true
  buildReef(state)

  // Leave behind what has scrolled off the left edge.
  const behind = state.camX - FIELD_W / 2 - 3
  state.solids = state.solids.filter((s) => s.x + s.w > behind && !s.broken)
  state.things = state.things.filter((t) => !t.gone && t.x + t.w > behind && t.y > DEATH_Y - 2 && (t.squashed === undefined || t.squashed < 0.5))
  for (const t of state.things) {
    if (!t.active && t.x < state.camX + FIELD_W / 2 + 1) {
      t.active = true
      if (t.kind === 'snail') t.vx = -SNAIL_SPEED
    }
  }

  // Jump.
  state.buffered = input.jump ? 0 : state.buffered + dt
  if ((state.grounded || state.airborne <= COYOTE) && state.vy <= 0 && state.buffered <= JUMP_BUFFER) {
    state.vy = JUMP_SPEED
    state.grounded = false
    state.airborne = COYOTE + 1
    state.buffered = Infinity
    events.jumped = true
  }

  const h = playerHeight(state)
  const prevBottom = state.y

  // Across: runs at the current's speed, a little faster while catching up after a wall.
  const home = state.camX + PLAYER_X
  const vx = state.speed + Math.min(CATCH_UP_MAX, Math.max(0, (home - state.x) * CATCH_UP))
  state.x = Math.min(state.x + vx * dt, Math.max(state.x, home))
  for (const s of state.solids) {
    if (!solidAt(s, state.x - PLAYER_HALF_W, state.x + PLAYER_HALF_W, state.y, state.y + h)) continue
    // Just clipping the top corner of a step: up onto it, if there is room for its head there (or a
    // block above would shove it back).
    const top = s.y + s.h
    if (state.vy <= 0 && top - state.y < STEP_UP && !state.solids.some((o) => solidAt(o, state.x - PLAYER_HALF_W, state.x + PLAYER_HALF_W, top, top + h))) {
      state.y = top
      continue
    }
    state.x = Math.min(state.x, s.x - PLAYER_HALF_W)
  }

  // Up and down.
  // Moving by the average of the old and new speed keeps a jump the same height at any frame rate.
  const vy = state.vy
  if (!state.grounded) {
    const g = input.jumpHeld && state.vy > 0 ? GRAVITY_HELD : GRAVITY
    state.vy = Math.max(state.vy - g * dt, -MAX_FALL)
  }
  state.y += ((vy + state.vy) / 2) * dt
  const wasGrounded = state.grounded
  state.grounded = false
  let ceiling: Solid | null = null
  let ceilingOverlap = 0
  for (const s of state.solids) {
    const left = state.x - PLAYER_HALF_W
    const right = state.x + PLAYER_HALF_W
    if (!solidAt(s, left, right, state.y, state.y + h)) continue
    if (state.vy <= 0) {
      state.y = s.y + s.h
      state.vy = 0
      state.grounded = true
    } else {
      state.y = s.y - h
      state.vy = 0
      // The block most over the runner's middle takes the hit.
      const overlap = Math.min(right, s.x + s.w) - Math.max(left, s.x)
      if (overlap > ceilingOverlap) {
        ceiling = s
        ceilingOverlap = overlap
      }
    }
  }
  if (ceiling) bonk(state, ceiling, events)
  // Standing still on something counts as grounded too.
  if (!state.grounded && state.vy === 0 && !ceiling) {
    for (const s of state.solids) {
      if (!s.broken && Math.abs(s.y + s.h - state.y) < 1e-6 && state.x + PLAYER_HALF_W > s.x && state.x - PLAYER_HALF_W < s.x + s.w) state.grounded = true
    }
  }
  if (state.grounded) {
    if (!wasGrounded) events.landed = true
    state.airborne = 0
  } else state.airborne += dt

  // A steam vent's puff throws it high.
  if (state.grounded) {
    for (const s of state.solids) {
      if (s.kind !== 'vent' || !steamOn(s, state.time)) continue
      if (Math.abs(s.y + s.h - state.y) < 1e-6 && state.x + PLAYER_HALF_W > s.x && state.x - PLAYER_HALF_W < s.x + s.w) {
        state.vy = STEAM_SPEED
        state.grounded = false
        state.airborne = COYOTE + 1
        events.launched = true
        break
      }
    }
  }

  // A molt waiting for headroom.
  if (state.growPending) {
    const clear = !state.solids.some((s) => solidAt(s, state.x - PLAYER_HALF_W, state.x + PLAYER_HALF_W, state.y, state.y + BIG_H))
    if (clear) {
      state.big = true
      state.growPending = false
      events.grew = true
    }
  }

  // Snails and shells.
  for (const t of state.things) {
    if (!t.active || t.gone) continue
    if (t.squashed !== undefined) {
      t.squashed += dt
      continue
    }
    t.age += dt
    if (t.kind === 'snail') moveWalker(state, t, dt, GRAVITY)
    else if (t.kind === 'shell') {
      // Keeps a little ahead of the runner as it sinks through the bricks, then sits on the floor.
      t.vx = t.grounded ? 0 : state.speed + 3 * Math.exp(-t.age)
      moveWalker(state, t, dt, 9, false)
    }
    if (t.y < DEATH_Y - 1) t.gone = true
  }

  // What the runner touches.
  for (const t of state.things) {
    if (t.gone || t.squashed !== undefined || state.phase !== 'playing') continue
    if (t.kind === 'pearl' || t.kind === 'shell') {
      if (!touches(state, t, 0)) continue
      t.gone = true
      if (t.kind === 'pearl') {
        state.pearls++
        state.bonus += POINTS.pearl
        events.pearls++
      } else if (state.big || state.growPending) state.bonus += POINTS.shell
      else {
        state.bonus += POINTS.shell
        state.growPending = true
        const clear = !state.solids.some((s) => solidAt(s, state.x - PLAYER_HALF_W, state.x + PLAYER_HALF_W, state.y, state.y + BIG_H))
        if (clear) {
          state.big = true
          state.growPending = false
          events.grew = true
        }
      }
      continue
    }
    if (!touches(state, t, 0.1)) continue
    if (t.kind === 'snail' && state.vy < 0 && prevBottom >= t.y + t.h * 0.45) {
      // Stomped from above: squashed flat, and a bounce off it.
      t.squashed = 0
      state.vy = input.jumpHeld ? STOMP_SPEED_HELD : STOMP_SPEED
      state.stomps++
      state.bonus += POINTS.stomp
      events.stomped = true
      continue
    }
    if (state.grace > 0) continue
    hurt(state, events)
    if (state.phase !== 'playing') break
  }
  if (state.grace > 0) state.grace = Math.max(0, state.grace - dt)

  if (state.phase === 'playing') {
    if (state.y < DEATH_Y) die(state, events, 'pit')
    else if (state.x < state.camX + PLAYER_X - SWEPT_BEHIND) die(state, events, 'swept')
  }
  state.score = Math.floor(state.camX) + state.bonus
  return events
}
