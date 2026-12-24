/**
 * What the empty shell does shortly after its owner jumps out of it (prototype). One of five plays
 * each time. `endingFrame` is each one as plain numbers; `poseEnding` puts them on the shell.
 */
import { Mesh, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three'
import type { Character3D } from './character'
import type { MoltSound } from './molt-sound'

/** `claw`: an arm drops. `timber`: over it goes, backwards. `sit`: the legs give way. `turn`: it shuffles round to turn its back. `wilt`: the flex goes out of it. */
export const HUSK_ENDINGS = ['claw', 'timber', 'sit', 'turn', 'wilt'] as const
export type HuskEnding = (typeof HUSK_ENDINGS)[number]

interface EndingSpec {
  /** When it hits, in seconds from its start, and how hard the picture jolts. */
  impact: number
  jolt: number
  /** Chips knocked loose by it. */
  chips: number
  sounds: readonly { at: number; sound: MoltSound; amount?: number }[]
}

export const ENDINGS: Record<HuskEnding, EndingSpec> = {
  claw: { impact: 0.3, jolt: 0.15, chips: 0, sounds: [{ at: 0.3, sound: 'clack' }] },
  timber: {
    impact: 0.95, jolt: 0.9, chips: 8,
    sounds: [{ at: 0.05, sound: 'creak' }, { at: 0.95, sound: 'thud' }, { at: 1.25, sound: 'clack', amount: 0.7 }],
  },
  sit: {
    impact: 0.8, jolt: 0.6, chips: 4,
    sounds: [{ at: 0.05, sound: 'creak' }, { at: 0.8, sound: 'thud', amount: 0.8 }, { at: 1.02, sound: 'clack', amount: 0.5 }],
  },
  turn: {
    impact: 1.72, jolt: 0.1, chips: 0,
    sounds: [{ at: 0.45, sound: 'clack', amount: 0.7 }, { at: 1.07, sound: 'clack', amount: 0.8 }, { at: 1.69, sound: 'clack' }],
  },
  wilt: {
    impact: 1.7, jolt: 0, chips: 0,
    sounds: [{ at: 0.1, sound: 'creak', amount: 0.6 }, { at: 0.7, sound: 'creak', amount: 0.5 }, { at: 1.3, sound: 'creak', amount: 0.35 }],
  },
}

/** Any of the five, but never the same one twice running. */
export function pickEnding(last: HuskEnding | null, random = Math.random): HuskEnding {
  const choices = HUSK_ENDINGS.filter((e) => e !== last)
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]
}

export interface EndingFrame {
  /** The whole shell tipped back, rocked sideways and turned (radians). */
  pitch: number
  rock: number
  yaw: number
  /** The one arm fallen (0..1, past 1 as it swings). */
  claw: number
  /** Both arms and the antennae gone limp (0..1). */
  limp: number
  feelers: number
  /** The legs folded out in front (0..1). */
  sit: number
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => {
  const c = clamp01(x)
  return c * c * (3 - 2 * c)
}
/** Falls like a weight over `for` seconds from `at`, then rings a little. */
const drop = (s: number, at: number, dur: number, ring: number, rate: number) => {
  const fall = clamp01((s - at) / dur)
  const after = s - at - dur
  return fall * fall + (after > 0 ? ring * Math.exp(-after * 4.5) * Math.sin(after * rate) : 0)
}

/** Each shuffle of the turn: when it starts, and it lasts this long. */
const SHUFFLES = [0, 0.62, 1.24] as const
const SHUFFLE = 0.48
const TURN = -2.5

/** The ending `s` seconds after it starts. */
export function endingFrame(kind: HuskEnding, s: number): EndingFrame {
  const still: EndingFrame = { pitch: 0, rock: 0, yaw: 0, claw: 0, limp: 0, feelers: 0, sit: 0 }
  if (s <= 0) return still
  switch (kind) {
    case 'claw':
      return { ...still, claw: drop(s, 0, 0.34, 0.16, 15) }
    case 'timber': {
      // It goes over backwards as stiff as it stood.
      const fall = clamp01(s / 0.95)
      const after = s - 0.95
      const bounce = after > 0 ? 0.17 * Math.exp(-after * 4) * Math.abs(Math.sin(after * 10.5)) : 0
      return { ...still, pitch: -1.5 * fall ** 2.2 + bounce, rock: after > 0 ? 0.07 * Math.exp(-after * 2.6) * Math.sin(after * 8) : 0 }
    }
    case 'sit': {
      // The knees tremble, then go.
      const tremble = s < 0.45 ? Math.sin(s * 42) * 0.022 * smooth(s / 0.12) * smooth((0.45 - s) / 0.1) : 0
      const after = s - 0.8
      return {
        ...still,
        rock: tremble,
        sit: 0.1 * smooth(s / 0.45) + 0.9 * clamp01((s - 0.42) / 0.38) ** 2,
        pitch: after > 0 ? -0.06 * smooth(after / 0.3) + 0.09 * Math.exp(-after * 4) * Math.sin(after * 13) : 0,
      }
    }
    case 'turn': {
      // Walked round like a wardrobe: up on one foot, swing, down.
      let yaw = 0
      let rock = 0
      SHUFFLES.forEach((at, i) => {
        const p = clamp01((s - at) / SHUFFLE)
        yaw += (TURN / SHUFFLES.length) * smooth(p)
        rock += (i % 2 ? -1 : 1) * 0.13 * Math.sin(p * Math.PI)
      })
      const after = s - SHUFFLES[2] - SHUFFLE
      return { ...still, yaw, rock: rock + (after > 0 ? 0.03 * Math.exp(-after * 5) * Math.sin(after * 18) : 0) }
    }
    case 'wilt': {
      // It fights to hold the flex, and loses a little more each time.
      const p = clamp01(s / 1.7)
      const limp = clamp01(smooth(p) - 0.045 * Math.sin(p * Math.PI * 6) * (1 - p))
      const after = s - 1.7
      return { ...still, limp: limp + (after > 0 ? 0.03 * Math.exp(-after * 4) * Math.sin(after * 11) : 0), feelers: smooth((s - 0.5) / 1.3), pitch: 0.05 * smooth(p) }
    }
  }
}

/** Points spread over some meshes, carried along by their bones, to find what touches the ground. */
export function createFooting(meshes: Iterable<Object3D>) {
  const parts: { mesh: Mesh; points: Vector3[] }[] = []
  const p = new Vector3()
  for (const mesh of meshes) {
    if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || !mesh.visible) continue
    mesh.updateWorldMatrix(true, false)
    const at = mesh.geometry.getAttribute('position')
    const points: Vector3[] = []
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i)
      // All of what stands on the ground, and enough of the rest.
      if (i % 7 === 0 || p.clone().applyMatrix4(mesh.matrixWorld).y < 0.05) points.push(p.clone())
    }
    parts.push({ mesh, points })
  }
  /** The height of the lowest point. The bones' world matrices must be up to date. */
  return () => {
    let low = Infinity
    for (const { mesh, points } of parts) {
      const [, x, , , , y, , , , z, , , , w] = mesh.matrixWorld.elements
      for (const q of points) {
        const h = x * q.x + y * q.y + z * q.z + w
        if (h < low) low = h
      }
    }
    return low
  }
}

const X = new Vector3(1, 0, 0)
const Z = new Vector3(0, 0, 1)

/** Set up a posed shell to play endings. Call while it stands at the origin, unturned. */
export function createEndingRig(character: Character3D) {
  const { rig, root } = character
  root.updateMatrixWorld(true)
  const turn = new Quaternion()
  /** A joint that swings about an axis of the whole figure, whichever way its own axes point. */
  const joint = (name: string, across: Vector3) => {
    const bone = rig.bone(name)
    const held = bone.quaternion.clone()
    const axis = across.clone().applyQuaternion(bone.parent!.getWorldQuaternion(new Quaternion()).invert())
    return (angle: number) => void bone.quaternion.copy(turn.setFromAxisAngle(axis, angle)).multiply(held)
  }
  const sides = [['L', 1], ['R', -1]] as const
  const arms = sides.map(([tag, side]) => ({ side, arm: joint(`arm${tag}`, Z), forearm: joint(`forearm${tag}`, Z), topple: joint(`forearm${tag}`, X), claw: joint(`claw${tag}`, Z) }))
  const legs = sides.map(([tag]) => ({ thigh: joint(`thigh${tag}`, X), shin: joint(`shin${tag}`, X) }))
  const feelers = sides.flatMap(([tag, side]) => (rig.chains.get(`antenna${tag}`)?.bones ?? []).map((name) => ({ side, bend: joint(name, Z) })))
  const short = sides.flatMap(([tag, side]) => ['sideLeg1a', 'sideLeg2a'].filter((n) => rig.bones.has(n + tag)).map((n) => ({ side, bend: joint(n + tag, Z) })))
  const tail = rig.bones.has('tail') ? joint('tail', X) : null

  const named = (test: RegExp) => rig.meshes.filter((m) => test.test(m.name))
  const loose = /^(sideLeg|tail|swimmeret)/
  const all = createFooting(rig.meshes)
  /** Sitting, the short legs and the tail are splayed out of the way and carry nothing. */
  const firm = createFooting(rig.meshes.filter((m) => !loose.test(m.name)))
  const floor = all()
  // How high the legs must point for the feet to clear the ground once it is sitting on it.
  const seat = createFooting(named(/^(pelvis|chest):/))
  const feet = createFooting(named(/^foot[LR]:/))
  let legsUp = 1.4
  for (const { shin } of legs) shin(0.12)
  for (; legsUp < 2.1; legsUp += 0.03) {
    for (const { thigh } of legs) thigh(-legsUp)
    root.updateMatrixWorld(true)
    if (feet() >= seat()) break
  }
  for (const { thigh, shin } of legs) {
    thigh(0)
    shin(0)
  }
  root.updateMatrixWorld(true)

  return {
    /** Pose the limbs, and say how high to stand the shell (already tipped and turned) so that it just touches the ground. */
    pose(f: EndingFrame): number {
      for (const { side, arm, forearm, topple, claw } of arms) {
        const fallen = side < 0 ? f.claw : 0
        arm(-side * 0.6 * f.limp)
        // Limp arms come down in front, clear of whoever is standing beside it.
        if (f.limp) topple(2.6 * f.limp)
        else forearm(2.5 * fallen)
        claw(0.35 * fallen - side * 0.3 * f.limp)
      }
      for (const { side, bend } of feelers) bend(-side * 0.62 * f.feelers)
      for (const { thigh, shin } of legs) {
        thigh(-legsUp * f.sit)
        shin(0.12 * f.sit)
      }
      for (const { side, bend } of short) bend(side * 1.05 * f.sit)
      tail?.(1.4 * f.sit)
      root.updateMatrixWorld(true)
      return floor + root.position.y - (f.sit > 0 ? firm() : all())
    },
  }
}
