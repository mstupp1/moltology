/**
 * Browser half of `npm run emblem:bake`. Bakes the 3D emblem's lighting once:
 *
 * - Two matcaps (a lit ball per material: the enamel face and the polished bevel).
 *   A warm softbox gives the face a broad reflection. A cool strip catches the bevel.
 *   BrandIcon3D reads these instead of lighting the mesh every frame.
 * - A strip for GlowEmblem's CSS rock and PNG frames for the footer's animated WebP.
 *
 * scripts/brand/bake-emblem-light.mjs runs this in Playwright's Chromium and encodes
 * the returned data URLs into the WebP files in public/images/emblem/.
 */
import * as THREE from 'three'
import { createBrandEmblemGeometry, emblemMaterials } from '../../src/components/ui/BrandIcon3D'
import { EMBLEM_SPIN, EMBLEM_TURNTABLE, emblemSpinPose, emblemTurntablePose } from '../../src/lib/emblem-light'

const MATCAP_SIZE = 256
/** Smallest turn, in radians, that earns the footer spin a new frame. */
const SPIN_STEP = 0.02

type Softbox = [color: number, intensity: number, w: number, h: number, x: number, y: number, z: number]
type Light = [color: number, intensity: number, position: [number, number, number]]

// Each light sits behind its softbox, so its pinpoint reflection hides inside the box's.
/** The face's lacquer: a tall window high on the left, a thin one on the right, a low ember. */
const FACE_BOXES: Softbox[] = [
  [0xfff0e4, 13, 1.5, 3.4, -3.1, 2.3, 3.2],
  [0xffe2cc, 6, 0.45, 4.4, 3.9, 0.9, 2.2],
  [0xff7a45, 2.2, 4.5, 0.7, 0.4, -4.2, 2],
]
const FACE_LIGHTS: Light[] = [
  [0xfff1e6, 1.35, [-31, 23, 32]],
  [0xffc9b4, 0.35, [39, 9, 22]],
  [0xff5a48, 0.4, [4, -42, 20]],
]

/** The rim: polished crimson metal with a warm key, a gold top light and one cyan edge. */
const RIM_BOXES: Softbox[] = [
  [0xffdbc6, 9, 3.2, 1.5, -1.8, 1.25, 4],
  [0xffa764, 6, 0.8, 5, -4.2, -0.4, 1],
  [0x00a8ff, 5, 1.1, 4.8, 3.6, -0.8, 1.8],
  [0xffb642, 7, 5, 0.5, 0, 4, -1],
]
const RIM_LIGHTS: Light[] = [
  [0xffeadf, 2.1, [-18, 12.5, 40]],
  [0xffb8a8, 0.7, [36, -8, 18]],
  [0xff7a45, 0.8, [-42, -4, 10]],
]

function studio(boxes: Softbox[]): THREE.Scene {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x020306)
  for (const [color, intensity, w, h, x, y, z] of boxes) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    )
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  return scene
}

function addRig(scene: THREE.Scene, lights: Light[], ambient: number) {
  scene.add(new THREE.AmbientLight(0xffffff, ambient))
  for (const [color, intensity, pos] of lights) {
    const light = new THREE.DirectionalLight(color, intensity)
    light.position.set(...pos)
    scene.add(light)
  }
}

function bakeMatcap(
  renderer: THREE.WebGLRenderer,
  material: THREE.MeshStandardMaterial,
  { envMap, envStrength, lights, ambient }: { envMap: THREE.Texture; envStrength: number; lights: Light[]; ambient: number },
): string {
  const scene = new THREE.Scene()
  addRig(scene, lights, ambient)
  material.envMap = envMap
  material.envMapIntensity = envStrength
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), material))
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  camera.position.z = 5
  renderer.setSize(MATCAP_SIZE, MATCAP_SIZE, false)
  // No tone mapping here: the live renderer tone maps the matcap's colour once, as it did the lights.
  renderer.toneMapping = THREE.NoToneMapping
  renderer.setClearColor(0x000000, 1)
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/webp', 0.92)
}

function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        resolve(texture)
      },
      undefined,
      reject,
    )
  })
}

async function bakeMotion(renderer: THREE.WebGLRenderer, capUrl: string, bevelUrl: string) {
  const [capLight, bevelLight] = await Promise.all([loadTexture(capUrl), loadTexture(bevelUrl)])
  const scene = new THREE.Scene()
  const { face, bevel, setFlow } = emblemMaterials()
  face.matcap = capLight
  bevel.matcap = bevelLight
  const mesh = new THREE.Mesh(createBrandEmblemGeometry(), [face, bevel])
  scene.add(mesh)
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 500)
  camera.position.set(0, 0, 198)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.setClearColor(0x000000, 0)

  function renderPose(pose: typeof emblemTurntablePose, t: number, period: number) {
    const { x, y, z } = pose(t)
    setFlow(t, period)
    mesh.rotation.set(x, y, z)
    renderer.render(scene, camera)
  }

  const { frames, frameSize } = EMBLEM_TURNTABLE
  renderer.setSize(frameSize, frameSize, false)
  const strip = document.createElement('canvas')
  strip.width = frameSize * frames
  strip.height = frameSize
  const ctx = strip.getContext('2d')!
  for (let i = 0; i < frames; i++) {
    renderPose(emblemTurntablePose, i / frames, EMBLEM_TURNTABLE.seconds)
    ctx.drawImage(renderer.domElement, i * frameSize, 0)
  }

  renderer.setSize(EMBLEM_SPIN.frameSize, EMBLEM_SPIN.frameSize, false)
  const spinFrames = EMBLEM_SPIN.fps * EMBLEM_SPIN.seconds
  const spin: { url: string; start: number }[] = []
  let shown = -Infinity
  for (let i = 0; i < spinFrames; i++) {
    // Facing the viewer the emblem barely moves, so hold a frame until the turn is worth a new
    // one. The quick pass through edge-on keeps every frame.
    const angle = emblemSpinPose(i / spinFrames).y
    if (angle - shown < SPIN_STEP) continue
    shown = angle
    renderPose(emblemSpinPose, i / spinFrames, EMBLEM_SPIN.seconds)
    spin.push({ url: renderer.domElement.toDataURL('image/png'), start: i / EMBLEM_SPIN.fps })
  }
  return {
    strip: strip.toDataURL('image/webp', 0.82),
    spin,
    spinSeconds: EMBLEM_SPIN.seconds,
    spinSize: EMBLEM_SPIN.frameSize,
  }
}

async function run() {
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const faceEnv = pmrem.fromScene(studio(FACE_BOXES), 0.02).texture
  const rimEnv = pmrem.fromScene(studio(RIM_BOXES), 0.03).texture

  const cap = bakeMatcap(
    renderer,
    new THREE.MeshPhysicalMaterial({
      color: 0xc9c2c6,
      emissive: 0xfff1e8,
      emissiveIntensity: 0.05,
      roughness: 0.6,
      clearcoat: 1,
      clearcoatRoughness: 0.14,
    }),
    { envMap: faceEnv, envStrength: 1, lights: FACE_LIGHTS, ambient: 0.45 },
  )
  const bevel = bakeMatcap(
    renderer,
    new THREE.MeshPhysicalMaterial({
      color: 0x5e1034,
      emissive: 0x3a0410,
      emissiveIntensity: 0.2,
      roughness: 0.2,
      metalness: 0.45,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      reflectivity: 0.8,
    }),
    { envMap: rimEnv, envStrength: 2.2, lights: RIM_LIGHTS, ambient: 0.35 },
  )
  const motion = await bakeMotion(renderer, cap, bevel)
  ;(window as unknown as { emblemBake: unknown }).emblemBake = { cap, bevel, ...motion }
}

run().catch((error) => {
  ;(window as unknown as { emblemBake: unknown }).emblemBake = { error: String(error) }
})
