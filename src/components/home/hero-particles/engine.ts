import { BADGE_KINDS, BADGE_SIZE, badgeFrame, drawBadgeSprite, introBadges, makeBadge, type Badge } from './badges'
import { attributeArray, compilePrograms, floatBuffer, Target, vertexArray } from './gl'
import { buildCrabMesh, buildLobsterMesh, mulberry32, POINT_FLOATS, samplePoints, smooth } from './model'
import {
  ATTRIBUTES,
  DUST_FRAGMENT,
  DUST_VERTEX,
  MOTE_FRAGMENT,
  MOTE_VERTEX,
  QUAD_FRAGMENT,
  QUAD_VERTEX,
  RIPPLES,
  SEA_ROWS,
  SHELL_FRAGMENT,
  SHELL_VERTEX,
  WATER_FRAGMENT,
  WATER_REACH,
  WATER_SPREAD,
  WATER_VERTEX,
} from './shaders'
import { createShellPass, MODE, rotation, type ShellLook } from './shell-pass'
import { drawStillShell } from './still'

/**
 * The homepage hero scene. It opens on a cloud of flickering static with a few alert badges
 * caught in it. The static curls in, head first, and calcifies into a crab hanging over a night
 * sea that reflects it. After a while the crab dissolves, its dust swarms, and it sets again as a
 * lobster. From then on the shell takes turns: it molts, when a dry husk lifts off and crumbles
 * over a new shell that starts out soft and bright, and it changes shape again.
 *
 * One WebGL 2 context, no library and no media. Motion lives in the shaders (see shaders.ts), so
 * a frame costs the page's main thread a few uniform updates. Each frame:
 *   1. shell, husk and static into their own multisampled layer, sized to the shell
 *   2. the water, a sheet moved by the swell, reflecting a small copy of that layer
 *   3. water, shell layer, motes and badges onto the canvas
 *
 * The loop stops while the hero is off screen or the tab is hidden, and draws at most about 60
 * times a second. A device that can't keep up gets fewer pixels, step by step, and finally a
 * still. Reduced motion gets one still frame of the finished shell.
 */

export interface HeroSceneOptions {
  canvas: HTMLCanvasElement
  /** The hero section: what the canvas is measured against, and where the pointer is read. */
  host: HTMLElement
  /** The box the shell is drawn into. */
  anchor: HTMLElement
  /** The element whose top edge is the horizon. */
  sea: HTMLElement
  /** The words, which the motes stay quiet behind. */
  copy?: HTMLElement | null
  moon?: HTMLElement | null
  reducedMotion?: boolean
  /** Starts with fewer pixels and points. */
  lowEnd?: boolean
  /** The first frame is on the canvas. `water` is false when only the still shell was drawn. */
  onReady?: (water: boolean) => void
  /** The GPU dropped the scene; the canvas is blank until `onRestored`. */
  onLost?: () => void
  onRestored?: () => void
}

export interface HeroSceneHandle {
  destroy: () => void
}

/** Seconds the static holds before the shell starts to form, and how long forming takes. */
export const INTRO_HOLD = 1
export const GROW_SPAN = 2.4
/** The hard shell follows the static in by this much. */
const SETTLE = 0.62
/** Seconds between a molt and the next change of shape. */
const CHANGE_PERIOD = 14
/** Seconds the old shape takes to dissolve before the new one starts to set. */
const DISSOLVE = 1.5
const FORMED = INTRO_HOLD + GROW_SPAN + 2
/** Tallest strip of water drawn, in CSS pixels; below it the CSS sea fades to the page colour. */
const WATER_HEIGHT = 440
/** Half size of the shell layer, in shell radii. */
const EXTENT = [1.42, 1.22] as const
/** Quality steps: share of full resolution. */
export const QUALITY = [1, 0.75, 0.55] as const
const MAX_PIXELS = 5_000_000

/** The two shapes, and how each is turned to show itself best. */
const CRAB = 0
const LOBSTER = 1
const POSE = [
  { yaw: 1.02, pitch: 0.5 },
  { yaw: 0.44, pitch: 0.36 },
] as const

/** Growth front for a shell that began to form at `start` on the growth clock. */
export function growthFront(clock: number, start = INTRO_HOLD): number {
  return Math.max(0, (clock - start - SETTLE) / GROW_SPAN)
}

/** Watches frame times and says when to step the quality down. */
export function createPacer(onSlow: () => void) {
  let slow = 0
  let seen = 0
  return (seconds: number) => {
    // The first frames compete with the rest of the page starting up.
    if (++seen < 40) return
    slow = seconds > 0.0245 ? slow + 1 : Math.max(0, slow - 1)
    if (slow < 24) return
    slow = 0
    seen = 0
    onSlow()
  }
}

/** Lets the page handle input and paint before the next step of the setup. */
const breath = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export async function startHeroScene(opts: HeroSceneOptions): Promise<HeroSceneHandle | null> {
  const { canvas, host, anchor, sea } = opts

  let width = 1
  let height = 1
  let horizon = 1
  let cx = 0
  let cy = 0
  let scale = 1
  let hostTop = 0
  let hostLeft = 0
  let moonX = 0
  let moonOn = 0
  let copyAbove = false
  const copyBox = [0, 0, 0, 0]

  /** Everything read from the layout. Only runs when something changes size, never while scrolling. */
  function measure() {
    const h = host.getBoundingClientRect()
    const a = anchor.getBoundingClientRect()
    hostTop = h.top + window.scrollY
    hostLeft = h.left + window.scrollX
    horizon = sea.getBoundingClientRect().top - h.top
    width = Math.max(1, h.width)
    height = Math.max(1, Math.min(h.height, horizon + WATER_HEIGHT))
    cx = a.left - h.left + a.width / 2
    // On phones the shell sits centred below the copy; on wide layouts to the right of it.
    copyAbove = cx > width * 0.35 && cx < width * 0.65
    scale = Math.min(a.width * 0.54, a.height * (copyAbove ? 0.56 : 0.64))
    cy = a.top - h.top + a.height * (copyAbove ? 0.53 : 0.5)
    const c = opts.copy?.getBoundingClientRect()
    if (c) copyBox.splice(0, 4, c.left - h.left, c.top - h.top, c.right - h.left, c.bottom - h.top)
    const m = opts.moon?.getBoundingClientRect()
    moonOn = m && m.width > 0 ? 1 : 0
    moonX = m ? m.left + m.width / 2 - h.left : 0
    canvas.style.height = `${height}px`
  }

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
  })
  if (!gl) {
    measure()
    if (!drawStillShell(canvas, { cx, cy, scale, width, height })) return null
    opts.onReady?.(false)
    return { destroy() {} }
  }

  let destroyed = false
  const onLost = (event: Event) => {
    event.preventDefault()
    pause()
    opts.onLost?.()
  }
  const onRestored = () => opts.onRestored?.()
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  let raf = 0
  function pause() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  const compiling = compilePrograms(
    gl,
    {
      shell: [SHELL_VERTEX, SHELL_FRAGMENT],
      dust: [DUST_VERTEX, DUST_FRAGMENT],
      mote: [MOTE_VERTEX, MOTE_FRAGMENT],
      quad: [QUAD_VERTEX, QUAD_FRAGMENT],
      water: [WATER_VERTEX, WATER_FRAGMENT],
    },
    ATTRIBUTES,
  )
  // While the driver compiles, build the model in short steps, so no single task holds up a tap.
  await breath()
  const dustCount = opts.lowEnd || window.innerWidth < 640 ? 5200 : 9000
  const shapes = []
  for (const build of [buildCrabMesh, buildLobsterMesh]) {
    const mesh = build()
    await breath()
    shapes.push({ mesh, points: samplePoints(mesh, dustCount) })
    await breath()
  }
  const programs = await compiling
  if (!programs || gl.isContextLost()) {
    canvas.removeEventListener('webglcontextlost', onLost)
    canvas.removeEventListener('webglcontextrestored', onRestored)
    return null
  }

  measure()
  const rand = mulberry32(20261008)
  const shells = shapes.map(({ mesh }) => createShellPass(gl, programs.shell, mesh))
  const pointBuffers = shapes.map(({ points }) => floatBuffer(gl, points))
  // One vertex array per shape: where each point settles, and where on the other shape it left.
  const dusts = pointBuffers.map((own, i) =>
    attributeArray(gl, own, POINT_FLOATS, [
      { size: 3, offset: 0 },
      { size: 3, offset: 3 },
      { size: 3, offset: 6 },
      { size: 3, offset: 9 },
      { size: 3, offset: 0, buffer: pointBuffers[1 - i] },
      { size: 4, offset: 6, buffer: pointBuffers[1 - i] },
    ]),
  )
  const moteCount = Math.round(Math.min(420, Math.max(130, (width * height) / 2900)))
  const motes = vertexArray(
    gl,
    Float32Array.from({ length: moteCount * 5 }, (_, i) => (i % 5 < 4 ? rand() : rand() > 0.075 ? 0 : rand() < 0.7 ? 1 : 2)),
    [4, 1],
  )
  const quad = vertexArray(gl, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), [2])
  const layer = new Target(gl, true)
  const mirror = new Target(gl)
  // Smooth crests against the water behind them; rows drawn in order need no depth.
  const water = new Target(gl, true, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  let quality = opts.lowEnd ? 1 : 0
  let ratio = 1
  let layerRatio = 1

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const q = QUALITY[quality]
    ratio = Math.min(dpr, Math.sqrt(MAX_PIXELS / (width * height))) * Math.max(q, 1 / dpr)
    layerRatio = Math.min(dpr, 1.9) * q
    const w = Math.round(width * ratio)
    const h = Math.round(height * ratio)
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const [lw, lh] = [EXTENT[0] * 2 * scale, EXTENT[1] * 2 * scale]
    layer.resize(lw * layerRatio, lh * layerRatio)
    mirror.resize(Math.min(420, lw * 0.6), Math.min(360, lh * 0.6))
    const waterRatio = Math.max(0.5, Math.max(1, 0.7 * dpr) * q)
    water.resize(width * waterRatio, (height - horizon) * waterRatio)
  }

  const still = opts.reducedMotion === true
  let time = still ? 30 : 0
  // The shell only grows once its box is on screen, so on phones (where it sits below the copy)
  // it forms when it is scrolled to instead of out of sight.
  let growClock = time
  let anchorSeen = false
  let visible = true
  let settled = false
  let lastFrame = 0
  let frame = 0
  let ready = false
  let pointerX = 0
  let pointerY = 0
  let pointerOn = 0
  let easedX = 0
  let easedY = 0
  let easedOn = 0
  let scrollEased = 0
  let flash = 0
  const motePulse = { x: 0, y: 0, age: 99 }
  const dustPulse = { x: 0, y: 0, age: 99 }
  let nextChange = FORMED + 3.6
  let moltAge = 99
  let morphAge = 99
  let shape = still ? LOBSTER : CRAB
  let growStart = INTRO_HOLD
  /** Alternates: change shape, molt, change shape, ... */
  let moltNext = false
  const ripples = Array.from({ length: RIPPLES }, () => ({ x: 0, away: 0, age: 99, strength: 0 }))
  const rippleData = new Float32Array(RIPPLES * 4)
  let nextRipple = 0
  let nextDrop = 0
  let wakeX = 0
  let wakeY = 0
  let badges: Badge[] = still ? [] : introBadges(opts.lowEnd ? 3 : copyAbove ? 4 : 5, rand, copyAbove, INTRO_HOLD)
  let nextStray = FORMED + 5
  const sprites = new Map<string, WebGLTexture | null>()
  const turn = new Float32Array(9)

  /** Sends a ring out over the water from a point in CSS pixels, below the horizon. */
  function ripple(x: number, y: number, strength: number) {
    const depth = y - horizon + 2
    if (depth < 8 || y > height) return
    Object.assign(ripples[nextRipple], { x: ((x - width / 2) * WATER_SPREAD) / depth, away: WATER_REACH / depth, age: 0, strength })
    nextRipple = (nextRipple + 1) % RIPPLES
  }

  function step(dt: number) {
    time += dt
    if (anchorSeen) growClock += dt
    frame++
    const ease = (rate: number) => Math.min(1, dt * rate)
    easedX += (pointerX - easedX) * ease(2.5)
    easedY += (pointerY - easedY) * ease(2.5)
    easedOn += (pointerOn - easedOn) * ease(5)
    const scrolled = Math.min(1, Math.max(0, (window.scrollY - hostTop) / height))
    scrollEased += (scrolled - scrollEased) * ease(6)
    flash *= Math.exp(-dt * 2.6)
    motePulse.age += dt
    dustPulse.age += dt
    moltAge += dt
    morphAge += dt
    for (const ring of ripples) ring.age += dt
    if (growClock > nextChange) {
      nextChange = growClock + CHANGE_PERIOD
      flash = Math.max(flash, 0.55)
      if (moltNext) moltAge = 0
      else {
        shape = 1 - shape
        morphAge = 0
        growStart = growClock + DISSOLVE
      }
      moltNext = !moltNext
    }
    // Dust falling on the sea under the shell: a shower while it molts or changes, else a stray.
    if (time > nextDrop && anchorSeen) {
      const shower = (moltAge > 1.4 && moltAge < 5) || morphAge < 3.4
      nextDrop = time + (shower ? 0.28 : 2.2) + rand() * (shower ? 0.3 : 2.5)
      ripple(cx + (rand() - 0.5) * scale * 2.1, horizon + 26 + rand() * 120, shower ? 0.7 : 0.4)
    }
    for (const b of badges) {
      if (b.landed || growClock < b.absorbAt + b.pull) continue
      b.landed = true
      // The shell takes it in: a flare, and a ring across the plates from where it landed.
      flash = Math.max(flash, 0.5)
      Object.assign(dustPulse, { x: b.tx, y: -b.ty, age: 0 })
    }
    badges = badges.filter((b) => !b.landed)
    if (growClock > nextStray && badges.length < 2) {
      const kind = BADGE_KINDS[Math.floor(rand() * BADGE_KINDS.length)]
      badges.push(makeBadge(kind, rand, copyAbove, growClock, growClock + 2.4 + rand() * 1.4))
      nextStray = growClock + 8 + rand() * 6
    }
  }

  function drawQuad(texture: WebGLTexture | null, x: number, y: number, w: number, h: number, flip: number, alpha = 1, feather = 0) {
    const { u } = programs!.quad
    gl!.bindTexture(gl!.TEXTURE_2D, texture)
    gl!.uniform4f(u.uRect, x, y, w, h)
    gl!.uniform1f(u.uFlip, flip)
    gl!.uniform1f(u.uAlpha, alpha)
    gl!.uniform1f(u.uFeather, feather)
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
  }

  function spriteFor(b: Badge): WebGLTexture | null {
    const key = `${b.kind}:${b.label}`
    const known = sprites.get(key)
    if (known !== undefined) return known
    const texture = gl!.createTexture()
    gl!.bindTexture(gl!.TEXTURE_2D, texture)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, drawBadgeSprite(b.kind, b.label, 3))
    gl!.generateMipmap(gl!.TEXTURE_2D)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR)
    for (const p of [gl!.TEXTURE_WRAP_S, gl!.TEXTURE_WRAP_T]) gl!.texParameteri(gl!.TEXTURE_2D, p, gl!.CLAMP_TO_EDGE)
    sprites.set(key, texture)
    return texture
  }

  function draw() {
    if (gl!.isContextLost()) return
    // Head toward the headline and the viewer, turning slowly back and forth. The turn from one
    // shape's pose to the other's happens while there is only dust.
    const to = POSE[shape]
    const from = POSE[1 - shape]
    const posed = smooth((morphAge - 0.7) / 1.7)
    rotation(
      from.yaw + (to.yaw - from.yaw) * posed + Math.sin(time * 0.21) * 0.22 + easedX * 0.2 - scrollEased * 0.7,
      from.pitch + (to.pitch - from.pitch) * posed + Math.sin(time * 0.17 + 1) * 0.06 + easedY * 0.12 + scrollEased * 0.3,
      Math.sin(time * 0.13) * 0.04,
      turn,
    )
    const y = cy + Math.sin(time * 0.6) * scale * 0.025 + (copyAbove ? 0 : scrollEased * height * 0.08)
    const front = growthFront(growClock, growStart)
    const molting = moltAge < 3.6
    const fresh = 1 - Math.min(smooth((moltAge - 0.8) / 7), smooth((morphAge - 3) / 5))
    const sweep = ((time * 0.13) % 1.9) - 0.3
    const look: ShellLook = { rotation: turn, extent: EXTENT, time, front, fresh, flash, sweep, detail: quality < 2 }

    // 1. The shell layer.
    layer.begin()
    if (front > 0) shells[shape].draw(look)
    if (morphAge < DISSOLVE + 0.2) shells[1 - shape].draw({ ...look, front: 9, fresh: 0, dissolved: morphAge / DISSOLVE + 0.001 })
    if (molting) shells[shape].draw({ ...look, front: 9 }, MODE.husk, smooth(moltAge / 3.4), Math.max(0, (moltAge - 1.3) / 2.1))
    const d = programs!.dust
    d.use()
    gl!.uniformMatrix3fv(d.u.uRot, false, turn)
    gl!.uniform2f(d.u.uExtent, EXTENT[0], EXTENT[1])
    gl!.uniform1f(d.u.uTime, time)
    gl!.uniform1f(d.u.uGrow, growClock - growStart)
    gl!.uniform1f(d.u.uSpan, GROW_SPAN)
    gl!.uniform1f(d.u.uMolt, moltAge)
    gl!.uniform1f(d.u.uMorph, morphAge)
    gl!.uniform1f(d.u.uFlash, flash)
    gl!.uniform1f(d.u.uSweep, sweep)
    gl!.uniform1f(d.u.uPoint, layerRatio * Math.min(1, Math.max(0.66, scale / 300)))
    gl!.uniform3f(d.u.uPulse, dustPulse.x, dustPulse.y, dustPulse.age * 1.5)
    gl!.enable(gl!.DEPTH_TEST)
    gl!.depthMask(false)
    gl!.bindVertexArray(dusts[shape])
    gl!.drawArrays(gl!.POINTS, 0, dustCount)
    gl!.depthMask(true)
    gl!.disable(gl!.DEPTH_TEST)
    layer.end()

    const [lw, lh] = [EXTENT[0] * 2 * scale, EXTENT[1] * 2 * scale]
    const [lx, ly] = [cx - lw / 2, y - lh / 2]
    gl!.bindVertexArray(quad)

    // 2. The water, which reflects it. Struggling devices redraw it every other frame.
    const waterHeight = height - horizon
    const columns = Math.round(Math.min(360, Math.max(64, width / (quality < 2 ? 5 : 9))))
    if (quality < 2 || frame % 2 === 0 || !ready) {
      layer.shrinkInto(mirror)
      water.begin()
      const w = programs!.water
      w.use()
      gl!.bindTexture(gl!.TEXTURE_2D, mirror.texture)
      gl!.uniform2f(w.u.uWater, width, waterHeight)
      gl!.uniform1f(w.u.uColumns, columns)
      gl!.uniform1f(w.u.uTime, time)
      gl!.uniform4f(w.u.uShellBox, lx, horizon - (ly + lh), lw, lh)
      gl!.uniform4f(w.u.uGlow, cx, Math.min(1, fresh * 0.25 + flash * 0.6), Math.min(1, flash), 0.45 + 0.55 * Math.min(1, front))
      gl!.uniform1f(w.u.uWaves, quality < 2 ? 12 : 7)
      ripples.forEach((ring, i) => rippleData.set([ring.x, ring.away, ring.age, ring.age < 5 ? ring.strength : 0], i * 4))
      gl!.uniform4fv(w.u['uRipples[0]'], rippleData)
      gl!.uniform2f(w.u.uMoon, moonX, moonOn)
      // Nearer rows replace the ones behind them, faded edges included.
      gl!.disable(gl!.BLEND)
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, (columns + 1) * 2, SEA_ROWS)
      gl!.enable(gl!.BLEND)
      water.end()
    }

    // 3. Everything onto the page.
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null)
    gl!.viewport(0, 0, canvas.width, canvas.height)
    gl!.clearColor(0, 0, 0, 0)
    gl!.clear(gl!.COLOR_BUFFER_BIT)
    programs!.quad.use()
    gl!.uniform2f(programs!.quad.u.uSize, width, height)
    drawQuad(water.texture, 0, horizon, width, waterHeight, 1)
    drawQuad(layer.texture, lx, ly, lw, lh, 1, 1, 1)
    for (const b of badges) {
      const f = badgeFrame(b, growClock)
      if (!f || f.alpha <= 0.01) continue
      const [bw, bh] = BADGE_SIZE[b.kind]
      const k = f.scale * Math.min(1, Math.max(0.85, scale / 300)) * 1.15
      const [sw, sh] = [(bw + 12) * k, (bh + 12) * k]
      const x = Math.min(width - sw / 2 - 6, Math.max(sw / 2 + 6, cx + f.x * scale))
      drawQuad(spriteFor(b), x - sw / 2, y + f.y * scale - sh / 2, sw, sh, 0, Math.min(1, f.alpha))
    }
    const m = programs!.mote
    m.use()
    gl!.uniform2f(m.u.uSize, width, height)
    gl!.uniform1f(m.u.uTime, time)
    gl!.uniform1f(m.u.uRatio, ratio)
    gl!.uniform3f(m.u.uShell, cx, y, scale)
    gl!.uniform3f(m.u.uPointer, (easedX + 1) * 0.5 * width, (easedY + 1) * 0.5 * height, easedOn)
    gl!.uniform3f(m.u.uPulse, motePulse.x, motePulse.y, motePulse.age * 620)
    gl!.uniform4f(m.u.uCopy, copyBox[0], copyBox[1], copyBox[2], copyBox[3])
    gl!.uniform1f(m.u.uHorizon, horizon)
    gl!.uniform1f(m.u.uScroll, scrollEased)
    gl!.bindVertexArray(motes)
    gl!.drawArrays(gl!.POINTS, 0, moteCount)
    gl!.bindVertexArray(null)

    if (!ready) {
      ready = true
      opts.onReady?.(true)
    }
  }

  const pace = createPacer(() => {
    if (quality < QUALITY.length - 1) {
      quality++
      resize()
    } else if (shape === LOBSTER && growClock > FORMED && moltAge > 7 && morphAge > 9 && !badges.length) {
      // Nothing left to trim: once the lobster has formed, keep that finished picture and stop.
      settled = true
    }
  })

  function loop(now: number) {
    raf = 0
    if (destroyed || !visible || settled) return
    raf = requestAnimationFrame(loop)
    const since = lastFrame ? (now - lastFrame) / 1000 : 1 / 60
    // Screens faster than 100 Hz draw every other refresh: the scene is slow, and batteries matter.
    if (since < 0.0098) return
    lastFrame = now
    pace(since)
    step(Math.min(0.05, since))
    draw()
  }

  function play() {
    if (still || settled || destroyed || raf || !visible || document.hidden) return
    lastFrame = 0
    raf = requestAnimationFrame(loop)
  }

  // Page coordinates against a cached offset, so moving the pointer never reads the layout.
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    pointerOn = 1
    pointerX = ((e.pageX - hostLeft) / width) * 2 - 1
    pointerY = ((e.pageY - hostTop) / height) * 2 - 1
    // A finger's width of travel over the water leaves a small ring behind.
    const [x, y] = [e.pageX - hostLeft, e.pageY - hostTop]
    if (y > horizon && Math.hypot(x - wakeX, y - wakeY) > 60) {
      ripple(x, y, 0.5)
      wakeX = x
      wakeY = y
    }
  }
  const onLeave = () => {
    pointerOn = 0
    pointerX = 0
    pointerY = 0
  }
  const onDown = (e: PointerEvent) => {
    const target = e.target as Element | null
    if (target?.closest?.('a, button, input, textarea, select, label, [role="button"]')) return
    const [x, y] = [e.pageX - hostLeft, e.pageY - hostTop]
    if (y > height) return
    if (y > horizon) return ripple(x, y, 1.2)
    Object.assign(motePulse, { x, y, age: 0 })
    Object.assign(dustPulse, { x: (x - cx) / scale, y: (cy - y) / scale, age: 0 })
    if (Math.hypot(x - cx, y - cy) < scale) flash = Math.max(flash, 0.6)
  }
  const onVisibility = () => (document.hidden ? pause() : play())

  resize()
  const refit = () => {
    if (destroyed) return
    measure()
    resize()
    // Resizing clears the canvas, so fill it again before the browser paints.
    draw()
  }
  let observed = false
  const resizeObserver = new ResizeObserver(() => {
    // The first report is the size it already has.
    if (observed) refit()
    observed = true
  })
  resizeObserver.observe(host)
  resizeObserver.observe(anchor)
  const io = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting
    if (visible) play()
    else pause()
  })
  io.observe(canvas)
  const anchorIo = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      anchorSeen = true
      anchorIo.disconnect()
    },
    { threshold: 0.35 },
  )
  anchorIo.observe(anchor)
  document.addEventListener('visibilitychange', onVisibility)
  if (!still) {
    host.addEventListener('pointermove', onPointer, { passive: true })
    host.addEventListener('pointerleave', onLeave)
    host.addEventListener('pointerdown', onDown, { passive: true })
  }
  draw()
  play()

  return {
    destroy() {
      destroyed = true
      pause()
      resizeObserver.disconnect()
      io.disconnect()
      anchorIo.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      host.removeEventListener('pointermove', onPointer)
      host.removeEventListener('pointerleave', onLeave)
      host.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      // Free the GPU memory now rather than whenever the canvas is collected. A context that was
      // lost and restored is about to be used again, so the caller keeps that one.
      if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
