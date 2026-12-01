/**
 * Reef Rush's picture: the player's own 3D character running a sunlit shallow reef of sandy rock
 * ledges, coral-brick rows, amethyst geodes, vent chimneys and rock stairs, past sea snails,
 * urchins and pearls. Reads the sim state (reef-rush-sim.ts) each frame; owns nothing about the
 * rules. Blocks and creatures are built in code; painted textures and a backdrop load in the
 * background and are optional.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Material, Object3D, Texture } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildCharacter, type Character3D } from '../avatar3d/character'
import { withLoftDetail } from '../avatar3d/loft'
import type { Avatar3DLook } from '../avatar3d/look'
import { bakedLightTexture } from '../avatar3d/stage-light'
import { seededRandom } from './riptide-sim'
import { BIG_H, FIELD_H, FIELD_W, PLAYER_X, SPEED_MAX, SPEED_START, STEAM_ON, STEAM_PERIOD, type ReefState, type Solid, type Thing } from './reef-rush-sim'
import { CORAL_COLORS, ROCK_COLORS, bubbleTexture, createBestMarker, lumpy, rayTexture, ridge, tint, urchinGeometry } from './scene-kit'

export interface ReefSceneOptions {
  quality?: 'high' | 'low'
  /** Painted art (bucket URLs). Each is optional and loads in the background. */
  art?: { backdrop?: string; rock?: string; sand?: string; brick?: string; geode?: string; vent?: string }
  reducedMotion?: boolean
  onContextLost?: () => void
}

export interface ReefScene {
  setLook: (look: Avatar3DLook) => void
  /** Draw the state as it is now. `dt` and `time` are seconds of real time, for idle motion. */
  draw: (state: ReefState, dt: number, time: number) => void
  jump: () => void
  land: () => void
  bonk: () => void
  stomp: () => void
  launch: () => void
  grow: () => void
  shed: () => void
  crash: () => void
  /** A new run: small again, on its feet, ready to go. */
  reset: () => void
  /** The furthest the player has run, in metres: a gold post stands there. */
  setBest: (metres: number) => void
  resize: () => void
  dispose: () => void
}

/** How tall the runner is drawn, small and molted big (its hit boxes are SMALL_H and BIG_H). */
const SMALL_HEIGHT = 1.08
const BIG_HEIGHT = BIG_H * 1.1
/** Turned most of the way toward where it runs, so the face still shows. */
const RUN_YAW = 1.05
/** How far below the reef top the view reaches (pits read as drops into dark water). */
const VIEW_BELOW = 1.7
/** Depth of the reef ledges: their back and front edges. */
const LEDGE_BACK = -1.9
const LEDGE_FRONT = 0.75
const FOG = new Color('#155f7c')
const Z_AXIS = new Vector3(0, 0, 1)

function waterTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#4cc3dc')
  g.addColorStop(0.45, '#1a7f9f')
  g.addColorStop(1, '#073047')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Coral bricks: rounded blocks of packed coral, pitted with polyp holes. */
function brickTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#8f3b33'
  ctx.fillRect(0, 0, 128, 128)
  const rand = seededRandom(77)
  const cell = (x: number, y: number, w: number, h: number) => {
    const g = ctx.createLinearGradient(x, y, x + w, y + h)
    g.addColorStop(0, '#ff9a7a')
    g.addColorStop(1, '#d9594a')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 10)
    ctx.fill()
    ctx.fillStyle = 'rgba(110,30,30,0.45)'
    for (let i = 0; i < 7; i++) {
      ctx.beginPath()
      ctx.arc(x + 10 + rand() * (w - 20), y + 10 + rand() * (h - 20), 1.5 + rand() * 2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  cell(0, 0, 64, 64)
  cell(64, 0, 64, 64)
  cell(-32, 64, 64, 64)
  cell(32, 64, 64, 64)
  cell(96, 64, 64, 64)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

function shadowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31)
  g.addColorStop(0, 'rgba(10,25,30,0.85)')
  g.addColorStop(1, 'rgba(10,25,30,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

/** A box whose texture repeats once every `tile` units on each face, rather than stretching. */
function tiledBox(w: number, h: number, d: number, tile = 1): BoxGeometry {
  const geo = new BoxGeometry(w, h, d)
  const uv = geo.getAttribute('uv') as BufferAttribute
  // Faces in order: +x, -x, +y, -y, +z, -z (four corners each).
  const sizes: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i
      uv.setXY(k, (uv.getX(k) * sizes[f][0]) / tile, (uv.getY(k) * sizes[f][1]) / tile)
    }
  }
  return geo
}

/** A sea snail facing left: a soft foot, eye stalks and a striped spiral shell. */
function snailGeometry(variant: number): BufferGeometry {
  const rand = seededRandom(Math.floor(variant * 1e9) + 11)
  const parts: BufferGeometry[] = []
  const footColor = new Color('#d9b98c')
  const foot = new CapsuleGeometry(0.15, 0.52, 4, 10)
  foot.rotateZ(Math.PI / 2)
  foot.scale(1, 0.75, 1)
  foot.translate(-0.02, 0.12, 0)
  parts.push(tint(foot.toNonIndexed(), footColor, rand, 0.05))
  foot.dispose()
  for (const z of [-0.07, 0.07]) {
    const stalk = new CylinderGeometry(0.022, 0.03, 0.24, 5)
    stalk.rotateZ(0.35)
    stalk.translate(-0.36, 0.3, z)
    parts.push(tint(stalk.toNonIndexed(), footColor, rand, 0.05))
    stalk.dispose()
    const eye = new SphereGeometry(0.045, 8, 6)
    eye.translate(-0.41, 0.42, z)
    parts.push(tint(eye.toNonIndexed(), new Color('#1d1a24'), rand, 0))
    eye.dispose()
  }
  // The shell: a ball wound with alternating bands.
  const palettes = [
    ['#e07a5f', '#f2cc8f'],
    ['#3d9970', '#c5e8b7'],
    ['#7b5ea7', '#f3c4fb'],
    ['#e9a23b', '#7a3e1d'],
  ]
  const [a, b] = palettes[Math.floor(rand() * palettes.length)].map((c) => new Color(c))
  const shell = new SphereGeometry(0.29, 16, 12).toNonIndexed()
  shell.scale(1, 1, 0.78)
  const pos = shell.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const c = new Color()
  for (let i = 0; i < pos.count; i += 3) {
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3
    const r = Math.hypot(x, y)
    const angle = Math.atan2(y, x)
    const band = Math.sin(r * 34 + angle * 2) > 0
    c.copy(band ? a : b).multiplyScalar(0.92 + rand() * 0.16)
    for (let j = 0; j < 3; j++) colors.set([c.r, c.g, c.b], (i + j) * 3)
  }
  shell.setAttribute('color', new BufferAttribute(colors, 3))
  shell.deleteAttribute('uv')
  shell.translate(0.06, 0.38, 0)
  parts.push(shell)
  for (const p of parts) p.deleteAttribute('uv')
  const merged = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  merged.computeVertexNormals()
  return merged
}

/** Small reef dressing that sits behind the running line: coral heads and rocks. */
function decorGeometry(seed: number): BufferGeometry {
  const rand = seededRandom(seed)
  const parts: BufferGeometry[] = []
  const rock = lumpy(0.28 + rand() * 0.2, rand, 0.3)
  rock.scale(1.3, 0.6, 1)
  parts.push(tint(rock.toNonIndexed(), ROCK_COLORS[Math.floor(rand() * ROCK_COLORS.length)].clone().multiplyScalar(1.4), rand, 0.14))
  rock.dispose()
  const color = CORAL_COLORS[Math.floor(rand() * CORAL_COLORS.length)]
  for (let i = 0; i < 4; i++) {
    const h = 0.25 + rand() * 0.45
    const stem = new CylinderGeometry(0.04, 0.06, h, 6)
    stem.translate(0, h / 2, 0)
    stem.rotateZ((rand() - 0.5) * 0.8)
    stem.translate((rand() - 0.5) * 0.4, 0.1, (rand() - 0.5) * 0.3)
    parts.push(tint(stem.toNonIndexed(), color, rand, 0.1))
    stem.dispose()
  }
  const merged = mergeGeometries(parts.map((p) => (p.deleteAttribute('uv'), p)))!
  for (const p of parts) p.dispose()
  merged.computeVertexNormals()
  return merged
}

interface Particle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  life: number
}

export function createReefRushScene(canvas: HTMLCanvasElement, options: ReefSceneOptions = {}): ReefScene {
  const low = options.quality === 'low'
  const renderer = new WebGLRenderer({ canvas, antialias: !low, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.08

  const scene = new Scene()
  const water = waterTexture()
  scene.background = water
  scene.fog = new Fog(FOG, 24, 60)
  const pmrem = new PMREMGenerator(renderer)
  const baked = bakedLightTexture('cinematic')
  const env = pmrem.fromEquirectangular(baked)
  baked.dispose()
  pmrem.dispose()
  scene.environment = env.texture

  const camera = new PerspectiveCamera(30, FIELD_W / FIELD_H, 0.1, 120)
  const HALF_FOV = Math.tan((15 * Math.PI) / 180)
  let distance = FIELD_H / 2 / HALF_FOV
  let centerY = FIELD_H / 2 - VIEW_BELOW

  const sun = new DirectionalLight(0xfff6e0, 2.6)
  sun.position.set(-5, 14, 10)
  scene.add(sun, new HemisphereLight(0x9fe6ff, 0x24434a, 1.05))

  /* ── Materials and shared shapes ── */
  const rockMaterial = new MeshStandardMaterial({ color: '#6b7a80', roughness: 0.92, metalness: 0 })
  const sandMaterial = new MeshStandardMaterial({ color: '#e6d3a3', roughness: 1, metalness: 0 })
  const brickTex = brickTexture()
  brickTex.wrapS = brickTex.wrapT = RepeatWrapping
  const brickMaterial = new MeshStandardMaterial({ map: brickTex, roughness: 0.75, metalness: 0 })
  const geodeMaterial = new MeshStandardMaterial({ color: '#4b3470', roughness: 0.6, metalness: 0.05 })
  const spentMaterial = new MeshStandardMaterial({ color: '#3d3a44', roughness: 0.95, metalness: 0 })
  const crystalMaterial = new MeshStandardMaterial({ color: '#c9a6ff', emissive: '#8b5cf6', emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.1, flatShading: true })
  const ventMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 })
  const ventGlowMaterial = new MeshBasicMaterial({ color: '#ff9a4d', transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false, fog: false })
  const decorMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 })
  const snailMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.05 })
  const urchinMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.05 })
  const pearlMaterial = new MeshStandardMaterial({ color: '#fff6ee', emissive: '#ffd6ec', emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.25 })
  const shellMaterial = new MeshStandardMaterial({ color: '#7ff5e6', emissive: '#29d3c2', emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.1 })
  const glowTex = glowTexture()
  const glowMaterials: MeshBasicMaterial[] = []
  const glow = (color: string, size: number, opacity: number) => {
    const material = new MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false })
    glowMaterials.push(material)
    const mesh = new Mesh(glowPlane, material)
    mesh.scale.setScalar(size)
    return mesh
  }
  const glowPlane = new PlaneGeometry(1, 1)

  const shadowTex = shadowTexture()
  const shadowMaterial = new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5, fog: false })
  const shadowGeo = new PlaneGeometry(1, 1)
  shadowGeo.rotateX(-Math.PI / 2)

  const blockGeo = tiledBox(1, 1, 1)
  const crystalGeo = (() => {
    const rand = seededRandom(5)
    const parts: BufferGeometry[] = []
    for (let i = 0; i < 6; i++) {
      const h = 0.18 + rand() * 0.16
      const cone = new ConeGeometry(0.06 + rand() * 0.03, h, 5)
      cone.translate(0, h / 2, 0)
      cone.rotateX(Math.PI / 2 - 0.3 + rand() * 0.6)
      cone.rotateZ((rand() - 0.5) * 1.6)
      cone.translate((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5, 0.5)
      parts.push(cone)
    }
    const merged = mergeGeometries(parts)!
    for (const p of parts) p.dispose()
    return merged
  })()
  const snailGeos = [0.11, 0.37, 0.63, 0.89].map(snailGeometry)
  const urchinGeo = urchinGeometry()
  const pearlGeo = new SphereGeometry(0.19, 16, 12)
  const shellGeo = (() => {
    const geo = new SphereGeometry(0.4, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    geo.scale(1.05, 0.62, 0.85)
    // Ridges across the carapace.
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const k = 1 + Math.cos(x * 22) * 0.035
      pos.setXYZ(i, x * k, pos.getY(i) * k, pos.getZ(i) * k)
    }
    geo.computeVertexNormals()
    return geo
  })()
  const decorGeos = [3, 17, 29, 41].map(decorGeometry)

  /* ── Background ── */
  const rand = seededRandom(20261201)
  const far = new Group()
  const farTiles = [0, 1].map(() => ridge(40, 4.5, rand, new Color('#1f6b86'), -22))
  const mid = new Group()
  const midTiles = [0, 1].map(() => ridge(40, 3, rand, new Color('#195c73'), -12))
  for (const t of farTiles) far.add(t)
  for (const t of midTiles) mid.add(t)
  scene.add(far, mid)

  const rayTex = rayTexture()
  const rays: Mesh[] = []
  for (let i = 0; i < 6; i++) {
    const ray = new Mesh(
      new PlaneGeometry(1.6 + rand() * 1.6, 20),
      new MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.08 + rand() * 0.06, blending: AdditiveBlending, depthWrite: false, fog: false }),
    )
    ray.position.set(-12 + i * 5 + rand(), 9, -7)
    ray.rotation.z = 0.25
    rays.push(ray)
    scene.add(ray)
  }

  const bubbleTex = bubbleTexture()
  const DRIFT = low ? 26 : 44
  const bubbleGeo = new BufferGeometry()
  const bubblePos = new Float32Array(DRIFT * 3)
  const bubbleVel = new Float32Array(DRIFT)
  for (let i = 0; i < DRIFT; i++) {
    bubblePos.set([(rand() - 0.5) * 26, rand() * 12 - 1, -1.5 - rand() * 4], i * 3)
    bubbleVel[i] = 0.4 + rand() * 0.8
  }
  bubbleGeo.setAttribute('position', new BufferAttribute(bubblePos, 3))
  const bubbles = new Points(bubbleGeo, new PointsMaterial({ map: bubbleTex, size: 0.2, transparent: true, depthWrite: false, opacity: 0.75, fog: false }))
  scene.add(bubbles)

  // Sparks: pearl glints, brick chips, shell shards and steam, one pool of coloured points.
  const SPARKS = 120
  const sparkGeo = new BufferGeometry()
  const sparkPos = new Float32Array(SPARKS * 3).fill(-80)
  const sparkColor = new Float32Array(SPARKS * 3)
  const sparks: Particle[] = Array.from({ length: SPARKS }, () => ({ x: 0, y: -80, z: 0, vx: 0, vy: 0, life: 0 }))
  sparkGeo.setAttribute('position', new BufferAttribute(sparkPos, 3))
  sparkGeo.setAttribute('color', new BufferAttribute(sparkColor, 3))
  const sparkMaterial = new PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, fog: false })
  scene.add(new Points(sparkGeo, sparkMaterial))
  let sparkNext = 0
  const burst = (x: number, y: number, count: number, color: string, speed: number, up = 1, gravity = true) => {
    if (options.reducedMotion) count = Math.min(count, 3)
    const c = new Color(color)
    for (let i = 0; i < count; i++) {
      const p = sparks[sparkNext]
      const k = sparkNext
      sparkNext = (sparkNext + 1) % SPARKS
      const a = Math.random() * Math.PI * 2
      p.x = x
      p.y = y
      p.z = 0.3 + (Math.random() - 0.5) * 0.4
      p.vx = Math.cos(a) * speed * (0.4 + Math.random() * 0.6)
      p.vy = Math.abs(Math.sin(a)) * speed * up * (0.5 + Math.random() * 0.7) * (gravity ? 1 : 0.4) + (gravity ? 0 : 1.2)
      p.life = gravity ? 0.5 + Math.random() * 0.3 : 0.6 + Math.random() * 0.5
      sparkColor.set([c.r, c.g, c.b], k * 3)
      ;(p as Particle & { g?: boolean }).g = gravity
    }
    ;(sparkGeo.getAttribute('color') as BufferAttribute).needsUpdate = true
  }

  // A gold post at the furthest the player has run on this device.
  const bestMarker = createBestMarker('post', 4.2)
  bestMarker.group.visible = false
  bestMarker.group.position.z = -1.2
  scene.add(bestMarker.group)
  let bestMetres = 0

  /* ── Painted art, swapped in as it arrives ── */
  const loaded: Texture[] = []
  let backdrop: Mesh | null = null
  let disposed = false
  const loader = new TextureLoader()
  const load = (url: string | undefined, apply: (texture: Texture) => void) => {
    if (!url) return
    loader.load(url, (texture) => {
      if (disposed) {
        texture.dispose()
        return
      }
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      loaded.push(texture)
      apply(texture)
    })
  }
  const paint = (material: MeshStandardMaterial, tint: string) => (t: Texture) => {
    t.wrapS = t.wrapT = RepeatWrapping
    material.map = t
    material.color.set(tint)
    material.needsUpdate = true
  }
  load(options.art?.rock, (t) => {
    t.repeat.set(0.5, 0.5)
    paint(rockMaterial, '#ffffff')(t)
  })
  load(options.art?.sand, (t) => {
    t.repeat.set(0.5, 0.5)
    paint(sandMaterial, '#ffffff')(t)
  })
  load(options.art?.brick, paint(brickMaterial, '#ffffff'))
  load(options.art?.geode, paint(geodeMaterial, '#ffffff'))
  load(options.art?.vent, (t) => {
    t.wrapS = t.wrapT = RepeatWrapping
    ventMaterial.map = t
    ventMaterial.vertexColors = false
    ventMaterial.color.set('#ffffff')
    ventMaterial.needsUpdate = true
  })
  load(options.art?.backdrop, (t) => {
    t.wrapS = RepeatWrapping
    const plane = new Mesh(new PlaneGeometry(110, 36), new MeshBasicMaterial({ map: t, color: new Color(0.86, 0.86, 0.86), fog: false, depthWrite: false }))
    plane.renderOrder = -2
    backdrop = plane
    placeBackdrop()
    scene.add(plane)
    far.visible = false
    mid.visible = false
  })

  /* ── The runner ── */
  let character: Character3D | null = null
  let builtHeight = 1
  const runner = new Group()
  runner.rotation.y = RUN_YAW
  scene.add(runner)
  const runnerShadow = new Mesh(shadowGeo, shadowMaterial)
  runnerShadow.renderOrder = 1
  scene.add(runnerShadow)
  let running = false
  let knock = 0
  let shake = 0
  /** Drawn size, easing between small and big; flickers while it molts or sheds. */
  let size = SMALL_HEIGHT
  let sizeTarget = SMALL_HEIGHT
  let flicker = 0
  let falling = false

  /* ── Blocks and things in the reef ── */
  interface Entry {
    node: Object3D
    /** Extra pieces drawn per frame. */
    crystals?: Mesh
    body?: Mesh
    plume?: Mesh
    glow?: Mesh
    spent?: boolean
    owned: BufferGeometry[]
  }
  const solids = new Map<number, Entry>()
  const things = new Map<number, Entry>()

  const buildSolid = (s: Solid): Entry => {
    const group = new Group()
    const owned: BufferGeometry[] = []
    const entry: Entry = { node: group, owned }
    if (s.kind === 'ground' || s.kind === 'rock') {
      const depth = LEDGE_FRONT - LEDGE_BACK
      const body = tiledBox(s.w, s.h, depth, 2)
      body.translate(s.w / 2, s.h / 2, (LEDGE_FRONT + LEDGE_BACK) / 2)
      owned.push(body)
      group.add(new Mesh(body, rockMaterial))
      // A sandy top, a touch proud of the rock so the edge reads.
      const top = tiledBox(s.w + 0.04, 0.16, depth + 0.04, 2)
      top.translate(s.w / 2, s.h - 0.06, (LEDGE_FRONT + LEDGE_BACK) / 2)
      owned.push(top)
      group.add(new Mesh(top, sandMaterial))
      if (s.kind === 'ground') {
        // Coral heads and rocks along the back of the ledge, well clear of the running line.
        const r = seededRandom(Math.floor(s.variant * 1e9))
        const count = Math.floor(s.w / 3)
        for (let i = 0; i < count; i++) {
          const decor = new Mesh(decorGeos[Math.floor(r() * decorGeos.length)], decorMaterial)
          decor.position.set(0.6 + r() * (s.w - 1.2), s.h, LEDGE_BACK + 0.35 + r() * 0.4)
          decor.rotation.y = r() * Math.PI * 2
          decor.scale.setScalar(0.8 + r() * 0.6)
          group.add(decor)
        }
      }
      group.position.set(s.x, s.y, 0)
    } else if (s.kind === 'brick') {
      const mesh = new Mesh(blockGeo, brickMaterial)
      mesh.position.set(0.5, 0.5, 0)
      group.add(mesh)
      entry.body = mesh
      group.position.set(s.x, s.y, 0)
    } else if (s.kind === 'geode') {
      const mesh = new Mesh(blockGeo, geodeMaterial)
      mesh.position.set(0.5, 0.5, 0)
      const crystals = new Mesh(crystalGeo, crystalMaterial)
      mesh.add(crystals)
      const shine = glow('#b48cff', 1.6, 0.35)
      shine.position.z = 0.6
      mesh.add(shine)
      group.add(mesh)
      entry.body = mesh
      entry.crystals = crystals
      entry.glow = shine
      group.position.set(s.x, s.y, 0)
    } else if (s.kind === 'vent') {
      // A chimney of dark mineral crust with a hot glow in its mouth.
      const r = seededRandom(Math.floor(s.variant * 1e9))
      const geo = new CylinderGeometry(0.7, 0.86, s.h, 10, Math.max(2, Math.round(s.h * 2)), true)
      const pos = geo.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const k = 1 + (r() - 0.5) * 0.12
        pos.setX(i, pos.getX(i) * k)
        pos.setZ(i, pos.getZ(i) * k)
      }
      geo.translate(0, s.h / 2, 0)
      const colored = tint(geo.toNonIndexed(), new Color('#3f3a3e'), r, 0.25)
      owned.push(colored)
      group.add(new Mesh(colored, ventMaterial))
      const lipGeo = new CylinderGeometry(0.8, 0.74, 0.22, 10)
      lipGeo.translate(0, s.h - 0.05, 0)
      const lip = tint(lipGeo.toNonIndexed(), new Color('#57494a'), r, 0.2)
      owned.push(lip)
      group.add(new Mesh(lip, ventMaterial))
      const mouth = new Mesh(new CircleGeometry(0.62, 16), ventGlowMaterial)
      owned.push(mouth.geometry)
      mouth.rotation.x = -Math.PI / 2
      mouth.position.y = s.h + 0.07
      group.add(mouth)
      if (s.steam !== undefined) {
        // A column of steam that rises when it puffs.
        const plumeGeo = new CylinderGeometry(0.75, 0.45, 3.2, 12, 1, true)
        plumeGeo.translate(0, 1.6, 0)
        owned.push(plumeGeo)
        const plume = new Mesh(plumeGeo, new MeshBasicMaterial({ map: glowTex, color: '#e8fbff', transparent: true, opacity: 0, depthWrite: false, fog: false }))
        plume.position.y = s.h
        group.add(plume)
        entry.plume = plume
        const hot = glow('#ffb36b', 2.2, 0.25)
        hot.position.set(0, s.h + 0.2, 0.3)
        group.add(hot)
        entry.glow = hot
      }
      group.position.set(s.x + s.w / 2, s.y, 0)
    }
    scene.add(group)
    return entry
  }

  const buildThing = (t: Thing): Entry => {
    const group = new Group()
    const entry: Entry = { node: group, owned: [] }
    if (t.kind === 'snail') {
      const mesh = new Mesh(snailGeos[Math.floor(t.variant * snailGeos.length)], snailMaterial)
      mesh.scale.setScalar(1.05)
      group.add(mesh)
      entry.body = mesh
    } else if (t.kind === 'urchin') {
      const mesh = new Mesh(urchinGeo, urchinMaterial)
      mesh.scale.setScalar(1.3)
      mesh.rotation.y = t.variant * 6
      group.add(mesh)
    } else if (t.kind === 'pearl') {
      const mesh = new Mesh(pearlGeo, pearlMaterial)
      mesh.position.y = t.h / 2
      group.add(mesh)
      entry.body = mesh
      const shine = glow('#fff0f8', 0.9, 0.35)
      shine.position.set(0, t.h / 2, 0.25)
      group.add(shine)
    } else {
      const mesh = new Mesh(shellGeo, shellMaterial)
      mesh.position.y = 0.05
      group.add(mesh)
      entry.body = mesh
      const shine = glow('#7ff5e6', 1.9, 0.6)
      shine.position.set(0, 0.3, 0.3)
      group.add(shine)
      entry.glow = shine
    }
    if (t.kind === 'snail' || t.kind === 'urchin') {
      const shadow = new Mesh(shadowGeo, shadowMaterial)
      shadow.scale.set(t.w + 0.3, 1, 0.5)
      shadow.position.y = 0.015
      shadow.renderOrder = 1
      group.add(shadow)
    }
    scene.add(group)
    return entry
  }

  const freeEntry = (entry: Entry) => {
    entry.node.removeFromParent()
    for (const g of entry.owned) g.dispose()
    entry.node.traverse((n) => {
      const m = (n as Mesh).material as Material | undefined
      if (m && glowMaterials.includes(m as MeshBasicMaterial)) {
        glowMaterials.splice(glowMaterials.indexOf(m as MeshBasicMaterial), 1)
        m.dispose()
      }
    })
    if (entry.plume) (entry.plume.material as Material).dispose()
  }

  function placeBackdrop() {
    if (!backdrop) return
    const back = 40
    const k = (distance + back) / (FIELD_H / 2 / HALF_FOV + back)
    backdrop.scale.set(k, k, 1)
    // The painting's floor line sits a little below the reef top, as seen from the camera.
    const floorAt = centerY - (centerY + 1.2) * ((distance + back) / distance)
    backdrop.position.set(0, floorAt + 18 * k * 0.92, -back)
  }

  const resize = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    // The whole field always shows. A tall screen backs off until the width fits and keeps the reef
    // low, showing more water above.
    const viewH = Math.max(FIELD_H, FIELD_W / camera.aspect)
    distance = viewH / 2 / HALF_FOV
    centerY = viewH / 2 - VIEW_BELOW
    if (scene.fog instanceof Fog) {
      scene.fog.near = distance + 6
      scene.fog.far = distance + 44
    }
    placeBackdrop()
  }
  resize()

  const onLost = (event: Event) => {
    event.preventDefault()
    options.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const wrap = (tiles: Object3D[], width: number, offset: number, camX: number) => {
    const shift = ((offset % width) + width) % width
    tiles[0].position.x = camX - shift
    tiles[1].position.x = camX - shift + width
  }

  /** The top of whatever is under x at or below y (for the runner's shadow). */
  const floorUnder = (state: ReefState, x: number, y: number): number | null => {
    let top: number | null = null
    for (const s of state.solids) {
      if (s.broken || x < s.x - 0.2 || x > s.x + s.w + 0.2) continue
      const t = s.y + s.h
      if (t <= y + 0.01 && (top === null || t > top)) top = t
    }
    return top
  }

  return {
    setLook(look) {
      if (character) {
        character.root.removeFromParent()
        character.dispose()
      }
      const built = low ? withLoftDetail(0.8, () => buildCharacter({ ...look, pose: 'rest' })) : buildCharacter({ ...look, pose: 'rest' })
      character = built
      builtHeight = built.height
      built.root.traverse((node) => {
        const material = (node as Mesh).material as Material | Material[] | undefined
        for (const m of Array.isArray(material) ? material : material ? [material] : []) m.dithering = true
      })
      runner.add(built.root)
      built.bake(renderer, low ? { directions: 24, size: 384 } : undefined)
      running = false
    },
    draw(state, dt, time) {
      const camX = state.camX
      const motion = !options.reducedMotion

      // Blocks: build new ones, animate, free the ones left behind.
      const live = new Set<number>()
      for (const s of state.solids) {
        if (s.broken) continue
        live.add(s.id)
        let entry = solids.get(s.id)
        if (!entry) {
          entry = buildSolid(s)
          solids.set(s.id, entry)
        }
        if (entry.body) {
          // Bumped from below: hops up and settles.
          const bump = s.bump > 0 ? Math.sin((1 - s.bump / 0.2) * Math.PI) * 0.22 : 0
          entry.body.position.y = 0.5 + bump
        }
        if (s.kind === 'geode' && entry.crystals) {
          if (s.spent && !entry.spent) {
            entry.spent = true
            entry.body!.material = spentMaterial
            entry.crystals.visible = false
            if (entry.glow) entry.glow.visible = false
          }
          if (!s.spent && entry.glow && motion) (entry.glow.material as MeshBasicMaterial).opacity = 0.28 + 0.12 * Math.sin(time * 3 + s.variant * 7)
        }
        if (s.kind === 'vent' && entry.plume) {
          const phase = (state.time + (s.steam ?? 0)) % STEAM_PERIOD
          const on = phase < STEAM_ON
          // Glows hotter just before it puffs, so a rider can time it.
          const warm = phase > STEAM_PERIOD - 0.6 ? (phase - (STEAM_PERIOD - 0.6)) / 0.6 : on ? 1 - phase / STEAM_ON : 0
          ;(entry.glow!.material as MeshBasicMaterial).opacity = 0.15 + 0.55 * warm
          const plume = entry.plume.material as MeshBasicMaterial
          plume.opacity += ((on ? 0.38 : 0) - plume.opacity) * Math.min(1, dt * 12)
          entry.plume.scale.set(1, on ? 0.6 + 0.4 * Math.min(1, phase / 0.15) : 1, 1)
          if (on && motion && Math.random() < dt * 22) burst(s.x + s.w / 2 + (Math.random() - 0.5) * 0.8, s.y + s.h + 0.2, 1, '#e8fbff', 1.2, 1, false)
        }
      }
      for (const [id, entry] of solids) {
        if (live.has(id)) continue
        freeEntry(entry)
        solids.delete(id)
      }

      const liveThings = new Set<number>()
      for (const t of state.things) {
        if (t.gone) continue
        liveThings.add(t.id)
        let entry = things.get(t.id)
        if (!entry) {
          entry = buildThing(t)
          things.set(t.id, entry)
        }
        entry.node.position.set(t.x, t.y, 0)
        if (t.kind === 'snail' && entry.body) {
          if (t.squashed !== undefined) entry.body.scale.set(1.25, 0.3, 1.15)
          else {
            entry.body.scale.set(1.05, 1.05 + (motion ? Math.sin(time * 6 + t.variant * 9) * 0.03 : 0), 1.05)
            entry.body.rotation.y = t.vx > 0 ? Math.PI : 0
          }
        } else if (t.kind === 'pearl' && entry.body && motion) {
          entry.body.position.y = t.h / 2 + Math.sin(time * 2.5 + t.variant * 9) * 0.06
        } else if (t.kind === 'shell' && entry.body) {
          entry.body.rotation.y = time * 2
          entry.body.position.y = 0.05 + (t.grounded && motion ? Math.abs(Math.sin(time * 4)) * 0.12 : 0)
          if (entry.glow && motion) (entry.glow.material as MeshBasicMaterial).opacity = 0.45 + 0.2 * Math.sin(time * 6)
        }
      }
      for (const [id, entry] of things) {
        if (liveThings.has(id)) continue
        // Picked up or stomped away: a little burst where it was.
        const node = entry.node
        const pos = node.position
        const thing = (entry.body?.material ?? null) as Material | null
        if (pos.x < camX - FIELD_W / 2 - 0.5) {
          // Scrolled away behind: nothing to show.
        } else if (thing === pearlMaterial) burst(pos.x, pos.y + 0.25, 7, '#fff3fa', 2.2, 1, false)
        else if (thing === shellMaterial) burst(pos.x, pos.y + 0.3, 14, '#7ff5e6', 3, 1, false)
        else if (thing === snailMaterial) burst(pos.x, pos.y + 0.1, 6, '#f2e6c9', 1.6)
        freeEntry(entry)
        things.delete(id)
      }

      // Background.
      wrap(midTiles, 40, camX * 0.45, camX)
      wrap(farTiles, 40, camX * 0.2, camX)
      if (backdrop) {
        backdrop.position.x = camX
        ;((backdrop.material as MeshBasicMaterial).map as Texture).offset.x = (camX * 0.0035) % 1
      }
      for (const [i, ray] of rays.entries()) {
        ray.position.x = camX - 12 + i * 5 - ((camX * 0.1) % 5)
        ray.rotation.z = 0.25 + Math.sin(time * 0.3 + i) * 0.04
      }
      const bpos = bubbleGeo.getAttribute('position') as BufferAttribute
      for (let i = 0; i < DRIFT; i++) {
        let y = bpos.getY(i) + bubbleVel[i] * dt
        let x = bpos.getX(i)
        if (y > 12) y = -1.5
        if (x < camX - 13) x += 26
        if (x > camX + 13) x -= 26
        bpos.setXY(i, x, y)
      }
      bpos.needsUpdate = true

      for (let i = 0; i < SPARKS; i++) {
        const p = sparks[i] as Particle & { g?: boolean }
        if (p.life <= 0) continue
        p.life -= dt
        if (p.g) p.vy -= 9 * dt
        else p.vx *= Math.exp(-dt * 3)
        p.x += p.vx * dt
        p.y += p.vy * dt
        sparkPos.set(p.life > 0 ? [p.x, p.y, p.z] : [0, -80, 0], i * 3)
      }
      ;(sparkGeo.getAttribute('position') as BufferAttribute).needsUpdate = true

      // The furthest-run post.
      const bestX = PLAYER_X + bestMetres
      bestMarker.group.visible = bestMetres > 0 && Math.abs(bestX - camX) < FIELD_W
      bestMarker.group.position.x = bestX
      const floor = floorUnder(state, bestX + 0.01, 50)
      bestMarker.group.position.y = floor ?? 0
      if (state.phase === 'ready') bestMarker.reset()
      else if (bestMetres > 0 && camX >= bestMetres) bestMarker.pass()
      bestMarker.update(dt, time)

      // The runner.
      const playing = state.phase === 'playing'
      if (character) {
        if (playing && !running) {
          running = true
          character.setRun(true, 1)
        }
        if (playing) character.setRun(true, 1 + (state.speed - SPEED_START) / (SPEED_MAX - SPEED_START))
        const fallNow = state.phase === 'dead' ? state.cause === 'pit' : !state.grounded && state.vy < -9 && state.y < 0
        if (fallNow !== falling) {
          falling = fallNow
          character.setFall(fallNow)
        }
        character.update(dt, time, motion)
      }
      // Size: eases to small or big; a molt or shed flickers between the two first.
      sizeTarget = state.big ? BIG_HEIGHT : SMALL_HEIGHT
      if (flicker > 0) {
        flicker = Math.max(0, flicker - dt)
        size = Math.floor(flicker * 14) % 2 === 0 ? BIG_HEIGHT * 0.82 : SMALL_HEIGHT * 1.1
        if (flicker === 0) size = sizeTarget
      } else size += (sizeTarget - size) * Math.min(1, dt * 14)
      if (character) runner.scale.setScalar(size / builtHeight)
      // Knocked back on a hit: tips over backwards as it falls away.
      const wantKnock = state.phase === 'dead' && state.cause !== 'pit' ? 1.1 : 0
      knock += (wantKnock - knock) * Math.min(1, dt * 8)
      runner.position.set(state.x, state.y, 0)
      runner.rotation.set(0, RUN_YAW, 0)
      runner.rotateOnWorldAxis(Z_AXIS, knock)
      // Blinks through its grace after shedding.
      runner.visible = state.grace <= 0 || Math.floor(time * 16) % 2 === 0
      const under = state.phase === 'dead' ? null : floorUnder(state, state.x, state.y)
      runnerShadow.visible = under !== null
      if (under !== null) {
        const lift = Math.max(0, 1 - (state.y - under) / 3)
        runnerShadow.position.set(state.x, under + 0.02, 0)
        const w = (size / SMALL_HEIGHT) * 0.75 * (0.5 + 0.5 * lift)
        runnerShadow.scale.set(w, 1, w * 0.5)
      }

      const camXOffset = camX
      if (shake > 0 && motion) {
        shake = Math.max(0, shake - dt)
        const s = shake * 0.3
        camera.position.set(camXOffset + Math.sin(time * 70) * s, centerY + Math.cos(time * 63) * s, distance)
      } else camera.position.set(camXOffset, centerY, distance)
      camera.lookAt(camera.position.x, centerY, 0)
      renderer.render(scene, camera)
    },
    jump() {
      character?.leap()
    },
    land() {
      character?.land()
      burst(runner.position.x, runner.position.y + 0.05, 5, '#f0e2bd', 1.4)
    },
    bonk() {
      character?.bonk()
      shake = Math.max(shake, 0.08)
      burst(runner.position.x, runner.position.y + size, 6, '#ffb59e', 2.2)
    },
    stomp() {
      character?.bounce(1)
      shake = Math.max(shake, 0.06)
    },
    launch() {
      character?.bounce(2.2)
    },
    grow() {
      sizeTarget = BIG_HEIGHT
      flicker = 0.6
      character?.react('celebrate')
      burst(runner.position.x, runner.position.y + 0.8, 18, '#7ff5e6', 3.2, 1, false)
    },
    shed() {
      sizeTarget = SMALL_HEIGHT
      flicker = 0.5
      shake = 0.2
      // Pieces of the old shell fly off.
      burst(runner.position.x, runner.position.y + 0.9, 16, '#e07a5f', 3.5)
    },
    crash() {
      character?.tumble()
      running = false
      shake = 0.3
    },
    setBest(next) {
      bestMetres = next
    },
    reset() {
      running = false
      knock = 0
      falling = false
      sizeTarget = SMALL_HEIGHT
      size = SMALL_HEIGHT
      flicker = 0
      runner.visible = true
      character?.setRun(false)
      character?.setFall(false)
      character?.setPose('rest')
      for (const entry of solids.values()) freeEntry(entry)
      solids.clear()
      for (const entry of things.values()) freeEntry(entry)
      things.clear()
      for (const p of sparks) p.life = 0
    },
    resize,
    dispose() {
      disposed = true
      for (const t of loaded) t.dispose()
      canvas.removeEventListener('webglcontextlost', onLost)
      character?.dispose()
      for (const entry of solids.values()) freeEntry(entry)
      for (const entry of things.values()) freeEntry(entry)
      const shared = new Set<BufferGeometry>([blockGeo, crystalGeo, urchinGeo, pearlGeo, shellGeo, shadowGeo, glowPlane, ...snailGeos, ...decorGeos])
      scene.traverse((node) => {
        const mesh = node as Mesh
        if ((mesh.isMesh || (node as Points).isPoints) && !shared.has(mesh.geometry)) {
          mesh.geometry?.dispose()
          const material = mesh.material as Material | Material[]
          for (const m of Array.isArray(material) ? material : [material]) m?.dispose()
        }
      })
      for (const g of shared) g.dispose()
      for (const m of glowMaterials) m.dispose()
      bestMarker.dispose()
      for (const m of [
        rockMaterial,
        sandMaterial,
        brickMaterial,
        geodeMaterial,
        spentMaterial,
        crystalMaterial,
        ventMaterial,
        ventGlowMaterial,
        decorMaterial,
        snailMaterial,
        urchinMaterial,
        pearlMaterial,
        shellMaterial,
        shadowMaterial,
        sparkMaterial,
      ])
        m.dispose()
      brickTex.dispose()
      glowTex.dispose()
      shadowTex.dispose()
      water.dispose()
      rayTex.dispose()
      bubbleTex.dispose()
      env.dispose()
      renderer.dispose()
    },
  }
}
