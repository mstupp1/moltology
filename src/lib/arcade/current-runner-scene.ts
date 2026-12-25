/**
 * Current Runner's picture: the player's own 3D character running the seafloor past urchins, coral
 * and jellyfish, with a reef sliding by behind and light from the surface. Reads the sim state
 * (current-runner-sim.ts) each frame; owns nothing about the rules.
 */
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  Vector3,
} from 'three'
import type { BufferGeometry, Material, Texture } from 'three'
import type { Character3D } from '../avatar3d/character'
import { createArcadeStage, createContactShadows, createShake, glowTexture, gradientTexture, HALF_FOV, type ArcadeScene, type ArcadeSceneOptions } from './arcade-stage'
import { FIELD_H, FIELD_W, PLAYER_X, SPEED_MAX, SPEED_START, seededRandom, type Obstacle, type RunnerState } from './current-runner-sim'
import { branchCoral, brainCoral, CORALS, fish, jellyArms, jellyBell, join, kelp, sandBed, scatter, seagrass, seaStack, STONE, stone, tubeSponge, wrapped, type Placement } from './reef-kit'
import { createBestMarker, urchinGeometry } from './scene-kit'
import { createDrift, createPulses, createRays, createSparks, createSurface, waterMaterial } from './water'

export interface RunnerSceneOptions extends ArcadeSceneOptions {
  /** Painted art (bucket URLs). The scene has its own colours until it arrives. */
  art?: { backdrop?: string; sand?: string; rock?: string }
}

export interface RunnerScene extends ArcadeScene<RunnerState> {
  jump: () => void
  land: () => void
  crash: () => void
  /** The player's best so far, in metres: a gold post stands on the sand there. */
  setBest: (best: number) => void
}

/** How tall the runner is drawn, in field units (its hit box is PLAYER_H). */
const RUNNER_HEIGHT = 1.55
/** Turned most of the way toward where it runs, so the face still shows. */
const RUN_YAW = 1.05
/** On a screen narrower than the field, how much sand still shows behind the runner. */
const BEHIND_ON_PHONE = 1
/** The view's lowest point below the sand, when the screen is no taller than the field. */
const VIEW_BELOW = 1.2
/** How far back the sand reaches (its far edge), in field units. */
const SAND_FAR = 8
/** Width of the scenery strip that repeats as the runner goes by. */
const STRIP = 38
const SAND_TONE = '#d9c08c'
const Z_AXIS = new Vector3(0, 0, 1)

type Shape = 'urchin' | 'coral0' | 'coral1' | 'coral2' | 'jelly'

interface Hazard {
  shape: Shape
  node: Group
  bell?: Object3D
  body?: Object3D
}

export function createRunnerScene(canvas: HTMLCanvasElement, options: RunnerSceneOptions = {}): RunnerScene {
  const sun = new DirectionalLight(0xfff6e4, 2.9)
  const stage = createArcadeStage(canvas, options, { fog: new Color('#0f5f7c'), exposure: 1.1, sun })
  const { scene, camera, clock, low, motion } = stage
  scene.background = stage.own(
    gradientTexture([
      [0, '#2fa9c4'],
      [0.45, '#14708f'],
      [0.8, '#0c4a66'],
      [1, '#083349'],
    ]),
  )
  sun.position.set(-7, 17, 10)
  sun.target.position.set(0, 1, 0)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 7, bottom: -6, near: 4, far: 36 })
  const rim = new DirectionalLight(0x86e4ff, 1.5)
  rim.position.set(6, 7, -8)
  scene.add(sun, sun.target, rim, new HemisphereLight(0x9be2f5, 0x5c4d38, 1.2))

  const rand = seededRandom(20261124)
  const own = <T extends Material>(m: T) => stage.own(m)

  // Scenery is a little dull and blue; hazards are bright with a lit edge, so they read at a glance.
  const rock = own(waterMaterial(clock, { vertexColors: true, triplanar: 0.42, caustics: 0.5, settled: { color: '#5d8a4c', amount: 0.5 }, roughness: 0.95 }))
  const reef = own(waterMaterial(clock, { vertexColors: true, color: '#9fb4bd', caustics: 0.35, roughness: 0.8, side: DoubleSide }))
  const plant = own(waterMaterial(clock, { vertexColors: true, color: '#c4d4cc', caustics: 0.35, roughness: 0.8, side: DoubleSide, sway: motion ? { amount: 0.16, speed: 1.2 } : undefined }))
  const sand = own(waterMaterial(clock, { color: SAND_TONE, caustics: 0.55, roughness: 1 }))
  const urchinSkin = own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.4, rim: { color: '#ff9cf2', strength: 0.9 } }))
  const hotCoral = own(waterMaterial(clock, { vertexColors: true, caustics: 0.35, roughness: 0.55, side: DoubleSide, rim: { color: '#ffd3a8', strength: 0.8 } }))
  const bellSkin = own(
    waterMaterial(clock, {
      vertexColors: true,
      caustics: 0,
      emissive: '#c2409f',
      emissiveIntensity: 0.5,
      roughness: 0.2,
      transparent: true,
      opacity: 0.86,
      side: DoubleSide,
      rim: { color: '#ffd2f6', strength: 1.5 },
    }),
  )
  const armSkin = own(
    waterMaterial(clock, {
      color: '#ffb8ec',
      caustics: 0,
      emissive: '#d95cb6',
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: DoubleSide,
      sway: motion ? { amount: 0.3, speed: 4.2, hang: true } : undefined,
    }),
  )

  // The seafloor and the reef behind it, in one strip that slides by at the runner's speed.
  const strip = new Group()
  scene.add(strip)
  const bed = new Mesh(sandBed(STRIP, -SAND_FAR, 30, 8, 0.1), sand)
  bed.receiveShadow = true
  strip.add(bed)
  const spread = (count: number, near: number, deep: number, place: () => Partial<Placement> = () => ({})): Placement[] =>
    Array.from({ length: count }, (_, i) => ({
      x: ((i + 0.15 + rand() * 0.7) / count) * STRIP - STRIP / 2,
      z: near - rand() * deep,
      turn: rand() * Math.PI * 2,
      scale: 0.75 + rand() * 0.5,
      ...place(),
    }))
  const lay = (parent: Group, g: BufferGeometry, m: Material, places: Placement[]) => {
    const mesh = scatter(g, m, places, { repeat: STRIP })
    parent.add(mesh)
    return mesh
  }
  // Nothing taller than a pebble comes nearer than this, so nothing passes for an obstacle.
  const BACK_LINE = -3.1
  lay(strip, stone(0.9, rand, { squash: 0.7, color: STONE[1] }), rock, spread(9, BACK_LINE - 0.8, 3.6, () => ({ scale: 0.6 + rand() * 1.1, y: 0.05 })))
  lay(strip, stone(0.13, rand, { detail: 2, squash: 0.6, color: '#a39a86' }), reef, spread(16, 3, 5.8, () => ({ y: 0.01 })))
  lay(strip, kelp(5, rand), plant, spread(8, BACK_LINE - 0.8, 3.4))
  lay(strip, kelp(3.2, rand, '#0f3f45', '#5fae7c'), plant, spread(8, BACK_LINE - 0.4, 3.2))
  lay(strip, branchCoral(1.3, rand, CORALS[2]), reef, spread(6, BACK_LINE, 3.4))
  lay(strip, branchCoral(1.7, rand, CORALS[3], { fan: true, depth: 4 }), reef, spread(6, BACK_LINE - 0.3, 3.2, () => ({ turn: (rand() - 0.5) * 1.2 })))
  lay(strip, brainCoral(0.55, rand, CORALS[1]), reef, spread(5, BACK_LINE, 3))
  lay(strip, tubeSponge(1.1, rand, CORALS[4]), reef, spread(6, BACK_LINE, 3.2))
  lay(strip, seagrass(0.6, rand), plant, spread(16, BACK_LINE + 0.6, 4))
  // Low tufts between the camera and the run, for depth.
  lay(strip, seagrass(0.42, rand), plant, spread(9, 3.3, 1.2))
  // Nearer the camera still, only a tall phone sees this far down.
  lay(strip, stone(0.55, rand, { detail: 3, squash: 0.6, color: STONE[2] }), rock, spread(6, 13, 6, () => ({ y: 0.03, scale: 0.6 + rand() * 0.8 })))
  lay(strip, brainCoral(0.4, rand, CORALS[0]), reef, spread(4, 12, 5))
  lay(strip, tubeSponge(0.7, rand, CORALS[5]), reef, spread(4, 12, 5))
  lay(strip, seagrass(0.6, rand), plant, spread(14, 14, 8))

  // Great stacks standing in the haze, sliding slower the further off they are.
  const far = new Group()
  scene.add(far)
  lay(far, seaStack(16, 1.5, rand, STONE[1]), rock, spread(5, -13, 4, () => ({ y: 7 + rand() * 8, scale: 0.9 + rand() * 0.6 })))

  const fishSkin = own(waterMaterial(clock, { vertexColors: true, caustics: 0.3, roughness: 0.45, side: DoubleSide, wiggle: motion ? 0.12 : 0 }))
  const shoals = [
    { speed: 0.5, y: 4.4, z: -6, tones: ['#ffb14a', '#fff0c9'], count: 11 },
    { speed: 0.9, y: 6.4, z: -8, tones: ['#4fc4e8', '#e8fbff'], count: 9 },
    { speed: 0.3, y: 10.5, z: -9, tones: ['#7fd6c9', '#eafff9'], count: 12 },
  ].map((s, n) => {
    const mesh = scatter(
      fish(s.tones[0], s.tones[1]),
      fishSkin,
      Array.from({ length: s.count }, (_, i) => ({ x: (i % 4) * 1.1 + rand() * 0.7, y: (Math.floor(i / 4) - 1) * 0.55 + rand() * 0.4, z: rand() * 1.4, scale: 0.4 + rand() * 0.22 })),
    )
    scene.add(mesh)
    return { ...s, mesh, at: 2 + n * 8 }
  })

  const rays = createRays(clock, { strength: 0.32, slant: 0.32, scale: 0.8 })
  rays.mesh.renderOrder = -1
  const surface = createSurface(clock, { strength: 0.34 })
  const drift = createDrift(clock, new Vector3(28, 26, 7), low ? 70 : 120, { bubbles: 0.3 })
  const sparks = createSparks(190)
  const pulses = createPulses(3)
  scene.add(rays.mesh, surface.mesh, drift.points, sparks.points, ...pulses.meshes)

  // Streaks of current rushing past once the run gets fast.
  const STREAKS = 16
  const streakMaterial = own(new MeshBasicMaterial({ color: '#d9f6ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }))
  const streaks = new InstancedMesh(new PlaneGeometry(1, 0.022), streakMaterial, STREAKS)
  streaks.frustumCulled = false
  scene.add(streaks)
  const streakAt = Array.from({ length: STREAKS }, (_, i) => ({ x: -10 + (i / STREAKS) * 22 + rand() * 2, y: 0.4 + rand() * 4.8, z: -0.5 - rand() * 2.5, long: 0.8 + rand() * 1.8, rate: 1.3 + rand() * 0.7 }))
  const hold = new Object3D()

  // Painted art.
  const tiled = (t: Texture) => {
    t.wrapS = t.wrapT = RepeatWrapping
    return t
  }
  stage.load(options.art?.sand, (t) => {
    sand.map = tiled(t)
    sand.color.set('#efdcb8')
    sand.needsUpdate = true
  })
  stage.load(options.art?.rock, (t) => {
    rock.map = tiled(t)
    rock.color.setRGB(13, 6, 4.2)
    rock.needsUpdate = true
  })
  const BACK = 34
  let backdrop: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null
  stage.load(options.art?.backdrop, (t) => {
    t.wrapS = RepeatWrapping
    backdrop = new Mesh(new PlaneGeometry(96, 32), new MeshBasicMaterial({ map: t, fog: false, depthWrite: false, toneMapped: false }))
    backdrop.renderOrder = -2
    scene.add(backdrop)
    resize()
  })

  // Hazards: each shape built up front, copies kept and reused.
  const shadow = createContactShadows(stage)
  const glowMap = stage.own(glowTexture())
  const glowSkin = own(new MeshBasicMaterial({ map: glowMap, color: '#ff7fd8', transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false, fog: false }))
  const glowPlane = stage.own(new PlaneGeometry(2.3, 2.3))
  const urchin = stage.own(urchinGeometry())
  const corals = [0, 1, 2].map((i) => {
    const r = seededRandom(41 + i * 13)
    const base = stone(0.34, r, { detail: 3, squash: 0.6, color: STONE[i] }).translate(0, 0.08, 0)
    const tone = ['#ff5a3c', '#ff8a1f', '#ff4d7a'][i]
    const main = branchCoral(1.06, r, tone).translate(0, 0.14, 0)
    const small = tubeSponge(0.42, r, CORALS[4]).translate(0.24, 0.06, 0.16)
    return stage.own(join([base, main, small]))
  })
  const bell = stage.own(jellyBell(0.42, '#f7a6e2', '#fff0fb'))
  const arms = stage.own(jellyArms(0.4, 0.62, seededRandom(5)))
  const make = (shape: Shape): Hazard => {
    const node = new Group()
    const solid = (g: BufferGeometry, m: Material) => {
      const mesh = new Mesh(g, m)
      mesh.castShadow = !low
      node.add(mesh)
      return mesh
    }
    node.visible = false
    scene.add(node)
    if (shape === 'urchin') solid(urchin, urchinSkin)
    else if (shape !== 'jelly') solid(corals[Number(shape[5])], hotCoral)
    else {
      const body = new Group()
      const top = new Mesh(bell, bellSkin)
      top.castShadow = !low
      top.position.y = 0.34
      const trail = new Mesh(arms, armSkin)
      trail.position.y = 0.34
      const glow = new Mesh(glowPlane, glowSkin)
      glow.position.set(0, 0.35, -0.5)
      body.add(glow, trail, top)
      node.add(body)
      return { shape, node, bell: top, body }
    }
    return { shape, node }
  }
  const spare = new Map<Shape, Hazard[]>()
  for (const [shape, count] of [
    ['urchin', 9],
    ['coral0', 2],
    ['coral1', 2],
    ['coral2', 2],
    ['jelly', 4],
  ] as [Shape, number][]) {
    spare.set(shape, Array.from({ length: count }, () => make(shape)))
  }
  const placed = new Map<number, Hazard[]>()
  const shadows: Mesh[] = Array.from({ length: 6 }, () => {
    const mesh = shadow(1)
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  const place = (o: Obstacle): Hazard[] => {
    const count = o.kind === 'urchin' || o.kind === 'urchins' ? o.count : 1
    const shape: Shape = count > 1 || o.kind === 'urchin' ? 'urchin' : o.kind === 'coral' ? (`coral${Math.floor(o.variant * 3)}` as Shape) : 'jelly'
    const parts = Array.from({ length: count }, () => spare.get(shape)!.pop() ?? make(shape))
    parts.forEach((part, i) => {
      part.node.visible = true
      if (shape === 'urchin') {
        part.node.scale.setScalar(1.25 + ((o.variant * 7 + i * 0.37) % 1) * 0.25)
        part.node.rotation.y = o.variant * 6 + i
      } else part.node.rotation.y = shape === 'jelly' ? 0 : (o.variant * 40) % 0.8
    })
    return parts
  }
  const letGo = (id: number, parts: Hazard[]) => {
    for (const part of parts) {
      part.node.visible = false
      spare.get(part.shape)!.push(part)
    }
    placed.delete(id)
  }

  const bestMarker = stage.own(createBestMarker('post', 3.2))
  bestMarker.group.visible = false
  bestMarker.group.position.z = -0.6
  scene.add(bestMarker.group)
  let best = 0

  const runner = new Group()
  scene.add(runner)
  const runnerShadow = shadow(1.2)
  scene.add(runnerShadow)
  let character: Character3D | null = null
  const shake = createShake(motion)
  let knock = 0
  let crouch = 0
  let rise = 0
  let footfall = 0
  let drawnDistance = 0

  let distance = 12
  let centerX = 0
  let centerY = 2
  const resize = () => {
    const aspect = stage.fit()
    // The whole way ahead always shows, so no one sees further. A tall phone is short of width, so
    // it gives up a little of the sand behind the runner for a bigger one, and keeps the sand low
    // with water above.
    const narrow = aspect < FIELD_W / FIELD_H
    const left = narrow ? PLAYER_X - BEHIND_ON_PHONE : -FIELD_W / 2
    const viewW = FIELD_W / 2 - left
    centerX = narrow ? (FIELD_W / 2 + left) / 2 : 0
    const viewH = Math.max(FIELD_H, viewW / aspect)
    distance = viewH / 2 / HALF_FOV
    centerY = Math.max(FIELD_H / 2 - VIEW_BELOW, viewH * (narrow ? 0.215 : 0.17))
    const fog = scene.fog as Fog
    fog.near = distance + 3
    fog.far = distance + 27
    for (const p of [drift, sparks]) p.pointScale.value = stage.pointScale()
    const behind = (z: number) => (distance - z) / distance
    rays.fit(centerX, centerY, -8, viewH * aspect * behind(-8) * 1.05, viewH * behind(-8) * 1.02)
    drift.corner.set(-14, centerY - 13, -5.5)
    // The surface shows only where there is room for it, high over a tall screen.
    surface.mesh.position.set(0, centerY + viewH * 0.42, 0)
    surface.mesh.visible = viewH > FIELD_H * 1.4
    surface.near.value = distance - 6
    surface.far.value = distance + 40
    if (backdrop) {
      // The painting's horizon (a quarter of the way up) sits a little above the far edge of the sand.
      const k = (distance + BACK) / (FIELD_H / 2 / HALF_FOV + BACK)
      const edge = centerY - (centerY * (distance + BACK)) / (distance + SAND_FAR)
      backdrop.scale.set(k, k, 1)
      backdrop.position.set(0, edge + 9 * k, -BACK)
    }
  }
  resize()

  const dust = (count: number, speed: number, push: number) =>
    sparks.spray({ x: runner.position.x - 0.1, y: 0.08, z: 0.25, count, color: '#e4cd9c', speed, up: 1, fall: 5, size: 0.2, life: 0.5, push, spread: 0.24 })

  return {
    setLook(look) {
      character = stage.character(look, runner, RUNNER_HEIGHT)
    },
    draw(state, dt, time) {
      clock.uTime.value = time
      const slide = Math.max(0, state.distance - drawnDistance)
      drawnDistance = state.distance
      const playing = state.phase === 'playing'

      // Hazards: bring one in for each the rules have, let go of those left behind.
      let used = 0
      for (const o of state.obstacles) {
        const parts = placed.get(o.id) ?? place(o)
        placed.set(o.id, parts)
        parts.forEach((part, i) => {
          const pulse = motion ? Math.sin(time * 4 + o.variant * 9) : 0
          part.node.position.set(o.x + (i - (parts.length - 1) / 2) * (o.w / parts.length), o.y, 0)
          if (part.bell && part.body) {
            // Bells squeeze and lift as they swim; the hit box stays put.
            part.bell.scale.set(1 + 0.07 * pulse, 1 - 0.1 * pulse, 1 + 0.07 * pulse)
            part.body.position.y = motion ? 0.05 * Math.sin(time * 4 + o.variant * 9 - 1.2) : 0
            part.body.rotation.z = 0.12
          }
        })
        if (used < shadows.length) {
          const s = shadows[used++]
          s.visible = true
          s.position.x = o.x
          const width = o.w + (o.y > 0.5 ? 0.1 : 0.55)
          s.scale.set(width, 1, Math.min(0.75, width * 0.5))
        }
      }
      for (let i = used; i < shadows.length; i++) shadows[i].visible = false
      for (const [id, p] of placed) if (!state.obstacles.some((o) => o.id === id)) letGo(id, p)

      strip.position.x = wrapped(state.distance, STRIP)
      far.position.x = wrapped(state.distance * 0.3, STRIP)
      clock.uScroll.value.x = state.distance
      rays.shift.value = state.distance * 0.1
      drift.drift.x = state.distance * 0.8
      if (backdrop) backdrop.material.map!.offset.x = (state.distance * 0.0035) % 1
      for (const s of shoals) {
        s.at -= slide * 0.35 + s.speed * dt
        if (s.at < -17) s.at = 13 + (Math.abs(s.at * 7919) % 6)
        s.mesh.position.set(s.at, s.y + (motion ? Math.sin(time * 0.6 + s.z) * 0.3 : 0), s.z)
      }

      // The best post rides the sand; it flares as the runner passes it.
      const toBest = best - state.distance
      bestMarker.group.visible = best > 0 && toBest > -FIELD_W && toBest < FIELD_W
      bestMarker.group.position.x = PLAYER_X + toBest
      if (best > 0 && toBest <= 0) bestMarker.pass()
      bestMarker.update(dt, time)

      // Fast current: streaks rush past, brighter the faster it goes.
      const rush = playing && motion ? Math.max(0, (state.speed - 7.5) / (SPEED_MAX - 7.5)) : 0
      streakMaterial.opacity += (rush * 0.3 - streakMaterial.opacity) * Math.min(1, dt * 3)
      streaks.visible = streakMaterial.opacity > 0.01
      if (streaks.visible) {
        streakAt.forEach((s, i) => {
          s.x -= slide * s.rate
          if (s.x < -11) s.x += 23
          hold.position.set(s.x, s.y, s.z)
          hold.scale.set(s.long * (0.7 + rush), 1, 1)
          hold.updateMatrix()
          streaks.setMatrixAt(i, hold.matrix)
        })
        streaks.instanceMatrix.needsUpdate = true
      }

      // Sand kicks up from the runner's feet, more often the faster it goes.
      if (playing && state.grounded) {
        footfall -= dt * (state.speed / SPEED_START)
        if (footfall <= 0) {
          footfall = state.ducking ? 0.06 : 0.15
          dust(state.ducking ? 2 : 3, 1.3, -1.2)
        }
      }

      if (character) {
        if (playing) character.setRun(true, 1 + (state.speed - SPEED_START) / (SPEED_MAX - SPEED_START))
        character.setDuck(playing && state.ducking)
        character.update(dt, time, motion)
      }
      // Knocked back on a crash: it tips over backwards while in the air and sits up once down.
      const wantKnock = state.phase === 'dead' ? (state.grounded ? 0.18 : 0.7) : 0
      knock += (wantKnock - knock) * Math.min(1, dt * (state.phase === 'dead' && !state.grounded ? 14 : 6))
      // It leans into the rise and noses down on the way back to the sand.
      const lean = playing && !state.grounded ? Math.max(-0.16, Math.min(0.14, state.vy * 0.016)) : 0
      rise += (lean - rise) * (1 - Math.exp(-dt * 12))
      crouch += ((state.ducking ? 1 : 0) - crouch) * (1 - Math.exp(-dt * 26))
      runner.position.set(PLAYER_X - knock * 0.25, state.y, 0)
      runner.rotation.set(0, RUN_YAW, 0)
      runner.rotateOnWorldAxis(Z_AXIS, knock + rise)
      runner.scale.set(1 + crouch * 0.04, 1 - crouch * 0.18, 1 + crouch * 0.04)
      const lift = Math.max(0.35, 1 - state.y / 4.5)
      runnerShadow.position.x = runner.position.x
      runnerShadow.scale.set(1.3 * lift, 1, 0.6 * lift)

      sparks.update(dt, slide)
      pulses.update(dt, slide)
      const s = shake.update(dt, time)
      camera.position.set(centerX + s.x, centerY + s.y, distance)
      camera.lookAt(centerX + s.x, centerY + s.y, 0)
      stage.render()
    },
    jump() {
      character?.leap()
      dust(8, 2, -1)
    },
    land() {
      character?.land()
      dust(12, 2.4, -0.6)
    },
    crash() {
      character?.tumble()
      shake.hit(0.22)
      pulses.pulse(PLAYER_X + 0.4, runner.position.y + 0.7, { size: 2.8, color: '#ffd9a8', life: 0.4, z: 0.6 })
      sparks.spray({ x: PLAYER_X + 0.45, y: runner.position.y + 0.7, z: 0.7, count: 18, color: '#ffd9a8', speed: 5.5, up: 0.4, fall: 8, size: 0.16, life: 0.6 })
      sparks.spray({ x: PLAYER_X, y: runner.position.y + 0.9, z: 0.6, count: 10, color: '#dff8ff', speed: 1.8, up: 0.2, fall: -2.4, size: 0.24, life: 1, bubble: true })
    },
    setBest(next) {
      best = next
    },
    reset() {
      for (const [id, p] of [...placed]) letGo(id, p)
      sparks.clear()
      pulses.clear()
      shake.clear()
      bestMarker.reset()
      knock = rise = crouch = 0
      drawnDistance = 0
      character?.setRun(false)
      character?.setDuck(false)
      character?.setPose('rest')
    },
    resize,
    ready: stage.ready,
    pace: stage.pace,
    dispose: stage.dispose,
  }
}
