/**
 * Builds one character from a look and keeps it alive: pose changes with a little wind-up and
 * overshoot, breathing, blinking, and springy antennae, tail, claws and hats. Changing the look
 * rebuilds the character; changing the pose only retargets bones.
 */
import { Box3, Matrix4, Mesh, Quaternion, SkinnedMesh, Vector3, Vector4, type Group, type Material, type Object3D, type WebGLRenderer } from 'three'
import type { AvatarPose, AvatarTemperament } from '../avatar/traits'
import { equipAll, type MountedGear } from './equipment'
import { shapeKey, type Avatar3DLook } from './look'
import { loftDetail } from './loft'
import { bakeOcclusion, prepareBake, type BakeOptions } from './bake'
import { BODY, bodySpheres, SWINGS, type BodySphere } from './collide'
import { buildOccluders, buildSprings, type Spring } from './flex'
import { bakeWorkPos, buildMaterials, disposeMaterials, repaintMaterials, setShellCore, shadeEye, shadeWith } from './materials'
import { faceSpec, sideOf, type FaceName, type FaceSpec, type SideFace } from './faces'
import { arc, GESTURE_SECONDS, gestureCurve, holdCurve, hops, jitter, jump, legTap, MOODS, REACTION_SECONDS, groovePulse, twirlJump, ARMS, type ArmShape, type Gesture, type Groove, type Mood, type Reaction } from './motion'
import { blendMouth, MOUTH_PARAMS, mouthParams, type MouthParams, type MouthShape } from './mouth-shapes'
import { POSES, poseExtras, poseTargets } from './poses'
import { aimQuaternion, Rig, type MaterialSlot } from './rig'
import { clearShell, growMaterials, grownPaint, growthOf } from './growth'
import { buildCrab, buildLobster, EYE_STRETCH, ownLids, SWIMMERETS, TAIL_FAN, type FaceRig } from './species'

import { captureSurface } from './parts'
import { bindSpeechMouth } from './speech-mouth'

const PUPIL_SCALE = { standard: 1, big: 1.28, sparkle: 1.1, keen: 0.72 } as const
/** How far from the chest the tip fade is complete, as a share of the character's height. */
const TIP_REACH = 0.62
/** How long a pose change takes, wind-up and settle included. */
const POSE_SECONDS = 0.62
/** How far behind the body each part of an arm starts a pose change, in seconds. */
const LAGS: [RegExp, number][] = [
  [/^arm[LR]$/, 0.04],
  [/^forearm[LR]$/, 0.08],
  [/^(claw|thumb)[LR]$/, 0.12],
]
const MAX_LAG = 0.12
const lagOf = (name: string) => LAGS.find(([test]) => test.test(name))?.[1] ?? 0
/**
 * Springs for each link of an antenna, base to tip: looser toward the tip, damped lightly enough
 * that it wobbles a couple of times before it settles. `kick` is how hard a flick moves it.
 */
const ANTENNA_SPRINGS = [
  { stiffness: 112, damping: 8.5, limit: 0.33, kick: 0.3 },
  { stiffness: 88, damping: 6.8, limit: 0.45, kick: 0.45 },
  { stiffness: 72, damping: 5.9, limit: 0.53, kick: 0.55 },
  { stiffness: 58, damping: 5, limit: 0.6, kick: 0.6 },
]
/** The flick loose parts get as a pose change lands, and how hard each reaction flicks them. */
const POSE_KICK = 0.6
const REACTION_KICK: Record<Reaction, number> = {
  poke: 1.3,
  equip: 0.7,
  snap: 0.35,
  celebrate: 0.5,
  twirl: 1.1,
  doubletake: 1,
  jawdrop: 0.6,
  sigh: 0.3,
  laugh: 0.5,
  recoil: 1.1,
  facepalm: 0.4,
  stare: 0.15,
  eyeroll: 0.2,
  gasp: 0.9,
  sideeye: 0,
  leanin: 0.3,
  cringe: 0.8,
}

/**
 * Timing for a pose change: a slight pull back the other way, then a move that runs a little
 * past the new pose and settles into it.
 */
export function poseEase(p: number): number {
  if (p <= 0) return 0
  if (p >= 1) return 1
  const wind = 0.16
  if (p < wind) return -0.05 * Math.sin((p / wind) * Math.PI)
  const q = (p - wind) / (1 - wind) - 1
  const c1 = 1.25
  return 1 + (c1 + 1) * q * q * q + c1 * q * q
}

const X = new Vector3(1, 0, 0)
const Zaxis = new Vector3(0, 0, 1)
const Yaxis = new Vector3(0, 1, 0)
/** The camera, as a pointer target: dead centre of the picture. */
const CAMERA = { x: 0, y: 0 } as const
/** Which way a turn about a middle leg's own Z lifts the left one (the right is mirrored). */
const LEG_UP = 1
/** How long a middle leg's lift-and-tap fidget takes, in seconds. */
const LEG_TAP_SECONDS = 0.9
/** How long one swimming stroke takes, power and glide. */
const SWIM_STROKE_SECONDS = 0.55
/** How far the ankle rises per radian the foot rolls onto its toes, as a share of the shin. */
const TOE_REACH = 0.45
/** How far the toes point down, in radians, at the push off of a jump. */
const JUMP_TOE = 0.22

export interface Character3D {
  root: Group
  rig: Rig
  look: Avatar3DLook
  /** Height of the body in world units, antennae not included. */
  height: number
  /** Where a head-and-shoulders portrait looks, and how much it takes in. */
  portrait: { y: number; size: number }
  /** Blend into a pose; `seconds` is how long the whole change takes, settle included (0.62 by default). */
  setPose: (pose: AvatarPose, immediate?: boolean, seconds?: number) => void
  /** Recolour it in place for a look that differs only in palette, finish, marking or eyes. */
  repaint: (look: Avatar3DLook) => void
  /** Change how it idles without rebuilding it. */
  setTemperament: (temperament: AvatarTemperament | undefined) => void
  /**
   * Where the pointer is, measured from the middle of the picture in half-widths (x to the
   * viewer's right, y up), for the eyes to follow. Null lets them wander again.
   */
  lookAt: (at: { x: number; y: number } | null, immediate?: boolean) => void
  /**
   * Play a short reaction over the current pose. `side` is 1 for the character's left claw (and,
   * for a double take or a recoil, the side the thing it reacts to is on).
   */
  react: (kind: Reaction, side?: 1 | -1) => void
  /**
   * Pull a face (scripted animation): lids, brows and antennae blend to it in about a quarter of a
   * second, or at once with `immediate` (on a camera cut). Its mouth shows only while the
   * character is quiet. `own` goes back to the character's own expression.
   */
  setFace: (face: FaceName, immediate?: boolean) => void
  /**
   * Swimming, over whatever pose it holds: body leaning into the swim, feet off the floor and
   * trailing, claws reaching ahead, middle legs and tail paddling. Eases in and out. Used by the
   * arcade and free for scripted animation (a character swimming across a scene).
   */
  setSwim: (on: boolean) => void
  /** One swimming stroke while swimming: claws sweep back and down, legs and tail kick, then a glide. */
  stroke: () => void
  /**
   * Running on the spot, over whatever pose it holds: feet stride in turn, claws pump, body leans
   * into it and bobs, middle legs patter, antennae stream back. `pace` 1 is a jog, 2 a sprint.
   * Eases in and out. Used by the arcade's runner and free for scripted animation.
   */
  setRun: (on: boolean, pace?: number) => void
  /**
   * Walking across the floor (scripted animation): `velocity` is how fast the caller is moving the
   * character, in world units a second along the floor (x across, z toward the viewer), or null to
   * stop. The feet step in time with it and stay planted between steps, so the character can face
   * the camera and scuttle sideways like a crab. The caller moves the character.
   */
  setWalk: (velocity: { x: number; z: number } | null) => void
  /** Flattened low, claws tucked in front, antennae and eyes folded back; runs on if running. */
  setDuck: (on: boolean) => void
  /**
   * Off the ground: a quick push off, then feet tucked up, claws thrown up and out, mouth open.
   * The caller moves the character through the air; `land()` brings the feet down.
   */
  leap: () => void
  /** Feet down after a leap, with a squash through the knees. */
  land: () => void
  /**
   * Running into something: a flinch, claws flung up, legs splayed, then a dazed face held until
   * it runs again or takes a new pose. The caller tips or knocks the character back.
   */
  tumble: () => void
  /**
   * Bounced off something underfoot: a squash through the knees, then up into the air pose
   * (feet tucked, claws thrown up). `strength` 1 is a normal bounce; 2 or more is a big launch
   * with a wider, longer stretch. Works from any pose, airborne or not, so it can repeat; the
   * caller moves (and spins) the character. `land()` or `setFall` take it out of the air pose.
   */
  bounce: (strength?: number) => void
  /**
   * Falling with nothing below: claws flailing overhead, legs kicking, eyes wide and mouth open.
   * Eases in and out over whatever it holds. The caller moves the character.
   */
  setFall: (on: boolean) => void
  /**
   * Hitting something overhead (a block from below): claws punched straight up, head tipped back,
   * eyes squeezed shut, then back to whatever it holds. Works airborne or not; the caller stops
   * the character's rise.
   */
  bonk: () => void
  /**
   * How loud the character is speaking right now, 0 (silent) to 1, for scripted animation, and
   * the cartoon mouth shape for the sound being made (mouth-shapes.ts). Without a shape the mouth
   * just opens with the level. The head nods a little on the louder syllables either way.
   * `mouth` is the exact drawn mouth for this frame (speechMouthTrack, with its sizes, in-betweens
   * and pauses), shown as given; `accent` (0..1) is a stressed word landing: the head dips and the
   * brows lift with it. `breath` (0..1) is the air drawn in just before a line starts.
   */
  setTalk: (level: number, shape?: MouthShape | null, mouth?: MouthParams | null, accent?: number, breath?: number) => void
  /**
   * Turning on the spot (scripted animation): how much of the turn is still to come, in radians.
   * The eyes and chest go first and the feet step round after them. The caller turns the character.
   */
  setTurn: (remaining: number) => void
  /** Hold both arms in choreographed shapes over the pose (ARMS in motion.ts), or null to let go. */
  setArms: (arms: { L: ArmShape; R: ArmShape } | null, seconds?: number) => void
  /**
   * Dancing (scripted animation): the beat the music is on, whole numbers landing on it. The knees
   * give on every beat, the hips swap sides and the shoulders answer, under whatever pose or
   * gesture is playing. `amount` 1 is a full groove. Null stops.
   */
  setGroove: (groove: { beat: number; amount?: number; style?: Groove } | null) => void
  /**
   * A talking gesture over the current pose (scripted animation): a beat of a claw, both claws
   * opening out, a claw offered to someone, a head tilt, a nod or a shift of weight. `side` is 1
   * for the character's left claw; `amount` scales how big it is (1 full) and `seconds` how long it takes.
   */
  gesture: (kind: Gesture, side?: 1 | -1, amount?: number, seconds?: number) => void
  /**
   * Keep the claws out of the body and out of `obstacles` (other characters' contact spheres):
   * after posing, any forearm, claw or pincer inside something swings out at the shoulder until
   * it only touches. Scripted animation turns it on; the app leaves it off.
   */
  avoidContacts: (on: boolean, obstacles?: readonly BodySphere[]) => void
  /** Spheres inside each solid part, where they are after the last update (collide.ts). */
  contacts: () => readonly BodySphere[]
  /**
   * Run contact avoidance again once everyone on stage has moved this frame, so two characters
   * never both swing into where the other just was. Does nothing unless avoidance is on.
   */
  settleContacts: () => void
  /** The bone that carries a mesh of this character (for working out what was tapped). */
  boneOf: (object: Object3D) => string | null
  /** Advance the pose blend and idle motion. `time` is seconds; pass `idle = false` to hold still. */
  update: (dt: number, time: number, idle?: boolean) => void
  triangles: () => number
  /**
   * Bake the body's creases into its vertices in the pose it stands in now (bake.ts), and keep only
   * the live shading that moving arms need. Returns the milliseconds taken, or null if this
   * renderer cannot bake (the live shading then stays as it was).
   */
  bake: (renderer: WebGLRenderer, options?: BakeOptions) => number | null
  dispose: () => void
  /** Where the camera should look to feature one gear slot, or null for an unknown slot. */
  focusOf: (slot: string) => Focus3D | null
}

/** A close-up on part of the character, in the character's own space (before it turns). */
export interface Focus3D {
  at: Vector3
  /** How much of the character the close-up takes in, top to bottom. */
  size: number
  /** Which way the character turns to show it (0 faces the viewer). */
  yaw: number
}

/**
 * The close-up for each gear slot: what to look at, how wide to frame it and which way to turn the
 * character so that part faces the camera. Sizes are in the character's units before scaling.
 */
const FOCUS: Record<string, { on: string[]; size: number; yaw: number }> = {
  head: { on: ['head', 'face'], size: 0.95, yaw: 0.35 },
  face: { on: ['face', 'head'], size: 0.9, yaw: 0.25 },
  antennae: { on: ['antennaL', 'antennaR', 'head'], size: 1.05, yaw: -0.09 },
  carapace: { on: ['chest', 'waist'], size: 1.25, yaw: 0.3 },
  belt: { on: ['waist'], size: 1, yaw: 0.45 },
  legs: { on: ['thighL', 'thighR', 'footL', 'footR'], size: 1.3, yaw: 0.55 },
  // The character's own left claw sits on the viewer's right, so it turns that way to show it.
  'claws-1': { on: ['clawL'], size: 0.85, yaw: -0.6 },
  'claws-2': { on: ['clawR'], size: 0.85, yaw: 0.6 },
}

/**
 * Fit the whole worn piece, including a wide brim or the last link of a
 * feeler. Measure once in head space: a turn or a nod moves the target
 * without changing the crop. Empty slots keep the anatomical defaults.
 */
function gearFrame(rig: Rig, item?: MountedGear) {
  const anchor = rig.sockets.get('head')?.node
  if (!item || !anchor || !rig.wear) return null
  const box = new Box3()
  const point = new Vector3()
  const local = anchor.matrixWorld.clone().invert()
  const matrix = new Matrix4()
  for (const mesh of item.meshes) {
    const pos = mesh.geometry.attributes.position
    matrix.multiplyMatrices(local, mesh.matrixWorld)
    for (let i = 0; i < pos.count; i++) box.expandByPoint(point.fromBufferAttribute(pos, i).applyMatrix4(matrix))
  }
  if (box.isEmpty()) return null
  const feelers = item.slot === 'antennae'
  const head = rig.wear.head
  // Keep the eyes in the picture under a cap, the base of both stalks
  // beneath the fittings, and some cheek below a pair of glasses.
  box.expandByPoint(point.set(0, feelers ? -0.12 : head.mouthY - head.top - 0.035, 0))
  const span = box.getSize(point)
  const width = Math.max(span.x, span.z)
  const min = feelers ? 0.75 : 0.83
  const size = Math.max(min, width * 1.13, span.y * 1.14)
  const centre = box.getCenter(new Vector3())
  if (feelers) centre.y -= Math.max(0, size - span.y) * 0.19
  return { anchor, centre, size }
}

/** Frame the resting eyes, leaving the same space above the crown with or without gear. */
function portraitFrame(rig: Rig, scale: number, lift: number): Character3D['portrait'] {
  const eye = rig.restWorldOf('eyeSocketL').position
  const seat = rig.sockets.get('head')
  // Eye spacing as a fraction of the frame. A lobster needs more room for its long
  // head and antennae, while a crab carries its eyes further apart on a wide shell.
  const eyeShare = rig.wear?.race === 'crab' ? 0.215 : 0.17
  const eyeFit = (2 * Math.abs(eye.x)) / eyeShare
  // Hats are built in head socket radii. Reserve 2.6 radii even when bare, keeping
  // the eyes 54% down the picture and a little clearance inside the circular rim.
  const eyeLine = 0.54
  const overhead = seat?.at ? seat.at.y - eye.y + 2.6 * seat.radius : 0
  const size = Math.max(eyeFit, overhead / (eyeLine - 0.02))
  const y = eye.y + size * (eyeLine - 0.5)
  return { y: (y + lift) * scale, size: size * scale }
}

/**
 * Height the way people read it: a tall character is a bigger body on somewhat longer, sturdier
 * legs, and a short one is smaller and stubbier. The legs take a share of the change (too much
 * reads as stilts), they thicken as they lengthen so they still carry the body, and the overall
 * scale carries the rest. Returns the overall scale and how far the body was raised, in the
 * character's own units.
 */
function applyStature(rig: Rig, heightScale: number, bodyHeight: number, shortest = 0.75): { scale: number; lift: number } {
  const thigh = rig.bones.get('thighL')
  const shin = rig.bones.get('shinL')
  const foot = rig.bones.get('footL')
  if (!thigh || !shin || !foot || Math.abs(heightScale - 1) < 1e-3) {
    rig.root.scale.setScalar(heightScale)
    return { scale: heightScale, lift: 0 }
  }
  const hipY = rig.restWorldOf('thighL').position.y
  const ankleY = rig.restWorldOf('footL').position.y
  const span = hipY - ankleY
  // Legs take part of the change, within limits that still look like legs.
  const stretch = Math.min(1.35, Math.max(shortest, 1 + (heightScale - 1) * (shortest < 0.75 ? 1.3 : 0.8)))
  // Longer legs get thicker in step, so a tall character stands on legs, not poles.
  const thick = stretch > 1 ? 1 + (stretch - 1) * 0.5 : 1
  const lift = span * (stretch - 1)
  const scale = (heightScale * bodyHeight) / (bodyHeight + lift)

  for (const tag of ['L', 'R']) {
    for (const [name, child] of [[`thigh${tag}`, `shin${tag}`], [`shin${tag}`, `foot${tag}`]] as const) {
      const bone = rig.bone(name)
      const next = rig.bone(child)
      const length = next.position.length()
      const axis = next.position.clone().normalize()
      const extra = length * (stretch - 1)
      // Joints and cuffs keep their shape; only the shaft between them grows or shrinks.
      const end = Math.min(length * 0.3, 0.06)
      const middle = Math.max(length - 2 * end, 1e-3)
      for (const mesh of bone.children) {
        if (!(mesh instanceof Mesh)) continue
        const pos = mesh.geometry.getAttribute('position')
        const p = new Vector3()
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i)
          const t = p.dot(axis)
          const shift = t <= end ? 0 : t >= length - end ? extra : ((t - end) / middle) * extra
          // Out from the bone's line, widened by the thickness factor.
          p.addScaledVector(axis, -t).multiplyScalar(thick).addScaledVector(axis, t + shift)
          pos.setXYZ(i, p.x, p.y, p.z)
        }
        pos.needsUpdate = true
        mesh.geometry.computeBoundingSphere()
        mesh.geometry.computeBoundingBox()
      }
      next.position.addScaledVector(axis, extra)
      rig.rest.get(child)?.position.copy(next.position)
    }
  }
  const pelvis = rig.bone('pelvis')
  pelvis.position.y += lift
  rig.rest.get('pelvis')!.position.copy(pelvis.position)
  rig.root.scale.setScalar(scale)
  return { scale, lift }
}

/** A cast index gives each actor its own repeatable idle timing. */
export function buildCharacter(look: Avatar3DLook, castIndex = 0): Character3D {
  const rig = new Rig()
  const builtDetail = loftDetail()
  const built = look.race === 'crab' ? buildCrab(rig, look) : buildLobster(rig, look)
  const face: FaceRig = built.face
  const paint = (of: Avatar3DLook) => ({
    ...grownPaint(of),
    marking: of.marking,
    eyeColor: of.eyeColor,
    eyeColorRight: of.eyeColorRight,
    eyeStretch: EYE_STRETCH[of.eyeShape],
    sparkle: of.pupil === 'sparkle',
    // Button eyes are mostly pupil.
    pupilScale: PUPIL_SCALE[of.pupil] * (of.eyeShape === 'button' ? 1.5 : 1),
    bellyColor: of.bellyColor,
    markingColor: of.markingColor,
    markingScale: of.markingScale,
    tipColor: of.tipColor,
    blush: of.blush || of.stage === 1,
  })
  const materials: Record<MaterialSlot, Material> = buildMaterials(paint(look))
  growMaterials(materials, look.stage)
  rig.finalize(materials)
  {
    // The body's middle and reach, for the tip fade, and the cheeks, for the blush.
    const chest = rig.bones.get('chest')
    const middle = chest ? chest.getWorldPosition(new Vector3()) : new Vector3(0, built.height * 0.6, 0)
    setShellCore(
      materials,
      new Vector4(middle.x, middle.y, middle.z, built.height * TIP_REACH),
      face.cheeks.map(([x, y, z, r]) => new Vector4(x, y, z, r)),
      rig.restWorldOf('mouthOpen').position,
    )
  }

  // Freeze shell patterns before the rig moves or gets dressed.
  for (const mesh of rig.meshes) captureSurface(mesh.geometry, 'restPos', mesh.matrixWorld)

  const gear = equipAll(rig, look.equipment, look.accessory)
  // Shop close-ups follow the moving grip. Measure each prop just once
  // in its own space so a turntable spin never pumps the camera zoom.
  const grips = gear.flatMap(({ grip }) => {
    if (!grip) return []
    const box = new Box3()
    for (const part of grip.model.children) {
      if (!(part instanceof Mesh)) continue
      part.geometry.computeBoundingBox()
      box.union(part.geometry.boundingBox!)
    }
    const size = box.getSize(new Vector3())
    const span = grip.model.scale.x * Math.max(size.y, Math.hypot(size.x, size.z))
    return [{ ...grip, centre: box.getCenter(new Vector3()), span }]
  })
  const closeUps = new Map<string, ReturnType<typeof gearFrame>>()
  const stature = applyStature(rig, look.heightScale * growthOf(look).height, built.height, growthOf(look).stubby)
  // The bendy parts are built once the legs have their final length.
  rig.finalizeSkinned(materials)
  const dropDepth = look.stage === 1 ? clearShell(rig) : null
  // Gear tiles are sized to the finished, resting character, so live scaling never slides them.
  bakeWorkPos(rig.root)
  const occluders = buildOccluders(rig)
  shadeWith(materials, occluders.spheres, occluders.count)
  prepareBake(rig.root, rig.bones)
  const fan = TAIL_FAN.map((_, i) => `tailFan${i}`).filter((name) => rig.bones.has(name))
  const swimmerets = SWIMMERETS.flatMap((_, i) => [`swimmeret${i}L`, `swimmeret${i}R`]).filter((name) => rig.bones.has(name))
  // The short middle legs, front pair first, each as its three segments (hip, knee, tip).
  const sideLegs = [1, 2].flatMap((i) =>
    (['L', 'R'] as const).map((tag) => ({ k: i - 1, tag, s: tag === 'L' ? 1 : -1, seg: ['a', 'b', 'c'].map((j) => `sideLeg${i}${j}${tag}`) })),
  ).filter((leg) => leg.seg.every((name) => rig.bones.has(name)))

  // Legs are solved from the hips to where the feet stand, so the hips can sink, shift and
  // bounce while the feet stay planted. Everything here is in the character's own space.
  rig.resetPose()
  rig.root.updateMatrixWorld(true)
  const inRoot = (name: string) => rig.root.worldToLocal(rig.bone(name).getWorldPosition(new Vector3()))
  const legs = (['L', 'R'] as const).map((tag) => {
    const hip = inRoot(`thigh${tag}`)
    const knee = inRoot(`shin${tag}`)
    const ankle = inRoot(`foot${tag}`)
    const along = ankle.clone().sub(hip).normalize()
    const pole = knee.clone().sub(hip)
    pole.addScaledVector(along, -pole.dot(along))
    if (pole.lengthSq() < 1e-8) pole.set(tag === 'L' ? 0.3 : -0.3, 0, 1)
    return {
      tag,
      thigh: rig.bone(`thigh${tag}`),
      shin: rig.bone(`shin${tag}`),
      foot: rig.bone(`foot${tag}`),
      ankle,
      pole: pole.normalize(),
      footQ: rig.restWorldOf(`foot${tag}`).quaternion,
      upper: rig.bone(`shin${tag}`).position.length(),
      lower: rig.bone(`foot${tag}`).position.length(),
    }
  })
  const legLength = legs[0].upper + legs[0].lower
  const pelvisBone = rig.bone('pelvis')
  const pelvisRest = rig.rest.get('pelvis')!.position
  const hipAt = new Vector3()
  const reach = new Vector3()
  const bend = new Vector3()
  const kneeAt = new Vector3()
  const ankleAt = new Vector3()
  const thighQ = new Quaternion()
  const shinQ = new Quaternion()
  const inv = new Quaternion()
  const footQ = new Quaternion()
  const toeQ = new Quaternion()
  /**
   * `toe` (radians) rolls the foot up onto its toes: the heel lifts, the ankle rises with it and the
   * toes stay on the ground, as in a step or a push off.
   */
  const solveLeg = (leg: (typeof legs)[number], offset: Vector3, lift: number, toe = 0) => {
    hipAt.copy(leg.thigh.position).applyQuaternion(pelvisBone.quaternion).add(pelvisBone.position)
    reach.copy(leg.ankle).add(offset)
    reach.y += lift + Math.sin(Math.max(toe, 0)) * leg.lower * TOE_REACH
    reach.sub(hipAt)
    const far = reach.length()
    const d = Math.min(Math.max(far, Math.abs(leg.upper - leg.lower) + 1e-4), leg.upper + leg.lower - 1e-4)
    reach.divideScalar(far || 1)
    const a = (leg.upper * leg.upper - leg.lower * leg.lower + d * d) / (2 * d)
    const h = Math.sqrt(Math.max(leg.upper * leg.upper - a * a, 0))
    bend.copy(leg.pole).applyQuaternion(pelvisBone.quaternion)
    bend.addScaledVector(reach, -bend.dot(reach))
    if (bend.lengthSq() < 1e-8) bend.copy(leg.pole)
    bend.normalize()
    kneeAt.copy(hipAt).addScaledVector(reach, a).addScaledVector(bend, h)
    ankleAt.copy(hipAt).addScaledVector(reach, d)
    thighQ.copy(aimQuaternion(kneeAt.clone().sub(hipAt)))
    shinQ.copy(aimQuaternion(ankleAt.clone().sub(kneeAt)))
    leg.thigh.quaternion.copy(inv.copy(pelvisBone.quaternion).invert()).multiply(thighQ)
    leg.shin.quaternion.copy(inv.copy(thighQ).invert()).multiply(shinQ)
    toeQ.setFromAxisAngle(X, -toe)
    leg.foot.quaternion.copy(inv.copy(shinQ).invert()).multiply(footQ.copy(toeQ).multiply(leg.footQ))
  }

  // Loose parts lag behind the body and spring back: each antenna link by link, the tail fan,
  // the claws and a worn hat.
  const springs: Spring[] = []
  const sockets: { node: Object3D; rest: Quaternion }[] = []
  for (const tag of ['L', 'R'] as const) {
    const chain = rig.chains.get(`antenna${tag}`)
    const path = rig.wear?.antenna.path
    if (!chain || !path) continue
    const end = path[path.length - 1].clone()
    if (tag === 'R') end.x = -end.x
    chain.bones.forEach((name, k) => {
      const next = chain.bones[k + 1]
      const tip = next ? rig.bone(next).position.clone() : new Vector3(0, -rig.restWorldOf(name).position.distanceTo(end), 0)
      springs.push({ node: rig.bone(name), tip, ...ANTENNA_SPRINGS[Math.min(k, ANTENNA_SPRINGS.length - 1)] })
    })
  }
  if (rig.bones.has('tail')) springs.push({ node: rig.bone('tail'), tip: new Vector3(0, -0.3, 0), stiffness: 115, damping: 9, limit: 0.32, kick: 0.3 })
  // Each tail-fan plate flicks on its own, the outer ones loosest.
  TAIL_FAN.forEach((_, i) => {
    const name = `tailFan${i}`
    if (!rig.bones.has(name)) return
    const outer = Math.abs(i - (TAIL_FAN.length - 1) / 2) / 2
    springs.push({ node: rig.bone(name), tip: new Vector3(0, -0.2, 0), stiffness: 150 - 40 * outer, damping: 8 - 2 * outer, limit: 0.26, kick: 0.5 })
  })
  for (const tag of ['L', 'R'] as const) {
    const grip = rig.sockets.get(`claw${tag}`)
    if (grip) springs.push({ node: rig.bone(`claw${tag}`), tip: grip.node.position.clone(), stiffness: 200, damping: 15, limit: 0.18, kick: 0.15 })
  }
  for (const name of ['head', 'ears']) {
    const socket = rig.sockets.get(name)
    if (!socket?.node.children.length) continue
    sockets.push({ node: socket.node, rest: socket.node.quaternion.clone() })
    springs.push({ node: socket.node, tip: new Vector3(0, Math.max(socket.radius, 0.12), 0), stiffness: 160, damping: 9.5, limit: 0.17, kick: 0.3 })
  }
  const spring = buildSprings(springs)

  let pose: AvatarPose = look.pose
  let targets = poseTargets(rig, POSES[pose], grips)
  let extraTarget = poseExtras(POSES[pose])
  const extra = poseExtras(POSES[pose])
  /** A pose change in progress: where every bone started from. */
  let transition: { from: Map<string, Quaternion>; extra: ReturnType<typeof poseExtras>; start: number | null; seconds: number } | null = null
  const current = new Map<string, Quaternion>()
  for (const [name, q] of targets) current.set(name, q.clone())
  const q = new Quaternion()
  const placeMouth = bindSpeechMouth(rig, face.mouthBend)
  const mouthNow = mouthParams('X')
  const mouthWant = mouthParams('X')
  const brows = (['L', 'R'] as const).flatMap((tag) => {
    const bone = rig.bones.get(`brow${tag}`)
    const rest = rig.rest.get(`brow${tag}`)
    return bone && rest ? [{ s: tag === 'L' ? 1 : -1, bone, rest: rest.position.clone() }] : []
  })
  const eyeSockets = (['L', 'R'] as const).flatMap((tag) => {
    const bone = rig.bones.get(`eyeSocket${tag}`)
    return bone ? [{ bone, base: bone.scale.clone() }] : []
  })
  let mood: Mood = MOODS[look.temperament ?? 'calm']
  // The face it is pulling (faces.ts): the lids and brows it was built with, where they are now and
  // where they are heading. Lid bones are rebuilt from their base turn so a lid can roll as well as open.
  const faceOf = (name: FaceName): FaceSpec => {
    const spec = faceSpec(name, look.expression)
    // A larva is all pupil.
    return name === 'own' && look.stage === 1 ? { ...spec, lids: ownLids(look), pupil: 1.16 } : spec
  }
  const ownFace = faceOf('own')
  const twirlAirFace: FaceSpec = {
    lids: { up: 58, lo: 38, roll: 0, browTilt: 0, browLift: 0.02 },
    antennae: -0.18,
    mouth: 0,
    round: 0,
    bright: 0.75,
  }
  const twirlBeamFace: FaceSpec = {
    lids: { up: 50, lo: 28, roll: 0, browTilt: 0, browLift: 0.018 },
    antennae: -0.12,
    mouth: 0,
    round: 0,
    bright: 0.55,
  }
  let baseFace: FaceSpec = ownFace
  let faceWant: FaceSpec = ownFace
  const faceBuilt = { L: sideOf(ownFace, 'L'), R: sideOf(ownFace, 'R') }
  const faceNow = {
    L: { ...faceBuilt.L }, R: { ...faceBuilt.R }, antennae: 0, mouth: 0, round: 0, bright: 0,
    pupil: ownFace.pupil ?? 1, lips: { ...face.mouthBend.rest, weight: 0 },
  }
  const radOf = (d: number) => (d * Math.PI) / 180
  const lidBase = (['L', 'R'] as const).flatMap((tag) => {
    const s = tag === 'L' ? 1 : -1
    const up = rig.bones.get(`lidUp${tag}`)
    const lo = rig.bones.get(`lidLo${tag}`)
    const upRest = rig.rest.get(`lidUp${tag}`)
    const loRest = rig.rest.get(`lidLo${tag}`)
    if (!up || !lo || !upRest || !loRest) return []
    const b = faceBuilt[tag]
    // Built as base * turn(Z, roll) * turn(X, -up) and base * turn(X, lo) (species.ts addFace).
    const upBase = upRest.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(X, radOf(b.up))).multiply(new Quaternion().setFromAxisAngle(Zaxis, -s * radOf(b.roll)))
    const loBase = loRest.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(X, -radOf(b.lo)))
    const eye = rig.bone(`eye${tag}`)
    const material = tag === 'L' ? materials.eye : materials.eyeR
    return [{ tag, s, up, lo, upBase, loBase, eye, material }]
  })
  const blendFace = (k: number) => {
    for (const tag of ['L', 'R'] as const) {
      const want = sideOf(faceWant, tag)
      const now = faceNow[tag]
      for (const key of Object.keys(now) as (keyof SideFace)[]) now[key] += (want[key] - now[key]) * k
    }
    faceNow.antennae += (faceWant.antennae - faceNow.antennae) * k
    faceNow.mouth += (faceWant.mouth - faceNow.mouth) * k
    faceNow.round += (faceWant.round - faceNow.round) * k
    faceNow.bright += (faceWant.bright - faceNow.bright) * k
    faceNow.pupil += ((faceWant.pupil ?? 1) - faceNow.pupil) * k
    const { lips } = faceNow
    const target = faceWant.lips ?? face.mouthBend.rest
    lips.weight += (Number(Boolean(faceWant.lips)) - lips.weight) * k
    lips.rise += (target.rise - lips.rise) * k
    lips.skew += (target.skew - lips.skew) * k
    lips.width += (target.width - lips.width) * k
  }
  // Both lids meet just below the equator, with the rolled edges overlapping.
  const shutUp = new Quaternion().setFromAxisAngle(X, 0.14)
  const shutLo = new Quaternion().setFromAxisAngle(X, 0.21)
  // Eyes jump to a new target almost at once and the head follows after them (degrees).
  const headNow = { yaw: 0, pitch: 0 }
  const gazeWas = { yaw: 0, pitch: 0 }
  /** The body's turn at the last blink, and how fast it is turning, for blinking through big turns. */
  let yawAtBlink = 0
  let yawWas: number | null = null
  // The real timeline still drives speech, cues and spring simulation.
  // Only incidental motion gets an offset. Otherwise an entire table of
  // listeners breathes, glances and blinks in unison.
  const phaseOffset = 1.37 * castIndex
  let nextBlink = 0.8 + (1.7 + phaseOffset) % 3.4
  let blinkStart = -10
  // Where the eyes are turned now (degrees), and the pointer they are following, if any.
  const eyesNow = { yaw: 0, pitch: 0 }
  let directedWeight = 0
  let snapGaze = false
  let pointer: { x: number; y: number } | null = null
  let reaction: { kind: Reaction; start: number | null; side: 1 | -1 } | null = null
  /** Seconds until loose parts get a flick (a pose change lands), or -1 for none. */
  let kickLater = -1
  const kickAt = new Vector3()
  /** The pose to go back to once a reaction that borrows another pose is over. */
  let held: AvatarPose | null = null
  /** Speech level from a scripted voice track (0 silent, 1 loudest), and the mouth shape for it. */
  let talk = 0
  let talkShape: MouthShape | null = null
  let talkMouth: MouthParams | null = null
  let talkAccent = 0
  let talkBreath = 0
  /**
   * Scripted performance: where the head is held (it moves to a new angle with each thought and
   * springs there, instead of rocking on a wave), which leg the weight is on, the turn under way and
   * the dance groove.
   */
  const head = { yaw: 0, pitch: 0, roll: 0, vYaw: 0, vPitch: 0, vRoll: 0, toYaw: 0, toPitch: 0, toRoll: 0, next: 0, n: 0, accent: 0 }
  const weight = { side: 0, now: 0, next: 0, n: 0 }
  const turning = { left: 0, phase: 0, w: 0 }
  /** Choreographed arms: where each part points now, where it set off from and is going, and how much they rule. */
  const armPart = () => ({ now: new Vector3(), from: new Vector3(), to: new Vector3() })
  const arms = { L: { upper: armPart(), lower: armPart() }, R: { upper: armPart(), lower: armPart() }, on: false, w: 0, start: null as number | null, seconds: 0.3 }
  const dance = { beat: 0, amount: 0, on: false, w: 0, style: 'bounce' as Groove }
  /** Talking gestures playing over the pose (scripted animation only). */
  let gestures: { kind: Gesture; side: 1 | -1; amount: number; seconds: number; start: number | null }[] = []
  /** Swimming: whether it is on, how far it has eased in (0..1), and when the last stroke began. */
  const swim = { on: false, weight: 0, strokeAt: null as number | null, strokeQueued: false }
  /**
   * Running, ducking and leaping (the arcade runner, and scripted animation): what is asked for,
   * how far each has eased in (0..1), the stride phase, and when a push off, landing or crash
   * began (null for none).
   */
  const gait = {
    run: false,
    runW: 0,
    pace: 1,
    phase: 0,
    duck: false,
    duckW: 0,
    air: false,
    airW: 0,
    leapAt: null as number | null,
    leapQueued: false,
    landAt: null as number | null,
    landQueued: false,
    tumbleAt: null as number | null,
    tumbleQueued: false,
    dazed: false,
    bounceAt: null as number | null,
    bounceQueued: false,
    bounceK: 1,
    fall: false,
    fallW: 0,
    bonkAt: null as number | null,
    bonkQueued: false,
  }
  /** Walking: the velocity asked for (world units a second), how far it has eased in, and the step phase. */
  const walk = { vx: 0, vz: 0, on: false, w: 0, phase: 0, speed: 0, dirX: 0, dirZ: 0 }
  /** Each foot's stride this frame: how far ahead (+) or behind it reaches, and how high it lifts. */
  const strideAt = { L: new Vector3(), R: new Vector3() }
  const strideLift = { L: 0, R: 0 }
  /** Each foot's own roll this frame (radians): up onto the toes (+) or back onto the heel (-). */
  const strideToe = { L: 0, R: 0 }
  const footAt = new Vector3()

  const overlay = (name: string, axis: Vector3, angle: number) => {
    const bone = rig.bones.get(name)
    if (bone && angle) bone.quaternion.multiply(q.setFromAxisAngle(axis, angle))
  }
  const aimPose = (next: AvatarPose, immediate = false, seconds = POSE_SECONDS) => {
    targets = poseTargets(rig, POSES[next], grips)
    extraTarget = poseExtras(POSES[next])
    if (!immediate) {
      kickLater = 0.12
      const from = new Map<string, Quaternion>()
      for (const [name, c] of current) from.set(name, c.clone())
      transition = { from, extra: { drop: extra.drop, shift: extra.shift, footL: extra.footL.clone(), footR: extra.footR.clone(), eyes: [...extra.eyes] }, start: null, seconds }
      return
    }
    transition = null
    for (const [name, t] of targets) current.get(name)!.copy(t)
    extra.drop = extraTarget.drop
    extra.shift = extraTarget.shift
    extra.footL.copy(extraTarget.footL)
    extra.footR.copy(extraTarget.footR)
    extra.eyes = [...extraTarget.eyes]
  }
  /** How a bone is turned in the character's own space (its parents' turns included). */
  const inRootQ = (node: Object3D | null, out: Quaternion) => {
    out.identity()
    for (let n = node; n && n !== rig.root; n = n.parent) out.premultiply(n.quaternion)
    return out
  }
  const wristQ = new Quaternion()
  const placeProps = () => {
    for (const grip of grips) grip.update(inRootQ(rig.bone(grip.bone), wristQ))
  }
  const parentQ = new Quaternion()
  const boneQ = new Quaternion()
  const swing = new Quaternion()
  const along = new Vector3()
  const aimAt = new Vector3()
  /**
   * Swing a limb bone part of the way (w, 0..1) toward pointing along `target`, a direction in the
   * character's own space (x its left, y up, z toward the viewer). Unlike a turn about the bone's
   * own axes, this moves the same way whatever pose the arm starts from.
   */
  const aim = (name: string, target: Vector3, w: number) => {
    const bone = rig.bones.get(name)
    if (!bone || w <= 0) return
    inRootQ(bone.parent, parentQ)
    boneQ.copy(parentQ).multiply(bone.quaternion)
    // Bones point down their own -y (rig.ts aimQuaternion).
    along.set(0, -1, 0).applyQuaternion(boneQ)
    swing.setFromUnitVectors(along, target.normalize())
    swing.slerp(q.identity(), 1 - Math.min(w, 1))
    bone.quaternion.copy(parentQ.invert().multiply(swing).multiply(boneQ))
  }

  // Contact avoidance (scripted animation only): built on first use.
  let avoiding = false
  let obstacles: readonly BodySphere[] = []
  let body: ReturnType<typeof bodySpheres> | null = null
  const pivot = new Vector3()
  const push = new Vector3()
  const lever = new Vector3()
  const turnAxis = new Vector3()
  const worldQ = new Quaternion()
  const parentWorldQ = new Quaternion()
  const nudge = new Quaternion()
  /** Swing each arm out at the shoulder until its forearm, claw and pincer only touch what they were inside. */
  /**
   * How far each shoulder is still turned out of a contact, in its parent's space. It carries over
   * from frame to frame and lets go slowly, so an arm that has been pushed out slides along what it
   * touches instead of snapping back in each frame and being pushed out again (which reads as two
   * things fighting for the same space).
   */
  const heldOut = { L: new Quaternion(), R: new Quaternion() }
  const local = new Quaternion()
  /** `dt` > 0 starts a new frame: last frame's push is put back (eased off a little) before solving. */
  const solveContacts = (dt = 0) => {
    if (!body) return
    for (const tag of ['L', 'R'] as const) {
      const shoulder = rig.bones.get(`arm${tag}`)
      if (!shoulder) continue
      if (dt > 0) {
        heldOut[tag].slerp(local.identity(), 1 - Math.exp(-dt * 2.5))
        shoulder.quaternion.premultiply(heldOut[tag])
        shoulder.updateMatrixWorld(true)
      }
    }
    body.update()
    for (const tag of ['L', 'R'] as const) {
      const shoulder = rig.bones.get(`arm${tag}`)
      if (!shoulder) continue
      // Each push is cut back once it overshoots into something else, so it settles instead of rocking.
      let step = 1
      let before = Infinity
      for (let round = 0; round < 16; round++) {
        // Every part of the arm that is inside something pushes the arm round the shoulder, each
        // straight out of what it is in and as hard as it is deep; summed, a claw caught between
        // two things (a neighbour's open pincer) comes out sideways instead of zig-zagging.
        shoulder.getWorldPosition(pivot)
        turnAxis.set(0, 0, 0)
        let deepest = 0
        let total = 0
        for (const a of body.spheres) {
          if (!SWINGS.test(a.name) || a.name.slice(-1) !== tag) continue
          const check = (b: BodySphere) => {
            const depth = a.radius + b.radius - a.world.distanceTo(b.world)
            if (depth <= 0.002) return
            push.copy(a.world).sub(b.world)
            if (push.lengthSq() < 1e-10) push.set(0, 0, 1)
            push.normalize()
            lever.copy(a.world).sub(pivot)
            turnAxis.addScaledVector(lever.cross(push), depth)
            deepest = Math.max(deepest, depth)
            total += depth
          }
          for (const b of body.spheres) if (BODY.test(b.name) || (SWINGS.test(b.name) && b.name.slice(-1) !== tag)) check(b)
          for (const b of obstacles) check(b)
        }
        if (!total) break
        if (total > before) step *= 0.5
        before = total
        // turnAxis is now the depth-weighted sum of lever × push; its length over the total depth
        // is the typical lever, so this angle moves the deepest part about clear.
        const reach = turnAxis.length() / total
        if (reach < 1e-5) break
        turnAxis.normalize()
        const angle = Math.min(0.4, (deepest + 0.004) / reach) * step
        nudge.setFromAxisAngle(turnAxis, angle)
        // The same turn in the shoulder's parent space, kept so next frame starts from it.
        shoulder.parent!.getWorldQuaternion(parentWorldQ)
        local.copy(parentWorldQ).invert().multiply(nudge).multiply(parentWorldQ)
        shoulder.quaternion.premultiply(local)
        heldOut[tag].premultiply(local)
        shoulder.updateMatrixWorld(true)
        body.update()
      }
    }
  }

  /**
   * Move one middle leg, in radians: `swing` forward (+) or back at the hip, `raise` up towards the
   * body, `bend` folding the knee in and `tip` curling the last segment under.
   */
  const legPose = (leg: (typeof sideLegs)[number], swing: number, raise: number, bend: number, tip: number) => {
    const [a, b, c] = leg.seg
    overlay(a, X, swing)
    overlay(a, Zaxis, leg.s * LEG_UP * raise)
    overlay(b, Zaxis, leg.s * LEG_UP * bend)
    overlay(c, Zaxis, leg.s * LEG_UP * tip)
  }

  /** Open the pincer and clap it shut `count` times over p in 0..1. Returns the opening in radians. */
  const snapping = (p: number, count: number) => {
    const each = (p * count) % 1
    return each < 0.62 ? Math.sin((each / 0.62) * (Math.PI / 2)) * 0.55 : Math.max(0, 0.55 * (1 - (each - 0.62) / 0.1))
  }

  const update: Character3D['update'] = (dt, time, idle = true) => {
    // A pose change runs on its own clock; held still (stills, reduced motion) it lands at once.
    if (transition && transition.start === null) transition.start = time
    const progress = transition && idle ? (time - transition.start!) / transition.seconds : 1
    const e = poseEase(progress)
    // Extra lift of each foot, as a step during a pose change.
    let stepL = 0
    let stepR = 0
    for (const [name, target] of targets) {
      const c = current.get(name)!
      const from = transition?.from.get(name)
      // The body leads and the limbs follow: each bone further out along an arm starts a moment
      // later, so a pose change rolls out from the shoulder to the claw instead of moving as one.
      const own = transition && idle ? progress - lagOf(name) / POSE_SECONDS : 1
      if (from && own < 1) c.slerpQuaternions(from, target, poseEase(own))
      else c.copy(target)
      rig.bones.get(name)!.quaternion.copy(c)
    }
    const was = transition && progress < 1 ? transition.extra : extraTarget
    const mix = progress < 1 ? e : 1
    extra.drop = was.drop + (extraTarget.drop - was.drop) * mix
    extra.shift = was.shift + (extraTarget.shift - was.shift) * mix
    // A foot that moves to a new spot lifts and steps there, one foot after the other, instead of
    // sliding across the floor.
    if (progress < 1 && transition) {
      const stepOf = (from: Vector3, to: Vector3, at: Vector3, start: number) => {
        const d = from.distanceTo(to)
        if (d < 1e-4) {
          at.copy(to)
          return 0
        }
        const s = Math.min(Math.max((progress - start) / 0.5, 0), 1)
        at.lerpVectors(from, to, s * s * (3 - 2 * s))
        return arc(s) * Math.min(0.5 * d + 0.03 * legLength, 0.16 * legLength)
      }
      stepL = stepOf(was.footL, extraTarget.footL, extra.footL, 0.05)
      stepR = stepOf(was.footR, extraTarget.footR, extra.footR, 0.3)
    } else {
      extra.footL.copy(extraTarget.footL)
      extra.footR.copy(extraTarget.footR)
    }
    extra.eyes[0] = was.eyes[0] + (extraTarget.eyes[0] - was.eyes[0]) * mix
    extra.eyes[1] = was.eyes[1] + (extraTarget.eyes[1] - was.eyes[1]) * mix
    if (!idle || progress >= 1 + MAX_LAG / POSE_SECONDS) transition = null
    for (const { node, rest } of sockets) node.quaternion.copy(rest)
    // The face: lids and brows blend toward the one asked for (held still, they land on it).
    if (!idle) {
      faceWant = baseFace
    } else if (reaction?.kind === 'twirl') {
      const pFace = reaction.start === null ? 0 : (time - reaction.start) / REACTION_SECONDS.twirl
      faceWant = pFace < 0.45 ? twirlAirFace : pFace < 0.9 ? twirlBeamFace : baseFace
    } else {
      faceWant = baseFace
    }
    blendFace(idle ? 1 - Math.exp(-dt * 13) : 1)
    for (const l of lidBase) {
      const n = faceNow[l.tag]
      const b = faceBuilt[l.tag]
      if (n.up === b.up && n.lo === b.lo && n.roll === b.roll) continue
      l.up.quaternion.copy(l.upBase).multiply(q.setFromAxisAngle(Zaxis, l.s * radOf(n.roll))).multiply(q.setFromAxisAngle(X, -radOf(n.up)))
      l.lo.quaternion.copy(l.loBase).multiply(q.setFromAxisAngle(X, radOf(n.lo)))
    }

    const chest = rig.bone('chest')
    chest.scale.setScalar(1)
    let dx = extra.shift
    let dy = -extra.drop * legLength
    let lift = 0
    // Rolled up onto the toes (radians), as in a push off.
    let toe = 0
    let eyeYaw = extra.eyes[0]
    let eyePitch = extra.eyes[1]
    // How open the mouth is (0 shut), how round, grin vs clenched teeth, how far the brows rise and knit, how squashed the eyes are.
    let mouthOpen = 0
    let mouthRound = 0
    let mouthGrin = 0
    let mouthGrit = 0
    let browUp = 0
    let browKnit = 0
    let squash = 0
    // How far the tail fan spreads (radians between paddles) and how far its plates curl, outer first.
    let fanSpread = 0
    let fanCurl = 0
    strideAt.L.set(0, 0, 0)
    strideAt.R.set(0, 0, 0)
    strideLift.L = strideLift.R = 0
    strideToe.L = strideToe.R = 0

    if (!idle) {
      if (reaction && held) aimPose(held, true)
      reaction = null
      held = null
    } else {
      const m = mood
      // The body dips a little as it winds up for a new pose.
      if (progress < 0.3) dy -= 0.025 * arc(progress / 0.3) * legLength
      const idleTime = time + phaseOffset
      const breath = Math.sin(idleTime * m.breathRate)
      chest.scale.setScalar(1 + breath * 0.006 * m.breathDepth)
      dy += breath * 0.004 * m.breathDepth - m.sink * legLength
      // The weight drifts from one leg to the other, the hips roll with it and the head balances.
      let sway = Math.sin(idleTime * m.swayRate)
      if (avoiding) {
        // On stage nobody rocks like a metronome: the weight settles on one leg for a few seconds,
        // then changes over.
        if (time >= weight.next) {
          weight.n++
          weight.side = (weight.n + castIndex) % 2 ? 1 : -1
          weight.side *= 0.55 + 0.45 * jitter(weight.n + castIndex * 7.3)
          weight.next = time + 2.4 + 3.6 * jitter(weight.n * 1.7 + castIndex * 3.1)
        }
        weight.now += (weight.side - weight.now) * (1 - Math.exp(-dt * 2.6))
        const settled = weight.now * (1 - dance.w)
        sway = sway * 0.35
        dx += settled * 0.03
        overlay('pelvis', Zaxis, -settled * 0.045)
        overlay('chest', Zaxis, settled * 0.05)
      }
      dx += sway * m.sway
      overlay('pelvis', Zaxis, -sway * m.sway * 1.4)
      overlay('chest', Zaxis, sway * m.sway * 1.8 + Math.sin(idleTime * 0.7 + 1) * m.tilt)
      overlay('chest', X, m.lean)
      if (m.bounce) dy += (Math.sin(idleTime * m.bounceRate) * 0.5 + 0.5) * m.bounce
      for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
        overlay(`antenna${tag}`, Zaxis, s * Math.sin(idleTime * 1.3 + s) * 0.035 * m.antennae)
        overlay(`antenna${tag}`, X, Math.sin(idleTime * 0.9 + s * 2) * 0.03 * m.antennae)
        overlay(`arm${tag}`, Zaxis, s * (breath * 0.012 * m.breathDepth + m.arms))
        overlay(`thumb${tag}`, Zaxis, s * (Math.sin(idleTime * 0.8 + s) * 0.5 + 0.5) * -0.05)
      }
      overlay('tail', X, Math.sin(idleTime * 1.1 * Math.sqrt(m.tail)) * 0.04 * m.tail)
      // The fan breathes open and shut a little, and the swimmerets paddle in a slow wave.
      fanSpread += Math.sin(idleTime * 0.8) * 0.025 * m.tail
      swimmerets.forEach((name, k) => overlay(name, X, Math.sin(idleTime * 3.2 - Math.floor(k / 2) * 0.9) * 0.18))
      // The middle legs: a slow ripple that runs front to back (each side out of step with the
      // other), and now and then one leg lifts, taps the ground and settles.
      let fidget = -1
      let fidgetP = 0
      if (m.fidgetEvery && sideLegs.length) {
        const n = Math.floor(idleTime / m.fidgetEvery)
        const since = idleTime - n * m.fidgetEvery - jitter(n + 0.7) * m.fidgetEvery * 0.4
        if (since > 0 && since < LEG_TAP_SECONDS) {
          fidget = Math.floor(jitter(n + 0.2) * sideLegs.length)
          fidgetP = since / LEG_TAP_SECONDS
        }
      }
      sideLegs.forEach((leg, i) => {
        const phase = idleTime * 0.85 - leg.k * 1.2 + (leg.s > 0 ? 0 : 2.1)
        const a = 0.06 * m.legs
        let swing = Math.sin(phase) * a
        let raise = Math.sin(phase + 1.3) * a * 0.4 + m.tuck
        let bend = Math.sin(phase + 0.8) * a * 0.8 + m.tuck * 1.4
        let tip = Math.sin(phase + 1.7) * a * 0.7
        if (i === fidget) {
          const up = legTap(fidgetP)
          raise += 0.32 * up
          bend += 0.28 * up
          tip -= 0.18 * arc(fidgetP)
          swing += 0.08 * Math.sin(fidgetP * Math.PI * 2)
        }
        legPose(leg, swing, raise, bend, tip)
      })
      if (m.snapEvery) {
        const n = Math.floor(idleTime / m.snapEvery)
        const since = idleTime - n * m.snapEvery - jitter(n) * m.snapEvery * 0.5
        if (since > 0 && since < 0.5) {
          const s = jitter(n + 0.3) > 0.5 ? 1 : -1
          overlay(`thumb${s === 1 ? 'L' : 'R'}`, Zaxis, -s * snapping(since / 0.5, 2))
        }
      }

      // Eyes: follow the pointer when there is one, otherwise glance about now and then.
      let wantYaw = 0
      let wantPitch = 0
      // A stare locks the eyes on the camera, whatever they were following; a twirl keeps gaze cheerful and centered.
      const staring = reaction?.kind === 'stare'
      const target = staring ? CAMERA : reaction?.kind === 'twirl' ? null : pointer
      const directed = Boolean(target && (avoiding || staring))
      if (target) {
        let totalYaw = rig.root.rotation.y
        if (directed) {
          along.set(0, 0, 1).applyQuaternion(inRootQ(chest, boneQ))
          totalYaw += Math.atan2(along.x, along.z)
        }
        const turned = Math.atan2(Math.sin(totalYaw), Math.cos(totalYaw))
        const followStrength = directed ? 1 : m.follow
        const facing = staring ? 1 : Math.max(0, 1 - Math.abs(turned) / 1.9)
        wantYaw = (target.x * 30 - (turned * 180) / Math.PI) * followStrength * facing
        wantPitch = -target.y * 18 * followStrength * facing
        if (directed && !staring) {
          // Eyes are never still: even fixed on a face they hop between its eyes and mouth, a degree
          // or two at a time, a couple of times a second.
          const hop = idleTime * 1.9 + 0.6 * Math.sin(idleTime * 0.83)
          const n = Math.floor(hop)
          wantYaw += (jitter(n + 0.13) - 0.5) * 4.4
          wantPitch += (jitter(n + 0.71) - 0.4) * 2.6
        }
      } else {
        const n = Math.floor(idleTime / m.glanceEvery)
        if (idleTime - n * m.glanceEvery < m.glanceHold) {
          wantYaw = (jitter(n) * 2 - 1) * m.glance
          wantPitch = (jitter(n + 0.5) * 2 - 1) * m.glance * 0.35
          // A look round comes with a little lift of the brows.
          browUp += 0.004 * arc((idleTime - n * m.glanceEvery) / m.glanceHold)
        }
      }
      wantYaw = Math.min(26, Math.max(-26, wantYaw))
      wantPitch = Math.min(16, Math.max(-16, wantPitch))
      const aimWeight = directed ? 1 : 0
      // The eyes dart there in a couple of frames; the head turns after them and the eyes ease back
      // in their sockets as it arrives, so the look stays on its target the whole way.
      const dart = 1 - Math.exp(-dt * 38)
      const follow = 1 - Math.exp(-dt * 5.5)
      if (snapGaze) {
        eyesNow.yaw = wantYaw
        eyesNow.pitch = wantPitch
        headNow.yaw = wantYaw
        headNow.pitch = wantPitch
        gazeWas.yaw = wantYaw
        gazeWas.pitch = wantPitch
        directedWeight = aimWeight
        yawWas = rig.root.rotation.y
        snapGaze = false
      } else {
        // A big jump in where it looks comes with a blink, as real eyes do.
        if (Math.abs(wantYaw - gazeWas.yaw) > 14 || Math.abs(wantPitch - gazeWas.pitch) > 10) {
          if (time - blinkStart > 0.6) blinkStart = time
        }
        gazeWas.yaw = wantYaw
        gazeWas.pitch = wantPitch
        eyesNow.yaw += (wantYaw - eyesNow.yaw) * dart
        eyesNow.pitch += (wantPitch - eyesNow.pitch) * dart
        headNow.yaw += (eyesNow.yaw - headNow.yaw) * follow
        headNow.pitch += (eyesNow.pitch - headNow.pitch) * follow
        directedWeight += (aimWeight - directedWeight) * dart
      }
      if (directed) {
        eyeYaw = 0
        eyePitch = 0
      }
      eyeYaw += eyesNow.yaw + 0.3 * (eyesNow.yaw - headNow.yaw)
      eyePitch += eyesNow.pitch + (1 - directedWeight) * 0.25 * (eyesNow.pitch - headNow.pitch)
      // The head goes a little of the way with the eyes.
      overlay('chest', Yaxis, ((headNow.yaw * Math.PI) / 180) * 0.3)
      overlay('chest', X, ((headNow.pitch * Math.PI) / 180) * 0.25)
      // In scripted animation a fast turn of the whole body carries a blink with it.
      const yawNow = rig.root.rotation.y
      if (avoiding && yawWas !== null && Math.abs(yawNow - yawWas) / Math.max(dt, 1e-3) > 1.2 && Math.abs(yawNow - yawAtBlink) > 0.3 && time - blinkStart > 0.8) {
        blinkStart = time
        yawAtBlink = yawNow
      }
      yawWas = yawNow

      if (time > nextBlink) {
        // A glance or a turn may just have triggered a blink. Avoid
        // restarting one halfway through a close or as the eyes reopen.
        if (time - blinkStart > 0.65) {
          blinkStart = time
          yawAtBlink = rig.root.rotation.y
        }
        nextBlink = time + m.blinkEvery * (0.55 + 0.9 * jitter(Math.floor(idleTime * 10)))
      }
      const since = time - blinkStart
      // Fast close, a full frame shut even at 24 fps, then a softer opening.
      const blink = Math.max(0, Math.min(1, since / 0.06, (0.19 - since) / 0.085))
      let closed = blink * blink * (3 - 2 * blink)
      let wide = 0
      let squint = 0
      // Bright eyes: the upper lids lift off a sleepy resting look (a cheer, being pleased).
      let bright = 0

      if (swim.on || swim.weight > 0.001) {
        swim.weight += ((swim.on ? 1 : 0) - swim.weight) * (1 - Math.exp(-dt * 6))
        const w = swim.weight
        if (swim.strokeQueued) {
          swim.strokeAt = time
          swim.strokeQueued = false
        }
        // A stroke: a quick power phase (claws sweep back, legs and tail kick), then a long glide
        // back to the reach.
        const sp = swim.strokeAt === null ? 1 : Math.min(1, (time - swim.strokeAt) / SWIM_STROKE_SECONDS)
        if (sp >= 1) swim.strokeAt = null
        const r = sp < 0.28 ? Math.sin((sp / 0.28) * (Math.PI / 2)) : sp < 1 ? 1 - ((sp - 0.28) / 0.72) ** 0.6 : 0
        const power = Math.max(0, Math.min(1, r))
        const flutter = Math.sin(time * 7.5)
        // Leaning into the swim, tucking a little on each stroke.
        overlay('chest', X, (0.3 + 0.12 * power) * w)
        overlay('pelvis', X, (0.16 - 0.08 * power) * w)
        // Feet off the floor, pointed and trailing, fluttering; drawn up on the kick.
        lift = Math.max(lift, (0.2 + 0.05 * flutter + 0.12 * power) * legLength * w)
        toe = Math.max(toe, (0.35 + 0.15 * power) * w)
        for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
          // Gliding, the claws reach ahead and a little out; on the stroke they sweep back and down.
          aimAt.set(s * (0.55 - 0.2 * power), -0.1 - 0.65 * power, 0.85 - 1.4 * power)
          aim(`arm${tag}`, aimAt, 0.85 * w)
          aimAt.set(s * (0.25 - 0.15 * power), 0.1 - 1.1 * power, 1 - 1.2 * power)
          aim(`forearm${tag}`, aimAt, 0.8 * w)
          // Pincers part to scoop water on the stroke.
          overlay(`thumb${tag}`, Zaxis, -s * (0.15 + 0.35 * power) * w)
          // Antennae stream back.
          overlay(`antenna${tag}`, X, (0.25 + 0.1 * power) * w)
        }
        // The middle legs paddle in a quick wave, front to back.
        for (const leg of sideLegs) {
          const ph = time * 9 - leg.k * 1.1 + (leg.s > 0 ? 0 : Math.PI)
          legPose(leg, 0.22 * Math.sin(ph) * w, (0.2 + 0.12 * Math.max(0, Math.sin(ph + 1))) * w, 0.25 * w, 0.1 * w)
        }
        // Tail and swimmerets beat hard; the fan spreads to push.
        overlay('tail', X, (Math.sin(time * 6) * 0.16 + 0.35 * power) * w)
        swimmerets.forEach((name, k) => overlay(name, X, Math.sin(time * 10 - Math.floor(k / 2) * 0.9) * 0.35 * w))
        fanSpread += (0.1 + 0.08 * power) * w
        // Effort on the stroke: a small open mouth, brows set.
        mouthOpen = Math.max(mouthOpen, 0.25 * power * w)
        mouthRound = Math.max(mouthRound, 0.7 * w)
        browKnit = Math.max(browKnit, 0.12 * w)
      }

      // Running, ducking, leaping and tumbling (setRun, setDuck, leap, land, tumble).
      if (gait.leapQueued) {
        gait.leapAt = time
        gait.leapQueued = false
      }
      if (gait.landQueued) {
        gait.landAt = time
        gait.landQueued = false
        spring.kick(kickAt.set(0, -0.5, 0))
      }
      if (gait.tumbleQueued) {
        gait.tumbleAt = time
        gait.tumbleQueued = false
        spring.kick(kickAt.set(0, 0.6, -0.8))
      }
      if (gait.bonkQueued) {
        gait.bonkAt = time
        gait.bonkQueued = false
        spring.kick(kickAt.set(0, 0.7, 0))
      }
      if (gait.bounceQueued) {
        gait.bounceAt = time
        gait.bounceQueued = false
        spring.kick(kickAt.set(0, -0.5 * Math.min(2, gait.bounceK), 0))
      }
      const easeTo = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-dt * rate))
      gait.runW = easeTo(gait.runW, gait.run ? 1 : 0, 7)
      gait.duckW = easeTo(gait.duckW, gait.duck ? 1 : 0, 22)
      gait.airW = easeTo(gait.airW, gait.air ? 1 : 0, 16)
      if (gait.runW > 0.001 || gait.duckW > 0.001 || gait.airW > 0.001) {
        const air = gait.airW
        const duck = gait.duckW * (1 - air)
        // In the air the legs stop striding; ducked they take shorter, quicker steps.
        const run = gait.runW * (1 - air)
        gait.phase += dt * Math.PI * 2 * (1.7 + 0.9 * gait.pace) * (1 + 0.25 * duck)
        const ph = gait.phase
        const stride = (0.2 + 0.08 * Math.min(gait.pace, 2)) * legLength * (1 - 0.45 * duck)
        for (const [tag, off] of [['L', 0], ['R', Math.PI]] as const) {
          const a = ph + off
          // The foot swings forward (+z, the way it faces) lifted, and pushes back along the ground.
          strideAt[tag].z = Math.sin(a) * stride * run
          strideLift[tag] = Math.max(0, Math.cos(a)) * (0.2 - 0.08 * duck) * legLength * run
        }
        // Down at each footfall, up between; the chest leans into the run.
        dy += (-0.05 + 0.06 * Math.abs(Math.cos(ph))) * legLength * run
        overlay('chest', X, (0.2 + 0.06 * Math.min(gait.pace, 2)) * run)
        overlay('pelvis', X, 0.08 * run)
        overlay('pelvis', Yaxis, Math.sin(ph) * 0.1 * run)
        overlay('chest', Yaxis, -Math.sin(ph) * 0.07 * run)
        for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
          // Claws pump opposite the legs, held bent in front, pincers shut.
          const pump = Math.sin(ph + (s > 0 ? Math.PI : 0))
          aim(`arm${tag}`, aimAt.set(s * 0.45, -0.75, 0.25 + 0.45 * pump), 0.7 * run)
          aim(`forearm${tag}`, aimAt.set(s * 0.15, 0.35, 1), 0.75 * run)
          overlay(`antenna${tag}`, X, 0.3 * run + 0.55 * duck)
        }
        // The middle legs patter twice to every stride.
        for (const leg of sideLegs) {
          const step = Math.sin(ph * 2 - leg.k * 1.6 + (leg.s > 0 ? 0 : Math.PI))
          legPose(leg, 0.18 * step * run, (0.12 + 0.12 * Math.max(0, step)) * run, 0.12 * run, 0.05 * run)
        }
        overlay('tail', X, Math.sin(ph * 2) * 0.08 * run + 0.15 * run)
        // Effort: brows set, a little open mouth on each breath.
        browKnit = Math.max(browKnit, 0.1 * run)
        mouthOpen = Math.max(mouthOpen, (0.12 + 0.1 * Math.abs(Math.sin(ph))) * run)
        mouthRound = Math.max(mouthRound, 0.55 * run)

        if (duck > 0.001) {
          // Flattened low: knees folded deep, chest pitched forward over them, claws tucked in front,
          // eyes squashed down and antennae flat back.
          dy -= 0.3 * legLength * duck
          overlay('chest', X, 0.55 * duck)
          overlay('pelvis', X, 0.25 * duck)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(s * 0.6, -0.55, 0.6), 0.8 * duck)
            aim(`forearm${tag}`, aimAt.set(s * 0.1, -0.1, 1), 0.8 * duck)
            overlay(`eye${tag}`, X, 0.35 * duck)
          }
          browKnit = Math.max(browKnit, 0.18 * duck)
          for (const leg of sideLegs) legPose(leg, 0, 0.25 * duck, 0.3 * duck, 0.1 * duck)
        }

        if (air > 0.001) {
          // Up: feet tucked, toes pointed, claws thrown up and out, a whoop.
          lift = Math.max(lift, 0.3 * legLength * air)
          toe = Math.max(toe, 0.8 * air)
          overlay('chest', X, -0.08 * air)
          overlay('tail', X, -0.25 * air)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(s * 0.9, 0.45, 0.25), 0.7 * air)
            aim(`forearm${tag}`, aimAt.set(s * 0.4, 0.9, 0.3), 0.6 * air)
            overlay(`thumb${tag}`, Zaxis, -s * 0.35 * air)
          }
          for (const leg of sideLegs) legPose(leg, -0.1 * air, 0.3 * air, 0.45 * air, 0.2 * air)
          mouthOpen = Math.max(mouthOpen, 0.55 * air)
          mouthGrin = Math.max(mouthGrin, 0.85 * air)
          bright = Math.max(bright, 0.6 * air)
          browUp += 0.012 * air
          fanSpread += 0.12 * air
        }
      }
      if (gait.leapAt !== null) {
        // The push off: a quick squat, then up onto the toes.
        const p = (time - gait.leapAt) / 0.14
        if (p >= 1) gait.leapAt = null
        else {
          dy -= 0.1 * arc(p) * legLength
          toe = Math.max(toe, p)
        }
      }
      if (gait.landAt !== null) {
        // Landing: through the knees and back up.
        const p = (time - gait.landAt) / 0.22
        if (p >= 1) gait.landAt = null
        else {
          dy -= 0.14 * arc(p) * (1 - 0.4 * p) * legLength
          overlay('chest', X, 0.12 * arc(p))
        }
      }
      if (gait.bounceAt !== null) {
        // A bounce: squashed through the knees on contact, then stretched tall on the way up, claws
        // flung higher and wider for a big launch.
        const k = Math.min(2.5, gait.bounceK)
        const p = (time - gait.bounceAt) / (0.26 + 0.06 * k)
        if (p >= 1) gait.bounceAt = null
        else {
          const squash = arc(Math.min(1, p / 0.35))
          const stretch = p > 0.25 ? arc((p - 0.25) / 0.75) : 0
          dy += (-0.16 * squash + 0.05 * stretch) * Math.min(1.5, k) * legLength
          overlay('chest', X, 0.14 * squash - 0.08 * stretch * k)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(s * (0.6 + 0.15 * k), 0.8, 0.1), 0.5 * stretch * Math.min(1, 0.6 + 0.2 * k))
            overlay(`antenna${tag}`, X, 0.4 * squash - 0.2 * stretch)
          }
          mouthOpen = Math.max(mouthOpen, Math.min(0.84, (0.35 + 0.18 * k) * stretch))
          mouthGrin = Math.max(mouthGrin, 0.9 * stretch)
          bright = Math.max(bright, 0.4 * k * stretch)
          fanSpread += 0.1 * k * stretch
        }
      }
      if (gait.bonkAt !== null) {
        // A bonk: claws punched straight up, head back, eyes squeezed, a wince.
        const p = (time - gait.bonkAt) / 0.32
        if (p >= 1) gait.bonkAt = null
        else {
          const k = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8
          overlay('chest', X, -0.18 * k)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(s * 0.25, 1, 0.1), 0.9 * k)
            aim(`forearm${tag}`, aimAt.set(s * 0.05, 1, 0), 0.85 * k)
            overlay(`thumb${tag}`, Zaxis, s * 0.3 * k)
            overlay(`antenna${tag}`, X, 0.45 * k)
          }
          closed = Math.max(closed, 0.85 * k)
          squint = Math.max(squint, 0.6 * k)
          mouthOpen = Math.max(mouthOpen, 0.38 * k)
          mouthGrit = Math.max(mouthGrit, k)
          mouthRound = 0
          browKnit = Math.max(browKnit, 0.25 * k)
          dy -= 0.04 * k * legLength
        }
      }
      walk.w += ((walk.on ? 1 : 0) - walk.w) * (1 - Math.exp(-dt * 10))
      if (walk.w > 0.001) {
        // Walking: the velocity turned into the character's own space, so a crab facing the camera
        // steps sideways and one turned away steps forward. Each foot lifts and swings ahead in the
        // way of travel, then pushes back along the ground as fast as the body moves over it.
        const w = walk.w
        const yawNow = rig.root.rotation.y
        const c = Math.cos(yawNow)
        const sn = Math.sin(yawNow)
        if (walk.on) {
          const lx = walk.vx * c - walk.vz * sn
          const lz = walk.vx * sn + walk.vz * c
          walk.speed = Math.hypot(lx, lz)
          if (walk.speed > 1e-4) {
            walk.dirX = lx / walk.speed
            walk.dirZ = lz / walk.speed
          }
        }
        // Two gaits, blended by which way the body faces its travel. Facing the way it goes it walks
        // like a person: long, unhurried strides, heel down first and rolling off the toes, hips
        // swaying over the standing leg and turning with the stride, the chest turning against them,
        // claws swinging opposite the legs, head steady. Moving sideways it scuttles like a crab:
        // quick short steps, claws up and out, middle legs pattering.
        const ahead = Math.abs(walk.dirZ)
        const human = ahead * ahead * (3 - 2 * ahead)
        const crab = 1 - human
        const fwd = Math.sign(walk.dirZ || 1)
        // A person steps about twice a second, longer strides when faster; a crab takes quicker, shorter ones.
        const humanRate = Math.min(2.6, Math.max(1.5, walk.speed / (4 * 0.32 * legLength)))
        const crabRate = Math.min(3.4, Math.max(1.6, walk.speed / (0.48 * legLength)))
        const rate = humanRate * human + crabRate * crab
        // Each step's length is whatever keeps the planted foot still under the moving body.
        const reach = walk.speed / (4 * rate)
        walk.phase += dt * Math.PI * 2 * rate
        const ph = walk.phase
        for (const [tag, off] of [['L', 0], ['R', Math.PI]] as const) {
          const a = ph + off
          const ahead = Math.sin(a)
          const swing = Math.max(0, Math.cos(a))
          strideAt[tag].x += ahead * reach * walk.dirX * w
          strideAt[tag].z += ahead * reach * walk.dirZ * w
          // A person lifts the foot just enough to clear the ground, knee bending, and reaches the
          // heel out in front; the crab picks its feet up higher.
          strideLift[tag] = Math.max(strideLift[tag], (swing ** 1.4 * 0.1 * human + swing * 0.13 * crab) * legLength * w)
          // Heel strike (toes up) as the foot comes down in front, push off the toes as it leaves behind.
          strideToe[tag] += (0.42 * Math.max(0, -ahead) ** 3 - 0.24 * Math.max(0, ahead) ** 3 * fwd) * human * w
        }
        // Human: highest as the legs pass under the body, lowest as the heel strikes; weight over the
        // standing leg; hips turn with the stride and the chest turns back against them.
        dy += (-0.012 + 0.014 * Math.cos(2 * ph)) * legLength * w * human
        dx += -Math.cos(ph) * 0.018 * w * human
        overlay('pelvis', Yaxis, Math.sin(ph) * 0.12 * w * human * fwd)
        overlay('pelvis', Zaxis, Math.cos(ph) * 0.035 * w * human)
        overlay('chest', Yaxis, -Math.sin(ph) * 0.16 * w * human * fwd)
        overlay('chest', Zaxis, -Math.cos(ph) * 0.02 * w * human)
        overlay('chest', X, 0.045 * fwd * w * human)
        // Crab: a bob on every step and a lean into the way it goes.
        dy += (-0.025 + 0.03 * Math.abs(Math.cos(ph))) * legLength * w * crab
        overlay('chest', Zaxis, -walk.dirX * 0.06 * w * crab)
        overlay('pelvis', Zaxis, Math.sin(ph) * 0.04 * w * crab)
        for (const [tag, sd, off] of [['L', 1, Math.PI], ['R', -1, 0]] as const) {
          // Each claw swings forward with the opposite leg, elbow soft, hanging a little lower than at rest.
          const swingArm = Math.sin(ph + off) * fwd
          aim(`arm${tag}`, aimAt.set(sd * 0.32, -0.92, 0.42 * swingArm), 0.45 * w * human)
          aim(`forearm${tag}`, aimAt.set(sd * 0.12, -0.55, 0.6 + 0.35 * swingArm), 0.4 * w * human)
          overlay(`arm${tag}`, Zaxis, sd * 0.1 * w * crab)
          overlay(`antenna${tag}`, Zaxis, walk.dirX * 0.12 * w * crab)
          overlay(`antenna${tag}`, X, 0.08 * w * crab + 0.05 * w * human)
        }
        // The middle legs: pattering in a quick wave for the scuttle; tucked and just swaying when walking upright.
        for (const leg of sideLegs) {
          const step = Math.sin(ph * 2 - leg.k * 1.6 + (leg.s > 0 ? 0 : Math.PI))
          const sway = Math.sin(ph + leg.k * 0.5) * 0.04
          legPose(leg, (0.12 * step * crab + sway * human) * w, (0.12 * Math.max(0, step) * crab + 0.06 * human) * w, (0.08 * crab + 0.1 * human) * w, 0)
        }
        overlay('tail', X, (Math.sin(ph * 2) * 0.05 * crab + Math.sin(ph * 2) * 0.02 * human) * w)
        overlay('tail', Yaxis, Math.sin(ph) * 0.06 * human * w)
      }
      gait.fallW += ((gait.fall ? 1 : 0) - gait.fallW) * (1 - Math.exp(-dt * 8))
      if (gait.fallW > 0.001) {
        // Falling: claws windmill overhead, legs kick, eyes wide, a round open mouth.
        const w = gait.fallW
        wide = Math.max(wide, 0.8 * w)
        closed *= 1 - w
        mouthOpen = Math.max(mouthOpen, 0.75 * w)
        mouthRound = Math.max(mouthRound, w)
        browUp += 0.02 * w
        lift = Math.max(lift, 0.2 * legLength * w)
        for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
          const flail = Math.sin(time * 13 + (s > 0 ? 0 : Math.PI))
          aim(`arm${tag}`, aimAt.set(s * (0.7 + 0.2 * flail), 0.7 + 0.25 * flail, 0.15), 0.85 * w)
          aim(`forearm${tag}`, aimAt.set(s * 0.3, 1, 0.2 * flail), 0.6 * w)
          overlay(`thumb${tag}`, Zaxis, -s * 0.4 * w)
          overlay(`antenna${tag}`, X, -0.5 * w + Math.sin(time * 17 + s) * 0.15 * w)
        }
        for (const leg of sideLegs) legPose(leg, 0.25 * Math.sin(time * 15 + leg.k * 1.3 + leg.s), 0.3 * w, 0.2 * w, 0.1 * w)
        overlay('tail', X, -0.3 * w + Math.sin(time * 11) * 0.1 * w)
        fanSpread += 0.2 * w
      }
      if (gait.tumbleAt !== null || gait.dazed) {
        // A crash: eyes wide and a gasp, claws flung up, legs splayed, antennae whipping; then
        // held dazed (eyes half shut, mouth slack, brows up) until it runs again.
        const p = gait.tumbleAt === null ? 1 : (time - gait.tumbleAt) / 0.8
        if (p >= 1) gait.tumbleAt = null
        else {
          const k = arc(Math.min(1, p * 1.5))
          wide = Math.max(wide, 1 - p)
          closed = 0
          mouthOpen = Math.max(mouthOpen, 0.9 * k)
          mouthRound = 1
          browUp += 0.025 * k
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(s * 0.8, 0.6 + 0.2 * Math.sin(p * 24 + s), 0.1), 0.8 * k)
            overlay(`thumb${tag}`, Zaxis, -s * 0.5 * k)
            overlay(`antenna${tag}`, X, Math.sin(p * 30) * 0.25 * (1 - p))
          }
          for (const leg of sideLegs) legPose(leg, 0.2 * Math.sin(p * 20 + leg.k), 0.35 * k, 0.1 * k, 0)
          fanSpread += 0.18 * k
        }
        if (gait.dazed && gait.tumbleAt === null) {
          squint = Math.max(squint, 0.35)
          closed = Math.max(closed, 0.3)
          mouthOpen = Math.max(mouthOpen, 0.25)
          mouthRound = 0.6
          browUp += 0.01
          eyeYaw += Math.sin(time * 3) * 10
          eyePitch += Math.cos(time * 3) * 6
        }
      }
      if (reaction) {
        if (reaction.start === null) {
          reaction.start = time
          // Loose parts get flicked as it starts, toward the side it reacts to.
          const k = REACTION_KICK[reaction.kind]
          spring.kick(kickAt.set(reaction.side * 0.7 * k, -0.6 * k, 0.5 * k))
        }
        const p = (time - reaction.start) / REACTION_SECONDS[reaction.kind]
        if (p >= 1) {
          if (held) aimPose(held)
          held = null
          reaction = null
        } else if (reaction.kind === 'poke') {
          // A flinch: duck, jump, eyes wide, claws out, antennae shaking.
          // A startled little jump: a quick crouch, up off the toes, feet snatched in, a soft landing.
          const j = jump(p / 0.9, 0.09 / legLength, 0.12)
          dy += j.body * legLength
          lift = j.feet * legLength
          toe = j.toe * JUMP_TOE
          overlay('chest', X, 0.12 * j.lean)
          wide = arc(Math.min(p * 1.6, 1))
          closed = 0
          // A gasp: round open mouth, brows up.
          mouthOpen = 0.85 * arc(Math.min(p * 1.4, 1))
          mouthRound = 1
          browUp += 0.02 * arc(p)
          fanSpread += 0.1 * arc(p)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
            overlay(`arm${tag}`, Zaxis, s * 0.28 * arc(p))
            overlay(`thumb${tag}`, Zaxis, -s * 0.45 * arc(p))
            overlay(`antenna${tag}`, X, Math.sin(p * 26) * 0.16 * (1 - p))
          }
          // The middle legs snatch in under the body and ease back out.
          const tuck = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85
          for (const leg of sideLegs) legPose(leg, 0, 0.3 * tuck, 0.4 * tuck, 0.2 * tuck)
        } else if (reaction.kind === 'snap') {
          const s = reaction.side
          const tag = s === 1 ? 'L' : 'R'
          overlay(`thumb${tag}`, Zaxis, -s * snapping(p, 2))
          overlay(`claw${tag}`, Zaxis, s * Math.sin(p * 30) * 0.05 * (1 - p))
          overlay(`forearm${tag}`, X, -0.12 * arc(p))
          eyeYaw += s * 14 * arc(p)
          // Concentrating on the snap: brows knit, teeth set.
          browKnit = 0.22 * arc(p)
          browUp -= 0.005 * arc(p)
          // A wince on the snap itself.
          squint = 0.45 * Math.max(0, 1 - Math.abs(p - 0.3) / 0.25)
          mouthOpen = Math.max(mouthOpen, 0.34 * arc(p))
          mouthGrit = Math.max(mouthGrit, arc(p))
          mouthRound = 0
        } else if (reaction.kind === 'equip') {
          // Tries it on: a look down, a little bob and a turn each way to see it.
          dy -= 0.035 * hops(p, 2) * legLength
          overlay('chest', Yaxis, Math.sin(p * Math.PI * 2) * 0.14)
          overlay('pelvis', Yaxis, Math.sin(p * Math.PI * 2) * 0.06)
          eyePitch += 10 * arc(p)
          squint = 0.6 * arc(p)
          bright = 0.6 * arc(p)
          // Pleased with it: a small open smile and raised brows.
          mouthOpen = Math.max(mouthOpen, 0.4 * arc(p))
          mouthGrin = Math.max(mouthGrin, 0.85 * arc(p))
          mouthRound = 0
          browUp += 0.012 * arc(p)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) overlay(`arm${tag}`, Zaxis, s * 0.12 * arc(p))
        } else if (reaction.kind === 'doubletake') {
          // A double take: a glance at the thing, a casual look away, then the eyes and head snap
          // back to it, eyes wide, the body jolting back with a little hop and the antennae flicking up.
          const s = reaction.side
          const glance = p < 0.32 ? arc(p / 0.32) : 0
          const take = p >= 0.42 ? holdCurve((p - 0.42) / 0.58, 0.09, 0.45) : 0
          const jolt = p >= 0.42 ? arc(Math.min(1, (p - 0.42) / 0.16)) : 0
          eyeYaw += s * (16 * glance + 24 * take)
          overlay('chest', Yaxis, s * (0.05 * glance + 0.2 * take))
          overlay('chest', X, -0.1 * jolt)
          dy += 0.03 * jolt * legLength
          wide = Math.max(wide, take)
          if (take > 0.2) closed = 0
          browUp += 0.024 * take
          mouthOpen = Math.max(mouthOpen, 0.3 * take)
          mouthRound = Math.max(mouthRound, 0.8 * take)
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            overlay(`antenna${tag}`, X, -0.35 * jolt)
            overlay(`arm${tag}`, Zaxis, sd * 0.12 * jolt)
          }
        } else if (reaction.kind === 'jawdrop') {
          // The jaw falls open and stays there, eyes wide, the body sagging back, claws going slack.
          const k = holdCurve(p, 0.12, 0.2)
          mouthOpen = Math.max(mouthOpen, 1.25 * k)
          mouthRound = Math.max(mouthRound, 0.55)
          wide = Math.max(wide, 0.9 * k)
          closed *= 1 - k
          browUp += 0.026 * k
          overlay('chest', X, -0.07 * k)
          dy -= 0.02 * k * legLength
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            overlay(`arm${tag}`, Zaxis, -sd * 0.08 * k)
            overlay(`thumb${tag}`, Zaxis, sd * 0.15 * k)
            // Antennae shoot up with the shock, then wilt as it sinks in.
            overlay(`antenna${tag}`, X, -0.3 * arc(Math.min(1, p * 2.5)) + 0.25 * k * Math.max(0, p - 0.4))
          }
        } else if (reaction.kind === 'sigh') {
          // A big breath in, then everything lets go: chest down, shoulders in, head hanging, lids
          // half shut, antennae drooping. It picks itself back up at the end.
          const inhale = p < 0.3 ? arc(p / 0.3) : 0
          const slump = holdCurve((p - 0.22) / 0.78, 0.25, 0.3)
          chest.scale.multiplyScalar(1 + 0.035 * inhale)
          overlay('chest', X, -0.06 * inhale + 0.17 * slump)
          dy += (0.012 * inhale - 0.06 * slump) * legLength
          browUp += 0.012 * inhale - 0.004 * slump
          closed = Math.max(closed, 0.5 * slump)
          // Air out through the mouth as it slumps.
          const out = p > 0.3 && p < 0.62 ? arc((p - 0.3) / 0.32) : 0
          mouthOpen = Math.max(mouthOpen, 0.28 * out)
          mouthRound = Math.max(mouthRound, out)
          eyePitch += 8 * slump
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            overlay(`arm${tag}`, Zaxis, sd * (0.06 * inhale - 0.14 * slump))
            overlay(`forearm${tag}`, X, 0.12 * slump)
            overlay(`antenna${tag}`, X, 0.45 * slump)
          }
          overlay('tail', X, -0.12 * slump)
        } else if (reaction.kind === 'laugh') {
          // Laughing: the head bobs on each "ha", the body bounces with it, eyes squeezed into a
          // smile, a wide open grin, claws hugging the belly a little.
          const k = holdCurve(p, 0.1, 0.25)
          const ha = Math.abs(Math.sin(p * Math.PI * 7))
          overlay('chest', X, (-0.06 + 0.08 * ha) * k)
          overlay('chest', Zaxis, Math.sin(p * Math.PI * 3.5) * 0.04 * k)
          dy += 0.018 * ha * k * legLength
          squint = Math.max(squint, 0.85 * k)
          bright = Math.max(bright, 0.7 * k)
          mouthOpen = Math.max(mouthOpen, (0.56 + 0.36 * ha) * k)
          mouthGrin = Math.max(mouthGrin, k)
          mouthRound = 0
          browUp += 0.014 * k
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            overlay(`arm${tag}`, Zaxis, -sd * 0.12 * k)
            overlay(`forearm${tag}`, X, -0.25 * k)
            overlay(`antenna${tag}`, X, Math.sin(p * 40 + sd) * 0.1 * k)
          }
          overlay('tail', X, Math.sin(p * 30) * 0.12 * k)
          fanSpread += 0.08 * k
        } else if (reaction.kind === 'recoil') {
          // Pulling away from something on one side: body leans and slides away from it, claws come
          // up between, eyes wide then wincing, teeth showing, antennae swept back.
          const s = reaction.side
          const k = holdCurve(p, 0.12, 0.5)
          dx -= s * 0.06 * k
          overlay('pelvis', Zaxis, s * 0.05 * k)
          overlay('chest', Zaxis, s * 0.08 * k)
          overlay('chest', Yaxis, -s * 0.12 * k)
          overlay('chest', X, -0.1 * k)
          wide = Math.max(wide, arc(Math.min(1, p * 3)))
          squint = Math.max(squint, 0.5 * k * Math.min(1, p * 3))
          browKnit = Math.max(browKnit, 0.18 * k)
          browUp += 0.01 * k
          mouthOpen = Math.max(mouthOpen, 0.36 * k)
          mouthGrit = Math.max(mouthGrit, k)
          mouthRound = 0
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(sd * 0.7 + s * 0.2, -0.2, 0.75), 0.45 * k)
            aim(`forearm${tag}`, aimAt.set(sd * 0.2 + s * 0.2, 0.75, 0.6), 0.55 * k)
            overlay(`thumb${tag}`, Zaxis, -sd * 0.35 * k)
            overlay(`antenna${tag}`, X, 0.4 * k)
          }
          for (const leg of sideLegs) legPose(leg, 0, 0.2 * k, 0.25 * k, 0.1 * k)
        } else if (reaction.kind === 'facepalm') {
          // One claw comes up to the eyes and the head drops into it, eyes shut, with a slow shake.
          const s = reaction.side
          const t = s === 1 ? 'L' : 'R'
          const k = holdCurve(p, 0.22, 0.22)
          aim(`arm${t}`, aimAt.set(s * 0.35, -0.15, 0.95), 0.85 * k)
          aim(`forearm${t}`, aimAt.set(-s * 0.55, 0.7, 0.45), 0.9 * k)
          aim(`claw${t}`, aimAt.set(-s * 0.45, 0.75, 0.3), 0.7 * k)
          const into = p > 0.15 ? holdCurve((p - 0.15) / 0.85, 0.2, 0.25) : 0
          overlay('chest', X, 0.13 * into)
          overlay('chest', Yaxis, Math.sin((p - 0.3) * Math.PI * 4) * 0.05 * into * (p > 0.3 ? 1 : 0))
          closed = Math.max(closed, into)
          browKnit = Math.max(browKnit, 0.2 * into)
          for (const [tag] of [['L', 1], ['R', -1]] as const) overlay(`antenna${tag}`, X, 0.3 * into)
        } else if (reaction.kind === 'stare') {
          // A flat stare into the camera: the head comes round to it (the eyes are already locked
          // on), lids heavy, everything else goes still, and one slow blink in the middle.
          const k = holdCurve(p, 0.18, 0.15)
          const turned = Math.atan2(Math.sin(rig.root.rotation.y), Math.cos(rig.root.rotation.y))
          overlay('chest', Yaxis, -Math.max(-0.6, Math.min(0.6, turned)) * 0.7 * k)
          const slow = p > 0.5 && p < 0.68 ? Math.sin(((p - 0.5) / 0.18) * Math.PI) : 0
          closed = Math.max(closed * (1 - k), 0.42 * k, slow)
          browUp -= 0.004 * k
          dy -= 0.006 * k * legLength
        } else if (reaction.kind === 'eyeroll') {
          // The eyes go up and all the way round, the head lolling after them, then a flat look back.
          const s = reaction.side
          const k = holdCurve(p, 0.14, 0.2)
          const round = Math.min(1, Math.max(0, (p - 0.08) / 0.66))
          const at = Math.PI * (1 - round)
          eyeYaw += s * Math.cos(at) * 26 * k
          eyePitch -= 32 * Math.sin(at) * k
          bright = Math.max(bright, 0.5 * Math.sin(at) * k)
          overlay('chest', Zaxis, -s * Math.cos(at) * 0.07 * k)
          overlay('chest', X, -0.08 * Math.sin(at) * k + 0.05 * holdCurve((p - 0.6) / 0.4, 0.3, 0.5))
          closed = Math.max(closed * (1 - k), 0.16 * k)
          browUp += 0.012 * Math.sin(at) * k
          for (const tag of ['L', 'R'] as const) overlay(`antenna${tag}`, X, 0.22 * k)
        } else if (reaction.kind === 'gasp') {
          // A sharp breath in: chest up, claw to the shell, everything held, then let out.
          const s = reaction.side
          const t = s === 1 ? 'L' : 'R'
          const k = holdCurve(p, 0.09, 0.32)
          chest.scale.multiplyScalar(1 + 0.045 * k)
          overlay('chest', X, -0.13 * k)
          dy += 0.03 * k * legLength
          toe = Math.max(toe, 0.1 * k)
          wide = Math.max(wide, k)
          closed *= 1 - k
          browUp += 0.026 * k
          mouthOpen = Math.max(mouthOpen, 0.78 * k)
          mouthRound = Math.max(mouthRound, 0.9 * k)
          aim(`arm${t}`, aimAt.set(s * 0.55, -0.5, 0.75), 0.75 * k)
          aim(`forearm${t}`, aimAt.set(-s * 0.45, 0.3, 0.75), 0.85 * k)
          for (const tag of ['L', 'R'] as const) overlay(`antenna${tag}`, X, -0.34 * k)
          fanSpread += 0.1 * k
        } else if (reaction.kind === 'sideeye') {
          // Only the eyes move: the head stays turned a touch the other way, lids low, and holds it.
          const s = reaction.side
          const k = holdCurve(p, 0.13, 0.16)
          eyeYaw += s * 27 * k
          eyePitch += 2 * k
          overlay('chest', Yaxis, -s * 0.1 * k)
          overlay('chest', X, 0.03 * k)
          closed = Math.max(closed * (1 - k), 0.3 * k)
          browKnit = Math.max(browKnit, 0.05 * k)
        } else if (reaction.kind === 'leanin') {
          // Leaning toward the lens to see better, or to share something it should not.
          const k = holdCurve(p, 0.2, 0.26)
          overlay('pelvis', X, 0.12 * k)
          overlay('chest', X, 0.17 * k)
          dy -= 0.05 * k * legLength
          eyePitch -= 7 * k
          wide = Math.max(wide, 0.3 * k)
          browUp += 0.012 * k
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            overlay(`arm${tag}`, X, 0.12 * k)
            overlay(`arm${tag}`, Zaxis, sd * 0.05 * k)
            overlay(`antenna${tag}`, X, -0.2 * k)
          }
        } else if (reaction.kind === 'cringe') {
          // Second-hand embarrassment: claws drawn in, teeth set, eyes screwed up, head turning away.
          const s = reaction.side
          const k = holdCurve(p, 0.16, 0.34)
          const shudder = Math.sin(p * 46) * 0.014 * k * (1 - p)
          overlay('chest', Yaxis, -s * 0.16 * k + shudder)
          overlay('chest', Zaxis, s * 0.07 * k)
          overlay('chest', X, -0.06 * k)
          dy -= 0.05 * k * legLength
          squint = Math.max(squint, 0.9 * k)
          closed = Math.max(closed, 0.34 * k)
          browKnit = Math.max(browKnit, 0.2 * k)
          browUp += 0.006 * k
          mouthOpen = Math.max(mouthOpen, 0.42 * k)
          mouthGrit = Math.max(mouthGrit, k)
          mouthRound = 0
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            aim(`arm${tag}`, aimAt.set(sd * 0.6, -0.6, 0.55), 0.6 * k)
            aim(`forearm${tag}`, aimAt.set(sd * 0.05, 0.6, 0.8), 0.65 * k)
            overlay(`antenna${tag}`, X, 0.42 * k)
          }
          for (const leg of sideLegs) legPose(leg, 0, 0.22 * k, 0.3 * k, 0.12 * k)
        } else if (reaction.kind === 'twirl') {
          // Joyous fast-spin leap: quick crouch, spring high into the air, claws flung wide & pumping,
          // middle legs fluttering, happy feet kicking, beaming smile and bright smiling eyes.
          const j = twirlJump(p, 0.24 / legLength, 0.18)
          dy += j.body * legLength
          lift = j.feet * legLength
          toe = j.toe * JUMP_TOE * 1.4
          const airborne = p > 0.14 && p < 0.72 ? holdCurve((p - 0.14) / 0.58, 0.16, 0.24) : 0
          const joy = holdCurve(p, 0.08, 0.16)
          const armsUp = holdCurve(p, 0.12, 0.22)
          const smile = holdCurve(p, 0.06, 0.12)
          overlay('chest', X, 0.16 * j.lean - 0.12 * airborne)
          overlay('chest', Zaxis, reaction.side * 0.08 * airborne + Math.sin(p * Math.PI * 6) * 0.03 * joy)
          overlay('pelvis', Zaxis, -reaction.side * 0.05 * airborne)
          for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
            if (j.lean > 0) overlay(`arm${tag}`, Zaxis, sd * 0.16 * j.lean)
            const pump = Math.sin(p * Math.PI * 8 + (sd > 0 ? 0 : Math.PI * 0.4))
            if (armsUp > 0.001) {
              aim(`arm${tag}`, aimAt.set(sd * 0.96, 0.44 + 0.1 * pump, 0.22), 0.82 * armsUp)
              aim(`forearm${tag}`, aimAt.set(sd * 0.56, 0.8, 0.24), 0.78 * armsUp)
              overlay(`thumb${tag}`, Zaxis, -sd * (0.45 + 0.12 * Math.max(0, pump)) * armsUp)
            }
            overlay(`antenna${tag}`, X, -0.22 * airborne + Math.sin(p * 32 + sd) * 0.08 * joy)
          }
          if (airborne > 0.05) {
            const kick = Math.sin(p * Math.PI * 10)
            strideLift.L = Math.max(0, kick) * 0.07 * legLength * airborne
            strideLift.R = Math.max(0, -kick) * 0.07 * legLength * airborne
            strideAt.L.z = kick * 0.06 * legLength * airborne
            strideAt.R.z = -kick * 0.06 * legLength * airborne
          }
          for (const leg of sideLegs) {
            const flutter = Math.sin(p * 42 - leg.k * 1.4 + (leg.s > 0 ? 0 : Math.PI))
            legPose(leg, 0.16 * flutter * joy, (0.18 + 0.14 * Math.max(0, flutter)) * joy, 0.24 * airborne + 0.1 * joy, 0.12 * airborne)
          }
          overlay('tail', X, -0.18 * airborne + Math.sin(p * 26) * 0.18 * joy)
          fanSpread += 0.16 * joy
          fanCurl = joy
          bright = Math.max(bright, 0.75 * smile)
          mouthOpen = Math.max(mouthOpen, (0.86 + 0.08 * Math.abs(Math.sin(p * Math.PI * 4))) * smile)
          mouthGrin = Math.max(mouthGrin, smile)
          mouthRound = 0
          browUp += 0.014 * smile
          eyePitch -= 8 * airborne
          closed *= 1 - smile
        } else {
          // Celebrate: claws up and two jumps.
          // Two real jumps: crouch, spring off the toes, tuck, land on bent knees.
          const j = jump((p * 2) % 1, 0.11 / legLength)
          dy += j.body * legLength
          lift = j.feet * legLength
          toe = j.toe * JUMP_TOE
          overlay('chest', X, 0.14 * j.lean)
          for (const [tag, s] of [['L', 1], ['R', -1]] as const) overlay(`arm${tag}`, Zaxis, s * 0.18 * j.lean)
          overlay('tail', X, Math.sin(p * 22) * 0.2)
          // A big open cheer, held for most of it, with happy eyes: lids up, cheeks pushing the
          // lower lids into a smile.
          const held = Math.min(1, p * 6, (1 - p) * 5)
          squint = held
          bright = held
          mouthOpen = Math.max(mouthOpen, 0.88 * held)
          mouthGrin = Math.max(mouthGrin, held)
          browUp += 0.016 * held
          fanSpread += 0.14 * held
          fanCurl = held
          // A happy scuttle: the middle legs patter in a quick wave, front to back.
          for (const leg of sideLegs) {
            const step = Math.sin(p * 46 - leg.k * 1.6 + (leg.s > 0 ? 0 : Math.PI))
            legPose(leg, 0.16 * step * held, 0.14 * Math.max(0, step) * held, 0.1 * held, 0)
          }
        }
      }
      // Talking gestures: each plays once on its own clock, over the pose and the idle motion.
      if (gestures.length) {
        gestures = gestures.filter((g) => g.start === null || time - g.start < g.seconds)
        for (const g of gestures) {
          if (g.start === null) g.start = time
          const p = (time - g.start) / g.seconds
          const a = g.amount * (reaction ? 0.3 : 1)
          const tagOf = (s: number) => (s === 1 ? 'L' : 'R')
          // Most gestures wind up a touch the other way first, hit, and settle out slowly.
          const hit = gestureCurve(p)
          if (g.kind === 'beat') {
            // The claw comes up in front and chops down on the word; the head dips with it.
            const t = tagOf(g.side)
            aim(`arm${t}`, aimAt.set(g.side * 0.7, -0.5, 0.6), 0.4 * a * hit)
            aim(`forearm${t}`, aimAt.set(g.side * 0.35, 0.4, 1), 0.75 * a * hit)
            overlay(`thumb${t}`, Zaxis, -g.side * 0.25 * a * arc(p))
            overlay('chest', X, 0.05 * a * arc(Math.min(1, p * 1.6)))
            browUp += 0.008 * a * hit
          } else if (g.kind === 'open') {
            // Both claws open out to the sides, pincers apart: "here is the whole idea".
            for (const s of [1, -1] as const) {
              const t = tagOf(s)
              aim(`arm${t}`, aimAt.set(s, -0.15, 0.35), 0.45 * a * hit)
              aim(`forearm${t}`, aimAt.set(s * 0.75, 0.3, 0.6), 0.5 * a * hit)
              overlay(`thumb${t}`, Zaxis, -s * 0.4 * a * hit)
            }
            overlay('chest', X, -0.04 * a * hit)
            browUp += 0.012 * a * hit
          } else if (g.kind === 'offer') {
            // One claw comes forward, open, toward whoever is listening.
            const t = tagOf(g.side)
            aim(`arm${t}`, aimAt.set(g.side * 0.45, -0.35, 1), 0.65 * a * hit)
            aim(`forearm${t}`, aimAt.set(g.side * 0.25, 0.05, 1), 0.75 * a * hit)
            overlay(`thumb${t}`, Zaxis, -g.side * 0.45 * a * hit)
            overlay('chest', Yaxis, g.side * 0.08 * a * hit)
            overlay('chest', X, 0.04 * a * hit)
          } else if (g.kind === 'tilt') {
            // A questioning tilt of the head, one brow up.
            overlay('chest', Zaxis, g.side * 0.1 * a * hit)
            overlay(`antenna${tagOf(g.side)}`, X, -0.08 * a * hit)
            browUp += 0.014 * a * hit
          } else if (g.kind === 'nod') {
            // Two small nods, the second smaller.
            overlay('chest', X, 0.08 * a * Math.abs(Math.sin(p * Math.PI * 2)) * (1 - 0.45 * Math.floor(p * 2)))
            dy -= 0.012 * a * arc(p) * legLength
          } else if (g.kind === 'point') {
            // A claw straight out at someone on that side, the body turning a little behind it.
            const t = tagOf(g.side)
            aim(`arm${t}`, aimAt.set(g.side * 0.8, 0.02, 0.6), 0.8 * a * hit)
            aim(`forearm${t}`, aimAt.set(g.side * 0.85, 0.08, 0.5), 0.85 * a * hit)
            aim(`claw${t}`, aimAt.set(g.side * 0.9, 0.1, 0.4), 0.7 * a * hit)
            overlay('chest', Yaxis, g.side * 0.1 * a * hit)
            browUp += 0.008 * a * hit
          } else if (g.kind === 'jab') {
            // A claw jabbed at the viewer: "you".
            const t = tagOf(g.side)
            aim(`arm${t}`, aimAt.set(g.side * 0.35, -0.05, 1), 0.8 * a * hit)
            aim(`forearm${t}`, aimAt.set(g.side * 0.1, 0.1, 1), 0.85 * a * hit)
            overlay('chest', X, 0.06 * a * hit)
            overlay('chest', Yaxis, g.side * 0.06 * a * hit)
          } else if (g.kind === 'headshake') {
            // "No": the head turns side to side, three times, smaller each time, brows set.
            const fade = 1 - p
            overlay('chest', Yaxis, Math.sin(p * Math.PI * 6) * 0.11 * a * fade * Math.min(1, p * 8))
            browKnit = Math.max(browKnit, 0.12 * a * arc(p))
            squint = Math.max(squint, 0.25 * a * arc(p))
          } else if (g.kind === 'stop') {
            // "Stop right there": one claw up in front, flat toward whoever it stops; the body leans back.
            const t = tagOf(g.side)
            aim(`arm${t}`, aimAt.set(g.side * 0.55, -0.15, 0.85), 0.75 * a * hit)
            aim(`forearm${t}`, aimAt.set(g.side * 0.2, 1, 0.35), 0.85 * a * hit)
            overlay(`thumb${t}`, Zaxis, -g.side * 0.5 * a * hit)
            overlay('chest', X, -0.06 * a * hit)
            browKnit = Math.max(browKnit, 0.1 * a * hit)
          } else if (g.kind === 'clap') {
            // Both claws come together in front and clack twice.
            const k = arc(Math.min(1, p * 1.25)) ** 0.6
            const clack = Math.abs(Math.sin(p * Math.PI * 4))
            for (const s of [1, -1] as const) {
              const t = tagOf(s)
              aim(`arm${t}`, aimAt.set(s * 0.55, -0.45, 0.7), 0.6 * a * k)
              aim(`forearm${t}`, aimAt.set(s * (0.25 - 0.2 * (1 - clack)), 0.25, 1), 0.75 * a * k)
              overlay(`thumb${t}`, Zaxis, -s * 0.35 * a * k * clack)
            }
            bright = Math.max(bright, 0.4 * a * k)
          } else if (g.kind === 'wave') {
            // A wave: claw up beside the head, rocking side to side.
            const t = tagOf(g.side)
            const k = holdCurve(p, 0.18, 0.2)
            aim(`arm${t}`, aimAt.set(g.side * 0.9, 0.4, 0.15), 0.8 * a * k)
            aim(`forearm${t}`, aimAt.set(g.side * (0.15 + 0.35 * Math.sin(p * Math.PI * 6)), 1, 0.15), 0.85 * a * k)
            overlay(`thumb${t}`, Zaxis, -g.side * 0.45 * a * k)
            overlay('chest', Zaxis, -g.side * 0.04 * a * k)
            bright = Math.max(bright, 0.3 * a * k)
          } else if (g.kind === 'shrug') {
            // "Who knows?": both claws turn up and out, the head tips over, brows up.
            const k = holdCurve(p, 0.26, 0.4)
            for (const s of [1, -1] as const) {
              const t = tagOf(s)
              aim(`arm${t}`, aimAt.set(s * 0.72, -0.5, 0.42), 0.6 * a * k)
              aim(`forearm${t}`, aimAt.set(s * 0.72, 0.5, 0.5), 0.75 * a * k)
              overlay(`thumb${t}`, Zaxis, -s * 0.5 * a * k)
            }
            overlay('chest', Zaxis, g.side * 0.09 * a * k)
            overlay('chest', X, -0.04 * a * k)
            dy += 0.014 * a * k * legLength
            browUp += 0.018 * a * k
          } else if (g.kind === 'me') {
            // A claw to its own chest: "me?"
            const t = tagOf(g.side)
            const k = holdCurve(p, 0.26, 0.36)
            aim(`arm${t}`, aimAt.set(g.side * 0.6, -0.55, 0.65), 0.7 * a * k)
            aim(`forearm${t}`, aimAt.set(-g.side * 0.5, 0.18, 0.8), 0.85 * a * k)
            overlay('chest', X, -0.05 * a * k)
            overlay('chest', Yaxis, -g.side * 0.05 * a * k)
            browUp += 0.01 * a * k
          } else if (g.kind === 'chin') {
            // Thinking: a claw comes up under the chin and the head settles onto it.
            const t = tagOf(g.side)
            const k = holdCurve(p, 0.2, 0.22)
            aim(`arm${t}`, aimAt.set(g.side * 0.5, -0.55, 0.75), 0.75 * a * k)
            aim(`forearm${t}`, aimAt.set(-g.side * 0.12, 0.7, 0.8), 0.85 * a * k)
            overlay(`thumb${t}`, Zaxis, -g.side * (0.12 + 0.12 * Math.sin(p * 20)) * a * k)
            overlay('chest', Zaxis, g.side * 0.07 * a * k)
            eyePitch -= 9 * a * k
            eyeYaw -= g.side * 8 * a * k
            squint = Math.max(squint, 0.3 * a * k)
          } else if (g.kind === 'dismiss') {
            // "Whatever": the claw flips up and is thrown away to the side, the head turning off with it.
            const t = tagOf(g.side)
            const k = holdCurve(p, 0.2, 0.35)
            const flick = Math.min(1, Math.max(0, (p - 0.18) / 0.22))
            const out = flick * flick * (3 - 2 * flick)
            aim(`arm${t}`, aimAt.set(g.side * (0.5 + 0.4 * out), -0.45, 0.65 - 0.3 * out), 0.65 * a * k)
            aim(`forearm${t}`, aimAt.set(g.side * (0.1 + 0.85 * out), 0.75 - 0.7 * out, 0.7), 0.85 * a * k)
            overlay(`thumb${t}`, Zaxis, -g.side * 0.35 * a * k * out)
            overlay('chest', Yaxis, -g.side * 0.09 * a * k * out)
            closed = Math.max(closed, 0.3 * a * k * out)
          } else if (g.kind === 'whisper') {
            // An aside: the body leans over to that side and a claw goes up beside the mouth.
            const t = tagOf(g.side)
            const k = holdCurve(p, 0.17, 0.2)
            dx += g.side * 0.05 * a * k
            overlay('pelvis', Zaxis, -g.side * 0.05 * a * k)
            overlay('chest', Zaxis, -g.side * 0.12 * a * k)
            overlay('chest', X, 0.07 * a * k)
            aim(`arm${t}`, aimAt.set(g.side * 0.8, -0.25, 0.65), 0.75 * a * k)
            aim(`forearm${t}`, aimAt.set(g.side * 0.1, 0.8, 0.75), 0.85 * a * k)
            squint = Math.max(squint, 0.35 * a * k)
          } else if (g.kind === 'pump') {
            // "Yes!": the claw goes up and is yanked down, the knees giving with it.
            const t = tagOf(g.side)
            const k = holdCurve(p, 0.16, 0.36)
            const pull = p < 0.18 ? 0 : arc(Math.min(1, (p - 0.18) / 0.5))
            aim(`arm${t}`, aimAt.set(g.side * 0.75, -0.1 - 0.6 * pull, 0.55), 0.75 * a * k)
            aim(`forearm${t}`, aimAt.set(g.side * 0.3, 1 - 0.35 * pull, 0.4 + 0.3 * pull), 0.85 * a * k)
            dy -= 0.05 * a * pull * legLength
            overlay('chest', X, 0.08 * a * pull)
            bright = Math.max(bright, 0.4 * a * k)
          } else {
            // Weight onto one leg: hips slide over and roll, the chest leans back the other way.
            const w = arc(p) ** 0.7
            dx += g.side * 0.035 * a * w
            overlay('pelvis', Zaxis, -g.side * 0.05 * a * w)
            overlay('chest', Zaxis, g.side * 0.07 * a * w)
            for (const s of [1, -1] as const) overlay(`arm${tagOf(s)}`, Zaxis, s * 0.05 * a * w)
          }
        }
      }
      if (avoiding) {
        // The head finds a new angle with every stressed word while it talks, and now and then while
        // it listens, and springs over to it.
        const speaking = talk > 0.02 || Boolean(talkMouth)
        const landed = talkAccent > 0.6 && head.accent <= 0.6
        head.accent = talkAccent
        if (time >= head.next || (landed && time > head.next - 1.5)) {
          const n = ++head.n + castIndex * 17
          const size = (speaking ? 1 : 0.5) * (reaction ? 0.3 : 1) * (0.75 + 9 * m.tilt)
          head.toYaw = (jitter(n + 0.11) - 0.5) * 0.15 * size
          head.toPitch = (jitter(n + 0.37) - 0.55) * 0.09 * size
          head.toRoll = (jitter(n + 0.59) - 0.5) * 0.14 * size
          head.next = time + (speaking ? 0.7 + 0.9 * jitter(n + 0.83) : 1.6 + 2.2 * jitter(n + 0.83))
        }
        const steps = Math.max(1, Math.ceil(dt / 0.02))
        for (let i = 0; i < steps; i++) {
          const h = dt / steps
          head.vYaw += ((head.toYaw - head.yaw) * 70 - head.vYaw * 11.5) * h
          head.vPitch += ((head.toPitch - head.pitch) * 70 - head.vPitch * 11.5) * h
          head.vRoll += ((head.toRoll - head.roll) * 70 - head.vRoll * 11.5) * h
          head.yaw += head.vYaw * h
          head.pitch += head.vPitch * h
          head.roll += head.vRoll * h
        }
        const loose = 1 - dance.w
        overlay('chest', Yaxis, head.yaw * loose)
        overlay('chest', X, head.pitch * loose)
        overlay('chest', Zaxis, head.roll * loose)
        // A breath in before it speaks: the shell lifts and the brows with it.
        if (talkBreath > 0) {
          chest.scale.multiplyScalar(1 + 0.022 * talkBreath)
          overlay('chest', X, -0.035 * talkBreath)
          browUp += 0.005 * talkBreath
        }
        // Turning on the spot: the chest is already round there while the feet step after it.
        turning.w += ((Math.abs(turning.left) > 0.06 ? 1 : 0) - turning.w) * (1 - Math.exp(-dt * 16))
        if (turning.w > 0.01) {
          overlay('chest', Yaxis, Math.max(-0.42, Math.min(0.42, turning.left * 0.42)))
          turning.phase += dt * Math.PI * 2 * 2.4
          const step = Math.sin(turning.phase)
          strideLift.L = Math.max(strideLift.L, Math.max(0, step) * 0.09 * legLength * turning.w)
          strideLift.R = Math.max(strideLift.R, Math.max(0, -step) * 0.09 * legLength * turning.w)
          dy -= 0.018 * legLength * turning.w
        } else turning.phase = 0
      }
      arms.w += ((arms.on ? 1 : 0) - arms.w) * (1 - Math.exp(-dt * 14))
      if (arms.w > 0.005) {
        arms.start ??= time
        const p = (time - arms.start) / arms.seconds
        for (const tag of ['L', 'R'] as const) {
          for (const [name, late] of [['upper', 0], ['lower', 0.14]] as const) {
            // The forearm trails the upper arm, so the claw whips through at the end of the move.
            const part = arms[tag][name]
            const k = poseEase(Math.min(1, Math.max(0, (p - late) / (1 - late))))
            part.now.lerpVectors(part.from, part.to, k)
            // Swinging between opposite directions passes round in front of the body, not through it.
            part.now.z += 0.35 * arc(k) * Math.min(1, part.from.distanceTo(part.to) / 1.6)
          }
          const give = arms.w * (reaction ? 0.35 : 1)
          aim(`arm${tag}`, aimAt.copy(arms[tag].upper.now), 0.94 * give)
          aim(`forearm${tag}`, aimAt.copy(arms[tag].lower.now), 0.94 * give)
          aim(`claw${tag}`, aimAt.copy(arms[tag].lower.now), 0.6 * give)
        }
      }
      dance.w += ((dance.on ? dance.amount : 0) - dance.w) * (1 - Math.exp(-dt * 9))
      if (dance.w > 0.005) {
        // The groove under everything else: knees give on the beat, hips swap, shoulders answer.
        const w = dance.w
        const { down, hip } = groovePulse(dance.beat)
        const sink = dance.style === 'stomp' ? 0.12 : dance.style === 'sway' ? 0.045 : 0.085
        const swing = dance.style === 'sway' ? 1.5 : dance.style === 'stomp' ? 0.6 : 1
        dy -= sink * down * legLength * w
        dx += hip * 0.05 * swing * w
        overlay('pelvis', Zaxis, -hip * 0.1 * swing * w)
        overlay('pelvis', Yaxis, hip * 0.08 * swing * w)
        overlay('chest', Zaxis, hip * 0.09 * swing * w)
        overlay('chest', Yaxis, -hip * 0.1 * swing * w)
        overlay('chest', X, (0.09 * down - 0.03) * w)
        for (const [tag, sd] of [['L', 1], ['R', -1]] as const) {
          // The shoulder on the standing side drops as the other lifts.
          overlay(`arm${tag}`, Zaxis, sd * hip * sd * 0.07 * w)
          overlay(`antenna${tag}`, X, 0.16 * down * w)
          // The free heel peels off the floor between beats.
          const free = Math.max(0, -hip * sd)
          strideLift[tag] = Math.max(strideLift[tag], free * (1 - down) * 0.05 * legLength * w)
        }
        for (const leg of sideLegs) legPose(leg, hip * leg.s * 0.1 * w, 0.14 * down * w, 0.08 * down * w, 0)
        overlay('tail', Yaxis, -hip * 0.14 * w)
        fanSpread += 0.06 * down * w
      }
      // The face's own antennae, mouth and bright eyes; its mouth only while the character is quiet,
      // so speech is never held open.
      if (faceNow.antennae) for (const tag of ['L', 'R'] as const) overlay(`antenna${tag}`, X, faceNow.antennae)
      bright = Math.max(bright, faceNow.bright)
      // Speaking: the head nods a touch on the louder syllables and the brows ride up with
      // emphasis; the chest drifts as the sentence goes on, so a long line never freezes.
      if (talk > 0.02 || (talkShape && talkShape !== 'X') || talkMouth) {
        // A stressed word lands with a small dip of the head and a lift of the brows.
        overlay('chest', X, -0.03 * talk + (avoiding ? 0.06 : 0.035) * talkAccent)
        if (avoiding) dy -= 0.012 * talkAccent * legLength
        else overlay('chest', Yaxis, Math.sin(time * 1.7) * 0.03 * Math.min(1, talk * 2))
        browUp += 0.006 * talk + 0.014 * talkAccent
        // A wide-open vowel pushes the cheeks up, so the eyes narrow a touch with it.
        if (talkMouth) squint = Math.max(squint, 0.25 * Math.max(0, talkMouth.open - 0.6) / 0.6)
      }
      // Eyes squash a little as they blink and stretch when startled.
      squash = -0.1 * closed + 0.12 * wide - 0.07 * squint
      for (const l of lidBase) {
        const open = radOf(faceNow[l.tag].up)
        // Follow a vertical glance with the lids. Leave some room for
        // the pupil when the cheeks are already raised by the expression.
        const track = radOf(eyesNow.pitch) * 0.32
        const lift = Math.min(0.3, Math.max(0, radOf(faceNow[l.tag].lo - 12)))
        overlay(l.up.name, X, track - Math.max(0, 1.25 - open) * (0.5 * wide + 0.55 * bright))
        overlay(l.lo.name, X, track - lift * squint + 0.2 * wide)
        // Blend out roll as well as opening. Otherwise an angry or worried
        // expression leaves a triangular slit at the corner during the blink.
        l.up.quaternion.slerp(shutUp, closed)
        l.lo.quaternion.slerp(shutLo, closed)
      }
    }

    pelvisBone.position.set(pelvisRest.x + dx, pelvisRest.y + dy, pelvisRest.z)
    {
      // What the mouth is doing: a cartoon mouth shape while speaking, opening with the voice when
      // there is no shape, and a reaction's bigger mouth over either. A cheer is wide, a gasp is round.
      const want = mouthWant
      Object.assign(want, talkMouth ?? MOUTH_PARAMS[talkShape ?? 'X'])
      if (talkMouth) {
        // Drawn exactly as given: the track already has its in-betweens and holds.
      } else if (talkShape && talkShape !== 'X') {
        want.open *= 0.9 + 0.2 * talk
        want.speech = 1
      } else if (talk > 0.02 && talkShape !== 'X') Object.assign(want, { open: 0.3 + 0.75 * Math.sqrt(talk), width: 0.95, teethUp: 0.5, teethLo: 0 })
      // X denotes silence on the speech track. An actor keeps reacting
      // while the other character is talking, including on silent cuts.
      if (faceNow.mouth > 0.01 && talk < 0.02 && (!talkShape || talkShape === 'X') && !talkMouth) {
        if (faceNow.mouth > mouthOpen) {
          mouthRound = faceNow.round
          mouthGrin = Math.max(0, 1 - 1.6 * faceNow.round)
          mouthGrit = 0
        }
        mouthOpen = Math.max(mouthOpen, faceNow.mouth)
      }
      if (mouthOpen > want.open) {
        Object.assign(want, MOUTH_PARAMS.X)
        if (mouthGrit > 0.01 && mouthGrit >= mouthGrin) {
          want.open = mouthOpen
          want.width = 1.04
          want.grin = 0
          want.teethUp = 0.95 * mouthGrit
          want.teethLo = 0.95 * mouthGrit
        } else {
          want.open = mouthOpen * (1 + 0.35 * mouthRound)
          // Round gasps scale width with opening instead of flattening into a horizontal slot.
          const roundW = Math.max(0.24, 0.52 * Math.min(want.open, 1.05))
          const grinW = 1.12 + 0.12 * mouthGrin
          want.width = grinW * (1 - mouthRound) + roundW * mouthRound
          want.grin = mouthGrin * Math.max(0, 1 - 1.6 * mouthRound)
          want.teethUp = 0.85 * want.grin
        }
      }
      // Shapes change within a frame or two: snappy like a drawn mouth, never a one-frame flicker.
      blendMouth(mouthNow, want, idle && !talkMouth ? 1 - Math.exp(-dt * 40) : 1)
      placeMouth(mouthNow, faceNow.lips)
    }
    for (const b of brows) {
      const tag = b.s === 1 ? 'L' : 'R'
      b.bone.position.copy(b.rest)
      b.bone.position.y += browUp + faceNow[tag].browLift - faceBuilt[tag].browLift
      const tilt = radOf(faceNow[tag].browTilt - faceBuilt[tag].browTilt)
      if (browKnit || tilt) overlay(b.bone.name, Zaxis, b.s * (browKnit + tilt))
    }
    fan.forEach((name, i) => {
      const k = i - (fan.length - 1) / 2
      if (fanSpread) overlay(name, Zaxis, k * fanSpread)
      // The outer plates curl first and furthest, the middle one last.
      const curl = fanCurl * 0.32 * (Math.abs(k) / 2 + 0.25) + (idle ? Math.sin(time * 1.4 - Math.abs(k) * 0.7) * 0.03 : 0)
      if (curl) overlay(name, X, curl)
    })
    for (const e of eyeSockets) e.bone.scale.set(e.base.x * (1 - squash * 0.4), e.base.y * (1 + squash), e.base.z)
    // Feet stay stationary on turns, only moving for pose shifts, jumps, walks, and runs.
    for (const leg of legs) {
      const step = leg.tag === 'L' ? stepL : stepR
      // A stepping foot peels off heel first and sets down flat.
      const peel = step / legLength
      footAt.copy(leg.tag === 'L' ? extra.footL : extra.footR).add(strideAt[leg.tag])
      const stride = strideLift[leg.tag]
      solveLeg(
        leg,
        footAt,
        lift + step + stride,
        toe + Math.min((peel + stride / legLength) * 3, 0.35) * (walk.w > 0.2 ? 0 : 1) + strideToe[leg.tag],
      )
    }
    const aiming = idle && directedWeight > 0.001
    if (aiming) eyeYaw = Math.min(30, Math.max(-30, eyeYaw)) - directedWeight * face.restEyeYaw
    for (const l of lidBase) {
      if (eyeYaw) overlay(l.eye.name, Yaxis, radOf(eyeYaw))
      let pitch = radOf(eyePitch)
      if (aiming) {
        // Each eye sits on a different slope of the shell. Counter the
        // actual tilt after nods, leans and turns so a directed look stays
        // on its mark. Straight ahead meets our slightly raised camera.
        along.set(0, 0, 1).applyQuaternion(inRootQ(l.eye, boneQ))
        const elevation = Math.asin(Math.min(1, Math.max(-1, along.y)))
        pitch += directedWeight * Math.min(0.46, Math.max(-0.46, elevation - radOf(4)))
      }
      if (pitch) overlay(l.eye.name, X, pitch)
    }
    for (const l of lidBase) shadeEye(l.material, inv.copy(l.eye.quaternion).invert(), l.up.quaternion, l.lo.quaternion, faceNow.pupil)
    if (kickLater >= 0) {
      kickLater -= dt
      // A little down and to one side, varying from one pose change to the next.
      if (kickLater < 0) spring.kick(kickAt.set(Math.sin(time * 7.3) * 0.6, -1.1, 0.4).multiplyScalar(POSE_KICK))
    }
    spring.update(dt, idle)
    placeProps()
    rig.root.updateMatrixWorld(true)
    if (avoiding) {
      solveContacts(Math.max(dt, 1e-4))
      placeProps()
    }
    occluders.update()
  }

  const character: Character3D = {
    root: rig.root,
    rig,
    look,
    height: (built.height + stature.lift) * stature.scale,
    portrait: portraitFrame(rig, stature.scale, stature.lift),
    focusOf(slot) {
      const spec = FOCUS[slot]
      if (!spec) return null
      rig.root.updateMatrixWorld(true)
      const held = grips.find((g) => spec.on.includes(g.bone))
      if (held) {
        const centre = held.model.localToWorld(held.centre.clone())
        return {
          at: rig.root.worldToLocal(centre).multiplyScalar(stature.scale),
          size: Math.max(0.24, held.span * 1.32) * stature.scale,
          yaw: held.bone === 'clawL' ? 0.32 : -0.32,
        }
      }
      if (slot === 'head' || slot === 'antennae' || slot === 'face') {
        if (!closeUps.has(slot)) closeUps.set(slot, gearFrame(rig, gear.find((item) => item.slot === slot)))
        const frame = closeUps.get(slot)
        if (frame) {
          const at = rig.root.worldToLocal(frame.anchor.localToWorld(frame.centre.clone()))
          return { at: at.multiplyScalar(stature.scale), size: frame.size * stature.scale, yaw: spec.yaw }
        }
      }
      const sum = new Vector3()
      const p = new Vector3()
      let n = 0
      for (const name of spec.on) {
        const bone = rig.bones.get(name)
        const node = rig.sockets.get(name)?.node ?? bone
        if (!node) continue
        // The middle of what the bone carries (a whole claw, not its wrist), where it is now,
        // measured before the turn so a raised claw is framed where it is.
        const box = new Box3()
        if (bone) for (const child of bone.children) if (child instanceof Mesh) box.expandByObject(child)
        if (box.isEmpty()) node.getWorldPosition(p)
        else box.getCenter(p)
        rig.root.worldToLocal(p).multiplyScalar(stature.scale)
        sum.add(p)
        n++
      }
      if (!n) return null
      sum.divideScalar(n)
      return { at: sum, size: spec.size * stature.scale, yaw: spec.yaw }
    },
    setPose(next, immediate = false, seconds) {
      pose = next
      gait.dazed = false
      if (reaction && held && !immediate) held = next
      else {
        held = null
        if (immediate) reaction = null
        aimPose(next, immediate, seconds)
      }
    },
    repaint(next) {
      character.look = next
      repaintMaterials(materials, paint(next))
      growMaterials(materials, next.stage)
    },
    setTemperament(temperament) {
      mood = MOODS[temperament ?? 'calm']
    },
    lookAt(at, immediate = false) {
      pointer = at
      if (immediate) snapGaze = true
    },
    setSwim(on) {
      swim.on = on
      if (!on) swim.strokeAt = null
    },
    stroke() {
      if (swim.on) swim.strokeQueued = true
    },
    setRun(on, pace = 1) {
      gait.run = on
      gait.pace = Math.max(0.5, Math.min(2.5, pace))
      if (on) gait.dazed = false
    },
    setDuck(on) {
      gait.duck = on
    },
    setWalk(velocity) {
      walk.on = Boolean(velocity)
      if (velocity) {
        walk.vx = velocity.x
        walk.vz = velocity.z
      }
    },
    leap() {
      gait.air = true
      gait.duck = false
      gait.leapQueued = true
    },
    land() {
      if (!gait.air) return
      gait.air = false
      gait.landQueued = true
    },
    bounce(strength = 1) {
      gait.air = true
      gait.duck = false
      gait.fall = false
      gait.dazed = false
      gait.bounceK = Math.max(0.5, strength)
      gait.bounceQueued = true
    },
    setFall(on) {
      gait.fall = on
      if (on) gait.air = false
    },
    bonk() {
      gait.bonkQueued = true
    },
    tumble() {
      gait.run = false
      gait.air = false
      gait.fall = false
      gait.duck = false
      gait.dazed = true
      gait.tumbleQueued = true
    },
    setFace(name, immediate = false) {
      baseFace = faceOf(name)
      faceWant = baseFace
      if (immediate) blendFace(1)
    },
    react(kind, side = 1) {
      if (held) aimPose(held)
      held = null
      reaction = { kind, start: null, side }
      if (kind === 'celebrate' && pose !== 'cheer') {
        held = pose
        aimPose('cheer')
      }
    },
    setTurn(remaining) {
      turning.left = remaining
    },
    setArms(next, seconds = 0.3) {
      if (next) {
        for (const [tag, s] of [['L', 1], ['R', -1]] as const) {
          for (const name of ['upper', 'lower'] as const) {
            const part = arms[tag][name]
            const [x, y, z] = ARMS[next[tag]][name]
            part.to.set(s * x, y, z)
            part.from.copy(arms.w > 0.05 ? part.now : part.to)
          }
        }
        arms.start = null
        arms.seconds = Math.max(0.05, seconds)
      }
      arms.on = Boolean(next)
    },
    setGroove(groove) {
      dance.on = Boolean(groove)
      if (!groove) return
      dance.beat = groove.beat
      dance.amount = groove.amount ?? 1
      dance.style = groove.style ?? 'bounce'
    },
    setTalk(level, shape = null, mouth = null, accent = 0, breath = 0) {
      talkBreath = Math.min(1, Math.max(0, breath))
      talk = Math.min(1, Math.max(0, level))
      talkShape = shape
      talkMouth = mouth
      talkAccent = Math.min(1, Math.max(0, accent))
    },
    avoidContacts(on, others = []) {
      avoiding = on
      obstacles = others
      if (on && !body) {
        rig.root.updateMatrixWorld(true)
        body = bodySpheres(rig)
        body.update()
      }
    },
    settleContacts() {
      if (!avoiding) return
      solveContacts()
      placeProps()
      occluders.update()
    },
    contacts() {
      if (!body) {
        rig.root.updateMatrixWorld(true)
        body = bodySpheres(rig)
      }
      body.update()
      return body.spheres
    },
    gesture(kind, side = 1, amount = 1, seconds = GESTURE_SECONDS[kind]) {
      // A new gesture of the same kind takes over from one still playing.
      gestures = gestures.filter((g) => g.kind !== kind)
      gestures.push({ kind, side, amount, seconds, start: null })
    },
    boneOf(object) {
      // A skinned part (a bendy antenna, a joint's membrane) names the bone it belongs to.
      if (typeof object.userData.bone === 'string') return object.userData.bone
      for (let node: Object3D | null = object; node && node !== rig.root; node = node.parent) {
        if (rig.bones.get(node.name) === node) return node.name
      }
      return null
    },
    update,
    bake(renderer, options) {
      const ms = bakeOcclusion(renderer, rig.root, rig.bones, { key: `${shapeKey(character.look)}|${builtDetail}`, ...options })
      if (ms !== null) shadeWith(materials, occluders.spheres, occluders.liveCount, true)
      return ms
    },
    triangles() {
      let total = 0
      rig.root.traverse((mesh) => {
        if (mesh instanceof Mesh) total += (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3
      })
      return total
    },
    dispose() {
      for (const mesh of rig.meshes) {
        mesh.geometry.dispose()
        if (mesh instanceof SkinnedMesh) mesh.skeleton.dispose()
      }
      disposeMaterials(materials)
      dropDepth?.()
      for (const item of gear) item.dispose()
      rig.root.removeFromParent()
    },
  }
  update(0, 0, false)
  return character
}
