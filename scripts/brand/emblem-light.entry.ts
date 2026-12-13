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

function darkStudio(): THREE.Scene {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x020306)
  const box = (color: number, intensity: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    )
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  box(0xffdbc6, 8, 3.2, 1.5, -1.8, 1.25, 4)
  box(0x42ffed, 9, 1.15, 5, 3.3, -0.6, 1.8)
  box(0xffb642, 6, 5, 0.4, 0, 4, -1)
  return scene
}

function addRig(scene: THREE.Scene) {
  scene.add(new THREE.AmbientLight(0xffffff, 0.32))
  const lights: [number, number, [number, number, number]][] = [
    [0xffeadf, 2.1, [-50, 60, 85]],
    [0xffb8a8, 0.6, [80, 15, 60]],
    [0x48d8ed, 1.5, [85, -40, -25]],
    [0xff453a, 0.5, [-30, -90, 40]],
  ]
  for (const [color, intensity, pos] of lights) {
    const light = new THREE.DirectionalLight(color, intensity)
    light.position.set(...pos)
    scene.add(light)
  }
}

function bakeMatcap(renderer: THREE.WebGLRenderer, material: THREE.MeshStandardMaterial, envMap: THREE.Texture, envStrength: number): string {
  const scene = new THREE.Scene()
  addRig(scene)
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
  return {
    strip: strip.toDataURL('image/webp', 0.82),
    spin: Array.from({ length: spinFrames }, (_, i) => {
      renderPose(emblemSpinPose, i / spinFrames, EMBLEM_SPIN.seconds)
      return renderer.domElement.toDataURL('image/png')
    }),
    spinFps: EMBLEM_SPIN.fps,
    spinSize: EMBLEM_SPIN.frameSize,
  }
}

async function run() {
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(darkStudio(), 0.03).texture

  const cap = bakeMatcap(
    renderer,
    new THREE.MeshPhysicalMaterial({
      color: 0xe9e5ee,
      emissive: 0xfff1e8,
      emissiveIntensity: 0.12,
      roughness: 0.36,
      clearcoat: 0.68,
      clearcoatRoughness: 0.25,
    }),
    env,
    1.05,
  )
  const bevel = bakeMatcap(
    renderer,
    new THREE.MeshPhysicalMaterial({
      color: 0x611431,
      emissive: 0x3a0410,
      emissiveIntensity: 0.15,
      roughness: 0.23,
      metalness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.15,
      reflectivity: 0.8,
    }),
    env,
    2.2,
  )
  const motion = await bakeMotion(renderer, cap, bevel)
  ;(window as unknown as { emblemBake: unknown }).emblemBake = { cap, bevel, ...motion }
}

run().catch((error) => {
  ;(window as unknown as { emblemBake: unknown }).emblemBake = { error: String(error) }
})
