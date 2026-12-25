/**
 * Scripted animation: a timeline of camera moves, poses, reactions and speech that a manual stage
 * plays frame by frame. Content tooling renders it headlessly into video (scripts/animate-character.ts);
 * nothing in the app plays timelines. Framework free and DOM free apart from the stage it drives.
 */
import { PerspectiveCamera, Vector3 } from 'three'
import type { AvatarPose } from '../avatar/traits'
import type { Avatar3DLook } from './look'
import type { FaceName } from './faces'
import type { ArmShape, Gesture, Groove, Reaction } from './motion'
import { isMouthShape, speechMouthTrack } from './mouth-shapes'
import { buildSet, PLATE, type PlateCoverage, type SetArt, type SetName } from './sets'
import { frameShot, homeFraming, STAGE_FOV } from './camera'
import type { Stage } from './stage'
import type { SceneLightHint, StageLighting } from './stage-light'

export interface ShotSpec {
  zoom: number
  tilt: number
  azimuth?: number
  fov?: number
  roll?: number
}

/** Named camera setups, so scripts say "close" rather than numbers. */
export const SHOTS = {
  /** The whole figure, feet to antennae. */
  wide: { zoom: 1, tilt: 0.1 },
  /** Two or three characters side by side, all in frame. */
  two: { zoom: 0.5, tilt: 0.11 },
  /** Knees up: the everyday talking shot. */
  medium: { zoom: 1.35, tilt: 0.06 },
  /** Head and shoulders. */
  close: { zoom: 1.9, tilt: 0.05 },
  /** The face fills the frame: for one punchline, not a whole scene. */
  extreme: { zoom: 2.5, tilt: 0.03 },
  /** From below: the character looks big and sure of itself. */
  low: { zoom: 1.25, tilt: -0.1 },
  /** From above: the character looks small, or the viewer looks down at a problem. */
  high: { zoom: 1.3, tilt: 0.42 },
  /** Dynamic low-angle 3/4 hero framing for openers and verdicts. */
  'hero-low': { zoom: 1.48, tilt: -0.09, azimuth: 0.24, fov: 38, roll: -0.05 },
  /** Close wide-angle comedy lens for direct-to-camera confessions. */
  'wide-close': { zoom: 2.05, tilt: 0.04, azimuth: 0, fov: 44, roll: 0 },
  /** Three-quarter angle orbiting from viewer-left. */
  'angle-left': { zoom: 1.5, tilt: 0.05, azimuth: -0.34, fov: 32, roll: 0 },
  /** Three-quarter angle orbiting from viewer-right. */
  'angle-right': { zoom: 1.5, tilt: 0.05, azimuth: 0.34, fov: 32, roll: 0 },
  /** Slight Dutch tilt wide-close shot for chaotic takes and twists. */
  dutch: { zoom: 1.85, tilt: 0.02, azimuth: -0.16, fov: 40, roll: 0.09 },
  /** High-angle security/field-cam perspective. */
  security: { zoom: 1.45, tilt: 0.48, azimuth: 0.26, fov: 44, roll: -0.06 },
  /** Angled 3/4 two-shot for dynamic ensemble and desk openers. */
  'two-angled': { zoom: 0.64, tilt: 0.09, azimuth: 0.3, fov: 32, roll: 0 },
  /** Past the other character's shell to whoever is talking: orbits toward the listener (lesson.ts picks the side). */
  'over-shoulder': { zoom: 1.02, tilt: 0.09, azimuth: 0.54, fov: 34 },
  /** Down on the floor with a wide lens: small characters look enormous. */
  worm: { zoom: 1.12, tilt: -0.12, azimuth: 0.1, fov: 48 },
  /** Just the eyes, for one beat of a stare. */
  eyes: { zoom: 3, tilt: 0.02, fov: 22 },
} satisfies Record<string, ShotSpec>
export type ShotName = keyof typeof SHOTS

/**
 * How the camera gets to the shot: a cut, a slow glide, a push in or pull out across the scene, or
 * a crash zoom. The rest open on a cut and keep moving: `orbit` swings round the subject, `crane`
 * comes down from above, `drift` slides slowly past, and `dolly-zoom` widens the lens while it
 * closes in, so the subject holds still and the background falls away. `whip` does not cut: it
 * flicks over from the last shot in a fifth of a second.
 */
export const CAMERA_MOVES = ['cut', 'glide', 'push-in', 'pull-out', 'crash', 'orbit', 'crane', 'drift', 'whip', 'dolly-zoom'] as const
export type CameraMove = (typeof CAMERA_MOVES)[number]

export interface CameraCue {
  zoom: number
  tilt: number
  /** Sideways offset in world units: positive puts the character left of centre. */
  pan: number
  /** Vertical aim offset in world units: positive puts the character lower in the frame. */
  lift?: number
  /** Horizontal orbit around aim in radians (positive orbits toward viewer-right). */
  azimuth?: number
  /** Camera roll (Dutch tilt) in radians. */
  roll?: number
  /** Vertical field of view in degrees (default STAGE_FOV = 26). */
  fov?: number
  /** Depth aim coordinate in world units (default 0). */
  targetZ?: number
  /** How quickly the camera glides there (6 snappy, 1 a slow creep). */
  rate?: number
  /** Ease from this framing to zoom over the shot. Another camera cue interrupts the move. */
  dolly?: {
    fromZoom: number
    seconds: number
    /** Anything else that starts somewhere different and travels to this framing with the zoom. */
    from?: Partial<Record<Travelling, number>>
    /** `smooth` (default) starts and stops at rest, `out` starts fast and settles, `steady` never stops. */
    ease?: 'smooth' | 'out' | 'steady'
  }
  cut?: boolean
  /** Cast index the shot is on; close shots aim at that member's head (default 0). */
  subject?: number
}

/** The parts of a framing that can travel during a move, besides zoom. */
type Travelling = 'tilt' | 'pan' | 'lift' | 'azimuth' | 'roll' | 'fov' | 'targetZ'
const RESTING: Record<Travelling, number> = { tilt: 0, pan: 0, lift: 0, azimuth: 0, roll: 0, fov: STAGE_FOV, targetZ: 0 }

const moveEase = (t: number, ease: 'smooth' | 'out' | 'steady' = 'smooth') =>
  ease === 'steady' ? t : ease === 'out' ? 1 - (1 - t) ** 4 : t * t * (3 - 2 * t)

/** Interpolate distance, which is inversely proportional to zoom. Start and
 * settle at rest, with the same travel time at any playback frame rate. */
export function dollyZoom(camera: CameraCue, elapsed: number): number {
  if (!camera.dolly || camera.dolly.seconds <= 0) return camera.zoom
  const u = moveEase(Math.max(0, Math.min(1, elapsed / camera.dolly.seconds)), camera.dolly.ease)
  return 1 / ((1 - u) / camera.dolly.fromZoom + u / camera.zoom)
}

/** The whole framing at a moment of a move: zoom, and everything else the move carries. */
export function cameraAt(camera: CameraCue, elapsed: number): CameraCue {
  const { dolly } = camera
  if (!dolly) return camera
  const out: CameraCue = { ...camera, zoom: dollyZoom(camera, elapsed) }
  if (dolly.from) {
    const u = dolly.seconds <= 0 ? 1 : moveEase(Math.max(0, Math.min(1, elapsed / dolly.seconds)), dolly.ease)
    for (const key of Object.keys(dolly.from) as Travelling[]) {
      const to = camera[key] ?? RESTING[key]
      out[key] = dolly.from[key]! + (to - dolly.from[key]!) * u
    }
  }
  return out
}

export interface TimelineCue {
  /** Seconds from the start of the video. */
  t: number
  /** Which cast member pose, react, yaw and look apply to (index into `cast`; default 0). */
  who?: number
  camera?: CameraCue
  duck?: boolean
  jump?: { seconds: number; height: number }
  pose?: AvatarPose
  /** How long the pose change takes, settle included (0.62 by default); it first arrives a little past half way. */
  poseSeconds?: number
  /** Land the pose, face, look and turn at once instead of blending (on a camera cut, where a blend would only show as a sweep). */
  snap?: boolean
  react?: { kind: Reaction; side?: 1 | -1 }
  /** A talking gesture over the pose; `amount` scales it (1 full), `seconds` is its length. */
  gesture?: { kind: Gesture; side?: 1 | -1; amount?: number; seconds?: number }
  /**
   * Hold the arms in choreographed shapes over the pose (ARMS in motion.ts, `left` and `right` being
   * the character's own), sweeping there over `seconds`; null lets them go back to the pose.
   */
  arms?: { left: ArmShape; right: ArmShape; seconds?: number } | null
  /** Dance to the music (AnimationTimeline.bpm) from here on, under everything else; null stops. */
  groove?: { amount?: number; style?: Groove } | null
  /**
   * Walk to a spot on the floor (world units) over `seconds`, stepping all the way; starts and
   * stops easily. The walker turns to face where it is going and turns back at the end, unless
   * `sideways`, when it keeps its facing and scuttles like a crab.
   */
  walk?: { x: number; z?: number; seconds: number; arc?: number; sideways?: boolean }
  /** Jolt the camera (1 a punchline hit, 2 a crash); it dies away in about half a second. */
  shake?: number
  /** A face to pull (faces.ts); with `snap` it lands at once. `own` goes back to the character's own. */
  face?: FaceName
  /** Added by the acting pass rather than written by hand, so the clipping guard may tone it down. */
  auto?: boolean
  /** Turn of the whole character in radians (0 faces the viewer); it steps round, unless `snap`. */
  yaw?: number
  /** How long that turn takes in seconds (default: longer for a bigger turn). */
  turnSeconds?: number
  /** Slow turntable speed in radians per second (0 stops it). */
  spin?: number
  /** Eye direction in half-widths from centre, or null to wander. With
   * a partner, track that cast member's eye line as either actor moves. */
  look?: { x: number; y: number; partner?: number } | null
  /** Optional per-scene back plate texture key (`'default'` or `'scene-<index>'`). */
  plate?: string
}

/**
 * Looks for the finished picture, put on by the renderer (scripts/lib/character-animation/accumulate.ts):
 * `natural` is the plain 3D render; `stop-motion` moves on twos like a puppet film; `storybook` is
 * painted in soft dabs; `comic` has ink lines and printed dots; `noir` is hard black and white with
 * film grain; `vhs` is a worn home video.
 */
export const PICTURE_STYLES = ['natural', 'stop-motion', 'storybook', 'comic', 'noir', 'vhs'] as const
export type PictureStyle = (typeof PICTURE_STYLES)[number]

export interface AnimationTimeline {
  /** The look of the finished picture (default natural). */
  style?: PictureStyle
  /** Drawings averaged into each frame, for motion blur, smooth edges and depth of field (default: the renderer's choice). */
  samples?: number
  width: number
  height: number
  fps: number
  /** Total frames to draw. */
  frames: number
  look: Avatar3DLook
  /** Cues in time order. */
  cues: TimelineCue[]
  /** Tempo of the music, its first beat at 0, for `groove` cues. */
  bpm?: number
  /** Speech level per frame, 0..1. Shorter than `frames` means silent after it ends. */
  talk: number[]
  lighting?: StageLighting
  /** Optional backdrop-sampled lighting hint used when `lighting` is `'scene'`. */
  sceneLight?: SceneLightHint
  /**
   * Several characters: replaces `look` (the first member is the stage's own character) and
   * `talk` (one speech track per member, in the same order).
   */
  cast?: { look: Avatar3DLook; x: number; z?: number; yaw?: number; mark?: string }[]
  talkBy?: number[][]
  /**
   * Cartoon mouth shapes per frame for each member, in cast order: one letter a frame from
   * MOUTH_SHAPES (X rest). Without a track a member's mouth just opens with its speech level.
   */
  mouthBy?: string[]
  /**
   * How strongly each frame's word is said per member (0..1, 0.5 plain): stressed words open the
   * mouth bigger. And a short pulse on the strongest words, which the head and brows follow.
   */
  emphasisBy?: number[][]
  accentBy?: number[][]
  /** Slow handheld drift on the camera (0 locked off, 1 subtle). */
  handheld?: number
  /** Set dressing in front of the backdrop. */
  set?: SetName
  /** Painted textures and the cut-out layer for the set (see sets.ts). */
  setArt?: SetArt
  /** Optional transparent PNG rendered in 3D behind the cast during the opening hook. */
  behindCastOverlay?: { dataUrl: string; from: number; to: number; depthOffset?: number }
}

/**
 * Project the corners of every shot onto the back wall, including the
 * wide end of a dolly. A small margin covers shake and handheld drift.
 */
export function plateCoverage(timeline: AnimationTimeline, heights: readonly number[]): PlateCoverage {
  const aspect = timeline.width / timeline.height
  const home = homeFraming(heights[0] ?? 1.8, aspect)
  const aim = new Vector3()
  const corner = new Vector3()
  const coverage = { width: 0, top: PLATE.centreY, bottom: PLATE.centreY }
  const shots = timeline.cues.flatMap(({ camera }) => camera ? [camera] : [])
  if (!shots.length || !timeline.cues.some(c => c.t === 0 && c.camera)) shots.push({ zoom: 1, tilt: 0, pan: 0 })
  // A move is widest at one of its ends; the middle is checked too, for a move that swings past both.
  for (const shot of shots.flatMap((c) => (c.dolly ? [0, 0.5, 1].map((u) => cameraAt(c, u * c.dolly!.seconds)) : [c]))) {
    const height = heights[shot.subject ?? 0] ?? heights[0] ?? 1.8
    const { zoom } = shot
    const fov = shot.fov ?? STAGE_FOV
    const camera = new PerspectiveCamera(fov, aspect, 0.1, 50)
    frameShot(home, height * 0.8, zoom, shot.tilt, shot.pan, shot.lift ?? 0, camera.position, aim, {
      azimuth: shot.azimuth,
      fov,
      targetZ: shot.targetZ,
    })
    camera.lookAt(aim)
    if (shot.roll) camera.rotateZ(shot.roll)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        corner.set(x, y, 0).unproject(camera).sub(camera.position)
        if (corner.z >= -1e-4) continue
        const t = (PLATE.z - camera.position.z) / corner.z
        const hitX = camera.position.x + corner.x * t
        const hitY = camera.position.y + corner.y * t
        const pad = Math.abs(t * corner.z) * 0.03
        coverage.width = Math.max(coverage.width, 2 * (Math.abs(hitX) + pad))
        coverage.top = Math.max(coverage.top, hitY + pad)
        coverage.bottom = Math.min(coverage.bottom, hitY - pad)
      }
    }
  }
  return coverage
}

/**
 * The painting's coverage for each run of shots between hard cuts, by the cue that starts the run.
 * One wide or angled shot would otherwise blow the painting up for the whole video and push whatever
 * is painted at its edges out of every other shot. It only changes on a cut, where nobody can see it.
 */
export function plateRuns(timeline: AnimationTimeline, heights: readonly number[]): { cue: TimelineCue; coverage: PlateCoverage }[] {
  const runs: TimelineCue[][] = []
  let last: CameraCue | null = null
  for (const cue of [...timeline.cues].sort((a, b) => a.t - b.t)) {
    const { camera } = cue
    if (!camera) continue
    const from = cameraAt(camera, 0)
    // A whip is a cut on paper, but it starts from the shot before it, so the two share a painting.
    const joins = last && (!camera.cut || (Math.abs(from.pan - last.pan) < 1e-3 && Math.abs(from.zoom - last.zoom) < 1e-3 && Math.abs((from.azimuth ?? 0) - (last.azimuth ?? 0)) < 1e-3))
    if (joins) runs.at(-1)!.push(cue)
    else runs.push([cue])
    last = cameraAt(camera, camera.dolly?.seconds ?? 0)
  }
  return runs.map((cues) => ({ cue: cues[0], coverage: plateCoverage({ ...timeline, cues: [{ ...cues[0], t: 0 }, ...cues.slice(1)] }, heights) }))
}

/** How long a turn on the spot takes by default: a glance round is quick, an about-turn is not. */
export const turnTime = (radians: number) => Math.min(0.8, 0.26 + 0.24 * Math.abs(radians))

/** Air drawn in before each line: 0..1 per frame, rising over the third of a second before the voice starts. */
export function breathTrack(talk: readonly number[], fps: number): number[] {
  const out = new Array<number>(talk.length).fill(0)
  const lead = Math.round(fps * 0.36)
  const quiet = Math.round(fps * 0.3)
  let silent = quiet
  for (let f = 0; f < talk.length; f++) {
    if (talk[f] > 0.05) {
      if (silent >= quiet) for (let k = 0; k < lead && f - 1 - k >= 0; k++) out[f - 1 - k] = Math.sin(Math.PI * (1 - (k + 0.5) / lead) ** 0.7)
      silent = 0
    } else silent++
  }
  return out
}

/**
 * Plays a timeline on a manual stage: `seek(frame)` must be called with frames in order. Cues
 * fire on the first frame at or after their time. The stage needs to be made with `manual: true`
 * and `preserveDrawingBuffer: true` so each frame can be read back.
 */
/** What a timeline needs from a stage: the real one draws, a rehearsal (rehearse.ts) only moves. */
export type TimelineStage = Pick<Stage, 'setCast' | 'setLook' | 'setProps' | 'member' | 'setCamera' | 'setMemberYaw' | 'setMemberPosition' | 'setCameraLife' | 'setSpin' | 'step'>

export function timelinePlayer(stage: TimelineStage, timeline: AnimationTimeline, options: { set?: boolean } = {}) {
  const cues = [...timeline.cues].sort((a, b) => a.t - b.t)
  const dt = 1 / timeline.fps
  let next = 0
  let drawn = -1
  const members = timeline.cast?.length ?? 1
  // The drawn mouth for every frame, worked out once from the shape letters (mouth-shapes.ts).
  const mouths = timeline.mouthBy?.map((letters, m) => speechMouthTrack(letters, { fps: timeline.fps, size: timeline.emphasisBy?.[m], level: timeline.talkBy?.[m] }))
  if (timeline.cast?.length) stage.setCast(timeline.cast)
  else stage.setLook(timeline.look, true)
  stage.setCameraLife({ handheld: timeline.handheld ?? 0 })
  // Where each member stands, and the walk each is on: from, to, when it started and how long it takes.
  const placed = Array.from({ length: members }, (_, m) => ({ x: timeline.cast?.[m]?.x ?? 0, z: timeline.cast?.[m]?.z ?? 0 }))
  const walks: ({ fromX: number; fromZ: number; toX: number; toZ: number; arc: number; start: number; seconds: number; sideways: boolean } | null)[] = placed.map(() => null)
  const jumps = new Map<number, { start: number; seconds: number; height: number }>()
  const partners = new Map<number, number>()
  const position = new Vector3()
  const eyeHeight = (index: number) => {
    const actor = stage.member(index)!
    const socket = (side: string) => actor.rig.bone('eyeSocket' + side).getWorldPosition(position).y
    // Use the previous settled pose for both actors. On the opening
    // frame the set has seated them but the roots haven't moved yet.
    return (socket('L') + socket('R')) / 2 - actor.root.position.y + (actor.root.userData.seatY ?? 0)
  }
  const trackPartners = () => {
    for (const [from, to] of partners) {
      const x = placed[to].x - placed[from].x
      const z = placed[to].z - placed[from].z
      const distance = Math.max(0.6, Math.hypot(x, z))
      const rise = eyeHeight(to) - eyeHeight(from)
      // Cheat the sideways turn toward camera so both eyes stay readable.
      // Ease off vertical extremes to keep pupils clear of raised cheeks.
      stage.member(from)?.lookAt({
        x: 1.32 * x / distance,
        y: Math.min(0.58, Math.max(-0.58, Math.atan2(rise, distance) * 8 / Math.PI)),
      })
    }
  }
  const breaths = Array.from({ length: members }, (_, m) => breathTrack((timeline.talkBy ? timeline.talkBy[m] : m === 0 ? timeline.talk : undefined) ?? [], timeline.fps))
  const grooves = new Map<number, { amount?: number; style?: Groove }>()
  /** Turns on the spot under way: from and to, when each started and how long it takes. */
  const turns = new Map<number, { from: number; to: number; start: number; seconds: number }>()
  // The turn each member was given (yaw cues); a forward walk turns away from it and back again.
  const facing = Array.from({ length: members }, (_, m) => timeline.cast?.[m]?.yaw ?? 0)
  const heading = Array.from({ length: members }, () => 0)
  const yawAt = (who: number, t: number) => {
    const turn = turns.get(who)
    if (!turn) return facing[who]
    const q = Math.min(1, Math.max(0, (t - turn.start) / turn.seconds))
    // Starts and stops at rest, with a small swing past the mark that settles back.
    const s = q * q * q * (q * (6 * q - 15) + 10) + 0.045 * Math.sin(Math.PI * Math.max(0, (q - 0.55) / 0.45))
    return turn.from + (turn.to - turn.from) * s
  }
  /** How long a walker takes to turn into its walk and back out of it, in seconds. */
  const TURN = 0.32
  /** Share of the way along a walk at q in 0..1: eases in and out over its first and last fifth, steady between. */
  const along = (q: number) => {
    const e = 0.2
    const v = 1 / (1 - e)
    if (q <= 0) return 0
    if (q >= 1) return 1
    if (q < e) return (v * q * q) / (2 * e)
    if (q > 1 - e) return 1 - (v * (1 - q) * (1 - q)) / (2 * e)
    return v * (q - e / 2)
  }
  // Claws stay out of bodies, their own and each other's.
  const everyone = Array.from({ length: members }, (_, m) => stage.member(m)).filter((c): c is NonNullable<typeof c> => Boolean(c))
  for (const c of everyone) c.avoidContacts(true, everyone.filter((o) => o !== c).flatMap((o) => o.contacts()))
  const heights = everyone.map((c) => c.height)
  const plates = new Map(plateRuns(timeline, heights).map((run) => [run.cue, run.coverage]))
  const set =
    (timeline.set || timeline.setArt?.plate || timeline.setArt?.scenePlates) && options.set !== false
      ? buildSet(
          timeline.set ?? 'open-water',
          timeline.set ? timeline.setArt : { shadowOnlyFloor: true, ...timeline.setArt },
          plateCoverage(timeline, heights),
        )
      : null
  if (set) stage.setProps(set.root)
  if (set?.dress) {
    const placed: readonly { x: number; z?: number; mark?: string }[] = timeline.cast?.length ? timeline.cast : [{ x: 0, z: 0 }]
    set.dress(
      placed
        .map((m, i) => ({ character: stage.member(i), x: m.x, z: m.z ?? 0, mark: m.mark }))
        .filter((m): m is { character: NonNullable<typeof m.character>; x: number; z: number; mark: string | undefined } => Boolean(m.character))
    )
  }
  let dolly: { start: number; camera: CameraCue } | null = null
  const apply = (cue: TimelineCue) => {
    const who = cue.who ?? 0
    const character = stage.member(who)
    if (cue.camera) {
      const coverage = plates.get(cue)
      if (coverage) set?.framePlate(coverage)
      dolly = cue.camera.dolly ? { start: cue.t, camera: cue.camera } : null
      if (!dolly) stage.setCamera(cue.camera)
      zoomNow = cue.camera.zoom
    }
    if (cue.duck !== undefined) character?.setDuck(cue.duck)
    if (character && cue.jump && cue.jump.seconds > 0) {
      character.leap()
      jumps.set(who, { start: cue.t, ...cue.jump })
    }
    if (cue.pose) character?.setPose(cue.pose, cue.snap, cue.poseSeconds)
    if (cue.face) character?.setFace(cue.face, cue.snap)
    if (cue.react) character?.react(cue.react.kind, cue.react.side)
    if (cue.gesture) character?.gesture(cue.gesture.kind, cue.gesture.side, cue.gesture.amount, cue.gesture.seconds)
    if (cue.arms !== undefined) character?.setArms(cue.arms ? { L: cue.arms.left, R: cue.arms.right } : null, cue.arms?.seconds)
    if (cue.groove !== undefined) {
      if (cue.groove) grooves.set(who, cue.groove)
      else {
        grooves.delete(who)
        character?.setGroove(null)
      }
    }
    if (cue.yaw !== undefined) {
      // Anything already under way carries on from where it has got to. The first frame has no before.
      const from = yawAt(who, cue.t)
      const far = cue.yaw - from
      const walking = walks[who] && !walks[who]!.sideways
      if (cue.snap || cue.t <= 0 || walking || Math.abs(far) < 0.01) turns.delete(who)
      else turns.set(who, { from, to: cue.yaw, start: cue.t, seconds: Math.max(dt, cue.turnSeconds ?? turnTime(far)) })
      facing[who] = cue.yaw
      if (!walking && !turns.has(who)) {
        stage.setMemberYaw(who, cue.yaw)
        character?.setTurn(0)
      }
    }
    if (cue.spin !== undefined) stage.setSpin(cue.spin)
    if (cue.look !== undefined) {
      const partner = cue.look?.partner
      if (character && partner !== undefined && partner !== who && stage.member(partner)) partners.set(who, partner)
      else partners.delete(who)
      character?.lookAt(cue.look, cue.snap)
    }
    if (cue.shake) stage.setCameraLife({ shake: cue.shake })
    if (cue.plate !== undefined) set?.setPlate(cue.plate === 'default' ? null : cue.plate)
    if (cue.walk) {
      const at = placed[who]
      if (at) walks[who] = { fromX: at.x, fromZ: at.z, toX: cue.walk.x, toZ: cue.walk.z ?? at.z, arc: cue.walk.arc ?? 0, start: cue.t, seconds: Math.max(0.2, cue.walk.seconds), sideways: Boolean(cue.walk.sideways) }
    }
  }
  /** How far the camera stands from what it is on, and how tight it is, for the lens (see `focus`). */
  let zoomNow = 1
  const moveCamera = (t: number) => {
    if (!dolly) return
    const { camera, start } = dolly
    zoomNow = dollyZoom(camera, t - start)
    // The zoom already contains the easing. Bypass the stage's extra glide.
    stage.setCamera({ ...cameraAt(camera, t - start), cut: true })
    if (t - start >= camera.dolly!.seconds) dolly = null
  }
  /** Every member's speech for the frame about to be drawn. */
  const speak = () => {
    for (let m = 0; m < members; m++) {
      const track = timeline.talkBy ? timeline.talkBy[m] : m === 0 ? timeline.talk : undefined
      const shape = timeline.mouthBy?.[m]?.[drawn]
      stage.member(m)?.setTalk(track?.[drawn] ?? 0, isMouthShape(shape) ? shape : null, mouths?.[m]?.[drawn] ?? null, timeline.accentBy?.[m]?.[drawn] ?? 0, breaths[m][drawn] ?? 0)
    }
  }
  /** Move everything on by `step` seconds to time `t`, and draw it if asked. */
  const advance = (t: number, step: number, render: boolean) => {
    moveCamera(t)
    for (const [who, jump] of jumps) {
      const actor = stage.member(who)!
      const phase = Math.min(1, Math.max(0, (t - jump.start) / jump.seconds))
      actor.root.userData.jumpY = 4 * jump.height * phase * (1 - phase)
      if (phase === 1) {
        actor.land()
        jumps.delete(who)
      }
    }
    for (const [who, turn] of turns) {
      const walk = walks[who]
      if (walk && !walk.sideways) {
        turns.delete(who)
        stage.member(who)?.setTurn(0)
        continue
      }
      const yaw = yawAt(who, t)
      const done = t - turn.start >= turn.seconds
      stage.setMemberYaw(who, done ? turn.to : yaw)
      stage.member(who)?.setTurn(done ? 0 : turn.to - yaw)
      if (done) turns.delete(who)
    }
    if (timeline.bpm) for (const [who, groove] of grooves) stage.member(who)?.setGroove({ beat: (t * timeline.bpm) / 60, ...groove })
    // Walks: move each walker along its path and tell its legs how fast it is going.
    walks.forEach((w, m) => {
      if (!w) return
      const q = (t - w.start) / w.seconds
      const s = along(q)
      // `arc` bows the path toward the back (negative) or front, to pass round someone in the way.
      const pathAt = (u: number) => ({ x: w.fromX + (w.toX - w.fromX) * u, z: w.fromZ + (w.toZ - w.fromZ) * u + w.arc * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) })
      const { x, z } = pathAt(s)
      const a = pathAt(along(q - 0.01))
      const b = pathAt(along(q + 0.01))
      const vx = (b.x - a.x) / (0.02 * w.seconds)
      const vz = (b.z - a.z) / (0.02 * w.seconds)
      placed[m] = { x, z }
      stage.setMemberPosition(m, x, z)
      if (!w.sideways) {
        // Face the way it is going: turn into the walk as it sets off, follow the path's bends,
        // and turn back to the facing it was given as it arrives.
        if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-6) heading[m] = Math.atan2(b.x - a.x, b.z - a.z)
        const into = Math.min(1, Math.max(0, Math.min(t - w.start, w.start + w.seconds - t) / TURN))
        const k = into * into * (3 - 2 * into)
        const turn = Math.atan2(Math.sin(heading[m] - facing[m]), Math.cos(heading[m] - facing[m]))
        stage.setMemberYaw(m, facing[m] + turn * k)
      }
      if (q >= 1) {
        walks[m] = null
        stage.member(m)?.setWalk(null)
        if (!w.sideways) stage.setMemberYaw(m, facing[m])
      } else stage.member(m)?.setWalk({ x: vx, z: vz })
    })
    if (partners.size) trackPartners()
    set?.update(t)
    stage.step(step, render)
  }
  return {
    /** Resolves when the set's art has loaded; wait for it before the first frame. */
    ready: set?.ready ?? Promise.resolve(),
    /** How tight the shot is now (1 the whole figure), for how shallow the focus should be. */
    zoom: () => zoomNow,
    /**
     * Draw frame `index` (the next one in order); frames skipped over are moved through, not drawn.
     * With `exposure` the frame is drawn `samples` times while its shutter is open (`shutter` of the
     * frame's length, up to its own moment), `before` and `after` running round each drawing. Cues
     * fire before the first, so a cut never smears into the shot it leaves.
     */
    seek(index: number, exposure?: { samples: number; shutter: number; before: (k: number) => void; after: (k: number) => void }) {
      if (index <= drawn) throw new Error(`Frames must be drawn in order (asked for ${index} after ${drawn})`)
      while (drawn < index) {
        drawn++
        const t = drawn * dt
        while (next < cues.length && cues[next].t <= t + 1e-6) apply(cues[next++])
        speak()
        const samples = drawn === index && exposure ? Math.max(1, exposure.samples) : 1
        const slice = exposure ? (exposure.shutter * dt) / samples : 0
        for (let k = 0; k < samples; k++) {
          const at = t - slice * (samples - 1 - k)
          exposure?.before(k)
          advance(at, k ? slice : dt - slice * (samples - 1), drawn === index)
          if (drawn === index) exposure?.after(k)
        }
      }
    },
  }
}
