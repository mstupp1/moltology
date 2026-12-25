/**
 * Sets for scripted animation. A set is a painted background card at the back of the 3D scene plus
 * the surface the cast stands on (a floor disc that fades into the painting, a rug in the study),
 * so the characters cast shadows onto something and the camera moves past the floor, the cast and
 * the painting together. Nothing stands in front of the cast. Without painted art the set falls
 * back to plain colours and the compositor's drawn backdrop.
 */
import {
  CanvasTexture,
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three'
import { dressPodcast, type DressMember } from './podcast-set'
import { dressMoltmatch, moltmatchTheatre } from './moltmatch-set'

export const SET_NAMES = [
  'codex-study',
  'reef-office',
  'open-water',
  'podcast-studio',
  'reef-breakroom',
  'surface-window',
  'abyssal-court',
  'moltmatch-stage',
] as const
export type SetName = (typeof SET_NAMES)[number]

/** Painted art for a set (image URLs, usually data URLs). Any missing slot keeps the plain look. */
export interface SetArt {
  plate?: string
  floor?: string
  rug?: string
  /** Omit the opaque/tinted floor disc and rug so cast/contact shadows fall directly on a custom painted backdrop. */
  shadowOnlyFloor?: boolean
  /** Optional per-scene plate data URLs (e.g. `{ 'scene-2': 'data:...' }`) switched via `BuiltSet.setPlate`. */
  scenePlates?: Record<string, string>
}

export interface BuiltSet {
  root: Group
  /** Gentle motion (lamp flicker) at time t in seconds. */
  update: (t: number) => void
  /** Resolves once every art texture has loaded, so the first frame already shows it. */
  ready: Promise<void>
  /** Fit furniture to the cast once it is on stage (the podcast desk, mics and headphones). */
  dress?: (members: DressMember[]) => void
  /** Switch the back plate texture to a preloaded `scenePlates` key, or null for the default plate. */
  setPlate: (key: string | null) => void
  /** Size the back plate to cover the shots from here to the next cut. */
  framePlate: (coverage: PlateCoverage) => void
}

/** The base 9:16 composition, also used by the grounding check. */
export const PLATE = { z: -5, width: 7.4, centreY: 1.65 }

export interface PlateCoverage {
  width: number
  top: number
  bottom: number
}

/**
 * Keep one scale through a camera move. A portrait painting can also
 * cover a landscape two-shot, without stretching it or moving the floor
 * line (65% down in the original composition).
 */
export function plateFrame(aspect: number, coverage?: PlateCoverage) {
  const base = PLATE.width * 16 / 9
  const floor = PLATE.centreY - 0.15 * base
  const height = coverage
    ? Math.max(base, coverage.width / aspect, (coverage.top - floor) / 0.65, (floor - coverage.bottom) / 0.35)
    : base
  return { width: height * aspect, height, centreY: floor + 0.15 * height }
}

const SETS: Record<SetName, { floor: string; rug?: string; lamp?: [number, number, number] }> = {
  'codex-study': { floor: '#5a3f2c', rug: '#6e2f2b', lamp: [1.6, 1.4, -2.6] },
  'reef-office': { floor: '#c9bfa8' },
  'open-water': { floor: '#8a7a5c' },
  'podcast-studio': { floor: '#3b2a20', lamp: [-1.7, 1.6, -2.4] },
  'reef-breakroom': { floor: '#9c9586', lamp: [1.5, 1.8, -2.5] },
  'surface-window': { floor: '#7a8a92' },
  'abyssal-court': { floor: '#4d3625', lamp: [0, 1.9, -2.6] },
  'moltmatch-stage': { floor: '#181c2b', lamp: [0.2, 2.4, -2.2] },
}

/** Loads art textures and puts them on materials once they arrive. */
function artLoader(art: SetArt) {
  const loader = new TextureLoader()
  const pending: Promise<void>[] = []
  const load = (url: string, repeat = 1, onLoad?: (texture: Texture) => void) => {
    pending.push(
      loader.loadAsync(url).then((texture: Texture) => {
        texture.colorSpace = SRGBColorSpace
        if (repeat !== 1) {
          texture.wrapS = texture.wrapT = RepeatWrapping
          texture.repeat.set(repeat, repeat)
        }
        texture.anisotropy = 8
        onLoad?.(texture)
      }),
    )
  }
  return {
    pending,
    load,
    apply(slot: 'plate' | 'floor' | 'rug', material: MeshStandardMaterial | MeshBasicMaterial, repeat = 1, onLoad?: (texture: Texture) => void) {
      const url = art[slot]
      if (!url) return false
      load(url, repeat, (texture) => {
        material.map = texture
        material.color.set('#ffffff')
        material.needsUpdate = true
        onLoad?.(texture)
      })
      return true
    },
  }
}

function radial(size: number, stops: [number, string][]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [at, color] of stops) g.addColorStop(at, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/** A floor disc that fades out at the edge, so it melts into the painting behind it. */
function floor(color: string, paint: ReturnType<typeof artLoader>, radius = 3.2): Mesh {
  const c = new Color(color).convertLinearToSRGB()
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`
  const tint = new CanvasTexture(radial(256, [[0, `rgba(${rgb},1)`], [0.55, `rgba(${rgb},0.85)`], [1, `rgba(${rgb},0)`]]))
  tint.colorSpace = SRGBColorSpace
  const material = new MeshStandardMaterial({ map: tint, transparent: true, roughness: 0.95, depthWrite: false })
  // With painted boards or sand the fade moves to an alpha map (which reads brightness) and the
  // art tiles across the disc.
  if (paint.apply('floor', material, 3)) material.alphaMap = new CanvasTexture(radial(256, [[0, '#fff'], [0.5, '#e0e0e0'], [1, '#000']]))
  const mesh = new Mesh(new CircleGeometry(radius, 48), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.0005
  // The stage shadow catcher spans both the painted floor and its fading edge.
  mesh.renderOrder = -2
  return mesh
}

/** Focus on the cast. Sample only the painting, so the blur cannot pull a bright
 * antenna into the wall or smear the edges of an overlay. Work in linear light.
 * The floor under the feet stays in focus even on a shadow-only set. */
function backdropMaterial() {
  const material = new MeshBasicMaterial({ toneMapped: false, depthWrite: false })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec2 uv = vMapUv;
        float backWall = smoothstep(0.30, 0.49, uv.y);
        float distanceToCast = max(0.1, 1.0 / gl_FragCoord.w - ${Math.abs(PLATE.z).toFixed(2)});
        float closeUp = 1.0 - smoothstep(4.0, 17.0, distanceToCast);
        vec2 dimensions = vec2(textureSize(map, 0));
        float radius = mix(0.0012, 0.0042, closeUp) * dimensions.y;
        float lod = max(0.0, log2(max(radius, 1.0)) - 0.6);
        vec2 stepUV = vec2(radius * 0.54) / dimensions;
        vec3 soft = textureLod(map, uv, lod).rgb * 0.2;
        soft += textureLod(map, uv + stepUV, lod).rgb * 0.2;
        soft += textureLod(map, uv - stepUV, lod).rgb * 0.2;
        soft += textureLod(map, uv + vec2(stepUV.x, -stepUV.y), lod).rgb * 0.2;
        soft += textureLod(map, uv - vec2(stepUV.x, -stepUV.y), lod).rgb * 0.2;
        vec4 plate = texture2D(map, uv);
        // Let the lamps bloom into a darker wall, retaining their own colour.
        vec3 spill = textureLod(map, uv, lod + 2.5).rgb;
        vec3 wall = soft * mix(0.79, 0.68, closeUp) + vec3(0.002, 0.004, 0.008);
        wall += spill * smoothstep(0.13, 0.6, max(spill.r, max(spill.g, spill.b))) * 0.38;
        diffuseColor *= vec4(mix(plate.rgb, wall, backWall), plate.a);
      #endif
    `)
  }
  return material
}

/** The painted background as a card at the back of the scene. */
function plateCard(paint: ReturnType<typeof artLoader>, art: SetArt, coverage?: PlateCoverage): { mesh: Mesh; setPlate: (key: string | null) => void; framePlate: (next: PlateCoverage) => void } | null {
  const sceneEntries = Object.entries(art.scenePlates ?? {}).filter(([, url]) => Boolean(url))
  if (!art.plate && !sceneEntries.length) return null
  const material = backdropMaterial()
  const mesh = new Mesh(new PlaneGeometry(1, 1), material)
  mesh.position.set(0, PLATE.centreY, PLATE.z)
  mesh.renderOrder = -4
  mesh.visible = false
  const extraTextures: Texture[] = []
  mesh.userData.extraTextures = extraTextures
  let defaultTexture: Texture | null = null
  const plateTextures = new Map<string, Texture>()
  // Scene plates can have different aspect ratios in the same timeline.
  const fit = (texture: Texture) => {
    const image = texture.image as { width?: number; height?: number } | undefined
    const ratio = image?.width && image.height ? image.width / image.height : 9 / 16
    const frame = plateFrame(ratio, coverage)
    mesh.scale.set(frame.width, frame.height, 1)
    mesh.position.y = frame.centreY
  }
  const show = (texture: Texture | null) => {
    if (!texture) {
      mesh.visible = false
      material.map = null
      material.needsUpdate = true
      return
    }
    mesh.visible = true
    material.map = texture
    material.color.set('#ffffff')
    fit(texture)
    material.needsUpdate = true
  }
  if (art.plate) {
    paint.load(art.plate, 1, (texture) => {
      defaultTexture = texture
      extraTextures.push(texture)
      if (!material.map) show(texture)
    })
  }
  for (const [key, url] of sceneEntries) {
    paint.load(url, 1, (texture) => {
      plateTextures.set(key, texture)
      extraTextures.push(texture)
    })
  }
  return {
    mesh,
    framePlate: (next) => {
      coverage = next
      if (material.map) fit(material.map)
    },
    setPlate: (key) => show(key ? (plateTextures.get(key) ?? defaultTexture) : defaultTexture),
  }
}

export function buildSet(name: SetName, art: SetArt = {}, coverage?: PlateCoverage): BuiltSet {
  const spec = SETS[name]
  const root = new Group()
  const paint = artLoader(art)
  const card = plateCard(paint, art, coverage)
  if (card) root.add(card.mesh)
  if (name === 'moltmatch-stage' && !card && !art.floor && !art.shadowOnlyFloor) {
    root.add(moltmatchTheatre())
  } else if (!art.shadowOnlyFloor) {
    root.add(floor(spec.floor, paint, name === 'moltmatch-stage' ? 6.4 : 3.2))
    if (spec.rug) {
      const rugMat = new MeshStandardMaterial({ color: spec.rug, roughness: 0.95 })
      paint.apply('rug', rugMat)
      const rug = new Mesh(new CircleGeometry(1.5, 48), rugMat)
      rug.rotation.x = -Math.PI / 2
      rug.position.y = 0.001
      root.add(rug)
    }
  }
  // A warm light where the painting's lamp glows, so the cast catches it too.
  let flicker: PointLight | null = null
  if (spec.lamp) {
    flicker = new PointLight('#ffc874', 2.2, 4.5, 1.6)
    flicker.position.set(...spec.lamp)
    root.add(flicker)
  }
  return {
    root,
    ready: Promise.all(paint.pending).then(() => undefined),
    dress:
      name === 'podcast-studio'
        ? (members) => root.add(dressPodcast(members))
        : name === 'moltmatch-stage'
          ? (members) => root.add(dressMoltmatch(members))
          : undefined,
    setPlate: (key) => card?.setPlate(key),
    framePlate: (next) => card?.framePlate(next),
    update(t) {
      if (flicker) flicker.intensity = 2.2 + Math.sin(t * 7.3) * 0.05 + Math.sin(t * 2.1) * 0.05
    },
  }
}
