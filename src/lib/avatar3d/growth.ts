/**
 * How a character grows through the four stages (the server adds a member's stage to their character).
 * Each stage changes proportions, spikes, plates and the shell's surface, always starting from the
 * member's own choices, so it stays the same character. A look without a stage is untouched.
 */
import { Color, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Material, type MeshPhysicalMaterial } from 'three'
import type { ShellPalette } from '../avatar/traits'
import type { Avatar3DLook } from './look'
import { loft, uprightFrame, type Loft } from './loft'
import { alongY, merge, placed, shellSpine, withAo } from './parts'
import type { MaterialSlot, Rig } from './rig'

export type GrowthStage = 1 | 2 | 3 | 4

interface Growth {
  height: number
  claws: number
  torso: number
  arms: number
  legs: number
  head: number
  /** Head height, and how much squarer it is, on top of its size. */
  tall: number
  square: number
  /** Size of the spikes a crab has today (0 none). */
  spikes: number
  /** Depth of the seams across the back. */
  relief: number
  /** Length of the arms, and how far out the shoulders are carried. */
  reach: number
  shoulders: number
  feet: number
  feelers: number
  /** Shortest the legs may get, as a share of today's. */
  stubby: number
  /** The little walking legs. */
  sideLegs: number
  /** Eye size, how far down the face they sit, and how heavy the brows are. */
  eyes: number
  eyeDrop: number
  brows: number
}
const AS_IS: Growth = { height: 1, claws: 1, torso: 1, arms: 1, legs: 1, head: 1, tall: 1, square: 0, spikes: 1, relief: 1, reach: 1, shoulders: 0, feet: 1, feelers: 1, stubby: 0.75, sideLegs: 1, eyes: 1, eyeDrop: 0, brows: 1 }
const GROWTH: Record<GrowthStage, Growth> = {
  // A baby: mostly head and eyes, on short plump legs, with nothing claws.
  1: { ...AS_IS, height: 0.66, claws: 0.52, torso: 0.92, arms: 0.95, legs: 1.12, head: 0.96, tall: 1.17, spikes: 0, relief: 0.15, reach: 0.72, feet: 0.78, feelers: 0.55, stubby: 0.5, sideLegs: 0.7, eyes: 1.2, eyeDrop: 0.03, brows: 0.6 },
  2: { ...AS_IS, height: 0.94, claws: 0.9, torso: 0.96, arms: 0.94, legs: 0.94, head: 0.99, spikes: 0.55, relief: 0.7 },
  3: { ...AS_IS, height: 1.02, claws: 1.12, torso: 1.07, arms: 1.12, legs: 1.12, head: 1.03, spikes: 1.05, relief: 1.25 },
  // Built like a door: muscle (growMuscle, and the belly plate in species.ts) on a wide, square frame.
  4: { ...AS_IS, height: 1.12, sideLegs: 0.8, claws: 1.06, torso: 1.4, arms: 1.5, legs: 1.42, head: 1.1, square: 0.35, spikes: 1.15, relief: 1.35, reach: 1.7, shoulders: 0.05, feet: 1.16, eyes: 0.94, brows: 1.55 },
}
export const growthOf = (look: Avatar3DLook): Growth => (look.stage ? GROWTH[look.stage] : AS_IS)

const mix = (a: string, b: string, k: number) => `#${new Color(a).lerp(new Color(b), k).getHexString()}`

/** The member's colours and finish as that stage wears them. */
export function grownPaint(look: Avatar3DLook): Pick<Avatar3DLook, 'palette' | 'finish'> {
  const { palette: p, finish, stage } = look
  const plain = finish === 'satin' || finish === 'matte' || finish === 'velvet'
  const wash = (to: string, k: number, extra: Partial<ShellPalette> = {}): ShellPalette => ({ ...p, base: mix(p.base, to, k), shade: mix(p.shade, to, k * 0.7), marking: mix(p.marking, to, k * 0.6), ...extra })
  // Milky, in its own hue; the warm colours go peachy, which on a blue one would only look grey.
  const { r, b } = new Color(p.base)
  const milk = mix(mix(p.base, '#ffffff', 0.7), '#ffc9a8', Math.min(1, Math.max(0, (r - b) * 2)))
  if (stage === 1) return { palette: wash(milk, 0.45, { highlight: mix(p.highlight, '#ffffff', 0.4), shade: mix(p.base, milk, 0.25), belly: mix(p.belly, '#ffffff', 0.5) }), finish: plain ? 'glossy' : finish }
  if (stage === 2) return { palette: wash('#fff1e8', 0.09), finish: plain ? 'pearl' : finish }
  if (stage === 3) return { palette: wash(p.deep, 0.2, { highlight: mix(p.highlight, p.base, 0.35) }), finish }
  if (stage === 4) return { palette: wash(p.deep, 0.26), finish }
  return { palette: p, finish }
}

/** Mark part of a piece as gilded: read back from the bump channel, which never passes 1 otherwise. */
function gild(geo: BufferGeometry, amount: (x: number, y: number, z: number) => number): BufferGeometry {
  const at = geo.getAttribute('position')
  const color = geo.getAttribute('color')
  for (let i = 0; i < at.count; i++) {
    const k = Math.min(1, Math.max(0, amount(at.getX(i), at.getY(i), at.getZ(i))))
    if (k > 0) color.setZ(i, 1 + 2 * k)
  }
  return geo
}

/** One spike of today's kind, gold toward the tip at the last stage. */
export function spine(look: Avatar3DLook, height: number, radius: number): BufferGeometry {
  const geo = shellSpine(height, radius)
  return look.stage === 4 ? gild(geo, (_x, y) => (y / height - 0.42) * 3.5) : geo
}

/** A limpet-shaped plate that sits over a joint: +Y out, closed underneath, with a rolled rim. */
function plate(look: Avatar3DLook, radius: number, height: number): BufferGeometry {
  const geo = loft({
    keys: [
      { d: -radius * 0.1, r: 0 },
      { d: -radius * 0.09, r: radius * 0.9 },
      { d: -radius * 0.03, r: radius * 1.04 },
      { d: radius * 0.05, r: radius * 1.03 },
      { d: height * 0.42, r: radius * 0.86 },
      { d: height * 0.8, r: radius * 0.5 },
      { d: height, r: 0 },
    ],
    frame: uprightFrame,
    rows: 18,
    radial: 28,
    // Fluted from the crown to the rim, like a scallop.
    shape: (k, theta) => {
      const r = k.r * (1 + 0.035 * Math.cos(theta * 9))
      return [r * Math.cos(theta), r * Math.sin(theta) * 1.12]
    },
    ao: (k) => 0.62 + 0.38 * Math.min(1, Math.max(0, (k.d + radius * 0.1) / (radius * 0.35))),
  }).geometry
  return look.stage === 4 ? gild(geo, (_x, y) => Math.min((radius * 0.09 - y) / (radius * 0.04), (y + radius * 0.08) / (radius * 0.03))) : geo
}

/** A barnacle that has moved in. */
function barnacle(r: number): BufferGeometry {
  return loft({
    keys: [{ d: -r * 0.3, r }, { d: 0, r }, { d: r * 0.8, r: r * 0.62 }, { d: r * 0.92, r: r * 0.5 }, { d: r * 0.95, r: r * 0.3 }, { d: r * 0.96, r: 0 }],
    frame: uprightFrame,
    rows: 16,
    radial: 18,
    shape: (k, theta) => [k.r * (1 + 0.1 * Math.cos(theta * 6)) * Math.cos(theta), k.r * (1 + 0.1 * Math.cos(theta * 6)) * Math.sin(theta)],
    // The mouth of it is a dark hole.
    ao: (k) => (k.d > r * 0.5 && k.r < r * 0.42 ? 0 : 0.95),
  }).geometry
}

const deg = (d: number) => (d * Math.PI) / 180
/** Height on the shell, angle round it (0 the side, 90 the front), spike height. */
type Spot = [number, number, number]

const MORE_SPIKES: Record<'crab' | 'lobster', Partial<Record<GrowthStage, Spot[]>>> = {
  crab: {
    3: [[1.06, 4, 0.072], [1.42, -8, 0.088], [1.44, -48, 0.094], [1.28, -68, 0.088]],
    4: [[1.06, 4, 0.08], [1.43, -8, 0.108], [1.45, -48, 0.108], [1.28, -68, 0.1], [1.05, -40, 0.08]],
  },
  lobster: {
    2: [[1.6, -8, 0.055], [1.42, -10, 0.055]],
    3: [[1.67, 0, 0.08], [1.53, -4, 0.094], [1.38, -8, 0.088], [1.64, -52, 0.088], [1.46, -56, 0.088]],
    4: [[1.69, 8, 0.1], [1.57, 0, 0.122], [1.43, -5, 0.115], [1.29, -10, 0.094], [1.65, -50, 0.108], [1.47, -56, 0.108]],
  },
}

/** Spikes, and at the last stage barnacles, on the shell. `y` is where a baseline height sits on this head. */
export function growShell(rig: Rig, look: Avatar3DLook, shell: Loft, y: (at: number) => number): void {
  if (!look.stage) return
  const crab = look.race === 'crab'
  const at = (height: number, theta: number, lift: number) => {
    const s = shell.sAt(y(height))
    const normal = shell.normal(s, theta)
    normal.y += lift
    return [shell.point(s, theta), alongY(normal)] as const
  }
  for (const [height, angle, size] of MORE_SPIKES[look.race][look.stage] ?? []) {
    for (const theta of [deg(angle), Math.PI - deg(angle)]) rig.addWorld('chest', 'shell', placed(spine(look, size, crab ? 0.07 : 0.05), ...at(height, theta, 0.25)))
  }
  if (look.stage !== 4) return
  const spots: Spot[] = crab ? [[1.47, 42, 0.034], [1.42, 47, 0.02], [1.46, -80, 0.052], [1.41, -96, 0.036], [1.36, -84, 0.026]] : [[1.62, 24, 0.028], [1.57, 18, 0.017], [1.66, -84, 0.042], [1.59, -98, 0.03], [1.55, -82, 0.02]]
  for (const [height, angle, r] of spots) rig.addWorld('chest', 'belly', placed(barnacle(r), ...at(height, deg(angle), 0)))
}

/** Spikes down the outer edge of a claw, in the claw's own unit space. */
export function growClaw(look: Avatar3DLook, palm: BufferGeometry, surface: Loft): BufferGeometry {
  const spots: Record<GrowthStage, [number, number][]> = { 1: [], 2: [], 3: [[0.3, 0.094], [0.46, 0.1], [0.62, 0.072]], 4: [[0.24, 0.108], [0.38, 0.13], [0.52, 0.122], [0.66, 0.094]] }
  const list = look.stage ? spots[look.stage] : []
  if (!list.length) return palm
  return merge([palm, ...list.map(([s, h]) => placed(spine(look, h, 0.058), surface.point(s, Math.PI), alongY(surface.normal(s, Math.PI))))])
}

/** Plates over a limb joint. `size` is the limb's radius. */
export function growPlate(rig: Rig, look: Avatar3DLook, bone: string, part: 'shoulder' | 'forearm' | 'shin', at: Vector3, out: Vector3, size: number): void {
  const sizes: Record<GrowthStage, Partial<Record<typeof part, number>>> = {
    1: {},
    2: { shoulder: 1.45 },
    3: { shoulder: 2.0, forearm: 1.3, shin: 1.05 },
    4: { shin: 1.05 },
  }
  const k = look.stage && sizes[look.stage][part]
  if (!k) return
  const dir = out.clone().normalize()
  const turn = alongY(dir)
  const r = size * k
  const seat = at.clone().addScaledVector(dir, size * (part === 'shoulder' ? 0.5 : 0.62))
  rig.addWorld(bone, 'shell', placed(plate(look, r, r * 0.72), seat, turn))
  if (look.stage! >= 3 && part === 'shoulder') rig.addWorld(bone, 'shell', placed(spine(look, r * (look.stage === 4 ? 1.05 : 0.75), r * 0.4), seat.clone().addScaledVector(dir, r * 0.6), turn))
}

/**
 * Muscle on a limb of the last stage, in the limb's own space (it hangs down -Y): swellings that
 * rise out of the segment, `front` being the side they show on. Nothing at any other stage.
 */
export function growMuscle(look: Avatar3DLook, limb: BufferGeometry, part: 'arm' | 'forearm' | 'thigh', length: number, r: number, front: Vector3): BufferGeometry {
  if (look.stage !== 4) return limb
  const f = front.clone().setY(0).normalize()
  const side = new Vector3(f.z, 0, -f.x)
  const swell = (along: number, out: number, across: number, wide: number, long: number) => {
    const at = new Vector3(0, -length * along, 0).addScaledVector(f, r * out).addScaledVector(side, r * across)
    return placed(withAo(new SphereGeometry(1, 24, 18)), at, new Quaternion(), new Vector3(r * wide, length * long, r * wide))
  }
  const parts = {
    // Deltoid, biceps, triceps.
    arm: [swell(0.06, 0.12, 0, 1.72, 0.46), swell(0.56, 0.5, 0, 1.12, 0.36), swell(0.52, -0.42, 0, 1.12, 0.4)],
    forearm: [swell(0.36, 0.12, 0, 1.36, 0.5)],
    // The two heads of the quad.
    thigh: [swell(0.42, 0.36, 0.42, 1.0, 0.5), swell(0.46, 0.36, -0.42, 0.98, 0.48)],
  }[part]
  return merge([limb, ...parts])
}

const SURFACE: Record<GrowthStage, string> = {
  // Coloured glass: clearest where you look straight in, deepest at the edges, with something warm inside.
  1: /* glsl */ `
    float a3In = abs(dot(normalize(vNormal), normalize(vViewPosition)));
    float a3Clear = smoothstep(0.2, 0.9, a3In) * (1.0 - a3Soft);
    a3Tint = mix(min(a3Tint * 1.25 + 0.05, vec3(1.0)), a3Tint, a3Clear);
    float a3Gut = length((vRest - uCore.xyz - vec3(0.0, -0.05, 0.0)) * vec3(1.5, 0.95, 0.2));
    float a3Warm = (1.0 - smoothstep(0.08, 0.56, a3Gut + 0.12 * a3Noise(vRest * 9.0))) * a3In;
    a3Tint = mix(a3Tint, vec3(1.0, 0.6, 0.22), 0.6 * a3Warm);
    diffuseColor.a = 1.0 - 0.16 * a3Clear * (1.0 - 0.7 * a3Warm);`,
  2: '',
  // Thick shell laid down in rings, darkest in the troughs.
  3: /* glsl */ `
    float a3Ring = sin(vRest.y * 58.0 + a3Noise(vRest * 5.0) * 7.0) * 0.5 + 0.5;
    a3Tint *= 0.86 + 0.2 * a3Ring;`,
  // Worn pale in patches, with gold where it has cracked and healed.
  4: /* glsl */ `
    float a3Worn = smoothstep(0.54, 0.68, a3Noise(vRest * 4.2 + 2.0) * 0.6 + a3Noise(vRest * 12.0) * 0.4);
    a3Tint = mix(a3Tint * (0.86 + 0.24 * a3Noise(vRest * 7.0 + 8.0)), mix(a3Tint, vec3(0.74, 0.66, 0.42), 0.3), a3Worn);
    float a3Heal = a3CellEdge(vRest * 2.7 + (a3Noise(vRest * 9.0) - 0.5) * 0.35 + 3.0);
    float a3Vein = (1.0 - a3Edge(a3Heal, 0.02, 0.008)) * smoothstep(0.42, 0.55, a3Noise(vRest * 2.3 + 21.0)) * (1.0 - a3Mouth);
    a3Gild = max(a3Gild, a3Vein * (1.0 - a3Soft));
    a3Tint = mix(a3Tint, vec3(1.0, 0.55, 0.1), a3Gild);`,
}

/** Dress a built character's shell materials for its stage. Call again after a repaint. */
export function growMaterials(materials: Record<MaterialSlot, Material>, stage: GrowthStage | undefined): void {
  if (!stage) return
  for (const slot of ['shell', 'fin', 'belly'] as const) {
    const material = materials[slot] as MeshPhysicalMaterial
    const u = material.userData.uniforms as Record<'uDetail' | 'uThin' | 'uGlow', { value: number }>
    if (stage === 1) {
      u.uThin.value = slot === 'belly' ? 0.4 : 0.9
      u.uGlow.value = Math.max(u.uGlow.value, slot === 'belly' ? 0.08 : 0.3)
      material.transparent = true
    }
    if (stage === 2 && slot === 'belly') Object.assign(material, { iridescence: 0.7, iridescenceIOR: 1.5 })
    if (stage >= 3 && slot !== 'belly') u.uDetail.value *= stage === 3 ? 1.9 : 1.7
    if (material.userData.grown) continue
    material.userData.grown = true
    if (slot === 'belly' && stage !== 1) continue
    const { onBeforeCompile, customProgramCacheKey } = material
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer)
      shader.fragmentShader = shader.fragmentShader
        .replace('a3Pebble = vColor.b * uDetail;', 'float a3Gild = smoothstep(1.2, 2.6, vColor.b);\na3Pebble = min(vColor.b, 1.0) * uDetail;')
        .replace('a3Tint = mix(a3Tint, uSoft, a3Soft * 0.8);', `${SURFACE[stage]}\na3Tint = mix(a3Tint, uSoft, a3Soft * 0.8);`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.5, a3Gild);\nroughnessFactor = mix(roughnessFactor, 0.27, a3Gild);')
    }
    material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-stage${stage}`
  }
}

/**
 * A larva's shell lets the background through. Draw every part into the depth buffer first, so what
 * shows through is the scene behind it and never its own far side in patches.
 */
export function clearShell(rig: Rig): () => void {
  // A hair behind the surface itself, so rounding never lets it win and leave specks.
  const depth = new MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 })
  for (const mesh of [...rig.meshes]) {
    const slot = mesh.name.split(':')[1]
    if (!['shell', 'fin', 'belly'].includes(slot)) continue
    const behind = mesh.clone(false)
    behind.material = depth
    behind.castShadow = behind.receiveShadow = false
    behind.renderOrder = -1
    mesh.parent!.add(behind)
  }
  return () => depth.dispose()
}
