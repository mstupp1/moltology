/**
 * Riptide's picture: the player's own 3D character swimming a reef current past weathered stacks,
 * coral heads and old pipe, over a scrolling seabed with the bright surface above. Reads the sim
 * state (riptide-sim.ts) each frame; owns nothing about the rules.
 */
import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import type { BufferGeometry, Texture } from 'three'
import type { Character3D } from '../avatar3d/character'
import { createArcadeStage, createShake, glowTexture, gradientTexture, HALF_FOV, type ArcadeScene, type ArcadeSceneOptions } from './arcade-stage'
import { anemone, branchCoral, brainCoral, CORALS, fish, join, kelp, paint, sandBed, scatter, seagrass, seaStack, shade, STONE, stone, tubeSponge, wrapped, type Placement } from './reef-kit'
import { createBestMarker } from './scene-kit'
import { createDrift, createPulses, createRays, createSparks, createSurface, waterMaterial } from './water'
import { CEIL_Y, COLUMN_W, FIELD_H, FIELD_W, FLOOR_Y, PLAYER_X, START_Y, seededRandom, type Column, type RiptideState } from './riptide-sim'

export interface RiptideSceneOptions extends ArcadeSceneOptions {
  /** Painted art (bucket URLs). The scene has its own colours until it arrives. */
  art?: { backdrop?: string; rock?: string; sand?: string; rust?: string }
}

export interface RiptideScene extends ArcadeScene<RiptideState> {
  /** A kick: a burst of bubbles and a claw snap. */
  kick: () => void
  /** The run ended against something. */
  crash: () => void
  /** A gap cleared. */
  point: () => void
  /** The player's best so far: a gold marker stands in the gap that would beat it. */
  setBest: (best: number) => void
}

/** How tall the swimmer is drawn, in field units. */
const SWIMMER_HEIGHT = 1.6
/** Turned three quarters toward the way it swims, so the face still shows. */
const SWIM_YAW = 0.85
const Z_AXIS = new Vector3(0, 0, 1)
/** Width of the scenery strip that repeats as the current carries it past. */
const STRIP = 34

interface HalfShapes {
  body: BufferGeometry
  /** Which material the body wears. */
  pipe: boolean
  growth: BufferGeometry
  /** Soft growth that sways. */
  soft: BufferGeometry
}

/** Move and turn a shape, for building one piece out of many. */
const put = (g: BufferGeometry, x: number, y: number, z: number, { turn = 0, tip = 0, lean = 0 } = {}) => {
  if (tip) g.rotateZ(tip)
  if (lean) g.rotateX(lean)
  if (turn) g.rotateY(turn)
  return g.translate(x, y, z)
}

/**
 * Half a column with its mouth at y = 0, running down from there (`hangs` turns it over to run up).
 * Growth keeps to the front and sides of the mouth, so it never narrows the way through.
 */
function buildHalf(kind: Column['kind'], hangs: boolean, seed: number): HalfShapes {
  const rand = seededRandom(seed)
  const length = hangs ? 17 : 12
  const r = COLUMN_W / 2
  const growth: BufferGeometry[] = []
  const soft: BufferGeometry[] = []
  let body: BufferGeometry

  if (kind === 'pipe') {
    const rust = new Color('#c98a5e')
    const aged = new Color('#7fae9c')
    const parts: BufferGeometry[] = []
    const ring = (at: number, radius: number, height: number, round: number) => {
      // A flange with rounded edges.
      const g = new CylinderGeometry(radius, radius, height - round * 2, 28, 1, true)
      const top = new TorusGeometry(radius - round, round, 8, 28)
      top.rotateX(Math.PI / 2)
      const bottom = top.clone()
      top.translate(0, height / 2 - round, 0)
      bottom.translate(0, -height / 2 + round, 0)
      const face = new CylinderGeometry(radius - round, radius - round, height, 28, 1)
      for (const p of [g, top, bottom, face]) parts.push(paint(p.translate(0, at, 0), (v, n, out) => out.copy(rust).lerp(aged, 0.35 + 0.35 * Math.sin(v.x * 7 + v.z * 5)).multiplyScalar(0.72 + 0.28 * Math.max(0, n.y))))
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const bolt = new SphereGeometry(0.05, 7, 5)
        parts.push(shade(bolt.translate(Math.cos(a) * (radius + 0.01), at, Math.sin(a) * (radius + 0.01)), '#6b4a36', '#b98b64', at - 0.05, at + 0.05))
      }
    }
    const barrel = new CylinderGeometry(r * 0.84, r * 0.84, length, 28, 24, true)
    barrel.translate(0, -length / 2, 0)
    parts.push(paint(barrel, (p, _n, out) => out.copy(rust).lerp(aged, 0.3 + 0.3 * Math.sin(p.y * 2.3 + Math.atan2(p.z, p.x) * 2)).multiplyScalar(p.y > -0.5 ? 0.7 : 1)))
    const dark = new CylinderGeometry(r * 0.72, r * 0.72, 0.02, 28)
    parts.push(paint(dark.translate(0, 0.012, 0), (_p, _n, out) => out.set('#0c1a1f')))
    ring(-0.17, r * 1.03, 0.34, 0.05)
    for (let at = 2.6 + rand(); at < length; at += 3.2 + rand()) ring(-at, r * 0.95, 0.24, 0.04)
    body = join(parts)
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI
      const size = 0.035 + rand() * 0.055
      const b = new SphereGeometry(size, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)
      b.rotateX(Math.PI / 2)
      b.rotateY(Math.PI / 2 - a)
      growth.push(shade(b.translate(Math.cos(a) * r * 0.83, -0.5 - rand() * rand() * 4, Math.sin(a) * r * 0.83), '#8d9a8c', '#c9cbb4', -5, 0))
    }
    soft.push(put(anemone(0.2, rand, '#5fd6c4', '#eafff9'), r * 0.45, -0.62, r * 0.72, { lean: 1.1 }))
  } else {
    body = seaStack(length, r * 0.99, rand, STONE[Math.floor(rand() * STONE.length)])
    const coral = CORALS[Math.floor(rand() * CORALS.length)]
    const other = CORALS[Math.floor(rand() * CORALS.length)]
    if (kind === 'reef') {
      growth.push(put(branchCoral(0.9, rand, coral), -r * 0.55, -0.8, r * 0.7, { lean: 0.5, tip: 0.35 }))
      growth.push(put(brainCoral(0.36, rand, other), r * 0.45, -0.42, r * 0.6, { lean: 0.5 }))
      growth.push(put(tubeSponge(0.62, rand, CORALS[4]), r * 0.1, -1.05, r * 0.86, { lean: 0.5 }))
      growth.push(put(branchCoral(0.95, rand, other, { fan: true, depth: 4 }), r * 0.75, -1.5, r * 0.5, { tip: -0.8 }))
      growth.push(put(brainCoral(0.26, rand, coral), -r * 0.7, -1.9, r * 0.6, { lean: 0.9, tip: 0.4 }))
      growth.push(put(tubeSponge(0.5, rand, other), -r * 0.8, -3.2, r * 0.5, { lean: 0.6, tip: 0.6 }))
      soft.push(put(anemone(0.3, rand, coral), r * 0.2, -2.3, r * 0.88, { lean: 1 }))
      soft.push(put(seagrass(0.9, rand, '#1b5a49', '#8fce72'), -r * 0.6, -2.6, r * 0.6, { lean: 0.6, tip: 0.5 }))
    } else {
      growth.push(put(brainCoral(0.25, rand, coral), -r * 0.55, -0.5, r * 0.66, { lean: 0.7 }))
      growth.push(put(tubeSponge(0.5, rand, other), r * 0.65, -1.15, r * 0.6, { lean: 0.6, tip: -0.4 }))
      growth.push(put(branchCoral(0.7, rand, coral, { fan: true, depth: 4 }), -r * 0.8, -2.3, r * 0.45, { tip: 0.8 }))
      soft.push(put(seagrass(0.9, rand, '#1b5a49', '#8fce72'), -r * 0.2, -0.7, r * 0.7, { lean: 0.9 }))
      soft.push(put(seagrass(0.9, rand, '#1b5a49', '#8fce72'), r * 0.75, -2, r * 0.5, { lean: 0.6, tip: -0.6 }))
      soft.push(put(anemone(0.24, rand, other), r * 0.1, -2.6, r * 0.9, { lean: 1.1 }))
    }
  }
  const made = [body, join(growth), join(soft)]
  // Turned over, the front stays the front.
  if (hangs) for (const g of made) g.rotateX(Math.PI).rotateY(Math.PI)
  return { body: made[0], growth: made[1], soft: made[2], pipe: kind === 'pipe' }
}

interface ColumnNode {
  group: Group
  upper: Group
  lower: Group
  /** Rubble where the column meets the sand. */
  foot: Mesh
  glow: Mesh
  style: string
  /** 0 to 1: how recently it was cleared, for the light in its gap. */
  lit: number
}

export function createRiptideScene(canvas: HTMLCanvasElement, options: RiptideSceneOptions = {}): RiptideScene {
  // Sunlight from the surface, a little behind the swimmer, and a cool light from the far side.
  const sun = new DirectionalLight(0xf2fbff, 2.7)
  const stage = createArcadeStage(canvas, options, { fog: new Color('#0b4763'), exposure: 1.1, sun })
  const { scene, camera, clock, low, motion } = stage
  scene.background = stage.own(
    gradientTexture([
      [0, '#2a9bb8'],
      [0.35, '#12617f'],
      [0.7, '#0a3a55'],
      [1, '#062236'],
    ]),
  )
  sun.position.set(-5, 20, 9)
  sun.target.position.set(0, 5, 0)
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -9, near: 4, far: 42 })
  const rim = new DirectionalLight(0x7fe0ff, 1.7)
  rim.position.set(6, 9, -8)
  scene.add(sun, sun.target, rim, new HemisphereLight(0x8fdcf5, 0x16323f, 1.25))

  const rand = seededRandom(20261124)

  // Materials: one of each for the whole reef.
  const edge = { color: '#7fe6ff', strength: 0.5 }
  const rock = waterMaterial(clock, { vertexColors: true, triplanar: 0.42, caustics: 0.55, settled: { color: '#5d8a4c', amount: 0.55 }, rim: edge, roughness: 0.95 })
  rock.color.setScalar(1.15)
  const pipe = waterMaterial(clock, { vertexColors: true, triplanar: 0.5, caustics: 0.5, rim: edge, roughness: 0.62, metalness: 0.25 })
  const coral = waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.65, rim: { color: '#ffd9c9', strength: 0.35 }, side: DoubleSide })
  const soft = waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.7, side: DoubleSide, sway: motion ? { amount: 0.09, speed: 2.2 } : undefined })
  const plant = waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.8, side: DoubleSide, sway: motion ? { amount: 0.16, speed: 1.1 } : undefined })
  const sand = waterMaterial(clock, { color: '#b39c74', caustics: 0.5, roughness: 1 })
  for (const m of [rock, pipe, coral, soft, plant, sand]) stage.own(m)

  // The seabed and what grows behind the play field, in strips that slide by with the current.
  const ground = new Group()
  ground.position.y = FLOOR_Y - 0.04
  const strip = new Group()
  ground.add(strip)
  const bed = new Mesh(sandBed(STRIP, -9, 44, 6), sand)
  bed.receiveShadow = true
  strip.add(bed)
  const spread = (count: number, near: number, deep: number, place: (i: number) => Partial<Placement> = () => ({})): Placement[] =>
    Array.from({ length: count }, (_, i) => ({
      x: ((i + 0.15 + rand() * 0.7) / count) * STRIP - STRIP / 2,
      z: near - rand() * deep,
      turn: rand() * Math.PI * 2,
      scale: 0.75 + rand() * 0.5,
      ...place(i),
    }))
  const plantStrip = (g: BufferGeometry, m: typeof rock, places: Placement[], shadow = false) => {
    const mesh = scatter(g, m, places, { repeat: STRIP })
    mesh.castShadow = shadow && !low
    mesh.receiveShadow = shadow && !low
    strip.add(mesh)
  }
  plantStrip(stone(0.9, rand, { squash: 0.72, color: STONE[1] }), rock, spread(9, -3.6, 3.6, () => ({ scale: 0.7 + rand() * 1.1, y: 0.1 })))
  plantStrip(stone(0.24, rand, { detail: 3, squash: 0.7, color: STONE[3] }), rock, spread(13, 1.6, 4, () => ({ scale: 0.4 + rand() * 0.9, y: 0.02 })), true)
  plantStrip(kelp(5.2, rand), plant, spread(8, -3.4, 3.4, () => ({ scale: 0.8 + rand() * 0.45 })))
  plantStrip(kelp(3.4, rand, '#0f3f45', '#5fae7c'), plant, spread(7, -2.6, 3, () => ({ scale: 0.7 + rand() * 0.45 })))
  plantStrip(branchCoral(1.3, rand, CORALS[0]), coral, spread(6, -2.2, 3.4))
  plantStrip(branchCoral(1.5, rand, CORALS[3], { fan: true, depth: 4 }), coral, spread(5, -2.4, 3.2, () => ({ turn: (rand() - 0.5) * 1.2 })))
  plantStrip(brainCoral(0.55, rand, CORALS[2]), coral, spread(5, -1.9, 3))
  plantStrip(tubeSponge(1, rand, CORALS[4]), coral, spread(5, -2, 3.2))
  plantStrip(seagrass(0.75, rand), plant, spread(26, 2.2, 5.2))
  // Nearer the camera, only a tall phone sees this far down.
  plantStrip(stone(0.6, rand, { detail: 3, squash: 0.65, color: STONE[2] }), rock, spread(5, 9, 5, () => ({ y: 0.05, scale: 0.6 + rand() * 0.7 })))
  plantStrip(branchCoral(0.9, rand, CORALS[1]), coral, spread(5, 9, 5))
  plantStrip(seagrass(0.7, rand), plant, spread(12, 11, 8))
  scene.add(ground)

  // Two small shoals crossing behind the reef.
  const fishMaterial = stage.own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.45, side: DoubleSide, wiggle: motion ? 0.12 : 0 }))
  const shoals = [
    { speed: 0.35, y: 7.6, z: -5.5, tones: ['#ffb14a', '#fff0c9'] as [string, string], count: 9 },
    { speed: 0.6, y: 4.3, z: -4, tones: ['#4fc4e8', '#e8fbff'] as [string, string], count: 7 },
  ].map((s, n) => {
    const mesh = scatter(
      fish(s.tones[0], s.tones[1]),
      fishMaterial,
      Array.from({ length: s.count }, (_, i) => ({ x: (i % 3) * 1.1 + rand() * 0.7, y: (Math.floor(i / 3) - 1) * 0.6 + rand() * 0.4, z: rand() * 1.4, scale: 0.42 + rand() * 0.22 })),
    )
    scene.add(mesh)
    return { ...s, mesh, at: 5 + n * 11 }
  })

  const rays = createRays(clock, { strength: 0.3, slant: 0.3, scale: 0.8 })
  rays.mesh.renderOrder = -1
  const surface = createSurface(clock, { strength: 0.42 })
  surface.mesh.position.set(0, CEIL_Y + 1, 10)
  const drift = createDrift(clock, new Vector3(26, 24, 6), low ? 70 : 120, { bubbles: 0.35 })
  const sparks = createSparks(170)
  const pulses = createPulses(4)
  scene.add(rays.mesh, surface.mesh, drift.points, sparks.points, ...pulses.meshes)

  // Painted art.
  const tiled = (t: Texture) => {
    t.wrapS = t.wrapT = RepeatWrapping
    return t
  }
  stage.load(options.art?.rock, (t) => {
    rock.map = tiled(t)
    // The painting is deep blue slate; warmed and lifted, so stone and moss stand out from the water.
    rock.color.setRGB(17, 6.6, 4)
    rock.needsUpdate = true
  })
  stage.load(options.art?.rust, (t) => {
    pipe.map = tiled(t)
    pipe.color.setScalar(3.1)
    pipe.needsUpdate = true
  })
  stage.load(options.art?.sand, (t) => {
    sand.map = tiled(t)
    sand.color.set('#e2c79a')
    sand.needsUpdate = true
  })
  const BACK = 30
  let backdrop: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null
  stage.load(options.art?.backdrop, (t) => {
    t.wrapS = RepeatWrapping
    backdrop = new Mesh(new PlaneGeometry(64, 32), new MeshBasicMaterial({ map: t, fog: false, depthWrite: false, toneMapped: false }))
    backdrop.renderOrder = -2
    scene.add(backdrop)
    resize()
  })

  // Columns: every shape is built up front and reused, so nothing is made in the middle of a run.
  const styles = new Map<string, { upper: HalfShapes; lower: HalfShapes }>()
  const VARIANTS = { rock: 2, reef: 3, pipe: 1 } as const
  for (const kind of ['rock', 'reef', 'pipe'] as const) {
    for (let i = 0; i < VARIANTS[kind]; i++) {
      const seed = 100 + i * 17 + kind.length * 31
      styles.set(`${kind}${i}`, { upper: buildHalf(kind, true, seed), lower: buildHalf(kind, false, seed + 5) })
    }
  }
  const styleOf = (c: Column) => `${c.kind}${Math.floor(c.variant * 997) % VARIANTS[c.kind]}`
  const glowMap = stage.own(glowTexture())
  const glowGeometry = stage.own(new PlaneGeometry(1, 1))
  const makeHalf = (shapes: HalfShapes) => {
    const half = new Group()
    for (const [g, m] of [
      [shapes.body, shapes.pipe ? pipe : rock],
      [shapes.growth, coral],
      [shapes.soft, soft],
    ] as const) {
      const mesh = new Mesh(g, m)
      mesh.castShadow = mesh.receiveShadow = !low
      half.add(mesh)
    }
    return half
  }
  const rubble = [0, 1].map(() => {
    const parts: BufferGeometry[] = []
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand() * 0.5
      const size = 0.16 + rand() * 0.24
      parts.push(put(stone(size, rand, { detail: 2, squash: 0.75, color: STONE[i % 4] }), Math.cos(a) * COLUMN_W * 0.56, size * 0.25, Math.sin(a) * COLUMN_W * 0.56))
    }
    return stage.own(join(parts))
  })
  const makeColumn = (style: string): ColumnNode => {
    const shapes = styles.get(style)!
    const node: ColumnNode = {
      group: new Group(),
      upper: makeHalf(shapes.upper),
      lower: makeHalf(shapes.lower),
      foot: new Mesh(rubble[style.charCodeAt(style.length - 1) % 2], rock),
      glow: new Mesh(glowGeometry, new MeshBasicMaterial({ map: glowMap, color: '#7fe8ff', transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false, fog: false })),
      style,
      lit: 0,
    }
    node.glow.position.z = -0.6
    node.foot.position.y = FLOOR_Y - 0.03
    node.foot.castShadow = node.foot.receiveShadow = !low
    node.group.add(node.upper, node.lower, node.foot, node.glow)
    node.group.visible = false
    scene.add(node.group)
    return node
  }
  const spare = new Map<string, ColumnNode[]>([...styles.keys()].map((style) => [style, [makeColumn(style), makeColumn(style)]]))
  const columns = new Map<number, ColumnNode>()
  const release = (id: number, node: ColumnNode) => {
    node.group.visible = false
    spare.get(node.style)!.push(node)
    columns.delete(id)
  }

  // A gold marker in the gap that would beat the player's best.
  const bestMarker = stage.own(createBestMarker('post', 2.6, { tagBeside: true }))
  bestMarker.group.visible = false
  scene.add(bestMarker.group)
  let best = 0

  const swimmer = new Group()
  scene.add(swimmer)
  let character: Character3D | null = null
  const shake = createShake(motion)
  let tilt = 0
  let resting = false
  let drawnDistance = 0
  let distance = 30
  let eye = FIELD_H / 2

  const resize = () => {
    const aspect = stage.fit()
    // The whole field always shows: a tall screen backs off until its width fits (more water above
    // and sand below, never more of the way ahead); on a wide one its height fits.
    const halfHeight = Math.max(FIELD_H, FIELD_W / aspect) / 2
    distance = halfHeight / HALF_FOV
    // More of the spare room on a tall screen goes to the water than to the sand.
    eye = FIELD_H / 2 + (halfHeight - FIELD_H / 2) * 0.25
    const fog = scene.fog as Fog
    fog.near = distance + 1
    fog.far = distance + 26
    surface.near.value = distance - 6
    surface.far.value = distance + 34
    for (const p of [drift, sparks]) p.pointScale.value = stage.pointScale()
    const behind = (z: number) => (distance - z) / distance
    rays.fit(0, eye, -7, halfHeight * 2 * aspect * behind(-7) * 1.05, halfHeight * 2 * behind(-7) * 1.02)
    drift.corner.set(-13, FIELD_H / 2 - 12, -5)
    if (backdrop) {
      // The painted reef line sits just above where the sand meets the water, at any distance.
      const k = (distance + BACK) / (FIELD_H / 2 / HALF_FOV + BACK)
      const horizon = eye - ((eye - FLOOR_Y) * (distance + BACK)) / (distance + 9)
      backdrop.scale.set(k * 1.25, k, 1)
      backdrop.position.set(0, horizon - 1.6 * k + 16 * k, -BACK)
    }
  }
  resize()

  const reset = () => {
    for (const [id, node] of [...columns]) release(id, node)
    sparks.clear()
    pulses.clear()
    shake.clear()
    bestMarker.reset()
    drawnDistance = 0
    tilt = 0
  }

  return {
    setLook(look) {
      character = stage.character(look, swimmer, SWIMMER_HEIGHT)
      // Lift it so the field point (its middle) sits where the rules put the swimmer.
      character.root.position.y = -SWIMMER_HEIGHT / 2
      character.setSwim(true)
      resting = false
    },
    draw(state, dt, time) {
      clock.uTime.value = time
      const slide = Math.max(0, state.distance - drawnDistance)
      drawnDistance = state.distance

      // Columns: bring one in for each the rules have, let go of those swept away.
      let marked = false
      for (const column of state.columns) {
        let node = columns.get(column.id)
        if (!node) {
          const style = styleOf(column)
          node = spare.get(style)!.pop() ?? makeColumn(style)
          node.group.visible = true
          node.lit = 0
          node.upper.rotation.y = (column.variant - 0.5) * 0.7
          node.lower.rotation.y = (0.5 - column.variant) * 0.7
          columns.set(column.id, node)
        }
        node.group.position.x = column.x
        node.upper.position.y = column.gapY + column.gap / 2
        node.lower.position.y = column.gapY - column.gap / 2
        if (column.passed && node.lit === 0) node.lit = 1
        else if (node.lit > 0) node.lit = Math.max(0.001, node.lit - dt * 1.8)
        node.glow.position.y = column.gapY
        node.glow.scale.set(COLUMN_W * 3.4, column.gap * 1.25, 1)
        ;(node.glow.material as MeshBasicMaterial).opacity = 0.2 + 0.45 * node.lit * node.lit
        if (best > 0 && column.id === best + 1) {
          marked = true
          bestMarker.group.position.set(column.x, column.gapY - 1.3, -0.2)
          if (column.passed) bestMarker.pass()
        }
      }
      for (const [id, node] of columns) if (!state.columns.some((c) => c.id === id)) release(id, node)
      bestMarker.group.visible = marked
      bestMarker.update(dt, time)

      // The current carries the seabed and everything on it.
      strip.position.x = wrapped(state.distance, STRIP)
      clock.uScroll.value.x = state.distance
      rays.shift.value = state.distance * 0.12
      drift.drift.x = state.distance
      if (backdrop) backdrop.material.map!.offset.x = (state.distance * 0.005) % 1
      for (const s of shoals) {
        s.at -= slide * 0.45 + s.speed * dt
        if (s.at < -16) s.at = 15 + ((s.at * 7919) % 5) + 5
        s.mesh.position.set(s.at, s.y + (motion ? Math.sin(time * 0.6 + s.z) * 0.4 : 0), s.z)
      }

      // The swimmer: bobs while waiting, noses up on a kick and down as it sinks. On the sand after
      // a crash it stands rather than sitting in it.
      const ready = state.phase === 'ready'
      const bob = ready && motion ? Math.sin(time * 2.2) * 0.2 : 0
      const y = ready ? START_Y + bob : resting ? FLOOR_Y + SWIMMER_HEIGHT / 2 : state.y
      swimmer.position.set(PLAYER_X, resting ? swimmer.position.y + (y - swimmer.position.y) * Math.min(1, dt * 8) : y, 0)
      const want = ready ? Math.sin(time * 2.2) * 0.08 : resting ? 0 : Math.max(-0.6, Math.min(0.45, state.vy * 0.055))
      tilt += (want - tilt) * (1 - Math.exp(-dt * (want > tilt ? 16 : 7)))
      swimmer.rotation.set(0, SWIM_YAW, 0)
      swimmer.rotateOnWorldAxis(Z_AXIS, tilt)
      if (state.phase === 'dead' && state.vy === 0 && !resting && character) {
        character.setSwim(false)
        character.setPose('shrug')
        resting = true
        sparks.spray({ x: PLAYER_X, y: FLOOR_Y + 0.1, count: 14, color: '#d8c196', speed: 2.4, up: 1, fall: 4, size: 0.2, life: 0.7, spread: 0.5 })
      }
      if (state.phase !== 'dead' && resting && character) {
        character.setPose('rest')
        character.setSwim(true)
        resting = false
      }
      character?.update(dt, time, motion)

      sparks.update(dt, slide * 0.8)
      pulses.update(dt, slide)
      const s = shake.update(dt, time)
      camera.position.set(s.x, eye + s.y, distance)
      camera.lookAt(s.x, eye + s.y, 0)
      stage.render()
    },
    kick() {
      character?.stroke()
      sparks.spray({ x: swimmer.position.x - 0.4, y: swimmer.position.y - 0.45, z: 0.6, count: 7, color: '#dff8ff', speed: 1.7, up: 0, fall: -2.4, size: 0.24, life: 0.85, push: -1.2, bubble: true, spread: 0.28 })
    },
    crash() {
      character?.react('poke')
      shake.hit(0.26)
      sparks.spray({ x: swimmer.position.x + 0.45, y: swimmer.position.y, z: 0.7, count: 16, color: '#ffe1b0', speed: 5.4, up: 0.2, fall: 6, size: 0.16, life: 0.6 })
      sparks.spray({ x: swimmer.position.x + 0.2, y: swimmer.position.y, z: 0.7, count: 14, color: '#dff8ff', speed: 2.4, up: 0, fall: -2.6, size: 0.28, life: 1.1, bubble: true })
    },
    point() {
      pulses.pulse(swimmer.position.x + 0.3, swimmer.position.y, { size: 3.1, life: 0.5, z: -0.5, color: '#7fdcf0' })
      sparks.spray({ x: swimmer.position.x + 0.3, y: swimmer.position.y + 0.1, z: 0.6, count: 7, color: '#fff2c4', speed: 2.8, up: 0.3, fall: 1, size: 0.13, life: 0.5, spread: 0.4 })
    },
    setBest(next) {
      best = next
    },
    reset,
    resize,
    ready: stage.ready,
    pace: stage.pace,
    dispose: stage.dispose,
  }
}
