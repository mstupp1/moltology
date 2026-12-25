/**
 * Materials. One physically based shell material carries the palette, finish and marking; the
 * marking is painted in the shader from each vertex's rest position, so patterns stay glued to
 * the shell in any pose. Most markings are drawn in code; a few, and the shell's fine surface,
 * come from small greyscale textures (textures.ts) sampled the same way.
 */
import { Color, Matrix4, ShaderChunk, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Material, type Object3D, type Quaternion, type Texture, Vector2, Vector3, Vector4 } from 'three'
import { captureSurface } from './parts'
import { OCCLUDERS } from './flex'
import type { ShellFinish, ShellMarking, ShellPalette } from '../avatar/traits'
import { SHELL_PALETTE_MAP } from '../avatar/traits'
import { EYE_COLOR_SWATCH, type AvatarEyeColor } from '../avatar/parts'
import type { MaterialSlot } from './rig'
import { detailOnUniform, detailSlopeUniform, detailUniform, engravingMask, FLAT_DETAIL, gearTile, isTextureMarking, markingMask, NO_MARK, shellDetail, slopeOn, type GearSurface } from './textures'

const WHITE = new Color('#ffffff')

const MARKING_INDEX: Record<ShellMarking, number> = {
  none: 0,
  spots: 1,
  freckles: 2,
  bands: 3,
  tiger: 4,
  stardust: 5,
  calico: 6,
  split: 7,
  circuit: 8,
  // Drawn from an image mask (uMarkMap).
  lace: 9,
  tide: 9,
  camo: 9,
  scales: 9,
  rosettes: 9,
  flames: 9,
  honeycomb: 9,
  barnacles: 9,
  ripple: 9,
  constellation: 9,
  marble: 9,
}

export const NOISE_GLSL = /* glsl */ `
  float a3Hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float a3Noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(a3Hash(i), a3Hash(i + vec3(1, 0, 0)), f.x), mix(a3Hash(i + vec3(0, 1, 0)), a3Hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(a3Hash(i + vec3(0, 0, 1)), a3Hash(i + vec3(1, 0, 1)), f.x), mix(a3Hash(i + vec3(0, 1, 1)), a3Hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  // Value and derivative from the same eight corners. The smoothed interpolation
  // weight is f*f*(3-2*f), with derivative 6*f*(1-f).
  vec4 a3Relief(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 w = f * f * (3.0 - 2.0 * f);
    vec4 left = vec4(a3Hash(i), a3Hash(i + vec3(0,1,0)), a3Hash(i + vec3(0,0,1)), a3Hash(i + vec3(0,1,1)));
    vec4 right = vec4(a3Hash(i + vec3(1,0,0)), a3Hash(i + vec3(1,1,0)), a3Hash(i + vec3(1,0,1)), a3Hash(i + vec3(1,1,1)));
    vec4 x = mix(left, right, w.x);
    vec2 xy = mix(x.xz, x.yw, w.y);
    vec4 dx = right - left;
    vec2 dxy = mix(dx.xz, dx.yw, w.y);
    vec3 slope = vec3(mix(dxy.x, dxy.y, w.z), mix(x.y - x.x, x.w - x.z, w.z), xy.y - xy.x);
    return vec4(mix(xy.x, xy.y, w.z), slope * 6.0 * f * (1.0 - f));
  }
  // Distance to the nearest scattered point, and that point's random id in .y.
  vec2 a3Cells(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float best = 8.0;
    float id = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(float(x), float(y), float(z));
      float h = a3Hash(i + g);
      vec3 o = g + vec3(h, fract(h * 37.0), fract(h * 91.0)) - f;
      float d = dot(o, o);
      if (d < best) { best = d; id = h; }
    }
    return vec2(sqrt(best), id);
  }
  // How close this point is to the border between its two nearest scattered points (0 on the border).
  float a3CellEdge(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float best = 8.0;
    float next = 8.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(float(x), float(y), float(z));
      float h = a3Hash(i + g);
      vec3 o = g + vec3(h, fract(h * 37.0), fract(h * 91.0)) - f;
      float d = dot(o, o);
      if (d < best) { next = best; best = d; } else if (d < next) { next = d; }
    }
    return sqrt(next) - sqrt(best);
  }
  // Keep at least one pixel of transition, including on a character in
  // the background. GLSL smoothstep requires its edges in increasing order.
  float a3Edge(float value, float centre, float softness) {
    float width = max(softness, 0.62 * fwidth(value));
    return smoothstep(centre - width, centre + width, value);
  }
  float a3Marking(int kind, vec3 p) {
    if (kind == 1) { vec2 c = a3Cells(p * 6.5); return (1.0 - a3Edge(c.x, 0.3, 0.04)) * step(0.35, c.y); }
    if (kind == 2) { vec2 c = a3Cells(p * 24.0); return (1.0 - a3Edge(c.x, 0.21, 0.05)) * step(0.45, c.y) * smoothstep(0.35, 0.6, a3Noise(p * 3.0 + 4.0)); }
    if (kind == 3) { return a3Edge(sin(p.y * 21.0 + a3Noise(p * 5.0) * 1.2) * 0.5 + 0.5, 0.65, 0.1); }
    if (kind == 4) {
      float w = sin(p.y * 30.0 + abs(p.x) * 16.0 + a3Noise(p * 6.0) * 3.0) * 0.5 + 0.5;
      return a3Edge(w, 0.69, 0.09) * smoothstep(0.02, 0.14, abs(p.x));
    }
    if (kind == 5) { vec2 c = a3Cells(p * 34.0); return (1.0 - a3Edge(c.x, 0.11, 0.05)) * step(0.62, c.y); }
    if (kind == 6) { return a3Edge(a3Noise(p * 3.4 + 9.0), 0.55, 0.03); }
    if (kind == 8) {
      // Branching traces: the seams between scattered cells, bent a little so they wander.
      float e = a3CellEdge(p * 4.6 + (a3Noise(p * 7.0) - 0.5) * 0.5);
      return 1.0 - a3Edge(e, 0.035, 0.015);
    }
    return 0.0;
  }
`

/** Sampling a tiling texture from a 3D point: one look along each axis, blended by which way the surface faces. */
const TRIPLANAR_GLSL = /* glsl */ `
  // A packed height tile (textures.ts: R height, G and B its slope) sampled triplanar at p, given
  // in tiles. Returns the height and, in .yzw, its slope along p per tile. \`sloped\` is 0 for a
  // plain placeholder, whose G and B are not slopes.
  vec4 a3TriTile(sampler2D map, vec3 p, vec3 w, vec3 o, float sloped) {
    vec3 tx = texture2D(map, p.yz + o.x).rgb;
    vec3 ty = texture2D(map, p.xz + o.y).rgb;
    vec3 tz = texture2D(map, p.xy + o.z).rgb;
    vec2 kx = tx.gb * sloped;
    vec2 ky = ty.gb * sloped;
    vec2 kz = tz.gb * sloped;
    return vec4(tx.r * w.x + ty.r * w.y + tz.r * w.z, vec3(0.0, kx) * w.x + vec3(ky.x, 0.0, ky.y) * w.y + vec3(kz, 0.0) * w.z);
  }
`

/**
 * Specular anti-aliasing: where the bumped normal turns a lot within one pixel, widen the
 * highlight to cover it, so fine bumps read as a soft sheen instead of glitter that crawls as
 * the character moves (Kaplanyan and Hoffman's filtered roughness).
 */
const SPECULAR_AA_GLSL = /* glsl */ `
  {
    vec3 a3dN = fwidth(normal - nonPerturbedNormal);
    roughnessFactor = sqrt(min(roughnessFactor * roughnessFactor + min(2.0 * dot(a3dN, a3dN), 0.18), 1.0));
  }
`

/** Gear's look by material. Each has its own height tile; the code-drawn surface stands in until it loads. */
const GEAR_SURFACE_LOOK: Record<GearSurface, { freq: number; bump: number; pits: number; rough: number; threads?: number }> = {
  // freq: tiles per unit. For regular weaves, threads is the number of
  // repeats across one tile, independent of the texture resolution.
  metal: { freq: 4, bump: 0.0012, pits: 0.06, rough: 0.15 },
  cloth: { freq: 4.5, bump: 0.0032, pits: 0.14, rough: 0.1, threads: 40 },
  leather: { freq: 3.5, bump: 0.006, pits: 0.14, rough: 0.15 },
  coral: { freq: 3.2, bump: 0.003, pits: 0.09, rough: 0.14 },
  bone: { freq: 2, bump: 0.003, pits: 0.06, rough: 0.12 },
  // Garment cloths (gear-kit.ts uses these for fabric when a piece names one).
  knit: { freq: 4, bump: 0.0075, pits: 0.1, rough: 0.12, threads: 36 },
  denim: { freq: 4.8, bump: 0.0018, pits: 0.085, rough: 0.1, threads: 52 },
  velvet: { freq: 7, bump: 0.0011, pits: 0.03, rough: 0.05 },
  fleece: { freq: 5, bump: 0.01, pits: 0.2, rough: 0.14 },
  nylon: { freq: 5, bump: 0.003, pits: 0.04, rough: 0.05, threads: 64 },
}

export interface WorkedOptions {
  /** Trim colour for the engraving rare and better gear carries (left out: none). */
  engrave?: string
}

/**
 * Give a gear material a worked surface from its material's height tile (textures.ts), sampled
 * triplanar from each point's own position so it stays put as the piece moves. Until the tile has
 * loaded (or if it never does) the surface is drawn in code: `metal` brushed, `cloth` woven, the rest
 * plain. Rare and better gear can add an engraving inlaid in its trim colour.
 */
export function workedSurface<T extends MeshPhysicalMaterial>(material: T, kind: GearSurface, options: WorkedOptions = {}): T {
  const look = GEAR_SURFACE_LOOK[kind]
  const uniforms = {
    uWorkMap: { value: FLAT_DETAIL as Texture },
    uWorkOn: { value: 0 },
    uWorkSloped: { value: 0 },
    uEngraveMap: { value: NO_MARK as Texture },
    uEngraveOn: { value: 0 },
    uEngraveSloped: { value: 0 },
    uEngrave: { value: new Color(options.engrave ?? '#000000') },
  }
  const tile = gearTile(kind, (t) => {
    uniforms.uWorkMap.value = t
    uniforms.uWorkSloped.value = slopeOn(t)
    uniforms.uWorkOn.value = 1
  })
  if (tile !== FLAT_DETAIL) {
    uniforms.uWorkMap.value = tile
    uniforms.uWorkSloped.value = slopeOn(tile)
    uniforms.uWorkOn.value = 1
  }
  if (options.engrave) {
    const mask = engravingMask((t) => {
      uniforms.uEngraveMap.value = t
      uniforms.uEngraveSloped.value = slopeOn(t)
      uniforms.uEngraveOn.value = 1
    })
    if (mask !== NO_MARK) {
      uniforms.uEngraveMap.value = mask
      uniforms.uEngraveSloped.value = slopeOn(mask)
      uniforms.uEngraveOn.value = 1
    }
  }
  material.userData.workUniforms = uniforms
  material.userData.bakedAo = true
  const coded =
    kind === 'metal'
      ? `
        // Brushed along the piece, with soft patches where the tone shifts like worked metal.
        a3Work = a3Noise(vec3(vWorkRaw.x * 14.0, vWorkRaw.y * 260.0, vWorkRaw.z * 14.0)) * 0.7 + a3Noise(vWorkRaw * 420.0) * 0.3;
        diffuseColor.rgb *= 0.93 + 0.14 * a3Noise(vWorkRaw * 11.0 + 2.0) + 0.05 * (a3Work - 0.5);`
      : kind === 'cloth'
        ? `
        // Over and under threads.
        vec3 a3Thread = vWorkRaw * 380.0;
        a3Work = (sin(a3Thread.x + a3Thread.z) * sin(a3Thread.y)) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.88 + 0.2 * a3Work;`
        : ''
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 workPos;\nattribute vec2 bake;\nattribute vec3 tileWeights;\nvarying vec3 vTileWeights;\nvarying float vOpen;\nvarying vec3 vWork;\nvarying vec3 vWorkRaw;')
      .replace(
        '#include <begin_vertex>',
        // The tile is sized to the piece as drawn, so a hat scaled onto a small head is not coarser.
        // That size is fixed when the character is built (bakeWorkPos), so breathing never slides it.
        '#include <begin_vertex>\nvTileWeights = tileWeights;\nvWorkRaw = position;\nvWork = workPos;\nvOpen = bake.x;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vOpen;
        varying vec3 vTileWeights;
        varying vec3 vWork;
        varying vec3 vWorkRaw;
        uniform sampler2D uWorkMap; uniform float uWorkOn; uniform float uWorkSloped;
        uniform sampler2D uEngraveMap; uniform float uEngraveOn; uniform float uEngraveSloped; uniform vec3 uEngrave;
        float a3Work = 0.5;
        float a3Height = 0.5;
        float a3Cut = 0.0;
        #define A3_ENGRAVE_FREQ 0.6
        vec2 a3dH = vec2(0.0);
        ${NOISE_GLSL}
        ${TRIPLANAR_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 a3WdX = dFdx(vWork);
        vec3 a3WdY = dFdy(vWork);
        vec3 a3TriW = vTileWeights;
        vec4 a3T = a3TriTile(uWorkMap, vWork * ${look.freq.toFixed(1)}, a3TriW, vec3(0.0, 0.37, 0.71), uWorkSloped);
        ${look.threads ? `
        // Subpixel threads should merge into the cloth's sheen. Filtering
        // the height alone leaves alternating ridges in the normal field.
        float a3Cycles = max(length(a3WdX), length(a3WdY)) * ${(look.threads * look.freq).toFixed(1)};
        a3T = mix(a3T, vec4(0.5, 0.0, 0.0, 0.0), smoothstep(0.10, 0.36, a3Cycles));` : ''}
        float a3Tile = a3T.x;
        // Engraving: the same size on every material, cut in and inlaid with the trim colour.
        vec4 a3E = vec4(0.0);
        if (uEngraveOn > 0.5) a3E = a3TriTile(uEngraveMap, vWork * A3_ENGRAVE_FREQ, a3TriW, vec3(0.0, 0.29, 0.53), uEngraveSloped);
        // Tone on tone: cut in and only lightly touched with the trim colour, so it reads up close
        // without taking over the piece.
        a3Cut = uEngraveOn * smoothstep(0.35, 0.65, a3E.x);
        a3Height = mix(0.5, a3Tile, uWorkOn) - a3Cut * 0.2;
        // The height's slope on the piece itself, carried onto the screen through how the piece
        // lies there. (Taking it from neighbouring pixels made the bumps crawl as the piece moved.)
        float a3CutT = clamp((a3E.x - 0.35) / 0.3, 0.0, 1.0);
        vec3 a3HGrad = a3T.yzw * ${look.freq.toFixed(1)} * uWorkOn - a3E.yzw * A3_ENGRAVE_FREQ * uEngraveOn * 6.0 * a3CutT * (1.0 - a3CutT) / 0.3 * 0.2;
        a3dH = vec2(dot(a3HGrad, a3WdX), dot(a3HGrad, a3WdY));
        if (uWorkOn < 0.5) {${coded}
        } else {
          diffuseColor.rgb *= 1.0 - ${look.pits.toFixed(2)} * (1.0 - smoothstep(0.1, 0.5, a3Tile));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - a3Cut * 0.18), uEngrave, a3Cut * 0.16);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = uWorkOn > 0.5
          ? clamp(roughnessFactor + ${look.rough.toFixed(2)} * (0.5 - a3Height), 0.05, 1.0)
          : clamp(roughnessFactor + ${kind === 'metal' ? '0.3 * (a3Work - 0.5)' : kind === 'cloth' ? '-0.1 * a3Work' : '0.0'}, 0.05, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.22, a3Cut * 0.4);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.9, a3Cut * 0.3);`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        // The same bake as the body seats metal rims and picks out folds under sleeves.
        // Leave the direct key light on the ridges and polished bevels.
        float a3Open = mix(0.24, 1.0, vOpen * vOpen);
        reflectedLight.indirectDiffuse *= a3Open;
        reflectedLight.indirectSpecular *= a3Open;
        reflectedLight.directDiffuse *= mix(1.0, a3Open, 0.65);
        reflectedLight.directSpecular *= mix(1.0, a3Open, 0.55);
        ${LAYER_OCCLUSION}`,
      )
      .replace('#include <lights_physical_fragment>', `${SPECULAR_AA_GLSL}\n#include <lights_physical_fragment>`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 a3Sx = dFdx(-vViewPosition);
          vec3 a3Sy = dFdy(-vViewPosition);
          vec3 a3R1 = cross(a3Sy, normal);
          vec3 a3R2 = cross(normal, a3Sx);
          float a3Det = dot(a3Sx, a3R1);
          vec3 a3Grad = sign(a3Det) * (a3dH.x * a3R1 + a3dH.y * a3R2) * ${look.bump.toFixed(4)};
          normal = normalize(abs(a3Det) * normal - a3Grad);
        }`,
      )
  }
  material.customProgramCacheKey = () => `avatar3d-gear-${kind}-8`
  return material
}

/**
 * Fix where each gear surface samples its tiles: the piece's own points at the size they are drawn
 * on the finished character (a hat scaled onto a small head is not coarser). Called once the
 * character is built and standing at rest, so breathing and other live scaling never slide the
 * texture across the piece.
 */
export function bakeWorkPos(root: Object3D): void {
  root.updateMatrixWorld(true)
  const scale = new Vector3()
  const transform = new Matrix4()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    if (!([o.material].flat() as Material[]).some((m) => m.userData.workUniforms)) return
    scale.setFromMatrixScale(o.matrixWorld)
    captureSurface(o.geometry, 'workPos', transform.makeScale(scale.x, scale.y, scale.z))
  })
}

export interface ShellMaterialOptions {
  base: string
  /** Colour that gathers in creases and under overhangs. */
  shade: string
  highlight: string
  markingColor?: string
  marking?: ShellMarking
  /** Base colour of the other half, for the split marking. */
  splitBase?: string
  finish?: ShellFinish
  /** Fine grain strength. */
  grain?: number
  /** Colour of the soft membrane at the joints. */
  soft?: string
  /** How strongly the shell is pebbled and mottled (0 for smooth parts such as the belly). */
  detail?: number
  /** Size of the marking: above 1 is a bigger, sparser pattern. */
  markingScale?: number
  /** Thin enough for light to come through at the edges (antennae, fins, membrane). */
  thin?: boolean
  /** Colour the shell fades to toward its tips (see `setShellCore`). */
  tip?: string
  /** Blush colour for the cheeks (see `setShellCore`). */
  blush?: string
}

/** Set a shell material's colours, finish and marking. Used to make one and to repaint it. */
export function paintShell(material: MeshPhysicalMaterial, o: ShellMaterialOptions): void {
  const finish = o.finish ?? 'satin'
  material.color.set(o.base)
  material.sheenColor.set(o.highlight)
  // Keep a broad satin highlight on the plain shell and a softer one on belly plates and brows.
  Object.assign(material, { roughness: 0.44, metalness: 0, clearcoat: o.detail === 0 ? 0.28 : 0.54, clearcoatRoughness: 0.28, sheen: 0.18, sheenRoughness: 0.58, iridescence: 0, iridescenceIOR: 1.3, envMapIntensity: 1.08 })
  if (finish === 'glossy') Object.assign(material, { roughness: 0.31, clearcoat: 1, clearcoatRoughness: 0.145, envMapIntensity: 1.4 })
  if (finish === 'pearl') Object.assign(material, { roughness: 0.37, clearcoat: 0.7, clearcoatRoughness: 0.21, sheen: 0.42, iridescence: 1, iridescenceIOR: 1.68, envMapIntensity: 1.31 })
  // Polished metal that still reads as the shell's colour: not a full mirror, which shows the
  // room as blotches on rounded shells.
  if (finish === 'chrome') Object.assign(material, { roughness: 0.21, metalness: 0.61, clearcoat: 0.8, clearcoatRoughness: 0.11, sheen: 0, envMapIntensity: 1.85 })
  // Chalky and soft: no clear coat, so the light spreads instead of sitting on top as a sheen.
  if (finish === 'matte') Object.assign(material, { roughness: 0.85, clearcoat: 0, sheen: 0, envMapIntensity: 0.8 })
  // Peach fuzz: a broad sheen of the light colour round the edges of every form.
  if (finish === 'velvet') {
    Object.assign(material, { roughness: 0.88, clearcoat: 0, sheen: 0.82, sheenRoughness: 0.42, envMapIntensity: 0.84 })
    material.sheenColor.set(o.highlight).lerp(WHITE, 0.35)
  }
  // Jewel beetle: coloured metal under a hard coat, its colour sliding with the angle.
  if (finish === 'beetle') Object.assign(material, { roughness: 0.26, metalness: 0.62, clearcoat: 1, clearcoatRoughness: 0.125, sheen: 0, iridescence: 1, iridescenceIOR: 2.0, envMapIntensity: 1.8 })
  // Glassy candy: very smooth, a little pearly, lit from inside toward the edges (see uThin below).
  if (finish === 'crystal') Object.assign(material, { roughness: 0.155, clearcoat: 1, clearcoatRoughness: 0.09, sheen: 0, iridescence: 0.6, iridescenceIOR: 1.5, envMapIntensity: 1.9 })
  if (finish === 'beetle') material.iridescenceThicknessRange = [320, 720]
  else if (finish === 'crystal') material.iridescenceThicknessRange = [200, 420]
  else material.iridescenceThicknessRange = [100, 400]
  const u = material.userData.uniforms as ShellUniforms
  u.uShade.value.set(o.shade)
  u.uMark.value.set(o.markingColor ?? o.shade)
  u.uSplit.value.set(o.splitBase ?? o.base)
  u.uSoft.value.set(o.soft ?? o.shade)
  u.uMarking.value = MARKING_INDEX[o.marking ?? 'none']
  const marking = o.marking
  material.userData.marking = marking
  u.uMarkMap.value = isTextureMarking(marking)
    ? markingMask(marking, (mask) => {
        // Still the same marking once it arrives (a repaint may have changed it meanwhile).
        if (material.userData.marking === marking) u.uMarkMap.value = mask
      })
    : NO_MARK
  u.uMarkScale.value = 1 / Math.min(1.8, Math.max(0.5, o.markingScale ?? 1))
  u.uGrain.value = (o.grain ?? (finish === 'chrome' || finish === 'crystal' || finish === 'beetle' ? 0.015 : finish === 'velvet' ? 0.12 : 0.07)) * CLAY_GRAIN
  // Polished finishes keep a smoother shell, so their reflections stay clean.
  const smooth = finish === 'chrome' || finish === 'crystal' ? 0.3 : finish === 'glossy' || finish === 'pearl' || finish === 'beetle' ? 0.6 : 1
  u.uDetail.value = (o.detail ?? 1) * smooth * CLAY_DETAIL
  u.uGlow.value = finish === 'glow' ? 0.45 : finish === 'crystal' ? 0.1 : 0
  u.uMarkGlow.value = o.marking === 'circuit' ? 0.35 : 0
  u.uThin.value = o.thin ? 1 : finish === 'crystal' ? 1.6 : 0
  // Water beads on the shell, less so on polished metal; the plain belly and brows stay dry-looking,
  // and so do the soft finishes.
  u.uWet.value = (o.detail ?? 1) === 0 || finish === 'matte' || finish === 'velvet' ? 0 : finish === 'chrome' || finish === 'beetle' ? 0.4 : 1
  u.uTipOn.value = o.tip ? 1 : 0
  u.uTip.value.set(o.tip ?? o.base)
  u.uCrystal.value = finish === 'crystal' ? 1 : 0
  u.uPearl.value = finish === 'pearl' ? 1 : 0
  u.uBlushOn.value = o.blush ? 1 : 0
  u.uBlush.value.set(o.blush ?? o.base)
  // A change of finish can switch shader features on or off.
  material.needsUpdate = true
}

/**
 * The shell reads as smooth plastic clay, not leathery: the fine grain, pebbles, mottling and
 * detail tile all stay, but faint (shares of their full strength).
 */
const CLAY_GRAIN = 0.3
const CLAY_DETAIL = 0.46

// Add a soft terminator only to the diffuse lobe. Changing the incident
// light upstream also wraps mirror highlights onto the unlit side.
const DIRECT_DIFFUSE = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution )'

function wrappedLighting(band: number): string {
  const chunk = ShaderChunk.lights_physical_pars_fragment
  if (!chunk.includes(DIRECT_DIFFUSE)) throw new Error('avatar3d: three lighting chunk changed; update wrappedLighting')
  return chunk.replace(
    DIRECT_DIFFUSE,
    `float a3NL = dot( geometryNormal, directLight.direction );
    float a3Wrap = saturate( ( a3NL + 0.26 ) / 1.26 ) - dotNL;
    irradiance += directLight.color * a3Wrap;
    ${
      band > 0
        ? `vec3 a3Deep = material.diffuseColor * material.diffuseColor / max( max3( material.diffuseColor ), 0.05 );
    irradiance += directLight.color * a3Deep * (1.0 - smoothstep( 0.0, 0.5, abs(a3NL) )) * ${band.toFixed(2)};`
        : ''
    }
    ${DIRECT_DIFFUSE}`,
  )
}

// Three adds these layers after combining its diffuse and specular light.
// Sit them in the same creases as the base material.
const LAYER_OCCLUSION = /* glsl */ `
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= a3Open;
    clearcoatSpecularDirect *= mix(0.18, 1.0, a3Open);
  #endif
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= a3Open;
    sheenSpecularDirect *= mix(0.36, 1.0, a3Open);
  #endif
`

/** How strongly the baked shading darkens (1 is the full measured amount). */
const BAKE_STRENGTH = 0.9

type ShellUniforms = ReturnType<typeof shellUniforms>
const shellUniforms = () => ({
  uShade: { value: new Color() },
  uMark: { value: new Color() },
  uSplit: { value: new Color() },
  uSoft: { value: new Color() },
  uMarking: { value: 0 },
  uMarkScale: { value: 1 },
  uGrain: { value: 0.07 },
  uDetail: { value: 1 },
  uGlow: { value: 0 },
  uMarkGlow: { value: 0 },
  // Spheres standing in for the body's bulk, which shade the shell where parts crowd it.
  uOcc: { value: Array.from({ length: OCCLUDERS }, () => new Vector4(0, -1000, 0, 0)) },
  uOccN: { value: 0 },
  // 1 once the body's creases are baked into the vertices: a sphere then shades only what moves
  // apart from it (an arm against the body, the body against an arm).
  uBaked: { value: 0 },
  uThin: { value: 0 },
  uWet: { value: 0 },
  uMarkMap: { value: NO_MARK as Texture },
  // Tip fade: the colour, and the body's middle (xyz) and reach (w) in rest space.
  uTip: { value: new Color() },
  uTipOn: { value: 0 },
  uCore: { value: new Vector4(0, 0.6, 0, 1) },
  // Cheeks: where each sits in rest space (xyz) and its radius (w).
  uBlush: { value: new Color() },
  uBlushOn: { value: 0 },
  uCrystal: { value: 0 },
  uPearl: { value: 0 },
  uMouth: { value: new Vector3(0, -1000, 0) },
  uCheek: { value: [new Vector4(0, -1000, 0, 0.01), new Vector4(0, -1000, 0, 0.01)] },
  // Shared by every shell, so the tile is swapped in once when it arrives.
  uDetailMap: detailUniform,
  uDetailOn: detailOnUniform,
  uDetailSloped: detailSlopeUniform,
})

/** Let a character's shell materials shade themselves with its own occluder spheres. */
const SHELL_SLOTS = ['shell', 'fin', 'belly', 'brow'] as const

export function shadeWith(materials: Record<MaterialSlot, Material>, spheres: Vector4[], count: number, baked = false): void {
  for (const slot of SHELL_SLOTS) {
    const u = (materials[slot] as MeshPhysicalMaterial).userData.uniforms as ShellUniforms
    u.uOcc.value = spheres
    u.uOccN.value = count
    u.uBaked.value = baked ? 1 : 0
  }
}

/**
 * Where a character's body sits, for the paint that depends on it: `core` is the middle of the
 * body and how far its tips reach (the tip fade), `cheeks` the two cheek spots and their radius.
 */
export function setShellCore(materials: Record<MaterialSlot, Material>, core: Vector4, cheeks: Vector4[], mouth: Vector3): void {
  for (const slot of SHELL_SLOTS) {
    const u = (materials[slot] as MeshPhysicalMaterial).userData.uniforms as ShellUniforms
    u.uCore.value = core
    if (slot === 'shell') u.uMouth.value.copy(mouth)
    if (cheeks.length === 2) u.uCheek.value = cheeks
  }
}

export function shellMaterial(o: ShellMaterialOptions): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ vertexColors: true })
  shellDetail()
  const uniforms = shellUniforms()
  material.userData.uniforms = uniforms
  // Every mesh drawn with it carries a `bake` attribute (bake.ts).
  material.userData.bakedAo = true
  paintShell(material, o)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 restPos;\nattribute vec2 bake;\nattribute vec3 tileWeights;\nvarying vec3 vTileWeights;\nvarying vec3 vRest;\nvarying vec2 vBake;\nvarying vec3 vA3World;\nvarying vec3 vA3Normal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTileWeights = tileWeights;\nvRest = restPos;\nvBake = bake;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvA3World = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvA3Normal = normalize(mat3(modelMatrix) * objectNormal);',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', wrappedLighting(0.29))
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTileWeights;
        varying vec3 vRest;
        varying vec2 vBake;
        varying vec3 vA3World;
        varying vec3 vA3Normal;
        uniform vec4 uOcc[${OCCLUDERS}];
        uniform int uOccN;
        uniform float uBaked;
        uniform float uThin; uniform float uWet;
        uniform vec3 uShade; uniform vec3 uMark; uniform vec3 uSplit; uniform vec3 uSoft;
        uniform int uMarking; uniform float uMarkScale; uniform float uGrain; uniform float uDetail; uniform float uGlow; uniform float uMarkGlow;
        uniform sampler2D uMarkMap; uniform sampler2D uDetailMap; uniform float uDetailOn; uniform float uDetailSloped;
        uniform vec3 uTip; uniform float uTipOn; uniform vec4 uCore;
        uniform vec3 uBlush; uniform float uBlushOn; uniform vec4 uCheek[2]; uniform vec3 uMouth; uniform float uCrystal; uniform float uPearl;
        // Shell detail tiles about every 0.18 units; image markings about every 1.3.
        #define A3_DETAIL_FREQ 5.5
        #define A3_MARK_FREQ 0.75
        #define A3_DETAIL_BUMP 0.0045
        #define A3_BAKE_STRENGTH ${BAKE_STRENGTH.toFixed(2)}
        float a3Mask = 0.0;
        float a3Soft = 0.0;
        float a3Pebble = 0.0;
        float a3Height = 0.5;
        vec2 a3dH = vec2(0.0);
        // How the rest position changes across one pixel: carries slopes taken on the shell onto the screen.
        vec3 a3RdX = vec3(0.0);
        vec3 a3RdY = vec3(0.0);
        ${NOISE_GLSL}
        ${TRIPLANAR_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `
        a3RdX = dFdx(vRest);
        a3RdY = dFdy(vRest);
        float a3Ao = vColor.r;
        a3Soft = 1.0 - vColor.g;
        a3Pebble = vColor.b * uDetail;
        // Which way the shell faces at rest, for the tiling textures: they stay put however it moves.
        vec3 a3TriW = vTileWeights;
        // Fine shell surface from the detail tile (a height map packed with its slope).
        float a3Footprint = max(length(a3RdX), length(a3RdY));
        float a3DetailAmt = uDetailOn * ${CLAY_DETAIL.toFixed(2)} * mix(0.2, 1.0, uDetail * uDetail) * (1.0 - a3Soft * 0.6);
        // Soften the finest clay pores as they fall below pixel size.
        // Larger relief and shell markings keep their own sampling.
        a3DetailAmt *= 1.0 - 0.82 * smoothstep(0.00045, 0.0018, a3Footprint);
        vec4 a3DT = a3TriTile(uDetailMap, vRest * A3_DETAIL_FREQ, a3TriW, vec3(0.0, 0.37, 0.71), uDetailSloped);
        a3Height = mix(0.5, a3DT.x, a3DetailAmt);
        // Its slope on screen, for the bump below: taken on the shell and carried through how the
        // shell lies on screen, so the bumps stay glued on as it moves (neighbouring pixels made them crawl).
        vec3 a3HGrad = a3DT.yzw * A3_DETAIL_FREQ * a3DetailAmt;
        a3dH = vec2(dot(a3HGrad, a3RdX), dot(a3HGrad, a3RdY));
        // Image markings: the mask's three looks blended, then sharpened back to a clean edge.
        vec3 a3Mp = vRest * uMarkScale * A3_MARK_FREQ;
        float a3MarkTex = 0.0;
        if (uMarking == 9) a3MarkTex = texture2D(uMarkMap, a3Mp.yz).r * a3TriW.x + texture2D(uMarkMap, a3Mp.xz + 0.29).r * a3TriW.y + texture2D(uMarkMap, a3Mp.xy + 0.53).r * a3TriW.z;
        vec3 a3Tint = diffuse;
        // The partner colour takes the viewer's right half, as in the 2D drawing.
        if (uMarking == 7) a3Tint = mix(a3Tint, uSplit, a3Edge(vRest.x, 0.0, 0.0005));
        // Tip fade: the shell turns to the second colour out toward the claws, feet, feelers and tail.
        if (uTipOn > 0.5) {
          float a3Reach = length((vRest - uCore.xyz) * vec3(1.0, 0.85, 1.0)) / uCore.w;
          a3Tint = mix(a3Tint, uTip, smoothstep(0.5, 1.05, a3Reach));
        }
        a3Mask = uMarking == 7 ? 0.0 : uMarking == 9 ? a3Edge(a3MarkTex, 0.5, 0.12) : a3Marking(uMarking, vRest * uMarkScale);
        // Keep a quiet patch of shell around the entire speech range, so
        // even a dark smile against a bold pattern reads in a small still.
        float a3Mouth = 1.0 - smoothstep(0.1, 0.28, length((vRest - uMouth) * vec3(1.0, 1.9, 1.6)));
        a3Mask *= (1.0 - a3Soft) * (1.0 - 0.74 * a3Mouth);
        a3Tint = mix(a3Tint, uMark, a3Mask);
        a3Tint += a3Mouth * (a3Tint * 0.045 + vec3(0.008, 0.006, 0.005));
        // Shell is never one flat colour: it is a little darker and blotchier along the back and
        // on top, and paler underneath.
        float a3Mottle = a3Noise(vRest * 13.0 + 3.0) * 0.6 + a3Noise(vRest * 29.0) * 0.4;
        float a3Back = (1.0 - smoothstep(-0.2, 0.12, vRest.z)) * 0.6 + 0.4;
        a3Tint *= 1.0 - uDetail * 0.11 * a3Back * smoothstep(0.42, 0.74, a3Mottle);
        // Pebbles: darker in the pits between them.
        vec4 a3ReliefSample = a3Relief(vRest * 30.0 + 5.0);
        float a3Lump = a3ReliefSample.x;
        a3Tint *= 1.0 - a3Pebble * 0.09 * (1.0 - smoothstep(0.25, 0.6, a3Lump));
        float a3Fine = 1.0 - smoothstep(0.003, 0.011, a3Footprint);
        float a3Grain = mix(0.5, a3Noise(vRest * 90.0) * 0.6 + a3Noise(vRest * 240.0) * 0.4, a3Fine);
        a3Tint *= 1.0 + uGrain * (a3Grain - 0.5);
        // Pores and pits from the detail tile sit a little darker.
        a3Tint *= 1.0 - 0.08 * (1.0 - smoothstep(0.15, 0.5, a3Height));
        // Rosy cheeks: two soft round flushes under the eyes, painted on before the creases.
        if (uBlushOn > 0.5) {
          for (int i = 0; i < 2; i++) {
            float a3C = length(vRest - uCheek[i].xyz) / uCheek[i].w;
            a3Tint = mix(a3Tint, uBlush, 0.62 * (1.0 - smoothstep(0.2, 1.0, a3C)));
          }
        }
        // Joints are soft, pale membrane, not shell.
        a3Tint = mix(a3Tint, uSoft, a3Soft * 0.8);
        // Creases take the palette's shade colour instead of going grey.
        diffuseColor.rgb = mix(uShade * 0.62, a3Tint, a3Ao);
        `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Fine leathery grain, so highlights break up the way they do on the painted references.
        vec3 a3Bump = vec3(a3Noise(vRest * 120.0 + 11.0), a3Noise(vRest * 120.0 + 37.0), a3Noise(vRest * 120.0 + 71.0)) - 0.5;
        normal = normalize(normal + a3Bump * uGrain * a3Fine * mix(1.1, 0.6, uDetailOn * ${CLAY_DETAIL.toFixed(2)}));
        // The detail tile's ridges and pores catch the light (bump as three's bumpMap does it, from
        // the slope worked out above).
        vec3 a3Sx = dFdx(-vViewPosition);
        vec3 a3Sy = dFdy(-vViewPosition);
        {
          vec3 a3R1 = cross(a3Sy, normal);
          vec3 a3R2 = cross(normal, a3Sx);
          float a3Det = dot(a3Sx, a3R1);
          vec3 a3Grad = sign(a3Det) * (a3dH.x * a3R1 + a3dH.y * a3R2) * A3_DETAIL_BUMP;
          normal = normalize(abs(a3Det) * normal - a3Grad);
        }
        // Pebbled shell: the surface tips away from each lump, strongest on the claws. The lumps'
        // slope is in rest space, so it is carried onto the screen the same way as the tile's, and
        // the lumps turn with the claw instead of staying lit from one fixed side.
        if (a3Pebble > 0.01) {
          vec3 a3Slope = a3ReliefSample.yzw;
          vec2 a3dL = vec2(dot(a3Slope, a3RdX), dot(a3Slope, a3RdY)) * 30.0;
          vec3 a3R1 = cross(a3Sy, normal);
          vec3 a3R2 = cross(normal, a3Sx);
          float a3Det = dot(a3Sx, a3R1);
          vec3 a3Grad = sign(a3Det) * (a3dL.x * a3R1 + a3dL.y * a3R2) * (a3Pebble * 0.42 / 30.0);
          normal = normalize(abs(a3Det) * normal - a3Grad);
        }
        // Undersides sink toward the shade colour, which gives the forms weight without an occlusion pass.
        float a3Under = 1.0 - smoothstep(-0.95, 0.25, inverseTransformDirection(normal, viewMatrix).y);
        diffuseColor.rgb = mix(diffuseColor.rgb, uShade * 0.72, a3Under * 0.62);`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `${SPECULAR_AA_GLSL}
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        // Wet shell: the clear coat is sharper in patches, as if water has beaded there.
        material.clearcoatRoughness = clamp(material.clearcoatRoughness * mix(1.0, 0.76 + 0.5 * a3Noise(vRest * 9.0 + 13.0), uWet) + 0.18 * a3Soft, 0.09, 1.0);
        material.clearcoat *= 1.0 - 0.78 * a3Soft;
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + uGrain * 1.6 * (a3Grain - 0.5) + a3Soft * 0.3 + a3Pebble * 0.1 * (0.5 - a3Lump) + 0.12 * (0.5 - a3Height), 0.04, 1.0);`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        // Soft contact shadow: how much of the sky around this point the body's other parts hide.
        float a3Occ = 1.0;
        vec3 a3N = normalize(vA3Normal);
        float a3Group = floor(vBake.y + 0.5);
        for (int i = 0; i < ${OCCLUDERS}; i++) {
          if (i >= uOccN) break;
          float a3SphereGroup = floor(uOcc[i].w / 10.0);
          // The bake already holds what moves together.
          if (uBaked > 0.5 && a3SphereGroup == a3Group) continue;
          vec3 a3D = uOcc[i].xyz - vA3World;
          float a3L2 = max(dot(a3D, a3D), 1e-6);
          float a3R = uOcc[i].w - a3SphereGroup * 10.0;
          a3Occ *= 1.0 - clamp(1.5 * max(dot(a3N, a3D * inversesqrt(a3L2)), 0.0) * a3R * a3R / a3L2, 0.0, 0.85);
        }
        a3Occ = max(a3Occ, 0.3);
        // Baked: the share of the sky this point sees past the rest of its own part of the body.
        // It also dims direct light a fair way, which is what gives creases their painted depth.
        float a3Baked = mix(1.0, pow(vBake.x, 1.5), A3_BAKE_STRENGTH);
        reflectedLight.indirectDiffuse *= a3Occ * a3Baked;
        reflectedLight.indirectSpecular *= a3Occ * a3Baked;
        reflectedLight.directDiffuse *= mix(1.0, a3Occ, 0.55) * mix(1.0, a3Baked, 0.75);
        reflectedLight.directSpecular *= mix(1.0, a3Occ, 0.4) * mix(1.0, a3Baked, 0.6);
        a3Occ *= a3Baked;
        float a3Open = a3Occ * mix(0.35, 1.0, a3Ao);
        ${LAYER_OCCLUSION}
        // A nacre layer shifts from warm to cool toward grazing angles.
        if (uPearl > 0.5) {
          float facing = abs(dot(normal, normalize(vViewPosition)));
          vec3 tint = mix(vec3(0.46, 0.86, 1.0), vec3(1.0, 0.66, 0.79), smoothstep(0.15, 0.8, facing));
          reflectedLight.indirectSpecular += tint * (0.028 + 0.23 * (1.0 - facing)) * a3Open;
        }
        // Crystal: like coloured glass, deeper where the shell faces you and bright toward its edges.
        if (uCrystal > 0.5) {
          float a3Face = abs(dot(normal, normalize(vViewPosition)));
          reflectedLight.directDiffuse *= mix(1.0, 0.62, smoothstep(0.35, 0.95, a3Face));
          reflectedLight.indirectDiffuse *= mix(1.0, 0.7, smoothstep(0.35, 0.95, a3Face));
        }
        // Light through thin parts: fins, feelers and soft joints glow warm toward their edges.
        float a3Thin = max(uThin, a3Soft * 0.6);
        if (a3Thin > 0.0) {
          float a3Rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.86, 0.72) * a3Thin * (0.1 + 0.55 * a3Rim * a3Rim) * a3Occ;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * uGlow + uMark * a3Mask * uMarkGlow;
        if (uCrystal > 0.5) {
          float a3EdgeLight = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.0);
          totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.45) * a3EdgeLight * 0.65;
        }
        // Soft rim: a bright edge round the silhouette, stronger on the tops of forms, so the
        // character lifts off the background.
        {
          float a3Fr = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
          totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.3) * a3Fr * 0.12 * (0.5 + 0.5 * normal.y) * a3Ao;
        }`,
      )
  }
  material.customProgramCacheKey = () => 'avatar3d-shell-15'
  return material
}

/**
 * Eyes in the reference style: a deep iris with a dark rim and pale streaks, a large pupil and
 * one crisp highlight on its upper edge. `stretch` is how far the eye socket is widened, so the
 * iris stays round on an oval eye.
 */
function eyeSwatch(color: AvatarEyeColor) {
  // The approved references paint green eyes as a deep olive, darker than the 2D swatch.
  return color === 'emerald' ? { inner: '#d9f2a6', mid: '#5f9a2e', outer: '#2f5216', ring: '#0f1f06' } : EYE_COLOR_SWATCH[color]
}

/** The iris turns inside the socket. Express the two rim planes in the eyeball's
 * own space so the shadows stay under the lids through glances, rolls and blinks.
 * All three bones share the socket's stretch, which cancels out here. */
export function shadeEye(material: Material, eyeInverse: Quaternion, upper: Quaternion, lower: Quaternion, pupil: number): void {
  const u = material.userData.uniforms
  u.uDilation.value = pupil
  u.uUpper.value.set(0, -1, 0).applyQuaternion(upper).applyQuaternion(eyeInverse)
  u.uLower.value.set(0, 1, 0).applyQuaternion(lower).applyQuaternion(eyeInverse)
}

/** Change an eye's colour and pupil size in place. */
export function paintEye(material: MeshPhysicalMaterial, color: AvatarEyeColor, pupilScale = 1, sparkle = false): void {
  const swatch = eyeSwatch(color)
  const u = material.userData.uniforms as Record<'uInner' | 'uMid' | 'uOuter' | 'uRing', { value: Color }> & { uPupil: { value: number } }
  u.uInner.value.set(swatch.inner)
  u.uMid.value.set(swatch.mid)
  u.uOuter.value.set(swatch.outer)
  u.uRing.value.set(swatch.ring)
  u.uPupil.value = pupilScale
  material.userData.uniforms.uSparkle.value = Number(sparkle)
}

export function eyeMaterial(color: AvatarEyeColor, pupilScale = 1, stretch: [number, number] = [1, 1], sparkle = false): MeshPhysicalMaterial {
  const swatch = eyeSwatch(color)
  // Broad reflections on the white. The cornea has its own curved highlight
  // below, so a bright rectangle in a room map never obscures the pupil.
  const material = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, specularIntensity: 0.24 })
  const uniforms = {
    uInner: { value: new Color(swatch.inner) },
    uMid: { value: new Color(swatch.mid) },
    uOuter: { value: new Color(swatch.outer) },
    uRing: { value: new Color(swatch.ring) },
    uPupil: { value: pupilScale },
    uDilation: { value: 1 },
    uSparkle: { value: Number(sparkle) },
    uStretch: { value: new Vector2(stretch[0], stretch[1]) },
    uUpper: { value: new Vector3(0, -0.8, 0.6) },
    uLower: { value: new Vector3(0, 0.6, 0.8) },
  }
  material.userData.uniforms = uniforms
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', wrappedLighting(0))
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vEye;
        uniform vec3 uInner; uniform vec3 uMid; uniform vec3 uOuter; uniform vec3 uRing; uniform float uPupil; uniform float uDilation; uniform vec2 uStretch;
        uniform vec3 uUpper; uniform vec3 uLower; uniform float uSparkle;
        vec3 a3Reflection = vec3(0.0);`,
      )
      .replace(
        '#include <color_fragment>',
        `
        vec3 a3Dir = normalize(vEye);
        // Distance from the iris centre as it appears on the widened eye, in eye radii. The iris sits
        // a touch below the eye's axis, so its top clears the upper lid.
        vec2 a3At = a3Dir.xy * uStretch + vec2(0.0, 0.06);
        float a3Rho = a3Dir.z > 0.0 ? length(a3At) : 9.0;
        float a3Iris = 0.68;
        float a3Pupil = min(0.36 * uPupil * uDilation, a3Iris - 0.025);
        // One pixel of coverage at thumbnail size, with the original soft edge in close-ups.
        float a3AA = max(0.012, 0.55 * fwidth(length(a3At)));
        float a3T = clamp((a3Rho - a3Pupil) / (a3Iris - a3Pupil), 0.0, 1.0);
        // The fibres fan out from an irregular inner ring. Integer frequencies
        // keep the pattern continuous across atan's seam. Blend to the mean
        // as the spacing drops below a pixel.
        float a3Angle = atan(a3At.y, a3At.x + 1e-7);
        float a3Arc = length(fwidth(a3At)) / max(a3Rho, 0.1);
        float a3Fan = a3Angle + 0.032 * sin(7.0 * a3Angle + a3T * 3.0) + 0.016 * cos(13.0 * a3Angle);
        float a3Bundle = 0.5 + 0.5 * cos(19.0 * a3Fan);
        float a3Fibre = 0.5 + 0.5 * sin(53.0 * a3Fan + 2.0 * sin(31.0 * a3Angle));
        float a3Wide = mix(a3Bundle * a3Bundle, 0.375, smoothstep(0.07, 0.18, a3Arc));
        float a3Fine = mix(a3Fibre * a3Fibre, 0.375, smoothstep(0.025, 0.08, a3Arc));
        float a3Collar = 1.0 - smoothstep(0.0, 0.2, abs(a3T - 0.24 - 0.14 * a3Wide));
        float a3Strands = (a3Wide * 0.48 + a3Fine * 0.32 + a3Collar * 0.2)
                        * smoothstep(0.0, 0.22, a3T) * (1.0 - smoothstep(0.52, 0.92, a3T));
        vec3 a3Col = mix(uOuter, uMid, 0.85 - 0.53 * a3T);
        a3Col = mix(a3Col, uInner, 0.47 * a3Strands);
        // A dark upper recess, a pool of light at the bottom of the iris
        // and a clean limbal ring around both, even for a dilated pupil.
        float a3Low = 1.0 - smoothstep(-0.85, 0.36, a3At.y / a3Iris);
        a3Col *= 0.42 + 0.72 * a3Low;
        a3Col += mix(uMid, uInner, 0.36) * (0.22 + 0.46 * a3Strands)
               * a3Low * smoothstep(0.05, 0.58, a3T);
        a3Col = mix(a3Col, uRing, smoothstep(0.72, 0.95, a3T));
        float a3Upper = dot(a3Dir, uUpper);
        float a3Lower = dot(a3Dir, uLower);
        float a3Shade = (0.48 + 0.52 * smoothstep(0.05, 0.49, a3Upper))
                      * (0.72 + 0.28 * smoothstep(0.04, 0.3, a3Lower));
        vec3 a3White = mix(vec3(0.64, 0.64, 0.71), vec3(1.0, 0.98, 0.95), smoothstep(0.0, 0.75, a3Shade));
        a3White *= 0.76 + 0.24 * smoothstep(a3Iris, a3Iris + 0.12, a3Rho);
        vec3 a3Eye = mix(a3Col, a3White, smoothstep(a3Iris - a3AA, a3Iris + a3AA, a3Rho));
        float a3PupilEdge = smoothstep(a3Pupil - a3AA, a3Pupil + a3AA, a3Rho);
        diffuseColor.rgb = mix(vec3(0.006, 0.005, 0.012), a3Eye * a3Shade, a3PupilEdge);

        // A broad, curved reflection moves across the eye as the head turns.
        // Keep a small catchlight on the pupil so distant gazes stay readable.
        vec2 a3Lens = mix(a3At, normalize(vNormal).xy, 0.38);
        float a3Bow = a3Lens.y - 0.31 + 0.45 * a3Lens.x * a3Lens.x;
        float a3Window = (1.0 - smoothstep(0.32, 0.63, abs(a3Lens.x)))
                       * (1.0 - smoothstep(0.02, 0.27, abs(a3Bow)));
        float a3Lift = clamp(uUpper.z - 0.22, -0.04, 0.24);
        vec2 a3Spot = a3Lens - vec2(-0.19, a3Lift);
        float a3Key = 1.0 - smoothstep(0.09 - a3AA, 0.09 + a3AA, length(a3Spot * vec2(1.0, 0.9)));
        vec2 a3Pin = a3At - vec2(0.21, -0.23);
        float a3D = mix(length(a3Pin), 0.46 * (abs(a3Pin.x) + abs(a3Pin.y)) + 13.0 * abs(a3Pin.x * a3Pin.y), uSparkle);
        float a3Kick = 1.0 - smoothstep(0.041 - a3AA, 0.041 + a3AA, a3D);
        float a3Glass = (1.0 - smoothstep(0.53, 0.79, a3Rho)) * smoothstep(0.018, 0.18, min(a3Upper, a3Lower));
        a3Reflection = a3Glass * (vec3(0.085, 0.105, 0.15) * a3Window
                     + vec3(1.85, 1.78, 1.68) * a3Key + vec3(0.78, 0.91, 1.0) * a3Kick);
        `,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += a3Reflection;')
  }
  material.customProgramCacheKey = () => 'avatar3d-eye-11'
  return material
}

export interface LookMaterials {
  palette: ShellPalette
  finish: ShellFinish
  marking: ShellMarking
  eyeColor: AvatarEyeColor
  /** The right eye's colour, when it differs. */
  eyeColorRight?: AvatarEyeColor
  pupilScale?: number
  sparkle?: boolean
  /** How far the eye socket is widened and heightened. */
  eyeStretch?: [number, number]
  /** Palette whose belly tones to use, instead of the shell's own. */
  bellyColor?: string
  /** Palette whose colour the marking is drawn in, instead of the shell's own marking colour. */
  markingColor?: string
  markingScale?: number
  /** Palette id the shell fades to toward its tips. */
  tipColor?: string
  blush?: boolean
}

function shellOptions(look: LookMaterials): Record<'shell' | 'belly' | 'brow', ShellMaterialOptions> {
  const p = look.palette
  const split = SHELL_PALETTE_MAP[p.splitWith] ?? p
  const belly = (look.bellyColor && SHELL_PALETTE_MAP[look.bellyColor]) || p
  const mark = look.markingColor ? SHELL_PALETTE_MAP[look.markingColor] : undefined
  const tip = look.tipColor ? SHELL_PALETTE_MAP[look.tipColor] : undefined
  // Stardust and circuit traces are drawn in light, as in the 2D art; the rest in the darker marking colour.
  const light = look.marking === 'stardust' || look.marking === 'circuit' || look.marking === 'constellation'
  return {
    shell: {
      base: p.base,
      shade: p.shade,
      highlight: p.highlight,
      marking: look.marking,
      markingColor: mark ? (light ? mark.highlight : mark.base) : light ? p.highlight : p.marking,
      markingScale: look.markingScale,
      splitBase: split.base,
      finish: look.finish,
      soft: '#' + new Color(p.base).lerp(new Color(belly.bellyShade), 0.55).getHexString(),
      tip: tip?.base,
      // A rosy pink that shows on red shells too: the palette's blush lifted toward light pink.
      blush: look.blush ? '#' + new Color(p.blush).lerp(new Color('#ffc2d4'), 0.35).getHexString() : undefined,
    },
    belly: { base: belly.belly, shade: belly.bellyShade, highlight: '#ffffff', finish: 'satin', grain: 0.04, detail: 0 },
    brow: { base: '#' + new Color(p.base).lerp(new Color(p.shade), 0.6).getHexString(), shade: p.shade, highlight: p.highlight, finish: 'satin', detail: 0 },
  }
}

/** A cool glass lens with a pale centre and a deeper, less emissive edge. */
function beaconLens() {
  const lens = new MeshPhysicalMaterial({
    color: 0x39a6cb, emissive: 0x67edff, emissiveIntensity: 1.26,
    roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.16,
  })
  lens.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float face = saturate(dot(normal, normalize(vViewPosition)));
      totalEmissiveRadiance *= 0.12 + 0.88 * face * face;
      totalEmissiveRadiance += vec3(0.9, 1.0, 1.0) * pow(face, 7.0);`,
    )
  }
  return lens
}

/** The full material set for one character. */
export function buildMaterials(look: LookMaterials): Record<MaterialSlot, Material> {
  const p = look.palette
  const o = shellOptions(look)
  return {
    shell: shellMaterial(o.shell),
    fin: shellMaterial({ ...o.shell, thin: true, blush: undefined }),
    belly: shellMaterial(o.belly),
    brow: shellMaterial(o.brow),
    eye: eyeMaterial(look.eyeColor, look.pupilScale, look.eyeStretch, look.sparkle),
    eyeR: eyeMaterial(look.eyeColorRight ?? look.eyeColor, look.pupilScale, look.eyeStretch, look.sparkle),
    mouth: new MeshStandardMaterial({ color: new Color(p.deep), roughness: 0.88, vertexColors: true }),
    teeth: new MeshStandardMaterial({ color: new Color('#fff8e9'), roughness: 0.42, vertexColors: true }),
    tongue: new MeshStandardMaterial({ color: new Color('#ec667d'), roughness: 0.54, vertexColors: true }),
    glow: beaconLens(),
  }
}

/** Recolour a character's materials in place: no geometry is touched, so it is instant. */
export function repaintMaterials(materials: Record<MaterialSlot, Material>, look: LookMaterials): void {
  const o = shellOptions(look)
  paintShell(materials.shell as MeshPhysicalMaterial, o.shell)
  paintShell(materials.fin as MeshPhysicalMaterial, { ...o.shell, thin: true, blush: undefined })
  paintShell(materials.belly as MeshPhysicalMaterial, o.belly)
  paintShell(materials.brow as MeshPhysicalMaterial, o.brow)
  paintEye(materials.eye as MeshPhysicalMaterial, look.eyeColor, look.pupilScale, look.sparkle)
  paintEye(materials.eyeR as MeshPhysicalMaterial, look.eyeColorRight ?? look.eyeColor, look.pupilScale, look.sparkle)
  ;(materials.mouth as MeshStandardMaterial).color.set(look.palette.deep)
}

export function disposeMaterials(materials: Record<string, Material>): void {
  for (const m of Object.values(materials)) m.dispose()
}

/**
 * Optical polycarbonate shield lens: crystal clear straight-on so the eyes read sharply, with
 * physical Fresnel grazing sheen, compound-curved studio softbox reflections, subtle top-brow
 * anti-glare tint, and bright internal-reflection perimeter catchlights.
 */
export function visorGlassMaterial(tintHex: string): MeshPhysicalMaterial {
  const tint = new Color(tintHex)
  const material = new MeshPhysicalMaterial({
    color: tint.clone().lerp(WHITE, 0.35),
    roughness: 0.05,
    metalness: 0.02,
    ior: 1.52,
    reflectivity: 0.9,
    clearcoat: 0.85,
    clearcoatRoughness: 0.065,
    iridescence: 0.5,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [180, 420],
    envMapIntensity: 1.15,
    transparent: true,
    opacity: 0.25,
    side: 2,
    depthWrite: false,
  })
  const uniforms = {
    uTint: { value: tint },
  }
  material.userData.visorUniforms = uniforms
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vVisorUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVisorUv = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vVisorUv;\nuniform vec3 uTint;')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 a3V = normalize(vViewPosition);
          vec3 a3N = normalize(normal);
          float a3NdotV = saturate(abs(dot(a3N, a3V)));
          float a3Fr = pow(1.0 - a3NdotV, 2.6);
          // Reflected ray in world space, so curved studio highlights glide smoothly as the character turns.
          vec3 a3Refl = normalize(inverseTransformDirection(reflect(-a3V, a3N), viewMatrix));
          // Diagonal studio softbox reflections sweeping across the curved wings rather than pooling over the bridge.
          float a3Sweep = (vVisorUv.x - 0.5) * 2.0 + (vVisorUv.y - 0.5) * 0.85 + a3Refl.x * 0.65 + a3Refl.y * 0.35;
          float a3StreakA = exp(-pow((a3Sweep - 0.44) / 0.11, 2.0)) * smoothstep(0.10, 0.92, vVisorUv.y);
          float a3StreakB = exp(-pow((a3Sweep + 0.66) / 0.18, 2.0)) * smoothstep(0.15, 0.88, vVisorUv.y);
          vec3 a3KeyDir = normalize(vec3(0.56, 0.52, 0.64));
          float a3KeySpec = pow(max(dot(a3Refl, a3KeyDir), 0.0), 64.0);
          vec3 a3RimDir = normalize(vec3(-0.76, 0.28, -0.36));
          float a3RimSpec = pow(max(dot(a3Refl, a3RimDir), 0.0), 20.0);
          float a3TopGrad = smoothstep(0.68, 1.0, vVisorUv.y);
          float a3Edge = smoothstep(0.08, 0.0, vVisorUv.y) * 0.65 + smoothstep(0.055, 0.0, min(vVisorUv.x, 1.0 - vVisorUv.x)) * 0.5;
          vec3 a3Glint = vec3(1.0, 0.99, 0.97) * (a3KeySpec * 0.52 + a3StreakA * 0.34 + a3StreakB * 0.18)
            + mix(uTint, vec3(0.85, 0.96, 1.0), 0.62) * (a3RimSpec * 0.48 + a3Fr * 0.44 + a3Edge * 0.30);
          outgoingLight += a3Glint;
          vec3 a3Spec = totalSpecular + a3Glint;
          #ifdef USE_CLEARCOAT
          a3Spec += (clearcoatSpecularDirect + clearcoatSpecularIndirect) * material.clearcoat;
          #endif
          float a3SpecLuma = max(a3Spec.r, max(a3Spec.g, a3Spec.b));
          float a3BaseA = mix(0.08, 0.38, a3Fr) + a3TopGrad * 0.08 + a3Edge * 0.12;
          diffuseColor.a = clamp(a3BaseA + a3SpecLuma * 0.22, 0.0, 0.62);
        }
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => 'avatar3d-visor-glass-3'
  return material
}

/** Polished beveled cut edge of an optical shield lens: catches studio light via internal reflection. */
export function visorEdgeMaterial(tintHex: string): MeshPhysicalMaterial {
  const tint = new Color(tintHex)
  return new MeshPhysicalMaterial({
    color: tint.clone().lerp(WHITE, 0.45),
    emissive: tint,
    emissiveIntensity: 0.25,
    roughness: 0.04,
    metalness: 0.04,
    ior: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.4,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  })
}
