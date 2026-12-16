import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  coreVertex,
  coreFragment,
  haloVertex,
  haloFragment,
  orbitVertex,
  orbitFragment,
  moteVertex,
  moteFragment,
} from './synaptic-core-shaders'
import { createCoreMotion } from './synaptic-core-motion'
import { OracleCoreGlyph } from './OracleCoreGlyph'

export interface EntityBridgeFrameSnapshot {
  lifecycle: 'idle' | 'typing' | 'thinking' | 'streaming' | 'error'
  contentMode: 'prose' | 'code' | 'directive'
  typingIntensity: number
  thinkingTension: number
  streamVelocity: number
  pulseEnergy: number
  synapseFlash: number
  colorShift: number
  totalCharsStreamed: number
  lastChunkDelta: string
}

export interface EntityBridgeReader {
  stepFrame: (dtSeconds: number, nowMs?: number) => Readonly<EntityBridgeFrameSnapshot>
  getSnapshot: () => Readonly<EntityBridgeFrameSnapshot>
}

export interface SynapticEntityCanvasProps {
  bridge: EntityBridgeReader
  isCompact?: boolean
  /**
   * Phones: on a tall, narrow canvas, size the core by width (not height) and
   * center it in the open space marked by `focusRef`, instead of filling the screen.
   */
  fitPortrait?: boolean
  /** The open area the core should sit in (e.g. the space above the prompt chips). */
  focusRef?: React.RefObject<HTMLElement | null>
  /** Draw the core this many pixels across (capped to fit the canvas), centered. */
  coreSize?: number
  /** Enable chat gestures and expressive motion, leaving the quiet timer untouched. */
  interactive?: boolean
  onFirstFrame?: () => void
  className?: string
}

const BASE_FOV = 45
/** Core body diameter as a share of canvas height at the base FOV. */
const CORE_HEIGHT_SHARE = 0.6

export interface CoreFraming {
  fov: number
  /** Pixels to shift the view so the core's center lands at the focus area's center. */
  offsetY: number
}

/**
 * Camera framing for the core. With `coreSize`, the core is drawn that many pixels
 * across (capped to fit the canvas or focus area) and centered on the focus area.
 * Without it, wide canvases keep the base view and tall ones (phones) size the core
 * to ~60% of the width, shrunk to fit the focus area, never below ~42% of the width.
 */
export function computeCoreFraming(
  width: number,
  height: number,
  fitPortrait: boolean,
  focus: { top: number; height: number } | null,
  coreSize?: number,
): CoreFraming {
  if (width <= 0 || height <= 0) return { fov: BASE_FOV, offsetY: 0 }
  let target: number
  if (coreSize && coreSize > 0) {
    // The chat measures the space left by the controls and the current reply.
    target = Math.min(coreSize, width * 0.8, focus && focus.height > 0 ? focus.height * 0.92 : height * 0.8)
  } else {
    if (!fitPortrait || width >= height) return { fov: BASE_FOV, offsetY: 0 }
    target = width * 0.6
    if (focus && focus.height > 0) target = Math.min(target, focus.height * 0.9)
    target = Math.max(target, width * 0.42)
  }
  const baseDiameter = CORE_HEIGHT_SHARE * height
  if (!coreSize && target >= baseDiameter) return { fov: BASE_FOV, offsetY: 0 }
  const halfTan = Math.tan(((BASE_FOV / 2) * Math.PI) / 180) * (baseDiameter / target)
  const fov = Math.max(10, Math.min(100, (2 * Math.atan(halfTan) * 180) / Math.PI))
  const centerY = focus && focus.height > 0 ? focus.top + focus.height / 2 : height / 2
  const limit = height * 0.35
  const offsetY = Math.max(-limit, Math.min(limit, height / 2 - centerY))
  return { fov, offsetY }
}

function createMulberry32(seed = 0x594e) {
  let s = seed >>> 0
  return function random(): number {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Match the projected diameter used by computeCoreFraming, including perspective
// at the silhouette of a unit sphere. The halo is on the plane through its center.
export const CAMERA_DISTANCE = Math.hypot(
  1,
  1 / (CORE_HEIGHT_SHARE * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2))),
)
const PROJECTED_RADIUS = CAMERA_DISTANCE / Math.sqrt(CAMERA_DISTANCE ** 2 - 1)

function orbitGeometry(segments: number) {
  const positions = []
  const indices = []
  for (const id of [-1, 1]) {
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      const j = positions.length / 3
      positions.push(a, -1, id, a, 1, id)
      if (i < segments) indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}

function moteGeometry(count: number) {
  const random = createMulberry32()
  const positions = []
  const seeds = []
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2
    const radius = 0.86 + random() * 1.35
    positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, random() * 2.8 - 1.4)
    seeds.push(random())
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1))
  return geometry
}

export function createOracleScene(compact: boolean, motion: ReturnType<typeof createCoreMotion> | null) {
  const scene = new THREE.Scene()
  const uniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uTension: { value: 0 },
    uColor: { value: new THREE.Color() },
    uCompColor: { value: new THREE.Color() },
    uFocus: { value: motion?.focus ?? new THREE.Vector2() },
    uTouch: { value: motion?.wave ?? new THREE.Vector3(0, 0, 3) },
    uBurst: { value: 0 },
    uAlign: { value: 0 },
    uGreeting: { value: 0 },
    uWaves: { value: new THREE.Vector3(2, 2, 2) },
    uPixelRatio: { value: 1 },
    uHaloRadius: { value: 1.4 },
    uRadius: { value: 1.7 },
  }
  const lightMaterial = (vertexShader: string, fragmentShader: string) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1, compact ? 48 : 72, compact ? 32 : 48),
    new THREE.ShaderMaterial({ uniforms, vertexShader: coreVertex, fragmentShader: coreFragment }),
  )
  // Only shade the annulus outside the opaque core. Leave a small overlap
  // for antialiasing at the silhouette, where the depth test clips the halo.
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.91, 2.2, 96), lightMaterial(haloVertex, haloFragment))
  halo.name = 'halo'
  halo.scale.setScalar(PROJECTED_RADIUS)
  const orbits = new THREE.Mesh(orbitGeometry(compact ? 112 : 160), lightMaterial(orbitVertex, orbitFragment))
  orbits.name = 'orbits'
  orbits.material.side = THREE.DoubleSide
  orbits.material.forceSinglePass = true
  orbits.frustumCulled = false // The vertex shader maps parameters to positions.
  const motes = new THREE.Points(moteGeometry(compact ? 220 : 420), lightMaterial(moteVertex, moteFragment))
  scene.add(core, halo, orbits, motes)

  // Blend the bridge's idle, structured response, thinking and error colors.
  const cyan = new THREE.Color(0.04, 0.76, 1)
  const aqua = new THREE.Color(0.1, 0.98, 0.79)
  const crimson = new THREE.Color(1, 0.3, 0.24)
  const indigo = new THREE.Color(0.19, 0.30, 0.98)
  const violet = new THREE.Color(0.55, 0.39, 0.94)
  const amber = new THREE.Color(1, 0.72, 0.31)
  const opal = new THREE.Color(1, 0.81, 0.45)
  const rose = new THREE.Color(0.92, 0.41, 0.55)
  let lastChars = 0
  let lastWave = -1
  let nextWave = 0

  function update(frame: Readonly<EntityBridgeFrameSnapshot>, dt: number, reduced: boolean) {
    const { colorShift, streamVelocity, thinkingTension } = frame
    motion?.step(frame, dt, reduced)
    const align = motion?.alignment ?? 0
    const burst = motion?.burst ?? 0
    const greeting = motion?.greeting ?? 0
    uniforms.uAlign.value = align
    uniforms.uBurst.value = burst
    uniforms.uGreeting.value = greeting
    if (!reduced) uniforms.uTime.value += dt * (1 + 0.85 * streamVelocity + 0.4 * thinkingTension + burst)
    const time = uniforms.uTime.value
    if (colorShift < 0.45) {
      uniforms.uColor.value.lerpColors(cyan, aqua, colorShift / 0.45)
      uniforms.uCompColor.value.lerpColors(indigo, violet, colorShift / 0.45)
    } else if (colorShift < 0.78) {
      const mix = (colorShift - 0.45) / 0.33
      uniforms.uColor.value.lerpColors(aqua, opal, mix)
      uniforms.uCompColor.value.lerpColors(violet, rose, mix)
    } else {
      const mix = (colorShift - 0.78) / 0.22
      uniforms.uColor.value.lerpColors(opal, crimson, mix)
      uniforms.uCompColor.value.lerpColors(rose, amber, mix)
    }

    const waves = uniforms.uWaves.value
    if (reduced) {
      waves.set(2, 2, 2)
    } else {
      waves.addScalar(dt * 0.78)
      if (frame.totalCharsStreamed > lastChars && time - lastWave > 0.48) {
        waves.setComponent(nextWave, 0.12)
        nextWave = (nextWave + 1) % 3
        lastWave = time
      }
    }
    lastChars = frame.totalCharsStreamed
    uniforms.uTension.value = thinkingTension
    const energy =
      frame.pulseEnergy * 0.55 + frame.synapseFlash * 0.18 + frame.typingIntensity * 0.38 + burst * 0.6
    uniforms.uEnergy.value = reduced ? 0 : THREE.MathUtils.damp(uniforms.uEnergy.value, energy, 7, dt)

    // A shared pivot keeps the halo and glass concentric as the core inhales.
    if (motion) scene.scale.setScalar(1 + 0.012 * Math.sin(time * 1.08) - 0.064 * align + 0.046 * burst)
    core.rotation.set(time * 0.058, time * 0.14, time * 0.04 - greeting * 0.55 + align * 0.16)
    const focus = uniforms.uFocus.value
    orbits.rotation.z = time * 0.22 + focus.x * align
    halo.rotation.z = -time * 0.105 + focus.x * align
    motes.rotation.z = -time * 0.037 + 0.45 * greeting - 0.33 * align
    motes.scale.setScalar(1 - 0.25 * align + 0.1 * burst)
  }

  function dispose() {
    for (const object of [core, halo, orbits, motes]) {
      object.geometry.dispose()
      object.material.dispose()
    }
  }
  return { scene, core, orbits, halo, motes, uniforms, update, dispose }
}

export function SynapticEntityCanvas({
  bridge,
  isCompact = false,
  fitPortrait = false,
  focusRef,
  coreSize,
  interactive = false,
  onFirstFrame,
  className = '',
}: SynapticEntityCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [webglUnavailable, setWebglUnavailable] = useState(false)
  const [gesturesEnabled, setGesturesEnabled] = useState(false)
  const pressBox = useRef<DOMRect | null>(null)
  const gestures = useRef<ReturnType<typeof createCoreMotion> | null>(null)
  const layout = useRef({ fitPortrait, coreSize })
  const resize = useRef<() => void>(undefined)

  useEffect(() => {
    layout.current = { fitPortrait, coreSize }
    resize.current?.()
  }, [fitPortrait, coreSize])

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return
    if (typeof WebGL2RenderingContext === 'undefined') {
      setWebglUnavailable(true)
      return
    }
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    } catch {
      setWebglUnavailable(true)
      return
    }

    const lowPower = document.documentElement.dataset.lowPower === 'true'
    const motion = interactive ? createCoreMotion() : null
    gestures.current = motion
    const { scene, uniforms, update, dispose } = createOracleScene(isCompact || lowPower, motion)
    const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 20)
    camera.position.z = CAMERA_DISTANCE
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    let pixelRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : isCompact ? 1.5 : 1.75)
    let width = 0
    let height = 0
    let rect: DOMRect | null = null
    let dirty = true
    let target: CoreFraming
    const view = { fov: BASE_FOV, offsetY: 0 }

    function applyView() {
      camera.fov = view.fov
      camera.setViewOffset(width, height, 0, view.offsetY, width, height)
      // Pull the outer ornament in on narrow canvases so it stays inside the mask.
      const span = (width / height) * Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) * CAMERA_DISTANCE
      const room = THREE.MathUtils.clamp((span - 1.45) / 0.88, 0, 1)
      uniforms.uHaloRadius.value = 1.16 + 0.24 * room
      uniforms.uRadius.value = 1.24 + 0.5 * room
    }

    const measure = () => {
      setGesturesEnabled(interactive && !media.matches)
      rect = container.getBoundingClientRect()
      const w = container.clientWidth || 1
      const h = container.clientHeight || 1
      const box = focusRef?.current?.getBoundingClientRect()
      const focus = box ? { top: box.top - rect.top, height: box.height } : null
      const first = width === 0
      // Scale down the sparks in small slots so they don't obscure the glass.
      const moteRatio = pixelRatio * THREE.MathUtils.clamp(Math.min(w, h) / 128, 0.4, 1)
      if (width !== w || height !== h || uniforms.uPixelRatio.value !== moteRatio) {
        width = w
        height = h
        renderer.setDrawingBufferSize(width, height, pixelRatio)
        uniforms.uPixelRatio.value = moteRatio
      }
      target = computeCoreFraming(width, height, layout.current.fitPortrait, focus, layout.current.coreSize)
      if (first || media.matches) Object.assign(view, target)
      applyView()
      dirty = true
    }
    resize.current = measure
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(container)
    if (focusRef?.current) observer?.observe(focusRef.current)
    if (!observer) window.addEventListener('resize', measure)

    const resetPointer = () => {
      pressBox.current = null
      motion?.cancel()
    }
    const onScroll = () => {
      rect = null
    }
    const onPointer = (event: PointerEvent) => {
      if (!motion || media.matches || !event.isPrimary) return
      if (event.pointerType === 'touch' && !pressBox.current) return
      rect ??= container.getBoundingClientRect()
      const box = pressBox.current ?? rect
      if (!box.width || !box.height) return
      const radius = (pressBox.current?.width ?? layout.current.coreSize ?? box.width) / 2
      motion.point(
        (event.clientX - box.left - box.width / 2) / radius,
        (box.top + box.height / 2 - event.clientY) / radius,
      )
    }
    if (motion) window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('blur', resetPointer)
    window.addEventListener('scroll', onScroll, { passive: true })
    document.documentElement.addEventListener('pointerleave', resetPointer)
    media.addEventListener('change', measure)
    canvas.addEventListener('webglcontextrestored', measure)

    let painted = false
    let frameId = 0
    let intersecting = true
    let lastTime = 0
    let nextFrame = 0
    let slowSeconds = 0
    let lastShift = -1
    let lastTension = -1
    const tick = (now: number) => {
      frameId = requestAnimationFrame(tick)
      const reduced = media.matches
      // Keep fractional time between refreshes (e.g. 144 Hz display, 60 fps).
      if (!dirty && now < nextFrame - 1) return
      const interval = 1000 / (reduced ? 10 : lowPower ? 30 : 60)
      nextFrame = dirty || now - nextFrame >= interval ? now + interval : nextFrame + interval
      const elapsed = now - lastTime
      const dt = Math.min(0.1, Math.max(0.001, elapsed / 1000))
      lastTime = now
      const frame = bridge.stepFrame(dt, now)
      // The bridge is polled, so a still core can wake for a new chat state
      // without submitting any idle frames to WebGL.
      if (
        reduced &&
        !dirty &&
        Math.abs(frame.colorShift - lastShift) < 0.002 &&
        Math.abs(frame.thinkingTension - lastTension) < 0.002
      )
        return
      lastShift = frame.colorShift
      lastTension = frame.thinkingTension
      if (!reduced && pixelRatio > 1) {
        slowSeconds = Math.max(0, slowSeconds + (elapsed > 25 ? dt : -dt))
        if (slowSeconds > 1.5) {
          pixelRatio = Math.max(1, pixelRatio - 0.25)
          measure()
          slowSeconds = 0
        }
      }
      if (Math.abs(view.fov - target.fov) > 0.01 || Math.abs(view.offsetY - target.offsetY) > 0.25) {
        view.fov = THREE.MathUtils.damp(view.fov, target.fov, 5, dt)
        view.offsetY = THREE.MathUtils.damp(view.offsetY, target.offsetY, 5, dt)
        applyView()
      }
      update(frame, dt, reduced)
      renderer.render(scene, camera)
      if (!painted) {
        painted = true
        rect = null
        onFirstFrame?.()
      }
      dirty = false
    }
    const checkLoop = () => {
      if (intersecting && !document.hidden) {
        if (frameId) return
        nextFrame = lastTime = performance.now()
        frameId = requestAnimationFrame(tick)
      } else {
        resetPointer()
        cancelAnimationFrame(frameId)
        frameId = 0
      }
    }
    const visibility =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            intersecting = entry.isIntersecting
            checkLoop()
          })
        : null
    visibility?.observe(container)
    document.addEventListener('visibilitychange', checkLoop)
    checkLoop()

    return () => {
      cancelAnimationFrame(frameId)
      gestures.current = null
      window.removeEventListener('blur', resetPointer)
      observer?.disconnect()
      if (!observer) window.removeEventListener('resize', measure)
      visibility?.disconnect()
      resize.current = undefined
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('scroll', onScroll)
      document.documentElement.removeEventListener('pointerleave', resetPointer)
      document.removeEventListener('visibilitychange', checkLoop)
      media.removeEventListener('change', measure)
      canvas.removeEventListener('webglcontextrestored', measure)
      dispose()
      renderer.dispose()
    }
  }, [bridge, isCompact, focusRef, interactive, onFirstFrame])

  useEffect(() => {
    if (webglUnavailable) onFirstFrame?.()
  }, [webglUnavailable, onFirstFrame])

  return (
    <div
      ref={containerRef}
      data-testid="synaptic-entity-canvas"
      className={`relative w-full h-full min-h-[140px] flex items-center justify-center overflow-hidden select-none ${className}`}
    >
      {webglUnavailable ? (
        <div data-testid="synaptic-entity-fallback" className="grid place-items-center">
          <OracleCoreGlyph size={coreSize ?? (isCompact ? 72 : 112)} fullSize />
        </div>
      ) : (
        <>
          <canvas ref={canvasRef} aria-hidden className="block w-full h-full" />
          {gesturesEnabled && coreSize && (
            <button
              type="button"
              aria-label="Pulse the Oracle core"
              style={{ width: coreSize, height: coreSize }}
              className="absolute min-w-11 min-h-11 rounded-full pointer-events-auto touch-none cursor-pointer active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return
                const button = event.currentTarget
                const box = button.getBoundingClientRect()
                pressBox.current = box
                button.setPointerCapture(event.pointerId)
                gestures.current?.press(
                  (2 * (event.clientX - box.left)) / box.width - 1,
                  1 - (2 * (event.clientY - box.top)) / box.height,
                )
              }}
              onPointerUp={(event) => {
                if (event.isPrimary) gestures.current?.release()
              }}
              onLostPointerCapture={(event) => {
                if (!event.isPrimary) return
                pressBox.current = null
                gestures.current?.cancel()
              }}
              onKeyDown={(event) => {
                if (event.key === ' ' && !event.repeat) gestures.current?.press(0, 0)
              }}
              onClick={(event) => {
                if (event.detail !== 0) return
                gestures.current?.press(0, 0)
                gestures.current?.release()
              }}
              onBlur={() => gestures.current?.cancel()}
            />
          )}
        </>
      )}
    </div>
  )
}

export default SynapticEntityCanvas
