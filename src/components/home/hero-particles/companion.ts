import { compilePrograms } from './gl'
import { buildLobsterMesh } from './model'
import { ATTRIBUTES, SHELL_FRAGMENT, SHELL_VERTEX } from './shaders'
import { createShellPass, MODE, rotation } from './shell-pass'

/**
 * The small shell that keeps you company down the homepage once the hero has scrolled away. It
 * is the hero's own model: its plates calcify one section at a time, head first, so by the final
 * call to action the shell is whole. Plates not grown yet show as a faint glass outline.
 *
 * It only animates while it is shown, and section progress comes from IntersectionObservers,
 * so scrolling never triggers layout reads.
 */

export interface ShellCompanionOptions {
  canvas: HTMLCanvasElement
  /** Shown and hidden with `data-visible`; its `--grown` variable (0..1) drives the gauge. */
  frame: HTMLElement
  hero: Element | null
  sections: Element[]
  footer: Element | null
  reducedMotion?: boolean
}

const EXTENT = [1.3, 1.3] as const

export async function startShellCompanion(opts: ShellCompanionOptions): Promise<{ destroy: () => void } | null> {
  const { canvas, frame } = opts
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true })
  if (!gl) return null
  const programs = await compilePrograms(gl, { shell: [SHELL_VERTEX, SHELL_FRAGMENT] }, ATTRIBUTES)
  if (!programs) return null
  const shell = createShellPass(gl, programs.shell, buildLobsterMesh())
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(canvas.clientWidth * dpr)
  canvas.height = Math.round(canvas.clientHeight * dpr)
  gl.viewport(0, 0, canvas.width, canvas.height)

  /** Share of the sections passed, and the growth drawn, which eases toward it. */
  let grown = 0
  let front = 0
  let completedAt = -1
  let time = 0
  let last = 0
  let raf = 0
  let shown = false
  let heroVisible = true
  let footerVisible = false
  let destroyed = false
  let passed = 0
  const turn = new Float32Array(9)

  function setGrowth(next: number) {
    if (next <= grown) return
    grown = next
    frame.style.setProperty('--grown', grown.toFixed(3))
    if (opts.reducedMotion && shown) draw()
  }

  function draw() {
    if (opts.reducedMotion) front = grown
    rotation(0.5 + (opts.reducedMotion ? 0 : Math.sin(time * 0.35) * 0.35), 0.36, 0, turn)
    // A little past 1, so the last ragged edge closes and the shell cools.
    const look = { rotation: turn, extent: EXTENT, time, front: front >= 0.995 ? 1.4 : front * 1.06 }
    gl!.clearColor(0, 0, 0, 0)
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT)
    if (front < 0.995) shell.draw(look, MODE.outline)
    if (front > 0) shell.draw({ ...look, detail: false, sweep: completedAt >= 0 ? (time - completedAt) * 0.6 - 0.2 : -9 })
  }

  function loop(now: number) {
    raf = 0
    if (destroyed || !shown || document.hidden || gl!.isContextLost()) return
    raf = requestAnimationFrame(loop)
    const dt = last ? (now - last) / 1000 : 1 / 60
    if (dt < 0.0098) return
    last = now
    time += Math.min(0.05, dt)
    front += (grown - front) * Math.min(1, dt * 1.8)
    if (front > 0.995 && completedAt < 0) completedAt = time
    draw()
  }

  function play() {
    if (opts.reducedMotion || raf || !shown || document.hidden) return
    last = 0
    raf = requestAnimationFrame(loop)
  }

  function updateShown() {
    const next = !heroVisible && !footerVisible
    if (next === shown) return
    shown = next
    frame.setAttribute('data-visible', shown ? 'true' : 'false')
    if (!shown) return
    if (opts.reducedMotion) draw()
    else play()
  }

  // A section counts as passed once its top has risen past the middle of the screen, and so do
  // the ones above it, which a jump down the page can skip without ever reporting.
  const sectionIo = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting || entry.boundingClientRect.top < 0) passed = Math.max(passed, opts.sections.indexOf(entry.target) + 1)
      }
      setGrowth(opts.sections.length ? passed / opts.sections.length : 1)
    },
    { rootMargin: '0px 0px -50% 0px' },
  )
  opts.sections.forEach((s) => sectionIo.observe(s))

  const edgeIo = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.target === opts.hero) heroVisible = entry.isIntersecting
        if (entry.target === opts.footer) footerVisible = entry.isIntersecting
      }
      updateShown()
    },
    { rootMargin: '0px 0px -35% 0px' },
  )
  if (opts.hero) edgeIo.observe(opts.hero)
  else heroVisible = false
  if (opts.footer) edgeIo.observe(opts.footer)
  document.addEventListener('visibilitychange', play)

  return {
    destroy() {
      destroyed = true
      if (raf) cancelAnimationFrame(raf)
      sectionIo.disconnect()
      edgeIo.disconnect()
      document.removeEventListener('visibilitychange', play)
      if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
