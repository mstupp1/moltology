import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import geometry from './brand-geometry.json'
import { BrandIcon } from './BrandMark'
import { EMBLEM_MATCAP } from '@/lib/emblem-light'

export interface BrandIcon3DProps {
  /** Square display size in CSS pixels. */
  size?: number
  /** Accessible label when the emblem is not decorative. */
  label?: string
  /** Mark decorative when paired with adjacent heading text. */
  'aria-hidden'?: boolean | 'true' | 'false'
  /** Optional className on the wrapper container. */
  className?: string
  /** Animate the tilt and flowing enamel when motion is allowed. */
  animate?: boolean
  /** The emblem in its own light, as GlowEmblem: a soft red halo and glow behind the mark. */
  glow?: boolean
  /** Initial yaw angle in radians (used for static or reduced-motion renders). */
  initialRotateY?: number
  /** Initial pitch angle in radians (used for static or reduced-motion renders). */
  initialRotateX?: number
  'data-testid'?: string
}

const TRANSFORM_RE =
  /translate\(([-\d.]+)\s+([-\d.]+)\)\s*scale\(([-\d.]+)\)\s*translate\(([-\d.]+)\s+([-\d.]+)\)/

/**
 * Parses the canonical Synaptic Path emblem vector (`brand-geometry.json`) into
 * centered `THREE.Shape` contours in a `[-50, 50]` coordinate space with `+Y` up.
 */
export function parseBrandIconShapes(): THREE.Shape[] {
  const { d, transform, viewBox } = geometry.parts.icon
  const [, , vbW = 100, vbH = 100] = viewBox.split(/\s+/).map(Number)
  const match = transform.match(TRANSFORM_RE)
  const [tx1 = 0, ty1 = 0, scale = 1, tx2 = 0, ty2 = 0] = match ? match.slice(1).map(Number) : []

  const toX = (x: number) => tx1 + (x + tx2) * scale - vbW / 2
  const toY = (y: number) => vbH / 2 - (ty1 + (y + ty2) * scale)

  const tokens = d.match(/[MCLz]|[-+]?\d*\.?\d+/g) ?? []
  const shapes: THREE.Shape[] = []
  let current: THREE.Shape | null = null
  let cmd = ''
  let i = 0

  while (i < tokens.length) {
    const token = tokens[i]
    if (/[MCLz]/.test(token)) {
      cmd = token
      i += 1
      if (cmd === 'z') {
        if (current) {
          current.closePath()
          shapes.push(current)
          current = null
        }
        continue
      }
    }

    if (cmd === 'M') {
      const x = toX(Number(tokens[i++]))
      const y = toY(Number(tokens[i++]))
      current = new THREE.Shape()
      current.moveTo(x, y)
      cmd = 'L'
    } else if (cmd === 'L' && current) {
      const x = toX(Number(tokens[i++]))
      const y = toY(Number(tokens[i++]))
      current.lineTo(x, y)
    } else if (cmd === 'C' && current) {
      const x1 = toX(Number(tokens[i++]))
      const y1 = toY(Number(tokens[i++]))
      const x2 = toX(Number(tokens[i++]))
      const y2 = toY(Number(tokens[i++]))
      const x = toX(Number(tokens[i++]))
      const y = toY(Number(tokens[i++]))
      current.bezierCurveTo(x1, y1, x2, y2, x, y)
    } else {
      i += 1
    }
  }

  return shapes
}

type Segment = [ax: number, ay: number, bx: number, by: number]
type Triangle = [ax: number, ay: number, bx: number, by: number, cx: number, cy: number]

const RIM_EPSILON = 1e-4

/**
 * Smoothed distance from a point inside a counter-clockwise outline to its edge (the
 * mean-value distance of Dyken and Floater). It matches the true distance at the rim but has
 * no ridge down the middle, so a dome built on it takes light without creases.
 */
function edgeDistance(outline: Segment[], x: number, y: number): number {
  let weight = 0
  for (const [x1, y1, x2, y2] of outline) {
    const ax = x1 - x
    const ay = y1 - y
    const bx = x2 - x
    const by = y2 - y
    const cross = ax * by - ay * bx
    const dot = ax * bx + ay * by
    if (Math.abs(cross) < RIM_EPSILON) {
      if (dot <= RIM_EPSILON) return 0
      continue
    }
    const a = Math.sqrt(ax * ax + ay * ay)
    const b = Math.sqrt(bx * bx + by * by)
    weight += ((1 / a + 1 / b) * (a * b - dot)) / cross
  }
  return weight > 0 ? 2 / weight : 0
}

/** Unit direction into the shape from a point on its rim, averaged where two edges meet. */
function inwardAt(outline: Segment[], x: number, y: number): [number, number] {
  let ix = 0
  let iy = 0
  for (const [x1, y1, x2, y2] of outline) {
    const cross = (x1 - x) * (y2 - y) - (y1 - y) * (x2 - x)
    const dot = (x1 - x) * (x2 - x) + (y1 - y) * (y2 - y)
    if (Math.abs(cross) >= RIM_EPSILON || dot > RIM_EPSILON) continue
    const length = Math.hypot(x2 - x1, y2 - y1) || 1
    ix -= (y2 - y1) / length
    iy += (x2 - x1) / length
  }
  const length = Math.hypot(ix, iy) || 1
  return [ix / length, iy / length]
}

/** Edges that belong to one triangle only, in the triangles' own winding. */
function outlineOf(triangles: Triangle[]): Segment[] {
  const key = (x: number, y: number) => `${x.toFixed(4)},${y.toFixed(4)}`
  const edges = new Map<string, Segment>()
  for (const [ax, ay, bx, by, cx, cy] of triangles) {
    for (const edge of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]] as Segment[]) {
      const from = key(edge[0], edge[1])
      const to = key(edge[2], edge[3])
      if (!edges.delete(`${to}|${from}`)) edges.set(`${from}|${to}`, edge)
    }
  }
  return [...edges.values()]
}

/** Halves the longest edge until every edge fits. Neighbours split shared edges alike, so no cracks. */
function subdivide([ax, ay, bx, by, cx, cy]: Triangle, maxEdge: number, out: Triangle[]) {
  const ab = Math.hypot(ax - bx, ay - by)
  const bc = Math.hypot(bx - cx, by - cy)
  const ca = Math.hypot(cx - ax, cy - ay)
  const longest = Math.max(ab, bc, ca)
  if (longest <= maxEdge) {
    out.push([ax, ay, bx, by, cx, cy])
  } else if (longest === ab) {
    const mx = (ax + bx) / 2
    const my = (ay + by) / 2
    subdivide([ax, ay, mx, my, cx, cy], maxEdge, out)
    subdivide([mx, my, bx, by, cx, cy], maxEdge, out)
  } else if (longest === bc) {
    subdivide([bx, by, cx, cy, ax, ay], maxEdge, out)
  } else {
    subdivide([cx, cy, ax, ay, bx, by], maxEdge, out)
  }
}

const DOME_HEIGHT = 6.5
const DOME_ROLL = 9
const CAP_EDGE = 5

/**
 * Builds the Synaptic Path emblem as three domed shells with polished, beveled rims,
 * centered on all three axes so orbital rotation pivots cleanly around `(0, 0, 0)`.
 * The domes give the faces changing normals, so light rolls over them as the emblem turns.
 */
export function createBrandEmblemGeometry(): THREE.BufferGeometry {
  const extrudeDepth = 5
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const geo = new THREE.BufferGeometry()

  for (const shape of parseBrandIconShapes()) {
    const slab = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelThickness: 1.4,
      bevelSize: 1.5,
      bevelOffset: -0.45,
      bevelSegments: 5,
      curveSegments: 10,
    })
    slab.translate(0, 0, -extrudeDepth / 2)
    // Smooth the walls along each curve, keeping the mark's true corners crisp.
    toCreasedNormals(slab, Math.PI / 5)
    const slabPosition = slab.attributes.position
    const slabNormal = slab.attributes.normal
    const [caps, walls] = slab.groups

    const front: Triangle[] = []
    let rim = 0
    for (let i = caps.start; i < caps.start + caps.count; i += 3) {
      if (slabPosition.getZ(i) < 0) continue
      rim = slabPosition.getZ(i)
      front.push([
        slabPosition.getX(i), slabPosition.getY(i),
        slabPosition.getX(i + 1), slabPosition.getY(i + 1),
        slabPosition.getX(i + 2), slabPosition.getY(i + 2),
      ])
    }
    const outline = outlineOf(front)
    const cells: Triangle[] = []
    for (const triangle of front) subdivide(triangle, CAP_EDGE, cells)

    const height = (x: number, y: number) => DOME_HEIGHT * (1 - Math.exp(-edgeDistance(outline, x, y) / DOME_ROLL))
    const vertices = new Map<string, { x: number; y: number; z: number; nx: number; ny: number; nz: number }>()
    const vertex = (x: number, y: number) => {
      const key = `${x.toFixed(4)},${y.toFixed(4)}`
      let v = vertices.get(key)
      if (!v) {
        const h = height(x, y)
        let nx: number
        let ny: number
        if (h === 0) {
          const [ix, iy] = inwardAt(outline, x, y)
          nx = (-ix * DOME_HEIGHT) / DOME_ROLL
          ny = (-iy * DOME_HEIGHT) / DOME_ROLL
        } else {
          const step = 0.01
          nx = (h - height(x + step, y)) / step
          ny = (h - height(x, y + step)) / step
        }
        const length = Math.hypot(nx, ny, 1)
        v = { x, y, z: rim + h, nx: nx / length, ny: ny / length, nz: 1 / length }
        vertices.set(key, v)
      }
      return v
    }
    const domed = cells.map(([ax, ay, bx, by, cx, cy]) => [vertex(ax, ay), vertex(bx, by), vertex(cx, cy)])

    const capStart = position.length / 3
    for (const side of [1, -1]) {
      for (const [a, b, c] of domed) {
        for (const v of side > 0 ? [a, b, c] : [a, c, b]) {
          position.push(v.x, v.y, v.z * side)
          normal.push(v.nx, v.ny, v.nz * side)
          // Project the entire mark onto the same square, so both faces and all three
          // shells see the same flowing colour.
          uv.push(v.x / 100 + 0.5, v.y / 100 + 0.5)
        }
      }
    }
    const wallStart = position.length / 3
    geo.addGroup(capStart, wallStart - capStart, 0)
    for (let i = walls.start; i < walls.start + walls.count; i++) {
      position.push(slabPosition.getX(i), slabPosition.getY(i), slabPosition.getZ(i))
      normal.push(slabNormal.getX(i), slabNormal.getY(i), slabNormal.getZ(i))
      uv.push(slabPosition.getX(i) / 100 + 0.5, slabPosition.getY(i) / 100 + 0.5)
    }
    geo.addGroup(wallStart, walls.count, 1)
    slab.dispose()
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return geo
}

// Molten coral enamel under a gold crest, cooling through hot pink to one electric violet
// thread. The pink carries the neon; keep the violet narrow so the mark still reads as red.
// Bend the colour field once in texture space, keeping the live shader and
// the motion bake to one bilinear lookup, even on very long cap triangles.
const ENAMEL_SIZE = 128
const VIOLET_THREAD = { color: 0x9448ff, at: 5.9, width: 0.52, strength: 0.88 }
function auroraEnamel() {
  const stops = [
    0x8f0d2e, 0xe81a33, 0xff7a38, 0xff453a, 0xfa2050, 0xf01a78, 0xe0269c,
    0xff2a78, 0xff2c44, 0xff5a30, 0xff9636, 0xffd27a, 0xff7a35, 0xe81f30,
  ]
  const pixels = new Uint8Array(ENAMEL_SIZE * ENAMEL_SIZE * 4)
  let i = 0
  for (let row = 0; row < ENAMEL_SIZE; row++) {
    const y = (row + 0.5) / ENAMEL_SIZE
    for (let col = 0; col < ENAMEL_SIZE; col++) {
      const x = (col + 0.5) / ENAMEL_SIZE
      const fold = 0.125 * Math.sin(6 * x + 2.8 * y - 2.3) + 0.05 * Math.sin(12 * x - 4 * y + 0.8)
      const t = Math.min(stops.length - 1, Math.max(0, 1.35 + 10.6 * (y + 0.46 * (x - 0.5) + fold)))
      const a = stops[Math.floor(t)]
      const b = stops[Math.ceil(t)]
      const f = t - Math.floor(t)
      const violet = VIOLET_THREAD.strength * Math.exp(-(((t - VIOLET_THREAD.at) / VIOLET_THREAD.width) ** 2))
      for (let shift = 16; shift >= 0; shift -= 8) {
        const warm = ((a >> shift) & 255) * (1 - f) + ((b >> shift) & 255) * f
        pixels[i++] = Math.round(warm * (1 - violet) + ((VIOLET_THREAD.color >> shift) & 255) * violet)
      }
      pixels[i++] = 255
    }
  }
  return pixels
}

let enamelPixels: Uint8Array | undefined

// Circulate the enamel independently of the rock. Short baked loops travel a
// smaller distance so the colours still drift slowly and meet at the seam.
const FLOW_SECONDS = 14
export function emblemMaterials() {
  enamelPixels ??= auroraEnamel()
  const enamel = new THREE.DataTexture(enamelPixels, ENAMEL_SIZE, ENAMEL_SIZE)
  enamel.colorSpace = THREE.SRGBColorSpace
  enamel.minFilter = enamel.magFilter = THREE.LinearFilter
  enamel.needsUpdate = true
  const face = new THREE.MeshMatcapMaterial({ map: enamel })
  const flow = new THREE.Vector2(0, -1)
  face.onBeforeCompile = (shader) => {
    shader.uniforms.enamelFlow = { value: flow }
    // Bend the lookup in two directions, letting the second current follow
    // the first. Only the pigment moves, leaving the matcap reflections intact.
    shader.fragmentShader = `uniform vec2 enamelFlow;\n` + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
        vec2 p = vMapUv;
        float across = 7.5 * p.y - 2.0 * p.x;
        p.x += 0.14 * dot(enamelFlow, vec2(cos(across), sin(across)));
        float along = 6.5 * p.x + 3.5 * p.y;
        p.y += 0.12 * dot(enamelFlow, vec2(sin(along), cos(along)));
        diffuseColor *= texture2D(map, p);
      `,
    ).replace(
      'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
      // The brightest part of the baked ball is the lacquer's reflection. It sits on top of the
      // pigment in its own near-white, instead of being tinted red by it.
      `
        float gloss = smoothstep(0.6, 1.0, matcapColor.g);
        vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb * 1.45 + vec3(1.0, 0.9, 0.82) * gloss * 0.7;
      `,
    )
  }

  function setFlow(progress: number, period = FLOW_SECONDS) {
    const angle = progress * Math.PI * 2
    flow.set(Math.sin(angle), -Math.cos(angle)).multiplyScalar(period / FLOW_SECONDS)
  }
  return { face, bevel: new THREE.MeshMatcapMaterial(), setFlow }
}

function canUseWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false
  return typeof WebGLRenderingContext !== 'undefined' || typeof WebGL2RenderingContext !== 'undefined'
}

/**
 * Interactive Three.js 3D Synaptic Path emblem extruded directly from `brand-geometry.json`.
 * Features domed, flowing enamel and polished rims, shaded from baked matcaps,
 * gentle orbital motion, and pointer-responsive tilt, with automatic 2D vector fallback.
 */
export function BrandIcon3D({
  size = 96,
  label = 'Order Emblem',
  'aria-hidden': ariaHidden,
  className = '',
  animate = true,
  glow = false,
  initialRotateY = -0.32,
  initialRotateX = 0.12,
  'data-testid': testId = 'brand-icon-3d',
}: BrandIcon3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rectRef = useRef<DOMRect | null>(null)
  const pointerTargetRef = useRef({ x: 0, y: 0 })
  const [webglReady, setWebglReady] = useState(false)

  const decorative = ariaHidden === true || ariaHidden === 'true'

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canUseWebGL()) return

    let renderer: THREE.WebGLRenderer | null = null
    let emblemGeo: THREE.BufferGeometry | null = null
    const materials: THREE.Material[] = []
    let frameId = 0
    let disposed = false
    const textures: THREE.Texture[] = []
    let stopWatching: (() => void) | null = null

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 2, 2))
      renderer.setSize(size, size, false)
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.05

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(32, 1, 1, 500)
      camera.position.set(0, 0, 198)
      camera.lookAt(0, 0, 0)

      // Baked light (npm run emblem:bake): the face and bevel each sample a lit sphere,
      // so the same studio reflections appear in the live mesh and pre-rendered animations.
      const { face: capMaterial, bevel: bevelMaterial, setFlow } = emblemMaterials()
      textures.push(capMaterial.map!)
      materials.push(capMaterial, bevelMaterial)

      emblemGeo = createBrandEmblemGeometry()
      const emblemMesh = new THREE.Mesh(emblemGeo, [capMaterial, bevelMaterial])
      scene.add(emblemMesh)

      const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

      // Initial angled 3D pose so extruded walls & bevels are immediately visible
      emblemMesh.rotation.set(initialRotateX, initialRotateY, 0)

      // Only draw while the emblem is on screen and the tab is visible.
      let onScreen = true
      let loaded = false
      let previousTime: number | undefined
      let tick: ((now: number) => void) | null = null
      const syncAnimation = () => {
        if (!tick || !loaded) return
        if (!onScreen || document.hidden || motion?.matches) {
          if (frameId) window.cancelAnimationFrame(frameId)
          frameId = 0
          previousTime = undefined
          return
        }
        if (frameId) return
        frameId = window.requestAnimationFrame(tick)
      }
      const observer =
        typeof IntersectionObserver === 'function'
          ? new IntersectionObserver(([entry]) => {
              onScreen = entry?.isIntersecting ?? true
              syncAnimation()
            })
          : null
      observer?.observe(canvas)
      document.addEventListener('visibilitychange', syncAnimation)
      motion?.addEventListener('change', syncAnimation)
      stopWatching = () => {
        motion?.removeEventListener('change', syncAnimation)
        observer?.disconnect()
        document.removeEventListener('visibilitychange', syncAnimation)
      }

      const loader = new THREE.TextureLoader()
      const load = (url: string, material: THREE.MeshMatcapMaterial) =>
        new Promise<void>((resolve, reject) => {
          loader.load(
            url,
            (texture) => {
              if (disposed) {
                texture.dispose()
                return
              }
              texture.colorSpace = THREE.SRGBColorSpace
              material.matcap = texture
              material.needsUpdate = true
              textures.push(texture)
              resolve()
            },
            undefined,
            reject,
          )
        })
      Promise.all([load(EMBLEM_MATCAP.cap, capMaterial), load(EMBLEM_MATCAP.bevel, bevelMaterial)])
        .then(() => {
          if (disposed || !renderer) return
          loaded = true
          renderer.render(scene, camera)
          setWebglReady(true)
          syncAnimation()
        })
        .catch(() => {
          // Keeps the flat vector emblem.
        })

      if (animate) {
        let elapsed = 0
        let currentPointerX = 0
        let currentPointerY = 0

        tick = (now: number) => {
          // Resume from the last visible frame after a hidden tab or reduced motion.
          elapsed += (now - (previousTime ?? now)) * 0.001
          previousTime = now
          setFlow(elapsed / FLOW_SECONDS)

          currentPointerX += (pointerTargetRef.current.x - currentPointerX) * 0.08
          currentPointerY += (pointerTargetRef.current.y - currentPointerY) * 0.08

          // Smooth orbital rock that showcases the 3D extruded walls and beveled edges
          emblemMesh.rotation.y = Math.sin(elapsed * 1.15 + 0.6) * 0.38 + currentPointerX * 0.45
          emblemMesh.rotation.x = Math.cos(elapsed * 0.8) * 0.15 + 0.05 + currentPointerY * 0.35
          emblemMesh.rotation.z = Math.sin(elapsed * 0.6) * 0.04
          emblemMesh.position.y = Math.sin(elapsed * 1.5) * 1.4

          renderer?.render(scene, camera)
          frameId = 0
          syncAnimation()
        }
      }
    } catch {
      setWebglReady(false)
    }

    return () => {
      disposed = true
      if (frameId) window.cancelAnimationFrame(frameId)
      stopWatching?.()
      emblemGeo?.dispose()
      materials.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      renderer?.dispose()
    }
  }, [size, animate, initialRotateX, initialRotateY])

  const handlePointerEnter = () => {
    rectRef.current = containerRef.current?.getBoundingClientRect() ?? null
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = rectRef.current ?? (rectRef.current = containerRef.current?.getBoundingClientRect() ?? null)
    if (!rect || rect.width === 0 || rect.height === 0) return
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2
    pointerTargetRef.current = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    }
  }

  const handlePointerLeave = () => {
    rectRef.current = null
    pointerTargetRef.current = { x: 0, y: 0 }
  }

  return (
    <div
      ref={containerRef}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? 'true' : undefined}
      data-testid={testId}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: `${size}px`, height: `${size}px`, ['--glow-emblem-size' as string]: `${Math.round(size * 0.62)}px` }}
    >
      {glow ? <span aria-hidden="true" className="glow-emblem-halo pointer-events-none absolute rounded-full" /> : null}
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        aria-hidden="true"
        className={`relative w-full h-full block ${glow ? 'glow-emblem-mark' : ''} transition-opacity duration-200 motion-reduce:transition-none ${
          webglReady ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {!webglReady ? (
        <BrandIcon
          aria-hidden="true"
          width={Math.round(size * 0.62)}
          height={Math.round(size * 0.62)}
          className={`absolute inset-0 m-auto ${glow ? 'glow-emblem-mark' : ''}`}
        />
      ) : null}
    </div>
  )
}
