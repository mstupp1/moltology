/**
 * Reef Rush's picture: the player's own 3D character running a sunlit reef, over sandy ledges, coral
 * bricks, crystal geodes and smoking vents, past snails and urchins. Reads the sim state
 * (reef-rush-sim.ts) each frame; owns nothing about the rules. The world stands still here and the
 * camera runs along it.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MirroredRepeatWrapping,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { Material, MeshStandardMaterial, Texture } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Character3D } from '../avatar3d/character'
import { createArcadeStage, createContactShadows, createShake, glowTexture, gradientTexture, HALF_FOV, type ArcadeScene, type ArcadeSceneOptions } from './arcade-stage'
import { anemone, branchCoral, brainCoral, CORALS, fish, join, kelp, paint, scatter, seagrass, snail, STONE, stone, tubeSponge, wrapped, type Placement } from './reef-kit'
import { seededRandom } from './riptide-sim'
import { BIG_H, FIELD_H, FIELD_W, PLAYER_X, POINTS, SPEED_MAX, SPEED_START, STEAM_ON, STEAM_PERIOD, type ReefState, type Solid, type Thing } from './reef-rush-sim'
import { createBestMarker, labelTexture, urchinGeometry } from './scene-kit'
import { createDrift, createPulses, createRays, createSparks, createSurface, waterMaterial } from './water'

export interface ReefSceneOptions extends ArcadeSceneOptions {
  /** Painted art (bucket URLs). The scene has its own colours until it arrives. */
  art?: { backdrop?: string; ledge?: string; rock?: string; brick?: string; geode?: string; vent?: string }
}

export interface ReefScene extends ArcadeScene<ReefState> {
  jump: () => void
  land: () => void
  /** Hit a block from below; `broke` if it was a brick that gave way. */
  bonk: (broke: boolean) => void
  stomp: () => void
  launch: () => void
  grow: () => void
  shed: () => void
  crash: () => void
  /** The furthest the player has run, in metres: a gold post stands there. */
  setBest: (metres: number) => void
}

/** How tall the runner is drawn, small and molted big (its hit boxes are SMALL_H and BIG_H). */
const SMALL_HEIGHT = 1.08
const BIG_HEIGHT = BIG_H * 1.1
/** Turned most of the way toward where it runs, so the face still shows. */
const RUN_YAW = 1.05
/** How far below the reef top the view reaches (pits read as drops into dark water). */
const VIEW_BELOW = 1.7
/** On a tall phone, how much reef shows behind the runner (more when a wall holds it back). */
const BEHIND_ON_PHONE = 1.5
/** Back and front edges of the reef ledges, and how far down they are drawn. */
const LEDGE_BACK = -1.9
const LEDGE_FRONT = 0.75
const LEDGE_DEEP = 13
/** Width of the scenery that repeats behind the reef. */
const STRIP = 44
const Z_AXIS = new Vector3(0, 0, 1)

/** The middle of a ledge, one unit wide and stretched to fit: flat top, rounded lip, sheer front. */
function ledgeGeometry(): BufferGeometry {
  const round = 0.17
  const profile: [number, number, number, number][] = [
    // z, y and the way it faces (z, y).
    [LEDGE_BACK, 0, 0, 1],
    [LEDGE_FRONT - round, 0, 0, 1],
  ]
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    profile.push([LEDGE_FRONT - round + Math.sin(a) * round, -round + Math.cos(a) * round, Math.sin(a), Math.cos(a)])
  }
  profile.push([LEDGE_FRONT, -round, 1, 0], [LEDGE_FRONT, -LEDGE_DEEP, 1, 0])
  const position: number[] = []
  const normal: number[] = []
  const index: number[] = []
  profile.forEach(([z, y, nz, ny], i) => {
    position.push(0, y, z, 1, y, z)
    normal.push(0, ny, nz, 0, ny, nz)
    if (i > 0) {
      const k = i * 2
      index.push(k - 2, k, k - 1, k - 1, k, k + 1)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(profile.length * 4), 2))
  g.setIndex(index)
  return g
}

/** A block of rock with rounded edges and its top at y = 0. */
const block = (w: number, h: number, back: number, front: number, round: number) =>
  new RoundedBoxGeometry(w, h, front - back, 4, round).translate(0, -h / 2, (front + back) / 2)

/** A cluster of crystals growing out of a face at z = 0 toward +z. */
function crystals(rand: () => number): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 9; i++) {
    const size = i === 0 ? 1 : 0.45 + rand() * 0.4
    const h = 0.34 * size
    const r = 0.085 * size
    const shard = new LatheGeometry([new Vector2(r * 0.8, 0), new Vector2(r, h * 0.65), new Vector2(0, h)], 6)
    const flat = shard.toNonIndexed()
    flat.computeVertexNormals()
    shard.dispose()
    flat.rotateX(Math.PI / 2 - (rand() - 0.5) * 0.9)
    flat.rotateZ((rand() - 0.5) * 1.4)
    const a = (i / 8) * Math.PI * 2
    const out = i === 0 ? 0 : 0.14 + rand() * 0.12
    flat.translate(Math.cos(a) * out, Math.sin(a) * out, -0.03)
    parts.push(paint(flat, (p, _n, c) => c.set('#8a4dff').lerp(new Color('#f3e6ff'), Math.min(1, Math.max(0, p.z * 3.2)))))
  }
  return join(parts)
}

/** A chimney of mineral crust with a flared lip, its top at y = 0, 1.6 wide. */
function chimney(rand: () => number): BufferGeometry {
  const profile = [
    [0.5, -0.24],
    [0.6, -0.05],
    [0.72, 0],
    [0.8, -0.07],
    [0.79, -0.22],
    [0.69, -0.36],
    [0.68, -0.8],
    [0.73, -1.4],
    [0.78, -2],
    [0.84, -2.7],
  ].map(([x, y]) => new Vector2(x, y))
  const smooth: Vector2[] = []
  for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < 3; k++) smooth.push(profile[i].clone().lerp(profile[i + 1], k / 3))
  smooth.push(profile[profile.length - 1])
  const g = new LatheGeometry(smooth.reverse(), 30)
  const p = g.getAttribute('position')
  const seed = rand() * 9
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i))
    const y = p.getY(i)
    const k = 1 + 0.045 * Math.sin(a * 5 + y * 2 + seed) + 0.03 * Math.sin(a * 9 - y * 5)
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k * 0.78)
  }
  g.computeVertexNormals()
  return paint(g, (v, _n, out) => out.set('#ffffff').multiplyScalar(Math.hypot(v.x, v.z) < 0.56 && v.y > -0.3 ? 0.35 : 0.75 + 0.25 * Math.min(1, 1 + v.y * 0.4)))
}

/** The fresh shell that molts the runner bigger: a ridged, rounded carapace. */
function freshShell(): BufferGeometry {
  const g = new SphereGeometry(0.42, 40, 18, 0, Math.PI * 2, 0, Math.PI * 0.55)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const k = 1 + Math.cos(x * 26) * 0.045
    p.setXYZ(i, x * k * 1.08, p.getY(i) * k * 0.78, p.getZ(i) * k * 0.9)
  }
  g.computeVertexNormals()
  return paint(g, (v, _n, out) => out.set('#149e92').lerp(new Color('#8df0df'), Math.min(1, Math.max(0, v.y * 1.8 + 0.3 * Math.cos(v.x * 26)))))
}

type Block = 'mid' | 'end' | 'step' | 'slab' | 'brick' | 'geode' | 'spent' | 'crystals'
type Growth = 'coral' | 'coral2' | 'fan' | 'brain' | 'sponge' | 'anemone' | 'grass' | 'pebble' | 'hang'

export function createReefRushScene(canvas: HTMLCanvasElement, options: ReefSceneOptions = {}): ReefScene {
  const sun = new DirectionalLight(0xfff3d6, 3)
  const stage = createArcadeStage(canvas, options, { fog: new Color('#3aa9c4'), exposure: 1.1, sun })
  const { scene, camera, clock, low, motion } = stage
  scene.background = stage.own(
    gradientTexture([
      [0, '#6fdcf0'],
      [0.5, '#2ba3c4'],
      [1, '#0b4a68'],
    ]),
  )
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 9, bottom: -8, near: 4, far: 42 })
  const rim = new DirectionalLight(0x9cecff, 1.3)
  scene.add(sun, sun.target, rim, rim.target, new HemisphereLight(0xb8efff, 0x5a5146, 1.25))

  const rand = seededRandom(20261201)
  const own = <T extends Material>(m: T) => stage.own(m)
  const ledge = own(waterMaterial(clock, { color: '#b9a888', triplanar: 0.36, world: true, ledge: { sand: '#ffdf9e', deep: '#0b3247' }, caustics: 0.42, roughness: 0.95 }))
  const brick = own(waterMaterial(clock, { color: '#f0806a', caustics: 0.3, roughness: 0.75, rim: { color: '#ffd9c4', strength: 0.5 } }))
  const geode = own(waterMaterial(clock, { color: '#6a48a8', caustics: 0.3, roughness: 0.5, rim: { color: '#d9b8ff', strength: 0.9 } }))
  const spent = own(waterMaterial(clock, { color: '#6d6a78', caustics: 0.3, roughness: 0.95 }))
  const crystal = own(waterMaterial(clock, { vertexColors: true, emissive: '#7c3aed', emissiveIntensity: 0.7, caustics: 0, roughness: 0.12, rim: { color: '#f1e2ff', strength: 1.2 } }))
  const crust = own(waterMaterial(clock, { color: '#6b5148', vertexColors: true, triplanar: 0.6, ember: 1.5, caustics: 0.25, roughness: 0.95, rim: { color: '#ffb98a', strength: 0.5 }, side: DoubleSide }))
  const growth = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.65, side: DoubleSide }))
  const weed = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.8, side: DoubleSide, sway: motion ? { amount: 0.16, speed: 1.4 } : undefined }))
  const hanging = own(waterMaterial(clock, { vertexColors: true, caustics: 0.25, roughness: 0.8, side: DoubleSide, sway: motion ? { amount: 0.16, speed: 1.4, hang: true } : undefined }))
  const rock = own(waterMaterial(clock, { vertexColors: true, triplanar: 0.42, caustics: 0.5, settled: { color: '#7fae5c', amount: 0.55 }, roughness: 0.95 }))
  const snailSkin = own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.5, rim: { color: '#fff0d2', strength: 0.25 } }))
  const spines = own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.4, rim: { color: '#ff9cf2', strength: 0.9 } }))
  const pearl = own(waterMaterial(clock, { color: '#e2a9c6', emissive: '#ff9fd0', emissiveIntensity: 0.16, roughness: 0.16, caustics: 0, rim: { color: '#fff4fb', strength: 0.55 } }))
  const fresh = own(waterMaterial(clock, { vertexColors: true, emissive: '#0f9c8e', emissiveIntensity: 0.3, roughness: 0.25, caustics: 0.15, side: DoubleSide, rim: { color: '#eafffb', strength: 0.55 } }))
  const glowMap = stage.own(glowTexture())
  const glowOf = (color: string, opacity: number) => own(new MeshBasicMaterial({ map: glowMap, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false }))
  const glowPlane = stage.own(new PlaneGeometry(1, 1))

  /* ── The reef itself: every block and plant is a copy of a shared shape ── */
  const at = new Object3D()
  interface Layer {
    mesh: InstancedMesh
    n: number
  }
  const layer = (g: BufferGeometry, m: Material, count: number, shadows = !low): Layer => {
    const mesh = new InstancedMesh(g, m, count)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = shadows
    scene.add(mesh)
    return { mesh, n: 0 }
  }
  const put = (l: Layer, x: number, y: number, z: number, size = 1, { wide = size, turn = 0, tip = 0, lean = 0 } = {}) => {
    if (l.n >= l.mesh.instanceMatrix.count) return
    at.position.set(x, y, z)
    at.rotation.set(lean, turn, tip, 'ZXY')
    at.scale.set(wide, size, size)
    at.updateMatrix()
    l.mesh.setMatrixAt(l.n++, at.matrix)
  }
  const begin = (set: Record<string, Layer>) => {
    for (const l of Object.values(set)) l.n = 0
  }
  const finish = (set: Record<string, Layer>) => {
    for (const { mesh, n } of Object.values(set)) {
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  const slab = join([
    block(3, 0.62, LEDGE_BACK + 0.4, LEDGE_FRONT - 0.05, 0.18),
    stone(0.9, rand, { squash: 0.55, detail: 3 }).translate(-0.6, -0.62, -0.3),
    stone(0.8, rand, { squash: 0.6, detail: 3 }).translate(0.65, -0.6, -0.4),
  ])
  const blocks: Record<Block, Layer> = {
    mid: layer(ledgeGeometry(), ledge, 24),
    end: layer(block(1.2, LEDGE_DEEP, LEDGE_BACK, LEDGE_FRONT, 0.17), ledge, 40),
    step: layer(block(1, 4.6, LEDGE_BACK + 0.12, LEDGE_FRONT - 0.07, 0.12), ledge, 40),
    slab: layer(slab, ledge, 6),
    brick: layer(new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.09), brick, 40),
    geode: layer(new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.09), geode, 12),
    spent: layer(new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.09), spent, 12),
    crystals: layer(crystals(rand), crystal, 12),
  }
  const seaweed = seagrass(0.8, rand, '#1f6b52', '#a5dd7a')
  const growths: Record<Growth, Layer> = {
    coral: layer(branchCoral(0.75, rand, CORALS[0]), growth, 40),
    coral2: layer(branchCoral(0.7, rand, CORALS[2]), growth, 40),
    fan: layer(branchCoral(1, rand, CORALS[3], { fan: true, depth: 4 }), growth, 30),
    brain: layer(brainCoral(0.3, rand, CORALS[1]), growth, 40),
    sponge: layer(tubeSponge(0.62, rand, CORALS[4]), growth, 40),
    anemone: layer(anemone(0.22, rand, CORALS[5]), weed, 40, false),
    grass: layer(seaweed, weed, 90, false),
    pebble: layer(stone(0.13, rand, { detail: 2, squash: 0.6, color: '#c9b48c' }), growth, 60),
    hang: layer(seaweed.clone().rotateX(Math.PI), hanging, 60, false),
  }
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01
  const isBlock = (s: Solid) => s.kind === 'brick' || s.kind === 'geode'
  /** Lay out everything that stands still: ledges and what grows on them. */
  const layReef = (state: ReefState) => {
    begin(growths)
    for (const name of ['mid', 'end', 'step', 'slab'] as const) blocks[name].n = 0
    const grounds = state.solids.filter((s) => s.kind === 'ground')
    for (const s of state.solids) {
      const top = s.y + s.h
      if (s.kind === 'rock') {
        if (s.w > 1.5) put(blocks.slab, s.x + s.w / 2, top, 0)
        else put(blocks.step, s.x + 0.5, top, 0)
        if (s.w > 1.5) for (let i = 0; i < 4; i++) put(growths.hang, s.x + 0.3 + i * 0.8, top - 0.45, LEDGE_FRONT - 0.12, 0.5 + 0.3 * ((s.variant * (i + 3) * 7) % 1), { turn: i })
        continue
      }
      if (s.kind !== 'ground') continue
      const openLeft = !grounds.some((o) => o !== s && near(o.x + o.w, s.x))
      const openRight = !grounds.some((o) => o !== s && near(o.x, s.x + s.w))
      const from = s.x + (openLeft ? 0.35 : 0)
      const to = s.x + s.w - (openRight ? 0.35 : 0)
      put(blocks.mid, from, top, 0, 1, { wide: to - from })
      if (openLeft) put(blocks.end, s.x + 0.6, top, 0)
      if (openRight) put(blocks.end, s.x + s.w - 0.6, top, 0)

      // Growth along the back of the ledge and over its front lip, well clear of the running line.
      const r = seededRandom(Math.floor(s.variant * 1e9))
      const back = Math.ceil(s.w / 1.15)
      for (let i = 0; i < back; i++) {
        const x = s.x + 0.35 + ((i + r()) / back) * (s.w - 0.7)
        const z = LEDGE_BACK + 0.2 + r() * 0.5
        const size = 0.7 + r() * 0.6
        const turn = r() * Math.PI * 2
        const pick = r()
        if (pick < 0.17) put(growths.coral, x, top, z, size, { turn })
        else if (pick < 0.31) put(growths.coral2, x, top, z, size, { turn })
        else if (pick < 0.42) put(growths.fan, x, top, z, size, { turn: (r() - 0.5) * 0.9 })
        else if (pick < 0.54) put(growths.brain, x, top, z, size, { turn })
        else if (pick < 0.66) put(growths.sponge, x, top, z, size, { turn })
        else if (pick < 0.74) put(growths.anemone, x, top, z, size, { turn })
        else put(growths.grass, x, top, z, size, { turn })
      }
      for (let i = 0; i < s.w * 0.45; i++) put(growths.pebble, s.x + 0.3 + r() * (s.w - 0.6), top, LEDGE_BACK + 0.5 + r() * 2, 0.5 + r() * 0.7, { turn: r() * 6 })
      for (let i = 0; i < s.w * 0.55; i++) {
        const x = s.x + 0.3 + r() * (s.w - 0.6)
        if (r() < 0.55) put(growths.hang, x, top - 0.12 - r() * 0.2, LEDGE_FRONT + 0.01, 0.45 + r() * 0.45, { turn: r() * 6 })
        else put(r() < 0.5 ? growths.brain : growths.sponge, x, top - 0.7 - r() * 1.6, LEDGE_FRONT - 0.04, 0.4 + r() * 0.4, { lean: 1.1, tip: (r() - 0.5) * 0.6 })
      }
    }
    finish(growths)
    finish({ a: blocks.mid, b: blocks.end, c: blocks.step, d: blocks.slab })
  }
  /** Bricks and geodes hop when bumped, so they are laid out every frame. */
  const layBlocks = (state: ReefState, time: number) => {
    for (const name of ['brick', 'geode', 'spent', 'crystals'] as const) blocks[name].n = 0
    for (const s of state.solids) {
      if (!isBlock(s) || s.broken) continue
      const t = s.bump > 0 ? 1 - s.bump / 0.2 : 1
      const hop = s.bump > 0 ? Math.sin(t * Math.PI) * 0.24 : 0
      const size = 1 + (s.bump > 0 ? Math.sin(t * Math.PI) * 0.08 : 0)
      const x = s.x + 0.5
      const y = s.y + 0.5 + hop
      if (s.kind === 'brick') put(blocks.brick, x, y, 0, size)
      else if (s.spent) put(blocks.spent, x, y, 0, size)
      else {
        put(blocks.geode, x, y, 0, size)
        const shine = motion ? 1 + 0.06 * Math.sin(time * 3.4 + s.variant * 7) : 1
        put(blocks.crystals, x, y, 0.49, size * shine)
      }
    }
    finish({ a: blocks.brick, b: blocks.geode, c: blocks.spent, d: blocks.crystals })
  }
  let laid = ''

  /* ── Behind the reef: a deep drop, then mounds of rock and coral in the haze ── */
  const drop = new Mesh(
    new PlaneGeometry(1, 16),
    own(
      new MeshBasicMaterial({
        map: stage.own(
          gradientTexture([
            [0, 'rgba(10,70,98,0)'],
            [0.03, 'rgba(9,62,88,0.7)'],
            [0.08, 'rgba(6,46,69,1)'],
            [0.5, 'rgba(3,20,34,1)'],
            [1, 'rgba(2,14,26,1)'],
          ]),
        ),
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    ),
  )
  drop.renderOrder = -1
  scene.add(drop)
  const strip = new Group()
  scene.add(strip)
  const spread = (count: number, front: number, deep: number, place: () => Partial<Placement> = () => ({})): Placement[] =>
    Array.from({ length: count }, (_, i) => ({
      x: ((i + 0.15 + rand() * 0.7) / count) * STRIP - STRIP / 2,
      y: -1.4,
      z: front - rand() * deep,
      turn: rand() * Math.PI * 2,
      scale: 0.8 + rand() * 0.6,
      ...place(),
    }))
  const lay = (g: BufferGeometry, m: Material, places: Placement[]) => strip.add(scatter(g, m, places, { repeat: STRIP }))
  lay(stone(1.7, rand, { squash: 0.8, color: STONE[1] }), rock, spread(11, -6, 5, () => ({ y: -1.6, scale: 0.8 + rand() * 0.8 })))
  lay(branchCoral(2.2, rand, CORALS[0]), growth, spread(7, -5, 4))
  lay(branchCoral(2.6, rand, CORALS[2], { fan: true, depth: 4 }), growth, spread(7, -5, 4, () => ({ turn: (rand() - 0.5) * 1.2 })))
  lay(brainCoral(1.1, rand, CORALS[1]), growth, spread(6, -5, 3.5))
  lay(tubeSponge(2.1, rand, CORALS[4]), growth, spread(6, -5, 3.5))
  lay(kelp(5.6, rand, '#1c6a52', '#b7d358'), weed, spread(9, -5.5, 4))
  lay(kelp(4, rand, '#1a6660', '#7fd08c'), weed, spread(8, -4.6, 3))
  const fishSkin = own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.45, side: DoubleSide, wiggle: motion ? 0.12 : 0 }))
  const shoals = [
    { speed: 1.4, y: 5.4, z: -5, tones: ['#ffb14a', '#fff0c9'], count: 11 },
    { speed: 1, y: 7.6, z: -7, tones: ['#3f7fe0', '#ffe27a'], count: 9 },
    { speed: 0.7, y: 13, z: -8, tones: ['#ff7f6b', '#fff0e6'], count: 12 },
  ].map((s, n) => {
    const mesh = scatter(
      fish(s.tones[0], s.tones[1]),
      fishSkin,
      Array.from({ length: s.count }, (_, i) => ({ x: (i % 4) * 1.1 + rand() * 0.7, y: (Math.floor(i / 4) - 1) * 0.55 + rand() * 0.4, z: rand() * 1.4, scale: 0.42 + rand() * 0.24 })),
    )
    scene.add(mesh)
    return { ...s, mesh, at: 3 + n * 9 }
  })
  const rays = createRays(clock, { strength: 0.34, slant: 0.3, scale: 0.7 })
  rays.mesh.renderOrder = -1
  const surface = createSurface(clock, { strength: 0.4 })
  const drift = createDrift(clock, new Vector3(34, 34, 6), low ? 80 : 130, { bubbles: 0.35 })
  const sparks = createSparks(230)
  const pulses = createPulses(5)
  scene.add(rays.mesh, surface.mesh, drift.points, sparks.points, ...pulses.meshes)

  /* ── Vents, creatures and prizes: copies kept and reused ── */
  const shadow = createContactShadows(stage)
  const ventShape = stage.own(chimney(rand))
  const ventGlow = glowOf('#ff8a3c', 0.5)
  interface Vent {
    group: Group
    heat: Mesh<PlaneGeometry, MeshBasicMaterial>
  }
  const makeVent = (): Vent => {
    const group = new Group()
    const body = new Mesh(ventShape, crust)
    body.castShadow = body.receiveShadow = !low
    const mouth = new Mesh(glowPlane, ventGlow)
    mouth.position.set(0, -0.02, 0.1)
    mouth.scale.set(1.9, 0.7, 1)
    const heat = new Mesh(glowPlane, new MeshBasicMaterial({ map: glowMap, color: '#ffc08a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }))
    heat.position.set(0, 1.1, 0.3)
    heat.scale.set(2.4, 4.2, 1)
    group.add(body, mouth, heat)
    group.visible = false
    scene.add(group)
    return { group, heat }
  }
  const spareVents = Array.from({ length: 6 }, makeVent)
  const vents = new Map<number, Vent>()

  const snailShapes = [
    snail('#e8664a', '#ffd9a0'),
    snail('#2f9e78', '#d6f5b8'),
    snail('#7a55c7', '#ffc9f4'),
  ].map((g) => stage.own(g))
  const urchinShape = stage.own(urchinGeometry())
  const shellShape = stage.own(freshShell())
  const shellGlow = glowOf('#2fd6c4', 0.42)
  interface Creature {
    kind: 'snail' | 'urchin' | 'shell'
    group: Group
    body: Mesh
  }
  const makeCreature = (kind: Creature['kind']): Creature => {
    const group = new Group()
    const body = new Mesh(kind === 'snail' ? snailShapes[0] : kind === 'urchin' ? urchinShape : shellShape, kind === 'snail' ? snailSkin : kind === 'urchin' ? spines : fresh)
    body.castShadow = !low
    group.add(body)
    if (kind === 'urchin') body.scale.setScalar(1.3)
    if (kind === 'shell') {
      const halo = new Mesh(glowPlane, shellGlow)
      // In front of the ledge's lip, so the sand does not cut it off.
      halo.position.set(0, 0.3, LEDGE_FRONT + 0.05)
      halo.scale.setScalar(1.9)
      group.add(halo)
    } else {
      const spot = shadow(1.1)
      group.add(spot)
    }
    group.visible = false
    scene.add(group)
    return { kind, group, body }
  }
  const spare: Record<Creature['kind'], Creature[]> = {
    snail: Array.from({ length: 6 }, () => makeCreature('snail')),
    urchin: Array.from({ length: 4 }, () => makeCreature('urchin')),
    shell: [makeCreature('shell')],
  }
  const creatures = new Map<number, Creature>()
  const pearls = { ball: layer(new SphereGeometry(0.2, 20, 14), pearl, 50), halo: layer(glowPlane, glowOf('#ff9fd6', 0.3), 50, false) }
  /** Where each pearl was drawn last, so taking one can sparkle where it was. */
  const pearlAt = new Map<number, { x: number; y: number }>()

  // Points that float up from a stomp or a fresh shell.
  const labels = new Map(
    [POINTS.stomp, POINTS.shell].map((points) => {
      const label = labelTexture({ color: '#fff3c4', align: 'center' })
      label.set(`+${points}`)
      stage.own(label.texture)
      return [points as number, label.texture] as const
    }),
  )
  const labelPlane = stage.own(new PlaneGeometry(2.4, 0.6))
  const pops = Array.from({ length: 5 }, () => {
    const mesh = new Mesh(labelPlane, new MeshBasicMaterial({ map: labels.get(POINTS.stomp), transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }))
    mesh.visible = false
    mesh.renderOrder = 8
    scene.add(mesh)
    return { mesh, age: 9 }
  })
  let nextPop = 0
  const pop = (points: number, x: number, y: number) => {
    const p = pops[nextPop]
    nextPop = (nextPop + 1) % pops.length
    p.age = 0
    p.mesh.material.map = labels.get(points)!
    p.mesh.position.set(x, y, 0.9)
    p.mesh.visible = true
  }

  const bestMarker = stage.own(createBestMarker('post', 4.2))
  bestMarker.group.visible = false
  bestMarker.group.position.z = -1.2
  scene.add(bestMarker.group)
  let bestMetres = 0

  /* ── Painted art ── */
  const tiled = (t: Texture) => {
    t.wrapS = t.wrapT = RepeatWrapping
    return t
  }
  const wear = (m: MeshStandardMaterial, color: string | number) => (t: Texture) => {
    m.map = tiled(t)
    if (typeof color === 'number') m.color.setScalar(color)
    else m.color.set(color)
    m.needsUpdate = true
  }
  stage.load(options.art?.ledge, wear(ledge, '#ecd9c0'))
  stage.load(options.art?.brick, wear(brick, 1.05))
  stage.load(options.art?.geode, (t) => {
    wear(geode, 1.7)(t)
    spent.map = t
    spent.color.set('#8f8a86')
    spent.needsUpdate = true
  })
  stage.load(options.art?.vent, wear(crust, 1.5))
  stage.load(options.art?.rock, (t) => {
    rock.map = tiled(t)
    rock.color.setRGB(16, 7.5, 5)
    rock.needsUpdate = true
  })
  const BACK = 40
  let backdrop: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null
  stage.load(options.art?.backdrop, (t) => {
    // Mirrored, so the two ends of the painting always meet.
    t.wrapS = MirroredRepeatWrapping
    backdrop = new Mesh(new PlaneGeometry(110, 36.7), new MeshBasicMaterial({ map: t, fog: false, depthWrite: false, toneMapped: false }))
    backdrop.renderOrder = -2
    scene.add(backdrop)
    resize()
  })

  /* ── The runner ── */
  const runner = new Group()
  scene.add(runner)
  const runnerShadow = shadow(1)
  scene.add(runnerShadow)
  let character: Character3D | null = null
  const shake = createShake(motion)
  let knock = 0
  let rise = 0
  /** Drawn size, easing between small and big; it flickers while it molts or sheds. */
  let size = SMALL_HEIGHT
  let flicker = 0
  let falling = false
  let footfall = 0

  let aspect = FIELD_W / FIELD_H
  let narrow = false
  let held = 0
  let distance = 17
  let centerX = 0
  let centerY = 2.8
  /** Place the camera; `held` is how far a wall has held the runner behind its place. */
  const frameView = () => {
    // The whole way ahead always shows, so no one sees further. A tall phone is short of width, so
    // it gives up some of the reef behind the runner, and takes it back when the runner is held up.
    const left = narrow ? PLAYER_X - BEHIND_ON_PHONE - held : -FIELD_W / 2
    const viewW = FIELD_W / 2 - left
    const viewH = narrow ? viewW / aspect : Math.max(FIELD_H, viewW / aspect)
    centerX = (FIELD_W / 2 + left) / 2
    distance = viewH / 2 / HALF_FOV
    centerY = narrow ? viewH * 0.2 : viewH / 2 - VIEW_BELOW
    return viewH
  }
  const resize = () => {
    aspect = stage.fit()
    narrow = aspect < 1.4
    const viewH = frameView()
    const fog = scene.fog as Fog
    fog.near = distance + 3
    fog.far = distance + 38
    for (const p of [drift, sparks]) p.pointScale.value = stage.pointScale()
    const behind = (z: number) => (distance - z) / distance
    rays.fit(0, centerY, -6, (viewH * aspect + 6) * behind(-6), viewH * behind(-6) * 1.05)
    drop.scale.x = (viewH * aspect + 8) * behind(-2.6)
    surface.mesh.position.set(0, centerY + viewH * 0.42, 0)
    surface.mesh.visible = viewH > FIELD_H * 1.4
    surface.near.value = distance - 6
    surface.far.value = distance + 40
    if (backdrop) {
      // The painting's floor line sits a little below the reef top, as seen from the camera.
      const k = (distance + BACK) / (FIELD_H / 2 / HALF_FOV + BACK)
      const floorAt = centerY - (centerY + 0.9) * ((distance + BACK) / distance)
      backdrop.scale.set(k, k, 1)
      backdrop.position.set(0, floorAt + (narrow ? 11.2 : 14.6) * k, -BACK)
    }
    laid = ''
  }
  resize()

  /** The top of whatever is under x at or below y (for shadows and the best post). */
  const floorUnder = (state: ReefState, x: number, y: number): number | null => {
    let top: number | null = null
    for (const s of state.solids) {
      if (s.broken || x < s.x - 0.2 || x > s.x + s.w + 0.2) continue
      const t = s.y + s.h
      if (t <= y + 0.01 && (top === null || t > top)) top = t
    }
    return top
  }
  const freeCreature = (id: number, c: Creature) => {
    c.group.visible = false
    spare[c.kind].push(c)
    creatures.delete(id)
  }
  const freeVent = (id: number, v: Vent) => {
    v.group.visible = false
    spareVents.push(v)
    vents.delete(id)
  }
  const dust = (count: number, speed: number, push = 0) =>
    sparks.spray({ x: runner.position.x - 0.1, y: runner.position.y + 0.06, z: 0.25, count, color: '#ffe2ae', speed, up: 1, fall: 5, size: 0.17, life: 0.45, push, spread: 0.22 })

  const drawVents = (state: ReefState, dt: number) => {
    for (const s of state.solids) {
      if (s.kind !== 'vent') continue
      let v = vents.get(s.id)
      if (!v) {
        v = spareVents.pop() ?? makeVent()
        v.group.visible = true
        v.group.position.set(s.x + s.w / 2, s.y + s.h, 0)
        v.heat.material.opacity = 0
        vents.set(s.id, v)
      }
      if (s.steam === undefined) {
        if (motion && Math.random() < dt * 5) sparks.spray({ x: s.x + s.w / 2, y: s.y + s.h, count: 1, color: '#e9fbff', speed: 0.5, up: 1, fall: -1.4, size: 0.17, life: 1.2, bubble: true, spread: 0.3 })
        continue
      }
      // It glows hotter just before it puffs, so a rider can time it.
      const phase = (state.time + s.steam) % STEAM_PERIOD
      const on = phase < STEAM_ON
      const warm = phase > STEAM_PERIOD - 0.7 ? (phase - (STEAM_PERIOD - 0.7)) / 0.7 : on ? 1 : 0
      const want = on ? 0.55 : 0.12 + 0.35 * warm
      v.heat.material.opacity += (want - v.heat.material.opacity) * Math.min(1, dt * 14)
      v.heat.scale.set(2.4 + 0.3 * warm, on ? 5 : 1.6 + warm, 1)
      v.heat.position.y = on ? 1.5 : 0.1
      if (on && motion && dt > 0) {
        const count = Math.random() < dt * 60 ? 2 : 1
        sparks.spray({ x: s.x + s.w / 2, y: s.y + s.h + 0.1, count, color: Math.random() < 0.3 ? '#ffd3a3' : '#f2fdff', speed: 1, up: 1, fall: -9, size: 0.34, life: 0.75, bubble: Math.random() < 0.5, spread: 0.36 })
      } else if (warm > 0.2 && motion && Math.random() < dt * 24 * warm) sparks.spray({ x: s.x + s.w / 2, y: s.y + s.h, count: 1, color: '#ffb066', speed: 0.9, up: 1, fall: -2, size: 0.12, life: 0.6, spread: 0.4 })
    }
    for (const [id, v] of vents) if (!state.solids.some((s) => s.id === id)) freeVent(id, v)
  }

  const drawThings = (state: ReefState, time: number) => {
    begin(pearls)
    const seen = new Set<number>()
    for (const t of state.things) {
      if (t.gone) continue
      seen.add(t.id)
      if (t.kind === 'pearl') {
        const y = t.y + t.h / 2 + (motion ? Math.sin(time * 2.6 + t.x * 0.8) * 0.07 : 0)
        put(pearls.ball, t.x, y, 0, 1)
        put(pearls.halo, t.x, y, 0.2, 1.1 + (motion ? 0.12 * Math.sin(time * 4 + t.x) : 0))
        pearlAt.set(t.id, { x: t.x, y })
        continue
      }
      drawCreature(t, t.kind, time)
    }
    finish(pearls)
    // Whatever has gone from in front of the camera was taken: a little burst where it was.
    for (const [id, p] of pearlAt) {
      if (seen.has(id)) continue
      pearlAt.delete(id)
      if (p.x > state.camX - FIELD_W / 2) sparks.spray({ x: p.x, y: p.y, z: 0.5, count: 9, color: '#ffeaf6', speed: 3, up: 0.3, fall: 1, size: 0.15, life: 0.45, spread: 0.1 })
    }
    for (const [id, c] of creatures) {
      if (seen.has(id)) continue
      const { x, y } = c.group.position
      if (c.kind === 'shell' && x > state.camX - FIELD_W / 2) {
        sparks.spray({ x, y: y + 0.3, z: 0.5, count: 18, color: '#8ffbea', speed: 4, up: 0.4, fall: 0, size: 0.18, life: 0.7 })
        pop(POINTS.shell, x, y + 1.5)
      }
      freeCreature(id, c)
    }
  }
  const drawCreature = (t: Thing, kind: Creature['kind'], time: number) => {
    let c = creatures.get(t.id)
    if (!c) {
      c = spare[kind].pop() ?? makeCreature(kind)
      c.group.visible = true
      c.body.rotation.set(0, kind === 'urchin' ? t.variant * 6 : 0, 0)
      if (kind === 'snail') c.body.geometry = snailShapes[Math.floor(t.variant * snailShapes.length)]
      creatures.set(t.id, c)
    }
    c.group.position.set(t.x, t.y, 0)
    if (kind === 'snail') {
      if (t.squashed !== undefined) {
        const k = Math.min(1, t.squashed / 0.07)
        c.body.scale.set(1.12 + 0.3 * k, 1.12 - 0.86 * k, 1.12 + 0.2 * k)
      } else {
        // It inches along, stretching and bunching.
        const inch = motion && t.active ? Math.sin(time * 7 + t.variant * 9) : 0
        c.body.scale.set(1.12 + inch * 0.05, 1.12 - inch * 0.045, 1.12)
        c.body.rotation.y += ((t.vx > 0 ? Math.PI - 0.25 : 0.25) - c.body.rotation.y) * 0.2
      }
    } else if (kind === 'shell') {
      c.body.rotation.y = time * 2
      c.body.position.y = 0.06 + (t.grounded && motion ? Math.abs(Math.sin(time * 4.5)) * 0.16 : 0)
    }
  }

  return {
    setLook(look) {
      character = stage.character(look, runner, 1)
      falling = false
    },
    draw(state, dt, time) {
      clock.uTime.value = time
      const camX = state.camX
      const playing = state.phase === 'playing'

      const first = state.solids[0]
      const last = state.solids[state.solids.length - 1]
      const key = first ? `${first.id}:${last.id}` : ''
      if (key !== laid) {
        laid = key
        layReef(state)
      }
      layBlocks(state, time)
      drawVents(state, dt)
      drawThings(state, time)

      // Behind the reef.
      strip.position.x = camX + wrapped(camX, STRIP)
      drop.position.set(camX, -8.1, -2.6)
      rays.mesh.position.x = camX
      rays.shift.value = camX * 0.12
      surface.mesh.position.x = camX
      if (backdrop) {
        backdrop.position.x = camX
        backdrop.material.map!.offset.x = (camX * 0.0035) % 2
      }
      drift.corner.set(camX - 17, centerY - 17, -5)
      for (const s of shoals) {
        s.at -= s.speed * dt
        if (s.at < camX - 17) s.at = camX + 15 + (Math.abs(s.at * 7919) % 6)
        s.mesh.position.set(s.at, s.y + (motion ? Math.sin(time * 0.6 + s.z) * 0.3 : 0), s.z)
      }

      const bestX = PLAYER_X + bestMetres
      bestMarker.group.visible = bestMetres > 0 && Math.abs(bestX - camX) < FIELD_W
      if (bestMarker.group.visible) {
        bestMarker.group.position.x = bestX
        bestMarker.group.position.y = floorUnder(state, bestX + 0.01, 50) ?? 0
        if (camX >= bestMetres) bestMarker.pass()
      }
      bestMarker.update(dt, time)

      if (character) {
        if (playing) character.setRun(true, 1 + (state.speed - SPEED_START) / (SPEED_MAX - SPEED_START))
        const fallNow = state.phase === 'dead' ? state.cause === 'pit' : !state.grounded && state.vy < -9 && state.y < 0
        if (fallNow !== falling) {
          falling = fallNow
          character.setFall(fallNow)
        }
        character.update(dt, time, motion)
      }
      if (playing && state.grounded) {
        footfall -= dt * (state.speed / SPEED_START)
        if (footfall <= 0) {
          footfall = 0.16
          dust(2, 1.2, -1)
        }
      }
      // Size: eases to small or big; a molt or shed flickers between the two first.
      const wantSize = state.big ? BIG_HEIGHT : SMALL_HEIGHT
      if (flicker > 0) {
        flicker = Math.max(0, flicker - dt)
        size = flicker === 0 ? wantSize : Math.floor(flicker * 14) % 2 === 0 ? BIG_HEIGHT * 0.82 : SMALL_HEIGHT * 1.1
      } else size += (wantSize - size) * Math.min(1, dt * 14)
      runner.scale.setScalar(size)
      // Knocked back on a hit it tips over backwards; in a jump it leans into the rise and the drop.
      const wantKnock = state.phase === 'dead' && state.cause !== 'pit' ? 1.1 : 0
      knock += (wantKnock - knock) * Math.min(1, dt * 8)
      const lean = playing && !state.grounded ? Math.max(-0.16, Math.min(0.14, state.vy * 0.014)) : 0
      rise += (lean - rise) * (1 - Math.exp(-dt * 12))
      runner.position.set(state.x, state.y, 0)
      runner.rotation.set(0, RUN_YAW, 0)
      runner.rotateOnWorldAxis(Z_AXIS, knock + rise)
      // It blinks through its grace after shedding.
      runner.visible = state.grace <= 0 || Math.floor(time * 16) % 2 === 0
      const under = state.phase === 'dead' ? null : floorUnder(state, state.x, state.y)
      runnerShadow.visible = under !== null
      if (under !== null) {
        const lift = Math.max(0.35, 1 - (state.y - under) / 4.5)
        const w = 0.95 * (size / SMALL_HEIGHT) * lift
        runnerShadow.position.set(state.x, under + 0.025, 0)
        runnerShadow.scale.set(w, 1, w * 0.5)
      }

      for (const p of pops) {
        if (!p.mesh.visible) continue
        p.age += dt
        const t = p.age / 0.8
        p.mesh.visible = t < 1
        p.mesh.position.y += dt * 1.6 * (1 - t)
        p.mesh.scale.setScalar(Math.min(1, 0.5 + t * 5) * (narrow ? 1.7 : 1))
        p.mesh.material.opacity = Math.min(1, (1 - t) * 2.5)
      }
      sparks.update(dt)
      pulses.update(dt)

      sun.position.set(camX - 7, 18, 11)
      sun.target.position.set(camX, 1, 0)
      rim.position.set(camX + 6, 8, -8)
      rim.target.position.set(camX, 1, 0)
      if (narrow) {
        const wantHeld = playing ? Math.max(0, camX + PLAYER_X - state.x) : 0
        held += (wantHeld - held) * (1 - Math.exp(-dt * 6))
        frameView()
      }
      const s = shake.update(dt, time)
      camera.position.set(camX + centerX + s.x, centerY + s.y, distance)
      camera.lookAt(camX + centerX + s.x, centerY + s.y, 0)
      stage.render()
    },
    jump() {
      character?.leap()
      dust(6, 1.8, -0.8)
    },
    land() {
      character?.land()
      dust(9, 2.2, -0.3)
    },
    bonk(broke) {
      character?.bonk()
      shake.hit(broke ? 0.12 : 0.05)
      const x = runner.position.x
      const y = runner.position.y + size
      sparks.spray({ x, y, z: 0.6, count: broke ? 20 : 7, color: '#ff9d82', speed: broke ? 5.5 : 2.6, up: broke ? 0.6 : 0, fall: 12, size: broke ? 0.26 : 0.14, life: broke ? 0.8 : 0.45, spread: broke ? 0.45 : 0.25 })
    },
    stomp() {
      character?.bounce(1)
      shake.hit(0.06)
      const { x, y } = runner.position
      pulses.pulse(x, y + 0.05, { size: 2.2, color: '#fff0c2', life: 0.35, z: LEDGE_FRONT + 0.05 })
      sparks.spray({ x, y: y + 0.05, count: 12, color: '#ffe9b8', speed: 3.6, up: 0.4, fall: 7, size: 0.15, life: 0.5, spread: 0.3 })
      pop(POINTS.stomp, x + 0.3, y + 1.7)
    },
    launch() {
      character?.bounce(2.2)
      pulses.pulse(runner.position.x, runner.position.y + 0.1, { size: 2.8, color: '#d9fbff', life: 0.4, flat: true })
    },
    grow() {
      flicker = 0.6
      character?.react('celebrate')
      const { x, y } = runner.position
      pulses.pulse(x, y + 0.9, { size: 5, color: '#8ffbea', life: 0.6 })
      sparks.spray({ x, y: y + 0.8, z: 0.6, count: 26, color: '#8ffbea', speed: 5, up: 0.3, fall: 0.5, size: 0.2, life: 0.85, spread: 0.3 })
    },
    shed() {
      flicker = 0.5
      shake.hit(0.18)
      // Pieces of the old shell fly off.
      const { x, y } = runner.position
      sparks.spray({ x, y: y + 0.9, z: 0.6, count: 22, color: '#5fd6c4', speed: 5.5, up: 0.5, fall: 11, size: 0.24, life: 0.9, spread: 0.3 })
      pulses.pulse(x, y + 0.8, { size: 3.4, color: '#ff9d82', life: 0.4 })
    },
    crash() {
      character?.tumble()
      shake.hit(0.24)
      const { x, y } = runner.position
      if (y > -1) sparks.spray({ x: x + 0.3, y: y + 0.6, z: 0.7, count: 18, color: '#ffd9a8', speed: 5.5, up: 0.4, fall: 8, size: 0.16, life: 0.6 })
      sparks.spray({ x, y: Math.max(y, -1) + 0.6, z: 0.6, count: 14, color: '#e9fbff', speed: 2.2, up: 0.3, fall: -3, size: 0.26, life: 1.1, bubble: true })
    },
    setBest(next) {
      bestMetres = next
    },
    reset() {
      for (const [id, c] of [...creatures]) freeCreature(id, c)
      for (const [id, v] of [...vents]) freeVent(id, v)
      for (const p of pops) p.mesh.visible = false
      pearlAt.clear()
      sparks.clear()
      pulses.clear()
      shake.clear()
      bestMarker.reset()
      shoals.forEach((s, n) => (s.at = 3 + n * 9))
      knock = rise = held = flicker = 0
      size = SMALL_HEIGHT
      falling = false
      laid = ''
      runner.visible = true
      character?.setRun(false)
      character?.setFall(false)
      character?.setPose('rest')
    },
    resize,
    ready: stage.ready,
    pace: stage.pace,
    dispose: stage.dispose,
  }
}
