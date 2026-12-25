/**
 * The water every arcade scene shares, done on the graphics card: moving caustic light on whatever
 * faces the surface, painted textures wrapped onto models without seams, plants that sway, shafts
 * of light, and drifting bubbles. One clock and one scroll offset drive them all, so a frame costs
 * a couple of uniform writes rather than thousands of vertices moved in JavaScript.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three'
import type { IUniform, MeshStandardMaterialParameters } from 'three'
import { seededRandom } from './riptide-sim'

export interface WaterClock {
  uTime: IUniform<number>
  /** How far the world has slid past (runners and swimmers), so light stays put on the sand. */
  uScroll: IUniform<Vector2>
  uCaustics: IUniform<CanvasTexture>
}

/**
 * A tile of caustic light: bright ridges where cells meet. Sampled twice at different drifts and
 * the darker kept, which reads as light through moving water.
 */
function causticTexture(size = 192): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(size, size)
  const rand = seededRandom(9)
  const cells = 6
  const px: number[] = []
  const py: number[] = []
  for (let i = 0; i < cells * cells; i++) {
    px.push((i % cells) + 0.15 + rand() * 0.7)
    py.push(Math.floor(i / cells) + 0.15 + rand() * 0.7)
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // A little warp, so the cells bend like water rather than lie like tiles.
      const u0 = (x / size) * cells
      const v0 = (y / size) * cells
      const u = u0 + 0.16 * Math.sin((v0 / cells) * Math.PI * 4)
      const v = v0 + 0.16 * Math.sin((u0 / cells) * Math.PI * 4)
      let a = 9
      let b = 9
      const cx = Math.floor(u)
      const cy = Math.floor(v)
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = (((cx + i) % cells) + cells) % cells
          const gy = (((cy + j) % cells) + cells) % cells
          const k = gy * cells + gx
          const dx = px[k] - gx + cx + i - u
          const dy = py[k] - gy + cy + j - v
          const d = Math.sqrt(dx * dx + dy * dy)
          if (d < a) {
            b = a
            a = d
          } else if (d < b) b = d
        }
      }
      const ridge = Math.pow(Math.max(0, 1 - (b - a) * 1.7), 3)
      const value = Math.round(255 * Math.min(1, ridge))
      image.data.set([value, value, value, 255], (y * size + x) * 4)
    }
  }
  ctx.putImageData(image, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

export function createWaterClock(): WaterClock {
  return { uTime: { value: 0 }, uScroll: { value: new Vector2() }, uCaustics: { value: causticTexture() } }
}

export interface WaterMaterialOptions extends MeshStandardMaterialParameters {
  /** How bright the moving light is on faces turned to the surface (0 for none). */
  caustics?: number
  /** Wrap `map` onto the model from its three sides, this many repeats to a unit. No UVs needed. */
  triplanar?: number
  /** Lay that texture by place in the world, so pieces stretched or set side by side show no seams. */
  world?: boolean
  /** A ledge with its top at y = 0: sand drapes over the lip, and its foot sinks into the dark. */
  ledge?: { sand: string; deep: string }
  /** Hot cracks: whatever is orange in `map` gives off its own light. */
  ember?: number
  /** Sand, moss or algae settled on faces turned upward, and how thickly (0 to 1). */
  settled?: { color: string; amount: number }
  /** Light catching the edges, so a piece stands out from the water behind it. */
  rim?: { color: string; strength: number }
  /** Rooted at its base (y = 0) and swaying: how far the tip moves, and how fast. */
  sway?: { amount: number; speed: number; hang?: boolean }
  /** Swims: wiggles side to side along its length (x). */
  wiggle?: number
}

/**
 * A standard material that belongs under water. Painted art still arrives later through `map`; until
 * then vertex colours carry it.
 */
export function waterMaterial(clock: WaterClock, options: WaterMaterialOptions = {}): MeshStandardMaterial {
  const { caustics = 0.6, triplanar, world, ledge, ember, settled, rim, sway, wiggle, ...params } = options
  const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...params })
  const uniforms: Record<string, IUniform> = {
    ...(clock as unknown as Record<string, IUniform>),
    uCausticLight: { value: caustics },
    uTexScale: { value: triplanar ?? 1 },
    uSettled: { value: new Color(settled?.color ?? '#000') },
    uSettledAmount: { value: settled?.amount ?? 0 },
    uRim: { value: new Color(rim?.color ?? '#000').multiplyScalar(rim?.strength ?? 0) },
    uSway: { value: new Vector2(sway?.amount ?? 0, sway?.speed ?? 0) },
    uWiggle: { value: wiggle ?? 0 },
    uLedgeSand: { value: new Color(ledge?.sand ?? '#000') },
    uLedgeDeep: { value: new Color(ledge?.deep ?? '#000') },
    uEmber: { value: ember ?? 0 },
  }
  // Uniforms are shared by reference, so a scene can turn one up or down after building.
  material.userData.uniforms = uniforms
  const defines = [
    triplanar ? '#define TRIPLANAR' : '',
    world ? '#define WORLD_TEX' : '',
    ledge ? '#define LEDGE' : '',
    ember ? '#define EMBER' : '',
    settled ? '#define SETTLED' : '',
    rim ? '#define RIM' : '',
    sway ? (sway.hang ? '#define SWAY_HANG' : '#define SWAY') : '',
    wiggle ? '#define WIGGLE' : '',
    caustics > 0 ? '#define CAUSTICS' : '',
  ]
    .filter(Boolean)
    .join('\n')
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        ${defines}
        varying vec3 vWaterPos; varying vec3 vWaterNormal; varying vec3 vOwnPos; varying vec3 vOwnNormal; varying float vDrop;
        uniform float uTime; uniform vec2 uSway; uniform float uWiggle;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vOwnPos = position; vOwnNormal = normal;
        #if defined(SWAY) || defined(SWAY_HANG) || defined(WIGGLE)
          float phase = 0.0;
          #ifdef USE_INSTANCING
            phase = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
          #endif
        #endif
        #if defined(SWAY) || defined(SWAY_HANG)
          float rise = abs(position.y);
          float bend = uSway.x * rise * rise / (rise + 0.6);
          transformed.x += bend * (0.65 * sin(uTime * uSway.y + phase - rise * 0.9) + 0.35 * sin(uTime * uSway.y * 1.9 + phase * 1.3 - rise * 1.7));
          transformed.z += bend * 0.5 * cos(uTime * uSway.y * 0.8 + phase - rise * 0.7);
        #endif
        #ifdef WIGGLE
          transformed.z += uWiggle * (0.25 - position.x) * sin(uTime * 9.0 + phase * 5.0 + position.x * 5.0);
        #endif`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 waterPos = vec4(transformed, 1.0);
        vec3 waterNormal = objectNormal;
        #ifdef USE_INSTANCING
          waterPos = instanceMatrix * waterPos;
          waterNormal = mat3(instanceMatrix) * waterNormal;
        #endif
        vWaterPos = (modelMatrix * waterPos).xyz;
        vec4 topAt = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          topAt = instanceMatrix * topAt;
        #endif
        vDrop = (modelMatrix * topAt).y - vWaterPos.y;
        vWaterNormal = mat3(modelMatrix) * waterNormal;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${defines}
        varying vec3 vWaterPos; varying vec3 vWaterNormal; varying vec3 vOwnPos; varying vec3 vOwnNormal; varying float vDrop;
        uniform float uTime; uniform vec2 uScroll; uniform sampler2D uCaustics;
        uniform float uCausticLight; uniform float uTexScale; uniform vec3 uSettled; uniform float uSettledAmount; uniform vec3 uRim;
        uniform vec3 uLedgeSand; uniform vec3 uLedgeDeep; uniform float uEmber;`,
      )
      .replace(
        '#include <map_fragment>',
        `#if defined(TRIPLANAR) && defined(USE_MAP)
          #ifdef WORLD_TEX
            vec3 side = pow(abs(normalize(vWaterNormal)), vec3(4.0));
            vec3 at = vWaterPos * uTexScale;
          #else
            vec3 side = pow(abs(normalize(vOwnNormal)), vec3(4.0));
            vec3 at = vOwnPos * uTexScale;
          #endif
          side /= side.x + side.y + side.z;
          diffuseColor *= texture2D(map, at.zy) * side.x + texture2D(map, at.xz) * side.y + texture2D(map, at.xy) * side.z;
        #else
          #include <map_fragment>
        #endif
        float waterUp = normalize(vWaterNormal).y;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        #ifdef LEDGE
          float bright = dot(diffuseColor.rgb, vec3(0.33));
          float lip = 0.2 + 0.07 * sin(vWaterPos.x * 2.3) + 0.045 * sin(vWaterPos.x * 5.3 + 1.0) + 0.12 * (bright - 0.5);
          float over = smoothstep(lip, lip + 0.045, vDrop);
          diffuseColor.rgb *= 1.0 - 0.45 * over * (1.0 - smoothstep(lip, lip + 0.34, vDrop));
          diffuseColor.rgb = mix(uLedgeSand * (0.62 + 0.62 * bright), diffuseColor.rgb, over);
          diffuseColor.rgb = mix(diffuseColor.rgb, uLedgeDeep, 0.93 * smoothstep(0.4, 1.0, 1.0 - exp(-max(0.0, vDrop - 0.2) * 0.32)));
        #endif
        #ifdef SETTLED
          float grainy = dot(diffuseColor.rgb, vec3(0.33));
          float cover = smoothstep(0.35, 0.8, waterUp + (grainy - 0.12) * 0.9) * uSettledAmount;
          diffuseColor.rgb = mix(diffuseColor.rgb, uSettled * (0.75 + grainy), cover);
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#ifdef CAUSTICS
          vec2 lit = (vWaterPos.xz + uScroll - vWaterPos.y * vec2(-0.32, 0.45)) * 0.17;
          float ripple = min(
            texture2D(uCaustics, lit + uTime * vec2(0.021, 0.013)).r,
            texture2D(uCaustics, lit * 1.27 + 0.37 - uTime * vec2(0.017, 0.022)).r);
          outgoingLight += diffuseColor.rgb * vec3(0.8, 1.0, 0.95) * ripple * uCausticLight * 4.0 * smoothstep(-0.25, 0.75, waterUp);
        #endif
        #ifdef EMBER
          float hot = smoothstep(0.1, 0.45, diffuseColor.r - diffuseColor.b * 2.4);
          outgoingLight += vec3(1.0, 0.36, 0.07) * hot * uEmber * (0.75 + 0.25 * sin(uTime * 2.1 + vWaterPos.x * 1.7 + vWaterPos.y * 2.0));
        #endif
        #ifdef RIM
          float edge = 1.0 - abs(dot(normalize(vViewPosition), normal));
          outgoingLight += uRim * edge * edge * edge * (0.55 + 0.45 * waterUp);
        #endif
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => `water:${defines}`
  return material
}

/**
 * Shafts of light slanting down through the view, drawn as one soft sheet. `fit` stretches it to
 * whatever the camera can see, so it never shows an edge.
 */
export function createRays(clock: WaterClock, { color = '#bfefff', strength = 0.2, slant = 0.35, scale = 1 }: { color?: string; strength?: number; slant?: number; scale?: number } = {}) {
  const uniforms = {
    uTime: clock.uTime,
    uColor: { value: new Color(color) },
    uStrength: { value: strength },
    uSize: { value: new Vector2(1, 1) },
    uShift: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec2 vAt; uniform float uTime; uniform vec3 uColor; uniform float uStrength; uniform vec2 uSize; uniform float uShift;
      float wave(float x, float t) { return 0.5 + 0.5 * sin(x + sin(x * 0.43 + t * 0.6) * 1.4 + t); }
      void main() {
        float x = (vAt.x * uSize.x + (1.0 - vAt.y) * uSize.y * ${slant.toFixed(3)} + uShift) * ${(1.1 * scale).toFixed(3)};
        float broad = wave(x * 0.55, uTime * 0.11);
        float fine = wave(x * 1.9 + 2.0, -uTime * 0.17) * wave(x * 1.13 + 5.0, uTime * 0.13);
        float ray = pow(broad, 2.5) * (0.35 + 0.9 * fine);
        float fade = smoothstep(0.02, 1.0, vAt.y);
        gl_FragColor = vec4(uColor * ray * fade * fade * uStrength, 1.0);
      }`,
  })
  const mesh = new Mesh(new PlaneGeometry(1, 1), material)
  mesh.frustumCulled = false
  return {
    mesh,
    strength: uniforms.uStrength,
    shift: uniforms.uShift,
    fit(x: number, y: number, z: number, width: number, height: number) {
      mesh.position.set(x, y, z)
      mesh.scale.set(width, height, 1)
      uniforms.uSize.value.set(width, height)
    },
  }
}

/** A round dot with a soft edge, or a ring with a glint: what every speck in the water is drawn as. */
const SPECK_GLSL = `
  float speck(vec2 c, float bubble) {
    float r = length(c) * 2.0;
    float dot_ = smoothstep(1.0, 0.1, r);
    float ring = smoothstep(1.0, 0.86, r) * (0.18 + 0.82 * smoothstep(0.55, 0.92, r));
    float glint = smoothstep(0.26, 0.05, length(c - vec2(-0.16, 0.18)));
    return mix(dot_ * dot_, min(1.0, ring * 0.75 + glint), bubble);
  }`

/**
 * Bubbles rising and plankton hanging in the water, in a box that wraps round: they never run out
 * and never need moving from JavaScript. `drift` slides them with the world.
 */
export function createDrift(clock: WaterClock, box: Vector3, count: number, { bubbles = 0.45, size = 1, color = '#dff8ff', opacity = 0.75 } = {}) {
  const rand = seededRandom(count * 31 + 7)
  const position = new Float32Array(count * 3)
  const seed = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    position.set([rand() * box.x, rand() * box.y, rand() * box.z], i * 3)
    const bubble = rand() < bubbles ? 1 : 0
    // Speed up, size, and whether it is a bubble or a mote.
    seed.set([bubble ? 0.4 + rand() * 0.8 : 0.03 + rand() * 0.08, bubble ? 0.1 + rand() * rand() * 0.24 : 0.05 + rand() * 0.06, bubble], i * 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('seed', new BufferAttribute(seed, 3))
  const uniforms = {
    uTime: clock.uTime,
    uBox: { value: box },
    uAt: { value: new Vector3() },
    uDrift: { value: new Vector2() },
    uScale: { value: 1 },
    uColor: { value: new Color(color) },
    uOpacity: { value: opacity },
  }
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 seed; varying float vBubble; varying float vFade;
      uniform float uTime; uniform vec3 uBox; uniform vec3 uAt; uniform vec2 uDrift; uniform float uScale;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.9 + position.y * 3.0) * 0.12 - uDrift.x * (0.55 + 0.45 * position.z / uBox.z);
        p.y += seed.x * uTime - uDrift.y;
        // Wrap within the box, wherever the box has got to.
        p.xy = mod(p.xy - uAt.xy, uBox.xy) + uAt.xy;
        p.z += uAt.z;
        vBubble = seed.z;
        vec2 inBox = (p.xy - uAt.xy) / uBox.xy;
        vFade = smoothstep(0.0, 0.06, inBox.y) * smoothstep(1.0, 0.92, inBox.y);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = seed.y * ${size.toFixed(2)} * uScale / -mv.z;
      }`,
    fragmentShader: `
      varying float vBubble; varying float vFade; uniform vec3 uColor; uniform float uOpacity;
      ${SPECK_GLSL}
      void main() {
        float a = speck(vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y), vBubble) * vFade * uOpacity;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  return { points, corner: uniforms.uAt.value, drift: uniforms.uDrift.value, pointScale: uniforms.uScale, color: uniforms.uColor.value }
}

export interface Spray {
  x: number
  y: number
  z?: number
  count: number
  color: string | Color
  /** Fastest speed out, and how much of it goes upward (0 all round, 1 only up). */
  speed: number
  up?: number
  /** Pull down (positive) or lift (negative, for bubbles), units a second squared. */
  fall?: number
  size?: number
  life?: number
  /** Extra sideways speed, for grit left behind by a runner. */
  push?: number
  bubble?: boolean
  spread?: number
}

/**
 * One pool of short-lived specks for a whole scene: sand kicked up, bubbles off a kick, chips of
 * coral, glints off a pearl. The oldest speck is reused when the pool runs out.
 */
export function createSparks(count = 160) {
  const position = new Float32Array(count * 3)
  const color = new Float32Array(count * 4)
  const shape = new Float32Array(count * 2)
  const velocity = new Float32Array(count * 2)
  const life = new Float32Array(count)
  const span = new Float32Array(count)
  const fall = new Float32Array(count)
  const full = new Float32Array(count)
  const geometry = new BufferGeometry()
  const attributes = [new BufferAttribute(position, 3), new BufferAttribute(color, 4), new BufferAttribute(shape, 2)] as const
  geometry.setAttribute('position', attributes[0])
  geometry.setAttribute('tone', attributes[1])
  geometry.setAttribute('shape', attributes[2])
  const uScale = { value: 1 }
  const material = new ShaderMaterial({
    uniforms: { uScale },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 tone; attribute vec2 shape; varying vec4 vTone; varying float vBubble; uniform float uScale;
      void main() {
        vTone = tone; vBubble = shape.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = tone.a <= 0.0 ? 0.0 : shape.x * uScale / -mv.z;
      }`,
    fragmentShader: `
      varying vec4 vTone; varying float vBubble;
      ${SPECK_GLSL}
      void main() {
        float a = speck(vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y), vBubble) * vTone.a;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vTone.rgb, a);
        #include <colorspace_fragment>
      }`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 5
  const tone = new Color()
  let next = 0
  let alive = 0
  return {
    points,
    pointScale: uScale,
    spray(s: Spray) {
      tone.set(s.color)
      for (let n = 0; n < s.count; n++) {
        const i = next
        next = (next + 1) % count
        const up = s.up ?? 0.5
        const angle = Math.random() * Math.PI * 2
        const speed = s.speed * (0.35 + Math.random() * 0.65)
        const spread = s.spread ?? 0.2
        const vy = Math.sin(angle) * speed
        velocity[i * 2] = Math.cos(angle) * speed + (s.push ?? 0) * (0.5 + Math.random() * 0.5)
        velocity[i * 2 + 1] = vy * (1 - up) + Math.abs(vy) * up
        position.set([s.x + (Math.random() - 0.5) * spread * 2, s.y + (Math.random() - 0.5) * spread, (s.z ?? 0.35) + (Math.random() - 0.5) * 0.3], i * 3)
        const shade = 0.85 + Math.random() * 0.3
        color.set([tone.r * shade, tone.g * shade, tone.b * shade, 1], i * 4)
        span[i] = life[i] = (s.life ?? 0.55) * (0.65 + Math.random() * 0.7)
        full[i] = (s.size ?? 0.14) * (0.6 + Math.random() * 0.8)
        fall[i] = s.fall ?? 7
        shape[i * 2] = full[i]
        shape[i * 2 + 1] = s.bubble ? 1 : 0
      }
      alive = count
    },
    /** `slide` is how far the world moved left this frame, for games where the player stays put. */
    update(dt: number, slide = 0) {
      if (alive === 0) return
      alive = 0
      const drag = Math.exp(-dt * 2.2)
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue
        life[i] -= dt
        if (life[i] <= 0) {
          color[i * 4 + 3] = 0
          continue
        }
        alive++
        velocity[i * 2] *= drag
        velocity[i * 2 + 1] = velocity[i * 2 + 1] * drag - fall[i] * dt
        position[i * 3] += velocity[i * 2] * dt - slide
        position[i * 3 + 1] += velocity[i * 2 + 1] * dt
        const k = life[i] / span[i]
        color[i * 4 + 3] = Math.min(1, k * 2.2)
        shape[i * 2] = full[i] * (0.45 + 0.55 * k)
      }
      for (const a of attributes) a.needsUpdate = true
    },
    clear() {
      life.fill(0)
      for (let i = 0; i < count; i++) color[i * 4 + 3] = 0
      attributes[1].needsUpdate = true
      alive = 0
    },
  }
}

/** Rings of light that open out and fade: a gap cleared, a hard landing, a shell taken. */
export function createPulses(count = 6) {
  const geometry = new PlaneGeometry(1, 1)
  const group: Mesh[] = []
  const pulses = Array.from({ length: count }, () => {
    const material = new ShaderMaterial({
      uniforms: { uColor: { value: new Color() }, uT: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vAt; uniform vec3 uColor; uniform float uT;
        void main() {
          float r = length(vAt) * 2.0;
          float at = 0.25 + 0.65 * uT;
          float ring = smoothstep(0.16 * (1.2 - uT), 0.0, abs(r - at));
          float fill = smoothstep(at, 0.0, r) * 0.25;
          gl_FragColor = vec4(uColor * (ring + fill) * (1.0 - uT) * (1.0 - uT), 1.0);
        }`,
    })
    const mesh = new Mesh(geometry, material)
    mesh.visible = false
    mesh.renderOrder = 4
    group.push(mesh)
    return { mesh, material, age: 1, life: 0.5 }
  })
  let next = 0
  return {
    meshes: group,
    pulse(x: number, y: number, { color = '#bff3ff', size = 2.4, life = 0.45, flat = false, z = 0.4 } = {}) {
      const p = pulses[next]
      next = (next + 1) % count
      p.age = 0
      p.life = life
      p.mesh.visible = true
      p.mesh.position.set(x, y, z)
      p.mesh.scale.set(size, size, 1)
      p.mesh.rotation.x = flat ? -Math.PI / 2 + 0.12 : 0
      p.material.uniforms.uColor.value.set(color)
      p.material.uniforms.uT.value = 0
    },
    update(dt: number, slide = 0) {
      for (const p of pulses) {
        if (!p.mesh.visible) continue
        p.age += dt
        const t = p.age / p.life
        if (t >= 1) p.mesh.visible = false
        p.mesh.position.x -= slide
        p.material.uniforms.uT.value = 1 - (1 - Math.min(1, t)) ** 2
      }
    },
    clear() {
      for (const p of pulses) p.mesh.visible = false
    },
  }
}

/** The surface seen from below: a bright, rippling ceiling that dims with distance. */
export function createSurface(clock: WaterClock, { color = '#a8f0ff', strength = 0.5, near = 22, far = 60 } = {}) {
  const uniforms = { ...(clock as unknown as Record<string, IUniform>), uColor: { value: new Color(color) }, uStrength: { value: strength }, uNear: { value: near }, uFar: { value: far } }
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: 'varying vec3 vAt; varying float vFar; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vec4 mv = viewMatrix * w; vFar = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `
      varying vec3 vAt; varying float vFar;
      uniform float uTime; uniform vec2 uScroll; uniform sampler2D uCaustics; uniform vec3 uColor; uniform float uStrength; uniform float uNear; uniform float uFar;
      void main() {
        vec2 p = (vAt.xz + uScroll) * vec2(0.07, 0.11);
        float a = texture2D(uCaustics, p + uTime * vec2(0.012, 0.02)).r;
        float b = texture2D(uCaustics, p * 1.7 + 0.3 - uTime * vec2(0.018, 0.009)).r;
        float glow = 0.22 + a * 0.9 + a * b * 1.6;
        float fade = 1.0 - smoothstep(uNear, uFar, vFar);
        gl_FragColor = vec4(uColor * glow * fade * uStrength, 1.0);
      }`,
  })
  const geometry = new PlaneGeometry(120, 90)
  geometry.rotateX(Math.PI / 2)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  return { mesh, near: uniforms.uNear, far: uniforms.uFar }
}
