/**
 * What every arcade scene stands on: the renderer, camera and light, painted art as it arrives, the
 * player's character, a picture size that follows how fast the device can draw, and one place that
 * frees everything. A game's scene file only builds what is in its world.
 */
import {
  CanvasTexture,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Color, DirectionalLight, Material, Object3D, Texture } from 'three'
import { buildCharacter, type Character3D } from '../avatar3d/character'
import { withLoftDetail } from '../avatar3d/loft'
import type { Avatar3DLook } from '../avatar3d/look'
import { bakedLightTexture } from '../avatar3d/stage-light'
import { createResolutionGovernor } from './frame-pacing'
import { createWaterClock, type WaterClock } from './water'

export interface ArcadeSceneOptions {
  /** `low` on phones and small machines: simpler character, no cast shadows. */
  quality?: 'high' | 'low'
  reducedMotion?: boolean
  onContextLost?: () => void
}

/** What the shared game loop needs of any scene. */
export interface ArcadeScene<State> {
  setLook: (look: Avatar3DLook) => void
  /** Draw the state as it is now. `dt` and `time` are seconds of play time (still while frozen). */
  draw: (state: State, dt: number, time: number) => void
  /** A new run (or a new reef for the same one): let go of anything built for the last. */
  reset: () => void
  resize: () => void
  /** Resolves once the painted art is in and every shader is built, so play starts without a hitch. */
  ready: () => Promise<void>
  /** Tell it how long the last frame really took (ms), so it can size the picture to suit. */
  pace: (ms: number) => void
  dispose: () => void
}

/** How long a run waits for painted art before it starts without it. */
const ART_WAIT_MS = 3500

export const FOV = 30
export const HALF_FOV = Math.tan((FOV / 2) * (Math.PI / 180))

export interface ArcadeStage {
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  low: boolean
  motion: boolean
  clock: WaterClock
  /** Painted art (a bucket URL), handed over once it is on the graphics card. */
  load: (url: string | undefined, apply: (texture: Texture) => void) => void
  /** Build the player's character into `parent`, `height` units tall. */
  character: (look: Avatar3DLook, parent: Group, height: number) => Character3D
  /** Size the drawing to the canvas; returns width over height. */
  fit: () => number
  /** Pixels a one-unit speck covers one unit from the camera, for point sizes. */
  pointScale: () => number
  render: () => void
  ready: () => Promise<void>
  pace: (ms: number) => void
  /** Free something the scene graph does not hold. */
  own: <T extends { dispose: () => void }>(thing: T) => T
  dispose: () => void
}

export function createArcadeStage(
  canvas: HTMLCanvasElement,
  options: ArcadeSceneOptions,
  { fog, exposure = 1.08, sun }: { fog: Color; exposure?: number; sun?: DirectionalLight },
): ArcadeStage {
  const low = options.quality === 'low'
  // Phones smooth edges in tile memory for next to nothing, so everyone gets it.
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false })
  const governor = createResolutionGovernor(Math.min(window.devicePixelRatio || 1, 2), low ? 1 : 1.25)
  renderer.setPixelRatio(governor.ratio())
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = exposure
  if (sun && !low) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    sun.castShadow = true
    sun.shadow.mapSize.set(1536, 1536)
    sun.shadow.bias = -0.0008
    sun.shadow.normalBias = 0.03
    sun.shadow.intensity = 0.62
    sun.shadow.radius = 4
  }

  const scene = new Scene()
  scene.fog = new Fog(fog, 20, 60)
  const pmrem = new PMREMGenerator(renderer)
  const baked = bakedLightTexture('cinematic')
  const env = pmrem.fromEquirectangular(baked)
  baked.dispose()
  pmrem.dispose()
  scene.environment = env.texture

  const camera = new PerspectiveCamera(FOV, 1, 0.5, 160)
  const clock = createWaterClock()
  const owned = new Set<{ dispose: () => void }>([env, clock.uCaustics.value])
  const loader = new TextureLoader()
  const waits: Promise<void>[] = []
  let disposed = false
  let built: Character3D | null = null

  const onLost = (event: Event) => {
    event.preventDefault()
    if (!disposed) options.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)
  // Local dev only: what is being drawn, for scripts that measure it.
  if (import.meta.env.DEV) (window as unknown as { __arcadeStage?: unknown }).__arcadeStage = { renderer, scene, camera }

  const size = () => {
    renderer.setSize(canvas.clientWidth || 1, canvas.clientHeight || 1, false)
  }

  return {
    renderer,
    scene,
    camera,
    low,
    motion: !options.reducedMotion,
    clock,
    load(url, apply) {
      if (!url) return
      waits.push(
        new Promise((resolve) => {
          loader.load(
            url,
            (texture) => {
              if (disposed) texture.dispose()
              else {
                texture.colorSpace = SRGBColorSpace
                texture.anisotropy = Math.min(low ? 4 : 8, renderer.capabilities.getMaxAnisotropy())
                owned.add(texture)
                apply(texture)
                renderer.initTexture(texture)
              }
              resolve()
            },
            undefined,
            // Missing art is fine: the scene has its own colours.
            () => resolve(),
          )
        }),
      )
    },
    character(look, parent, height) {
      if (built) {
        built.root.removeFromParent()
        built.dispose()
      }
      const make = () => buildCharacter({ ...look, pose: 'rest' })
      built = low ? withLoftDetail(0.8, make) : make()
      built.root.scale.setScalar(height / built.height)
      built.root.traverse((node) => {
        const mesh = node as Mesh
        const material = mesh.material as Material | Material[] | undefined
        if (!material) return
        mesh.castShadow = !low
        for (const m of Array.isArray(material) ? material : [material]) m.dithering = true
      })
      parent.add(built.root)
      built.bake(renderer, low ? { directions: 24, size: 384 } : undefined)
      return built
    },
    fit() {
      size()
      camera.aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1)
      camera.updateProjectionMatrix()
      return camera.aspect
    },
    pointScale: () => renderer.domElement.height / 2 / HALF_FOV,
    render: () => renderer.render(scene, camera),
    async ready() {
      await Promise.race([Promise.all(waits), new Promise((resolve) => setTimeout(resolve, ART_WAIT_MS))])
      if (disposed) return
      await renderer.compileAsync(scene, camera).catch(() => undefined)
      if (disposed) return
      // Draw everything once behind the loading screen, hidden things too, so every shape is already
      // on the graphics card the first time it is needed.
      const hidden: Object3D[] = []
      const culled: Object3D[] = []
      scene.traverse((node) => {
        if (!node.visible) hidden.push(node)
        if (node.frustumCulled) culled.push(node)
      })
      for (const node of hidden) node.visible = true
      for (const node of culled) node.frustumCulled = false
      renderer.render(scene, camera)
      for (const node of hidden) node.visible = false
      for (const node of culled) node.frustumCulled = true
    },
    pace(ms) {
      if (governor.frame(ms)) {
        renderer.setPixelRatio(governor.ratio())
        size()
      }
    },
    own(thing) {
      owned.add(thing)
      return thing
    },
    dispose() {
      disposed = true
      canvas.removeEventListener('webglcontextlost', onLost)
      built?.dispose()
      const seen = new Set<{ dispose: () => void }>(owned)
      scene.traverse((node: Object3D) => {
        const mesh = node as Mesh
        if (mesh.geometry) seen.add(mesh.geometry)
        const material = mesh.material as Material | Material[] | undefined
        for (const m of Array.isArray(material) ? material : material ? [material] : []) seen.add(m)
        if ((mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) seen.add(mesh as unknown as { dispose: () => void })
      })
      for (const thing of seen) thing.dispose()
      sun?.dispose()
      renderer.dispose()
    },
  }
}

/** A smooth top-to-bottom wash of colour for the water behind everything. */
export function gradientTexture(stops: [number, string][]): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  for (const [at, color] of stops) g.addColorStop(at, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** A soft dark spot that sits under feet and hazards, so heights read at a glance. */
export function createContactShadows(stage: ArcadeStage) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31)
  g.addColorStop(0, 'rgba(8,22,30,0.95)')
  g.addColorStop(0.45, 'rgba(8,22,30,0.5)')
  g.addColorStop(1, 'rgba(8,22,30,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const map = stage.own(new CanvasTexture(canvas))
  const geometry = stage.own(new PlaneGeometry(1, 1))
  geometry.rotateX(-Math.PI / 2)
  const soft = stage.own(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.6, fog: false }))
  const faint = stage.own(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.32, fog: false }))
  return (width: number, light = false): Mesh => {
    const mesh = new Mesh(geometry, light ? faint : soft)
    mesh.scale.set(width, 1, width * 0.5)
    mesh.position.y = 0.02
    mesh.renderOrder = 1
    return mesh
  }
}

/** A round glow, for pearls, crystals, vents and light in a gap. */
export function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.3, 'rgba(255,255,255,0.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new CanvasTexture(canvas)
}

/** The camera's shake after a knock: strongest at once, gone in a third of a second. */
export function createShake(motion: boolean) {
  let left = 0
  let force = 0
  const offset = new Vector3()
  return {
    hit(strength: number) {
      if (!motion) return
      force = Math.max(strength, left > 0 ? force : 0)
      left = 0.34
    },
    update(dt: number, time: number): Vector3 {
      if (left <= 0) return offset.set(0, 0, 0)
      left = Math.max(0, left - dt)
      const s = force * (left / 0.34) ** 2
      return offset.set(Math.sin(time * 71) * s, Math.cos(time * 57) * s * 0.8, 0)
    },
    clear() {
      left = 0
    },
  }
}
