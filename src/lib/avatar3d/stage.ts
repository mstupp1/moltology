/**
 * The stage a character stands on: renderer, studio lighting (baked, plus one live key light), soft ground shadow and
 * drag-to-turn. Framework free, so the creator, portraits and tests can all drive it.
 */
import {
  AdditiveBlending,
  CanvasTexture,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  VSMShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShadowMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Material, MeshStandardMaterial, Object3D, Texture } from 'three'
import type { AvatarPose } from '../avatar/traits'
import { AZIMUTH_MAX, FOV_MAX, FOV_MIN, frameShot, homeFraming, ROLL_MAX, STAGE_FOV, TILT_MAX, TILT_MIN, ZOOM_MAX } from './camera'
import { PLATE } from './sets'
import { buildCharacter, type Character3D } from './character'
import { bakedLightTexture, KEY_WITH_PANELS, type SceneLightHint, type StageLighting } from './stage-light'
import { disposeBakePool, type BakeOptions } from './bake'
import { lookChange, type Avatar3DLook } from './look'
import { withLoftDetail } from './loft'
import { createMolt, MOLT_SPAN, MOLT_STEP_ASIDE, type Molt } from './molt'
import { pickEnding, type HuskEnding } from './molt-endings'
import { unlockMoltSound } from './molt-sound'
import { REACTION_SECONDS, type Reaction } from './motion'
import { createSpinFx, type SpinFx } from './spin-fx'
import { createSpinTracker, NORMAL_DECAY, SPIN_JOY_DECAY, spinJoyVelocity } from './spin-physics'
import { playSpinWhoosh, unlockSpinSound } from './spin-sound'

export { homeFraming } from './camera'

/** How much more room the later stages need across than today's framing gives. */
export const stageGirth = (look?: Pick<Avatar3DLook, 'race' | 'stage'>) =>
  look?.stage === 4 || look?.stage === 3 ? 1 + (look.stage === 4 ? 0.3 : 0.04) * (look.race === 'crab' ? 1 : 0.6) : 1

export interface StageOptions {
  /** Hold still: no breathing, blinking or drift. */
  reducedMotion?: boolean
  /** Starting turn in radians (0 faces the viewer). */
  yaw?: number
  /** Let the visitor drag to turn the character. */
  interactive?: boolean
  /** Keep the drawing buffer so the canvas can be saved as an image. */
  preserveDrawingBuffer?: boolean
  pixelRatio?: number
  /** `portrait` closes in on the head; the default takes in the whole figure. */
  framing?: 'full' | 'portrait'
  /** Draw only when asked (`renderStill`), with no animation loop. */
  manual?: boolean
  /** Cast soft shadows (default true, except a live stage at `low` quality). */
  shadows?: boolean
  /**
   * `studio` (default) is even, soft light for stills. `cinematic` is for the live full-body view:
   * cool rim light, a warm edge and a soft pool of light around the feet.
   * `scene` matches scripted backdrop scenes.
   * All but the key light are baked (stage-light.ts).
   */
  lighting?: StageLighting
  /** Optional backdrop-sampled lighting hint used when `lighting` is `'scene'`. */
  sceneLight?: SceneLightHint
  /**
   * `low` is for phones and weaker machines: a lower pixel ratio, no cast shadow on a live stage
   * (stills keep a small one), a quicker bake and coarser meshes. Either way the stage lowers its own resolution if frames run slow.
   */
  quality?: 'high' | 'low'
  /** How finely to bake the character's creases (bake.ts); small stills ask for a quick one. */
  bake?: BakeOptions
  /** Keep a molt built and compiled in the background, so `molt` starts at once. */
  molt?: boolean
  /** The browser took the 3D context away (too many canvases, or the graphics driver reset). */
  onContextLost?: () => void
}

export interface MoltOptions {
  silent?: boolean
  /** What climbs out, when the molt changes the character. The shell left behind is the old one. */
  into?: Avatar3DLook
  /** Called once, when the last beat is over. */
  onDone?: () => void
}

export interface Stage {
  /**
   * Show this look. Only what changed is redone: a new pose or temperament retargets the bones, a
   * new colour, finish, marking or eye colour repaints the materials, and anything else rebuilds
   * the character. `fresh` always rebuilds.
   */
  setLook: (look: Avatar3DLook, fresh?: boolean, bake?: BakeOptions) => void
  setPose: (pose: AvatarPose, immediate?: boolean) => void
  setYaw: (yaw: number) => void
  /** Slow automatic turntable, in radians per second (0 stops it). */
  setSpin: (speed: number) => void
  /**
   * Glide the camera in on one gear slot and turn the character to show it, or back out to the
   * whole figure with null. Dragging still turns the character while it is framed.
   */
  /** Close in on a gear slot (null for the whole figure). `zoom` above 1 stands further back. */
  focus: (slot: string | null, zoom?: number) => void
  /** Play a short reaction (a flinch, a claw snap, trying on gear, a celebration). */
  react: (kind: Reaction, side?: 1 | -1) => void
  /** Swim in place over the current pose (Character3D.setSwim), and take one stroke. */
  setSwim: (on: boolean) => void
  stroke: () => void
  /** Run, duck, leap, land and tumble over the current pose (Character3D.setRun and friends). */
  setRun: (on: boolean, pace?: number) => void
  setDuck: (on: boolean) => void
  leap: () => void
  land: () => void
  tumble: () => void
  /** Bounce off something and flail while falling (Character3D.bounce and setFall). */
  bounce: (strength?: number) => void
  setFall: (on: boolean) => void
  /** Hit something overhead (Character3D.bonk). */
  bonk: () => void
  /**
   * Molt (prototype, molt.ts): the character pops out of its old shell and lands beside it. The
   * shell then does one of five things, a different one each time unless `ending` names it. It
   * stays until `clearMolt`, which walks the character back to its mark, or a new look. Asking
   * again once it is over replays it from the start.
   */
  molt: (ending?: HuskEnding, how?: MoltOptions) => void
  /** Allow the molt's sounds. Call from the press itself when `molt` follows a little later. */
  unlockSound: () => void
  clearMolt: () => void
  /** Zoom (1 is the whole figure) and tilt back to where they started. */
  resetView: () => void
  /**
   * Direct the camera for scripted animation: `zoom` (1 is the whole figure, up to 3 for a face
   * close-up), `tilt` (radians, looking down from above when positive) and `pan` (world units;
   * positive moves the character to the viewer's left, leaving room on the right) and `lift`
   * (world units; positive aims higher, so the character sits lower with room above it). The
   * camera glides to the new place (`rate` sets how quickly: 6 is the usual snappy glide, 1 a slow
   * creep across a scene); `cut` jumps there in the next frame.
   */
  setCamera: (camera: {
    zoom?: number
    tilt?: number
    pan?: number
    lift?: number
    azimuth?: number
    roll?: number
    fov?: number
    targetZ?: number
    rate?: number
    cut?: boolean
    subject?: number
  }) => void
  /**
   * Several characters on one stage, for scripted animation: the first is the stage's own
   * character (camera framing follows it), the rest stand beside it. `x` and `z` are world units
   * along the floor, `yaw` turns each one (0 faces the viewer).
   */
  setCast: (members: readonly { look: Avatar3DLook; x: number; z?: number; yaw?: number }[]) => void
  /** A cast member by position in the last setCast (0 is the stage's own character). */
  member: (index: number) => Character3D | null
  /** Turn one cast member (radians, 0 faces the viewer). */
  setMemberYaw: (index: number, yaw: number) => void
  /** Move one cast member along the floor (world units), as when it walks to a new mark. */
  setMemberPosition: (index: number, x: number, z: number) => void
  /**
   * Camera life for scripted animation: `handheld` is a slow drift so a held shot never looks
   * locked off (0 none, 1 subtle); `shake` jolts the camera by that much and it dies away in
   * about half a second (1 a punchline hit, 2 a crash).
   */
  setCameraLife: (life: { handheld?: number; shake?: number }) => void
  /** Set dressing for scripted animation: replaces the last props (which are freed). Null clears. */
  setProps: (props: Object3D | null) => void
  /** Optional 3D plane aligned to the camera just behind the cast (e.g. poster hook titles). */
  setBehindLayer?: (layer: { mesh: Mesh; depthOffset?: number } | null) => void
  /** Switch a manual stage between the whole figure and the head-and-shoulders framing. */
  setFraming: (framing: 'full' | 'portrait') => void
  /**
   * Move time on by `dt` seconds and draw. For manual stages (tests and review renders); pass
   * `render = false` to move everything on without drawing (skipping ahead to a later frame).
   */
  step: (dt: number, render?: boolean) => void
  /**
   * For renders that average several drawings into a frame: shift the next drawing by part of a
   * pixel (`x`, `y`) and move the camera across its lens while it stays pointed at its subject, so
   * whatever stands nearer or further goes soft. `right` and `up` are how many pixels that shifts
   * the back wall. Null puts it back.
   */
  setLens: (lens: { x: number; y: number; right: number; up: number } | null) => void
  resize: () => void
  /** Stop drawing while the character is off screen, and pick up again when it is back. */
  setActive: (active: boolean) => void
  /** Draw one frame now, at a fixed time. Used for stills. */
  renderStill: (time?: number) => void
  character: () => Character3D | null
  /** The current frame as a PNG data URL. Needs `preserveDrawingBuffer`. */
  snapshot: () => string
  dispose: () => void
}

/** A feathered pool of studio light beneath the character's shadow. */
function floorLightTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(182,214,231,0.29)')
  g.addColorStop(0.45, 'rgba(157,204,221,0.19)')
  g.addColorStop(0.72, 'rgba(111,176,201,0.075)')
  g.addColorStop(1, 'rgba(111,176,201,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new CanvasTexture(canvas)
}

/** A soft white disc, tinted and drawn behind a glowing shell as its halo. */
function haloTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.2)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new CanvasTexture(canvas)
}

function contactShadowTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.45, 'rgba(0,0,0,0.28)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new CanvasTexture(canvas)
}

function footShadowTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.85)')
  g.addColorStop(0.32, 'rgba(0,0,0,0.58)')
  g.addColorStop(0.65, 'rgba(0,0,0,0.18)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new CanvasTexture(canvas)
}

/** Straight on, with the same slight padding at every portrait resolution. */
export function framePortrait(camera: PerspectiveCamera, { y, size }: Character3D['portrait']): void {
  const dist = (size / 2 / Math.tan((camera.fov * Math.PI) / 360) / Math.min(camera.aspect, 1)) * 1.02
  camera.position.set(0, y + 0.02, dist)
  camera.lookAt(0, y, 0)
  camera.updateProjectionMatrix()
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * Dither every material under `root`: a few levels of noise below one 8-bit step, so the dark
 * gradients (floor glow, halo, shaded coats) do not show bands. Must run before first draw.
 */
function dither(root: Object3D): void {
  root.traverse((node) => {
    const material = (node as Mesh).material as Material | Material[] | undefined
    for (const m of Array.isArray(material) ? material : material ? [material] : []) m.dithering = true
  })
}

export function createStage(canvas: HTMLCanvasElement, options: StageOptions = {}): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: options.preserveDrawingBuffer })
  const low = options.quality === 'low'
  let pixelRatio = options.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2)
  let resolutionLimit = pixelRatio
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1
  // A live character on a phone goes without the cast shadow: the baked creases and the soft
  // blob under its feet carry the depth, and the shadow map was the heaviest part of a frame.
  const shadowsEnabled = options.shadows ?? !(low && !options.manual)
  renderer.shadowMap.enabled = shadowsEnabled
  renderer.shadowMap.type = VSMShadowMap
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const lighting = options.lighting ?? 'studio'
  const cinematic = lighting === 'cinematic'
  const sceneMode = lighting === 'scene'
  // The soft lights (sky and floor bounce, fill, rim and kicker) are baked into one environment
  // picture (stage-light.ts), so only the key light is worked out live.
  const pmrem = new PMREMGenerator(renderer)
  const baked = bakedLightTexture(lighting, options.sceneLight)
  const env = pmrem.fromEquirectangular(baked)
  baked.dispose()
  pmrem.dispose()
  scene.environment = env.texture
  if (sceneMode) renderer.toneMappingExposure = options.sceneLight?.exposure ?? 0.96

  const camera = new PerspectiveCamera(STAGE_FOV, 1, 0.1, 50)

  const key = new DirectionalLight(
    sceneMode ? (options.sceneLight?.key ?? 0xfff5ea) : 0xfff4e8,
    (sceneMode ? 3.15 : cinematic ? 3 : 3.2) * KEY_WITH_PANELS,
  )
  if (sceneMode) key.position.set(3.1, 5.35, 3.7)
  else key.position.set(3.7, 4.4, 3.8)
  key.castShadow = true
  const shadowSize = low ? 512 : options.manual ? 2048 : 1024
  key.shadow.mapSize.set(shadowSize, shadowSize)
  key.shadow.camera.left = key.shadow.camera.bottom = -3.0
  key.shadow.camera.right = key.shadow.camera.top = 3.0
  key.shadow.camera.near = 1
  key.shadow.camera.far = 12
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.012
  key.shadow.radius = sceneMode ? 13 : 4.5
  key.shadow.blurSamples = low ? 8 : sceneMode ? 24 : 16
  key.target.position.set(0, 1, 0)
  scene.add(key, key.target)

  // One soft cast shadow over the whole set. The separate contact
  // shadows under the feet stay tight even when the key is diffuse.
  const groundMaterial = new ShadowMaterial(sceneMode ? { color: 0x1a1429, opacity: 0.25 } : { opacity: 0.44 })
  groundMaterial.depthWrite = false
  const ground = new Mesh(new PlaneGeometry(8, 8), groundMaterial)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = 0.0015
  ground.renderOrder = -1
  ground.receiveShadow = true
  const blobTexture = contactShadowTexture()
  const blobBaseOpacity = shadowsEnabled ? 0.42 : 0.62
  const blob = new Mesh(
    new PlaneGeometry(1.9, 1.3),
    new MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false, opacity: blobBaseOpacity }),
  )
  blob.rotation.x = -Math.PI / 2
  blob.position.y = 0.002
  const footShadowTex = footShadowTexture()
  const makeFootShadows = (): [Mesh, Mesh] => {
    const makeOne = () => {
      const mesh = new Mesh(
        new PlaneGeometry(0.52, 0.46),
        new MeshBasicMaterial({ map: footShadowTex, transparent: true, depthWrite: false, opacity: 0.72 }),
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = 0.0025
      mesh.renderOrder = -1
      mesh.visible = false
      // The same as the stage's own, so a second pair needs no new shader.
      dither(mesh)
      scene.add(mesh)
      return mesh
    }
    return [makeOne(), makeOne()]
  }
  const primaryFeet = makeFootShadows()
  const solePos = new Vector3()
  const updateFootShadows = (char: Character3D | null, seatY: number, bodyBlob: Mesh, footMeshes: [Mesh, Mesh]) => {
    if (!char || Math.abs(seatY) > 0.05) {
      footMeshes[0].visible = false
      footMeshes[1].visible = false
      bodyBlob.visible = false
      return
    }
    bodyBlob.visible = true
    char.root.updateMatrixWorld(true)
    const leg = char.rig.wear!.leg
    const scale = char.root.scale.x
    const tags = ['footL', 'footR'] as const
    let minLift = Infinity
    for (let i = 0; i < 2; i++) {
      const bone = char.rig.bones.get(tags[i])
      const mesh = footMeshes[i]
      if (!bone) {
        mesh.visible = false
        continue
      }
      solePos.set(0, -leg.ankle, leg.footLength * 0.14).applyMatrix4(bone.matrixWorld)
      const lift = Math.max(0, solePos.y)
      if (lift < minLift) minLift = lift
      // A contact patch needs no shadow map. Keep it on live phones
      // and scale it to the foot, even on the shortest and tallest builds.
      if (shadowsEnabled || (!options.manual && options.shadows !== false)) {
        mesh.visible = lift < 1.2
        mesh.position.set(solePos.x, 0.0025, solePos.z)
        const spread = scale * (1 + lift * 1.5)
        mesh.scale.set(spread * leg.footWidth / 0.38, spread * leg.footLength / 0.34, 1)
        ;(mesh.material as MeshBasicMaterial).opacity = 0.74 / (1 + lift * 4.5)
      } else {
        mesh.visible = false
      }
    }
    const airLift = Number.isFinite(minLift) ? minLift : 0
    bodyBlob.scale.setScalar(scale / (1 + airLift * 0.55))
    ;(bodyBlob.material as MeshBasicMaterial).opacity = blobBaseOpacity / (1 + airLift * 1.4)
  }
  scene.add(ground, blob)
  const poolTexture = cinematic ? floorLightTexture() : null
  const pool = poolTexture
    ? new Mesh(new PlaneGeometry(2.8, 2.15), new MeshBasicMaterial({ map: poolTexture, transparent: true, depthWrite: false }))
    : null
  if (pool) {
    pool.rotation.x = -Math.PI / 2
    pool.renderOrder = -2
    pool.position.y = 0.001
    scene.add(pool)
  }

  // Shells with the glow finish light the water around them.
  const glowTexture = haloTexture()
  const halo = new Sprite(new SpriteMaterial({ map: glowTexture, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, opacity: 0.5 }))
  halo.renderOrder = -1
  halo.visible = false
  scene.add(halo)
  dither(scene)
  let glowing = false
  const lightHalo = (look: Avatar3DLook, height: number) => {
    glowing = look.finish === 'glow'
    if (!glowing) return
    halo.material.color.set(look.palette.base)
    halo.position.set(0, height * 0.56, -0.2)
    halo.scale.setScalar(height * 1.9)
  }

  let character: Character3D | null = null
  // Scripted animation only: where the stage's own character stands, the others beside it, and
  // any set dressing.
  let primaryX = 0
  let primaryZ = 0
  let extras: { character: Character3D; x: number; z: number; yaw: number; blob: Mesh; feet: [Mesh, Mesh]; still?: boolean }[] = []
  let props: Object3D | null = null
  let behindLayer: { mesh: Mesh; depthOffset?: number } | null = null
  const freeProps = (node: Object3D) => {
    node.removeFromParent()
    node.traverse((child) => {
      const extraTex = child.userData?.extraTextures as Texture[] | undefined
      if (Array.isArray(extraTex)) for (const t of extraTex) t.dispose()
      const mesh = child as Mesh
      mesh.geometry?.dispose()
      const material = mesh.material as MeshStandardMaterial | MeshBasicMaterial | (MeshStandardMaterial | MeshBasicMaterial)[] | undefined
      for (const m of Array.isArray(material) ? material : material ? [material] : []) {
        m.map?.dispose()
        if ('alphaMap' in m) m.alphaMap?.dispose()
        m.dispose()
      }
    })
  }
  /** Take everyone else off the stage. A shell that is about to be used again is kept. */
  const clearExtras = (keepShell = false) => {
    for (const e of extras) {
      if (!(keepShell && e.still)) e.character.dispose()
      e.blob.removeFromParent()
      e.blob.geometry.dispose()
      ;(e.blob.material as MeshBasicMaterial).dispose()
      for (const f of e.feet) {
        f.removeFromParent()
        f.geometry.dispose()
        ;(f.material as MeshBasicMaterial).dispose()
      }
    }
    extras = []
  }
  // The molt being performed, or standing finished with its shell still out.
  interface MoltRun {
    act: Molt
    /** The stage's own character, which comes back when the molt is put away. */
    member: Character3D
    into?: string
    compiled: boolean
    drawn: boolean
    /** Under way, rather than waiting for its shaders. */
    ready: boolean
    done: boolean
    how?: MoltOptions
  }
  let molt: MoltRun | null = null
  /** Built ahead of the press (`options.molt`). */
  let spare: MoltRun | null = null
  let spareTimer: ReturnType<typeof setTimeout> | undefined
  let nextEnding: HuskEnding = pickEnding(null)
  let walkHome = false
  /** The molt's own framing, on top of whatever zoom and pan the visitor chose. */
  let shotZoom = 1
  let shotPan = 0
  let shotLift = 0
  const endMolt = () => {
    if (!molt) return
    molt.act.dispose()
    character = molt.member
    // Shed already: it stands among the extras. Otherwise it is still waiting, hidden.
    if (extras.some((e) => e.still)) clearExtras()
    else molt.act.husk.dispose()
    molt = null
    // Interrupted in the air: feet down.
    if (character) {
      character.root.userData.jumpY = 0
      character.land()
    }
    shotZoom = 1
    shotPan = shotLift = 0
  }
  /** A phone builds its live characters from slightly coarser meshes; stills choose their own detail. */
  const buildLive = (look: Avatar3DLook) => (low && !options.manual ? withLoftDetail(0.8, () => buildCharacter(look)) : buildCharacter(look))
  const bakeLive = (who: Character3D, override?: BakeOptions) => who.bake(renderer, override ?? options.bake ?? (low && !options.manual ? { directions: 24, size: 384 } : undefined))
  const buildMolt = (member: Character3D, into?: Avatar3DLook): MoltRun => {
    const grown = into && buildLive(into)
    const act = createMolt(member, grown)
    if (grown) {
      dither(grown.root)
      bakeLive(grown)
      scene.add(grown.root)
    }
    dither(act.husk.root)
    dither(act.mess)
    act.husk.root.visible = act.mess.visible = false
    bakeLive(act.husk)
    scene.add(act.husk.root, act.mess, act.warmUp)
    const run: MoltRun = { act, member, into: into && JSON.stringify(into), compiled: false, drawn: false, ready: false, done: false }
    const compiled = () => {
      run.compiled = true
      if (run === molt || run === spare) wake()
    }
    if (options.manual) {
      renderer.compile(scene, camera)
      compiled()
    } else void renderer.compileAsync(scene, camera).then(compiled, compiled)
    return run
  }
  const dropSpare = () => {
    clearTimeout(spareTimer)
    spare?.act.dispose()
    spare?.act.husk.dispose()
    spare = null
  }
  /** Build the next molt once the character has been left alone for a moment. */
  const readySpare = () => {
    dropSpare()
    if (!options.molt || options.manual) return
    spareTimer = setTimeout(() => {
      if (disposed || molt || !character) return
      if (dragging || !active) return readySpare()
      spare = buildMolt(character)
    }, 400)
  }
  /**
   * Draw everything a molt will need once, under the frame about to be drawn over it, so that
   * sending it to the graphics card does not hold up the performance.
   */
  const rehearseMolt = (run: MoltRun) => {
    run.drawn = true
    if (options.manual) return
    const { husk, mess, warmUp } = run.act
    const grown = run.act.grown?.root
    husk.root.visible = mess.visible = warmUp.visible = true
    if (grown) grown.visible = true
    renderer.render(scene, camera)
    husk.root.visible = mess.visible = warmUp.visible = false
    if (grown) grown.visible = false
  }
  const addShadow = (x: number, z: number) => {
    const material = (blob.material as MeshBasicMaterial).clone()
    material.opacity = blobBaseOpacity
    const shadow = new Mesh(blob.geometry.clone(), material)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(x, 0.002, z)
    scene.add(shadow)
    return shadow
  }
  /** Move the character, the shell and the camera to where the molt has them this frame. */
  const playMolt = (dt: number) => {
    const waiting = molt ?? spare
    if (waiting?.compiled && !waiting.drawn) {
      rehearseMolt(waiting)
      // That took a while; do not count it as performance time.
      dt = 0
    }
    if (!molt?.compiled || !character) return
    if (!molt.ready) {
      molt.act.begin(nextEnding, molt.how?.silent)
      molt.act.mess.visible = true
      molt.ready = true
    }
    const { frame: at, split, jolt, done } = molt.act.update(dt, Boolean(options.reducedMotion))
    if (split) {
      // From here on the stage's character is whoever climbed out.
      character = molt.act.grown ?? character
      extras.push({ character: molt.act.husk, x: 0, z: 0, yaw, blob: addShadow(0, 0), feet: makeFootShadows(), still: true })
    }
    const shell = extras.find((e) => e.still)
    if (shell) shell.yaw = at.ending.yaw
    if (jolt) shake = Math.max(shake, jolt)
    primaryX = at.x
    primaryZ = at.z
    character.root.userData.jumpY = at.y
    // Once it is over the visitor can turn the character again.
    if (!molt.done) yaw = at.shed ? at.yaw : yaw * Math.exp(-dt * 8)
    const over = done && !molt.done
    molt.done = done
    const span = MOLT_SPAN * stageGirth(character.look) + 0.8 * (molt.act.aside - MOLT_STEP_ASIDE)
    const need = ((span / 2 / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect)) * 1.06) / home.dist
    shotZoom = (1 + 0.16 * at.push) * (1 + (1 / Math.max(1.08, need) - 1) * at.wide)
    // Lead the jump, so the landing is already in the picture.
    shotPan = (molt.act.aside / 2) * at.wide - 0.16 * at.watch
    // Closing in rises toward the face. Hold the floor in the picture, so the feet are not cut off.
    const near = clamp((shotZoom - 1) / (ZOOM_MAX - 1), 0, 1)
    const head = character.height * 0.8 + ((character.root.userData.seatY as number | undefined) ?? 0)
    const bottom = home.lookY + (head - home.lookY) * near - (home.dist / shotZoom) * Math.tan((camera.fov * Math.PI) / 360)
    shotLift = Math.min(0, -0.2 - bottom) * at.push
    if (over) molt.how?.onDone?.()
  }
  /** After the shell is put away, scuttle sideways back to the middle. */
  const stepHome = (dt: number) => {
    if (!walkHome || !character) return
    const step = 1.5 * dt
    if (options.reducedMotion || Math.abs(primaryX) <= step) {
      primaryX = primaryZ = 0
      walkHome = false
      shotPan = 0
      character.setWalk(null)
      return
    }
    primaryZ *= 1 - Math.min(1, step / Math.abs(primaryX))
    primaryX -= Math.sign(primaryX) * step
    shotPan = primaryX
    character.setWalk({ x: -Math.sign(primaryX) * 1.5, z: 0 })
  }
  // The character just replaced. Freed only after the next one has been drawn, so the shader
  // programs both share stay alive in between instead of being thrown away and recompiled.
  let retired: Character3D | null = null
  // Where the camera sits to take in the whole figure, and where it is now on its way there.
  let home = homeFraming(1.8, camera.aspect)
  const eye = new Vector3()
  const aim = new Vector3()
  let started = false
  let focused: string | null = null
  let focusZoom = 1
  let focusYaw: number | null = null
  const place = (position: Vector3, look: Vector3) => {
    eye.copy(position)
    aim.copy(look)
    camera.position.copy(eye)
    camera.lookAt(aim)
  }
  const wantPosition = new Vector3()
  const lookShift = new Vector3()
  const wantLook = new Vector3()
  const UP = new Vector3(0, 1, 0)
  const closeAt = new Vector3()
  /** Where the camera wants to be this frame: home, or close on the focused slot as it turns. */
  const target = () => {
    const close = focused && character ? character.focusOf(focused) : null
    if (!close) {
      const on = subject > 0 ? (extras[subject - 1]?.character ?? character) : character
      const seatY = (on?.root.userData.seatY as number | undefined) ?? 0
      frameShot(home, (on?.height ?? 1.8) * 0.8 + seatY, zoom * shotZoom, tilt, pan + shotPan, lift + shotLift, wantPosition, wantLook, {
        azimuth,
        fov: curFov,
        targetZ,
      })
      return
    }
    const at = closeAt.copy(close.at).applyAxisAngle(UP, yaw)
    const vfov = (camera.fov * Math.PI) / 180
    const size = close.size * focusZoom
    const dist = ((size / 2 / Math.tan(vfov / 2) / Math.min(camera.aspect, 1)) * 1.08) / zoom
    wantLook.set(at.x + pan, at.y + lift, at.z)
    wantPosition.set(wantLook.x, wantLook.y + size * 0.12 + dist * Math.sin(tilt), wantLook.z + dist * Math.cos(tilt))
  }
  let yaw = options.yaw ?? 0
  let zoom = 1
  let subject = 0
  let tilt = 0
  let pan = 0
  let lift = 0
  let azimuth = 0
  let roll = 0
  let fov = STAGE_FOV
  let targetZ = 0
  let curRoll = 0
  let curFov = STAGE_FOV
  let glideRate = 6
  let handheld = 0
  let shake = 0
  let framing = options.framing ?? 'full'
  let spin = 0
  let velocity = 0
  let dragging = false
  let lastY = 0
  let disposed = false
  let raf = 0
  let last = 0
  let clock = 0
  let active = true
  // With motion held, nothing moves on its own, so frames are drawn only for a while after a change.
  let awake = 1.5
  const wake = () => {
    awake = 1.5
  }
  let slow = 16
  let frames = 0
  // The eyes follow the pointer anywhere on the page, for a while after it last moved.
  const follow = Boolean(options.interactive) && !options.reducedMotion
  let seen: { x: number; y: number; at: number } | null = null
  let canvasRect: DOMRect | null = null
  let canvasRectDirty = true
  const markCanvasRectDirty = () => {
    canvasRectDirty = true
  }
  const onSeen = (e: PointerEvent) => {
    seen = { x: e.clientX, y: e.clientY, at: performance.now() }
  }

  const frame = () => {
    const w = canvas.clientWidth || canvas.width
    const h = canvas.clientHeight || canvas.height
    camera.aspect = w / Math.max(h, 1)
    if (framing === 'portrait') {
      framePortrait(camera, character?.portrait ?? { y: 1.5, size: 1.2 })
      return
    }
    // In the tall phone viewer the nearest gauntlet can project past the
    // edge of the frame. Allow a little extra width for the turntable.
    const aspect = options.interactive && camera.aspect < 1 ? camera.aspect * 0.93 : camera.aspect
    home = homeFraming(Math.max(character?.height ?? 1.8, molt?.act.grown?.height ?? 0), aspect, camera.fov)
    // The later stages grow wider faster than taller: step back until the claws fit.
    home.dist *= stageGirth((molt?.act.grown ?? character)?.look)
    camera.updateProjectionMatrix()
    if (!started) place(wantPosition.set(0, home.positionY, home.dist), wantLook.set(0, home.lookY, 0))
  }

  const resize = () => {
    // A canvas that is not on the page has no layout size, so it keeps the size it was given.
    const w = canvas.clientWidth || canvas.width
    const h = canvas.clientHeight || canvas.height
    if (w && h) {
      // A small phone preview can draw at 2x for fewer pixels than a 320px stage
      // at 1.5x. Keep the old cap for larger views and respect adaptive reductions.
      const cap = low && !options.manual && options.pixelRatio == null ? Math.max(1.5, 480 / Math.max(w, h)) : Infinity
      pixelRatio = Math.min(resolutionLimit, cap)
      if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
      renderer.setSize(w, h, false)
    }
    canvasRect = canvas.getBoundingClientRect()
    canvasRectDirty = false
    frame()
  }

  let lens: { x: number; y: number; right: number; up: number } | null = null
  const draw = (dt: number, time: number, render = true) => {
    playMolt(dt)
    stepHome(dt)
    if (framing !== 'portrait') {
      const k = options.reducedMotion || !started ? 1 : 1 - Math.exp(-dt * glideRate)
      curFov += (fov - curFov) * k
      curRoll += (roll - curRoll) * k
      if (Math.abs(camera.fov - curFov) > 1e-4) {
        camera.fov = curFov
        camera.updateProjectionMatrix()
      }
      target()
      // Ease in like a game camera; snap when motion is reduced or nothing has been drawn yet.
      eye.lerp(wantPosition, k)
      aim.lerp(wantLook, k)
      camera.position.copy(eye)
      shake *= Math.exp(-dt * 7)
      if (handheld || shake > 1e-3) {
        // A slow handheld drift (sums of slow waves, so a re-render moves the same way) and a jolt
        // that dies away, both scaled to how far off the camera is so close shots move as much.
        const d = eye.distanceTo(aim)
        const t = time
        const driftX = Math.sin(t * 0.71) + 0.6 * Math.sin(t * 1.37 + 1.1)
        const driftY = Math.sin(t * 0.53 + 2.3) + 0.5 * Math.sin(t * 1.19 + 0.4)
        const jolt = (a: number, b: number) => (Math.sin(t * a) + Math.sin(t * b + 1.7)) * 0.5
        camera.position.x += d * (0.0035 * handheld * driftX + 0.018 * shake * jolt(53, 37))
        camera.position.y += d * (0.0025 * handheld * driftY + 0.014 * shake * jolt(47, 29))
        lookShift.set(d * (0.002 * handheld * driftY + 0.008 * shake * jolt(41, 59)), d * 0.0015 * handheld * driftX, 0)
        camera.lookAt(lookShift.add(aim))
      } else camera.lookAt(aim)
      if (Math.abs(curRoll) > 1e-5) camera.rotateZ(curRoll)
      started = true
    }
    const primarySeatY = (character?.root.userData.seatY as number | undefined) ?? 0
    if (character) {
      character.root.rotation.y = yaw
      character.root.position.set(primaryX, primarySeatY + (character.root.userData.jumpY ?? 0), primaryZ)
      character.update(dt, time, !options.reducedMotion)
      if (molt?.ready) molt.act.follow()
    }
    blob.position.set(primaryX, 0.002, primaryZ)
    for (const e of extras) {
      e.character.root.rotation.y = e.yaw
      e.character.root.position.set(e.x, ((e.character.root.userData.seatY as number | undefined) ?? 0) + (e.character.root.userData.jumpY ?? 0), e.z)
      e.blob.position.set(e.x, 0.002, e.z)
      if (!e.still) e.character.update(dt, time, !options.reducedMotion)
    }
    // With a cast, everyone has moved now: settle claws that swung into a neighbour (scripted only).
    for (let pass = 0; extras.length && pass < 3; pass++) {
      character?.settleContacts()
      for (const e of extras) e.character.settleContacts()
    }
    updateFootShadows(character, primarySeatY, blob, primaryFeet)
    for (const e of extras) {
      updateFootShadows(e.character, (e.character.root.userData.seatY as number | undefined) ?? 0, e.blob, e.feet)
    }
    spinFx?.update(dt)
    // A close portrait would be all halo, so only the whole figure wears it.
    halo.visible = glowing && framing === 'full'
    if (!render) return
    if (behindLayer && behindLayer.mesh.visible) {
      camera.updateMatrixWorld(true)
      const camToAim = camera.position.distanceTo(aim)
      const maxBeforePlate = Math.max(0.5, camera.position.z - PLATE.z - 0.25)
      const d = Math.min(camToAim + (behindLayer.depthOffset ?? 0.55), maxBeforePlate)
      const vfov = (camera.fov * Math.PI) / 180
      const planeH = 2 * d * Math.tan(vfov / 2)
      const planeW = planeH * camera.aspect
      behindLayer.mesh.position.copy(camera.position)
      behindLayer.mesh.quaternion.copy(camera.quaternion)
      behindLayer.mesh.translateZ(-d)
      behindLayer.mesh.scale.set(planeW, planeH, 1)
    }
    if (lens) {
      const { width, height } = canvas
      camera.setViewOffset(width, height, lens.x, lens.y, width, height)
      if (lens.right || lens.up) {
        const far = camera.position.distanceTo(aim)
        const wall = Math.max(far + 0.5, camera.position.z - PLATE.z)
        const unit = (far * wall * 2 * Math.tan((camera.fov * Math.PI) / 360)) / ((wall - far) * height)
        camera.translateX(lens.right * unit)
        camera.translateY(lens.up * unit)
        camera.rotateY(Math.atan2(lens.right * unit, far))
        camera.rotateX(-Math.atan2(lens.up * unit, far))
      }
    }
    renderer.render(scene, camera)
    retired?.dispose()
    retired = null
  }

  const tick = (now: number) => {
    if (disposed) return
    raf = requestAnimationFrame(tick)
    const elapsed = last ? now - last : 0
    const dt = Math.min(elapsed / 1000 || 0, 0.05)
    last = now
    clock += dt
    // If frames run slow for a while, draw fewer pixels, and then drop the cast shadow.
    if (elapsed > 0 && elapsed < 250 && (!options.reducedMotion || awake > 0)) {
      slow = slow * 0.95 + elapsed * 0.05
      if (++frames > 90 && slow > 30) {
        frames = 0
        if (pixelRatio > 1) {
          resolutionLimit = Math.max(1, pixelRatio - 0.5)
          resize()
        } else if (key.castShadow) key.castShadow = false
      }
    }
    if (character && follow) {
      if (seen && now - seen.at < 4000) {
        if (!canvasRect || canvasRectDirty) {
          canvasRect = canvas.getBoundingClientRect()
          canvasRectDirty = false
        }
        const box = canvasRect
        character.lookAt({
          x: clamp((seen.x - box.left - box.width / 2) / (box.width / 2), -2, 2),
          y: clamp(-(seen.y - box.top - box.height / 2) / (box.height / 2), -2, 2),
        })
      } else character.lookAt(null)
    }
    if (!dragging) {
      if (focusYaw !== null) {
        // Turn the short way round to show the focused part.
        const delta = Math.atan2(Math.sin(focusYaw - yaw), Math.cos(focusYaw - yaw))
        yaw += options.reducedMotion ? delta : delta * (1 - Math.exp(-dt * 6))
        if (!focused && Math.abs(delta) < 1e-3) focusYaw = null
      } else yaw += (spin + velocity) * dt
      const decay = clock < spinJoyUntil ? SPIN_JOY_DECAY : NORMAL_DECAY
      velocity *= Math.exp(-dt * decay)
    }
    if (options.reducedMotion) {
      const moving = eye.distanceToSquared(wantPosition) > 1e-6 || aim.distanceToSquared(wantLook) > 1e-6
      if (dragging || spin !== 0 || Math.abs(velocity) > 0.002 || moving) wake()
      if (awake <= 0) return
      awake -= dt
    }
    draw(dt, clock)
  }

  const touches = new Map<number, { x: number; y: number }>()
  let pinch: { span: number; zoom: number } | null = null
  let press: { x: number; y: number; at: number; moved: number } | null = null
  let lastTap = 0
  const raycaster = new Raycaster()
  const span = () => {
    const [a, b] = [...touches.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  /** A tap on the character: a claw snaps, anywhere else makes it jump. */
  const tap = (e: PointerEvent) => {
    if (!character || options.reducedMotion) return
    const box = canvas.getBoundingClientRect()
    const at = new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1)
    raycaster.setFromCamera(at, camera)
    const hit = raycaster.intersectObject(character.root, true)[0]
    if (!hit) return
    const bone = character.boneOf(hit.object) ?? ''
    const claw = /^(claw|thumb|forearm)([LR])$/.exec(bone)
    if (claw) character.react('snap', claw[2] === 'L' ? 1 : -1)
    else character.react('poke')
    wake()
  }
  let spinFx: SpinFx | null = null
  const ensureSpinFx = () => {
    if (!spinFx) spinFx = createSpinFx(scene, { low })
    return spinFx
  }
  const spinTracker = createSpinTracker()
  let spinJoyUntil = 0
  let spinJoyStartedAt = -Infinity
  let spinJoyDir: 1 | -1 = 1
  let spinJoyTriggeredThisDrag = false

  const triggerSpinJoy = (dir: 1 | -1, rawSpeed: number, boostVelocity: boolean) => {
    if (!character || options.reducedMotion || !options.interactive || focused || molt) return
    const intensity = clamp(rawSpeed / 16, 0.85, 1.35)
    character.react('twirl', dir)
    ensureSpinFx().burst(character.height, dir, intensity, { x: primaryX, z: primaryZ })
    playSpinWhoosh(intensity)
    spinJoyStartedAt = clock
    spinJoyUntil = clock + REACTION_SECONDS.twirl
    spinJoyDir = dir
    spinJoyTriggeredThisDrag = true
    if (boostVelocity) velocity = spinJoyVelocity(yaw, dir, rawSpeed)
    wake()
  }

  const onDown = (e: PointerEvent) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    canvas.setPointerCapture(e.pointerId)
    if (!options.reducedMotion) unlockSpinSound()
    if (touches.size === 2) {
      // Two fingers: pinch to zoom.
      pinch = { span: span() || 1, zoom }
      dragging = false
      press = null
      return
    }
    dragging = true
    press = { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0 }
    // The visitor takes over the turn; the close-up stays.
    focusYaw = null
    lastY = e.clientY
    velocity = 0
    spinJoyTriggeredThisDrag = false
    spinTracker.begin(e.clientX, performance.now())
  }
  const onMove = (e: PointerEvent) => {
    const touch = touches.get(e.pointerId)
    if (!touch) return
    touch.x = e.clientX
    touch.y = e.clientY
    if (pinch && touches.size === 2) {
      zoom = clamp(pinch.zoom * (span() / pinch.span), 1, ZOOM_MAX)
      wake()
      return
    }
    if (!dragging) return
    const dy = e.clientY - lastY
    lastY = e.clientY
    const now = performance.now()
    const sample = spinTracker.move(e.clientX, now)
    if (press) press.moved += Math.abs(sample.dx) + Math.abs(dy)
    yaw += sample.dx * 0.01
    velocity = sample.velocity
    // A mouse can also tilt the view; on a touch screen an up and down drag scrolls the page.
    if (e.pointerType === 'mouse') tilt = clamp(tilt + dy * 0.005, TILT_MIN, TILT_MAX)
    if (sample.triggerMidDrag && !spinJoyTriggeredThisDrag && clock >= spinJoyUntil - 0.15 && !focused) {
      triggerSpinJoy(sample.dir, Math.abs(sample.velocity), false)
    }
  }
  const onUp = (e: PointerEvent) => {
    touches.delete(e.pointerId)
    if (touches.size < 2) pinch = null
    if (!dragging) return
    dragging = false
    const now = performance.now()
    if (e.type === 'pointercancel') {
      velocity *= 0.5
      press = null
      return
    }
    if (press && press.moved < 6 && now - press.at < 350) {
      if (now - lastTap < 320) {
        // Double tap: in close, or back out.
        zoom = zoom > 1.3 ? 1 : 1.9
        if (zoom === 1) tilt = 0
        lastTap = 0
        wake()
      } else {
        lastTap = now
        tap(e)
      }
    } else {
      const released = spinTracker.end(now)
      velocity = released.velocity
      if (spinJoyTriggeredThisDrag && clock - spinJoyStartedAt < 0.45 && !focused) {
        const dir = Math.abs(released.velocity) >= 2 ? released.dir : spinJoyDir
        const rawSpeed = Math.max(Math.abs(released.velocity), 14)
        velocity = spinJoyVelocity(yaw, dir, rawSpeed)
        wake()
      } else if (released.triggerRelease && clock >= spinJoyUntil - 0.15 && !focused) {
        triggerSpinJoy(released.dir, Math.abs(released.velocity), true)
      }
    }
    press = null
  }
  const onWheel = (e: WheelEvent) => {
    // Pinch on a trackpad, or the wheel with Ctrl or Cmd held; a plain wheel scrolls the page.
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    zoom = clamp(zoom * Math.exp(-e.deltaY * 0.01), 1, ZOOM_MAX)
    wake()
  }
  if (options.interactive) {
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.style.touchAction = 'pan-y'
    canvas.style.cursor = 'grab'
  }
  if (follow) {
    window.addEventListener('pointermove', onSeen, { passive: true })
    window.addEventListener('scroll', markCanvasRectDirty, { passive: true })
  }

  const onLost = (e: Event) => {
    e.preventDefault()
    cancelAnimationFrame(raf)
    active = false
    options.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  resize()
  if (!options.manual) raf = requestAnimationFrame(tick)

  return {
    setLook(look, fresh = false, bakeOverride) {
      if (molt) {
        endMolt()
        walkHome = true
      }
      dropSpare()
      const before = character?.look
      const change = before && !fresh ? lookChange(before, look) : 'shape'
      if (character && change !== 'shape') {
        if (change === 'paint') {
          character.repaint(look)
          lightHalo(look, character.height)
        } else character.look = look
        if (before!.pose !== look.pose) character.setPose(look.pose)
        character.setTemperament(look.temperament)
        readySpare()
        wake()
        return
      }
      primaryX = primaryZ = shotPan = 0
      walkHome = false
      retired?.dispose()
      retired = character
      retired?.root.removeFromParent()
      character = buildLive(look)
      dither(character.root)
      scene.add(character.root)
      // Bake its creases once, in the pose it stands in. Phones look from fewer directions.
      bakeLive(character, bakeOverride)
      lightHalo(look, character.height)
      // New gear on a live character: it tries the piece on.
      if (before && follow && JSON.stringify(before.equipment ?? {}) !== JSON.stringify(look.equipment ?? {})) character.react('equip')
      frame()
      readySpare()
      wake()
    },
    setPose: (pose, immediate) => {
      character?.setPose(pose, immediate)
      wake()
    },
    setYaw: (value) => {
      yaw = value
      wake()
    },
    setSpin: (speed) => {
      spin = speed
      wake()
    },
    focus(slot, zoom = 1) {
      focused = slot
      focusZoom = zoom
      velocity = 0
      const close = slot && character ? character.focusOf(slot) : null
      // Back to the front when the close-up ends, as a game camera resets.
      focusYaw = close ? close.yaw : 0
      wake()
    },
    react(kind, side) {
      if (options.reducedMotion) return
      character?.react(kind, side)
      if (kind === 'twirl' && options.interactive && character) {
        ensureSpinFx().burst(character.height, side ?? 1, 1, { x: primaryX, z: primaryZ })
      }
      wake()
    },
    setSwim(on) {
      character?.setSwim(on)
      wake()
    },
    stroke() {
      character?.stroke()
      wake()
    },
    setRun(on, pace) {
      character?.setRun(on, pace)
      wake()
    },
    setDuck(on) {
      character?.setDuck(on)
      wake()
    },
    leap() {
      character?.leap()
      wake()
    },
    land() {
      character?.land()
      wake()
    },
    tumble() {
      character?.tumble()
      wake()
    },
    bounce(strength) {
      character?.bounce(strength)
      wake()
    },
    setFall(on) {
      character?.setFall(on)
      wake()
    },
    bonk() {
      character?.bonk()
      wake()
    },
    unlockSound: unlockMoltSound,
    molt(ending, how) {
      if (!character || focused || (molt && !molt.done)) return
      const into = how?.into && JSON.stringify(how.into)
      if (molt && molt.into !== into) endMolt()
      if (molt) {
        // Everything is built and compiled already: put it back as it was and go again.
        molt.act.rewind()
        clearExtras(true)
        character.root.userData.jumpY = 0
        character.land()
        character = molt.member
        character.root.userData.jumpY = 0
        character.land()
        molt.ready = molt.done = false
        shotZoom = 1
        shotPan = shotLift = 0
      }
      primaryX = primaryZ = 0
      walkHome = false
      character.setWalk(null)
      if (!options.reducedMotion && !how?.silent) unlockMoltSound()
      nextEnding = ending ?? pickEnding(nextEnding)
      clearTimeout(spareTimer)
      if (into) dropSpare()
      molt ??= spare ?? buildMolt(character, how?.into)
      spare = null
      frame()
      molt.how = how
      molt.act.brace()
      velocity = 0
      wake()
    },
    clearMolt() {
      if (!molt?.done) return
      endMolt()
      walkHome = true
      readySpare()
      wake()
    },
    resetView() {
      zoom = 1
      tilt = 0
      pan = 0
      lift = 0
      azimuth = 0
      roll = 0
      fov = STAGE_FOV
      targetZ = 0
      curRoll = 0
      curFov = STAGE_FOV
      if (camera.fov !== STAGE_FOV) {
        camera.fov = STAGE_FOV
        camera.updateProjectionMatrix()
      }
      wake()
    },
    setCamera(next) {
      if (next.zoom !== undefined) zoom = clamp(next.zoom, 0.25, 3)
      if (next.tilt !== undefined) tilt = clamp(next.tilt, TILT_MIN, TILT_MAX)
      if (next.pan !== undefined) pan = next.pan
      if (next.lift !== undefined) lift = next.lift
      if (next.azimuth !== undefined) azimuth = clamp(next.azimuth, -AZIMUTH_MAX, AZIMUTH_MAX)
      if (next.roll !== undefined) roll = clamp(next.roll, -ROLL_MAX, ROLL_MAX)
      if (next.fov !== undefined) fov = clamp(next.fov, FOV_MIN, FOV_MAX)
      if (next.targetZ !== undefined) targetZ = next.targetZ
      if (next.subject !== undefined) subject = next.subject
      glideRate = next.rate ?? 6
      // A cut lands on the next frame drawn, as the very first frame does.
      if (next.cut) started = false
      wake()
    },
    setFraming(next) {
      if (next === framing) return
      framing = next
      started = false
      frame()
    },
    setLens(next) {
      lens = next
      if (!next) camera.clearViewOffset()
    },
    step(dt, render = true) {
      clock += dt
      // A manual stage turns on its own turntable too (scripted animation uses it).
      yaw += spin * dt
      draw(dt, clock, render)
    },
    resize: () => {
      resize()
      wake()
    },
    setActive(next) {
      if (next === active || disposed || options.manual) return
      active = next
      cancelAnimationFrame(raf)
      if (active) {
        last = 0
        wake()
        raf = requestAnimationFrame(tick)
      }
    },
    renderStill(time = 0) {
      if (character) character.setPose(character.look.pose, true)
      draw(0, time)
    },
    character: () => character,
    setCast(members) {
      endMolt()
      dropSpare()
      clearExtras()
      if (!members.length) return
      const [first, ...rest] = members
      this.setLook(first.look, true)
      primaryX = first.x
      primaryZ = first.z ?? 0
      yaw = first.yaw ?? 0
      for (const [i, m] of rest.entries()) {
        const built = buildCharacter(m.look, i + 1)
        dither(built.root)
        scene.add(built.root)
        built.bake(renderer, options.bake ?? (low && !options.manual ? { directions: 24, size: 384 } : undefined))
        const shadow = addShadow(m.x, m.z ?? 0)
        extras.push({ character: built, x: m.x, z: m.z ?? 0, yaw: m.yaw ?? 0, blob: shadow, feet: makeFootShadows() })
      }
      // Widen the sun's shadow to take in everyone.
      const reach = Math.max(2.0, ...members.map((m) => Math.abs(m.x) + 1.4))
      key.shadow.camera.left = key.shadow.camera.bottom = -reach
      key.shadow.camera.right = key.shadow.camera.top = reach
      key.shadow.camera.updateProjectionMatrix()
      wake()
    },
    member: (index) => (index === 0 ? character : (extras[index - 1]?.character ?? null)),
    setMemberYaw(index, value) {
      if (index === 0) yaw = value
      else if (extras[index - 1]) extras[index - 1].yaw = value
      wake()
    },
    setMemberPosition(index, x, z) {
      if (index === 0) {
        primaryX = x
        primaryZ = z
      } else if (extras[index - 1]) {
        extras[index - 1].x = x
        extras[index - 1].z = z
      }
      wake()
    },
    setCameraLife(life) {
      if (life.handheld !== undefined) handheld = Math.max(0, life.handheld)
      if (life.shake) shake = Math.max(shake, life.shake)
      wake()
    },
    setProps(next) {
      if (props) freeProps(props)
      props = next
      if (props) {
        dither(props)
        scene.add(props)
      }
      // A dressed set supplies its own floor light.
      if (pool) pool.visible = !props
      wake()
    },
    setBehindLayer(layer) {
      if (behindLayer) {
        freeProps(behindLayer.mesh)
        behindLayer = null
      }
      behindLayer = layer
      if (behindLayer) {
        behindLayer.mesh.frustumCulled = false
        scene.add(behindLayer.mesh)
      }
      wake()
    },
    // WebP where the browser can write it (much smaller, keeps transparency); PNG elsewhere.
    snapshot: () => canvas.toDataURL('image/webp', 0.9),
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('pointermove', onSeen)
      window.removeEventListener('scroll', markCanvasRectDirty)
      canvas.removeEventListener('webglcontextlost', onLost)
      endMolt()
      dropSpare()
      retired?.dispose()
      character?.dispose()
      clearExtras()
      if (props) freeProps(props)
      if (behindLayer) {
        freeProps(behindLayer.mesh)
        behindLayer = null
      }
      spinFx?.dispose()
      env.dispose()
      blobTexture.dispose()
      footShadowTex.dispose()
      glowTexture.dispose()
      halo.material.dispose()
      poolTexture?.dispose()
      pool?.geometry.dispose()
      ;(pool?.material as MeshBasicMaterial | undefined)?.dispose()
      ground.geometry.dispose()
      ;(ground.material as ShadowMaterial).dispose()
      blob.geometry.dispose()
      ;(blob.material as MeshBasicMaterial).dispose()
      for (const f of primaryFeet) {
        f.geometry.dispose()
        ;(f.material as MeshBasicMaterial).dispose()
      }
      disposeBakePool(renderer)
      renderer.dispose()
    },
  }
}
