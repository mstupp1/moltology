/**
 * Scripted animation: a timeline of camera moves, poses, reactions and speech that a manual stage
 * plays frame by frame. Content tooling renders it headlessly into video (scripts/animate-character.ts);
 * nothing in the app plays timelines. Framework free and DOM free apart from the stage it drives.
 */
import { PerspectiveCamera, Vector3 } from 'three'
import type { AvatarPose } from '../avatar/traits'
import type { Avatar3DLook } from './look'
import type { FaceName } from './faces'
import type { Gesture, Reaction } from './motion'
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
} satisfies Record<string, ShotSpec>
export type ShotName = keyof typeof SHOTS

/** How the camera gets to the shot: a cut, a slow glide, or a push in or pull out across the scene. */
export type CameraMove = 'cut' | 'glide' | 'push-in' | 'pull-out' | 'crash'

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
  dolly?: { fromZoom: number; seconds: number }
  cut?: boolean
  /** Cast index the shot is on; close shots aim at that member's head (default 0). */
  subject?: number
}

/** Interpolate distance, which is inversely proportional to zoom. Start and
 * settle at rest, with the same travel time at any playback frame rate. */
export function dollyZoom(camera: CameraCue, elapsed: number): number {
  if (!camera.dolly || camera.dolly.seconds <= 0) return camera.zoom
  const t = Math.max(0, Math.min(1, elapsed / camera.dolly.seconds))
  const u = t * t * (3 - 2 * t)
  return 1 / ((1 - u) / camera.dolly.fromZoom + u / camera.zoom)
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
  /** Land the pose at once instead of blending (on a camera cut, where a blend would only show as a sweep). */
  snap?: boolean
  react?: { kind: Reaction; side?: 1 | -1 }
  /** A talking gesture over the pose; `amount` scales it (1 full). */
  gesture?: { kind: Gesture; side?: 1 | -1; amount?: number }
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
  /** Turn of the whole character in radians (0 faces the viewer). */
  yaw?: number
  /** Slow turntable speed in radians per second (0 stops it). */
  spin?: number
  /** Eye direction in half-widths from centre, or null to wander. With
   * a partner, track that cast member's eye line as either actor moves. */
  look?: { x: number; y: number; partner?: number } | null
  /** Optional per-scene back plate texture key (`'default'` or `'scene-<index>'`). */
  plate?: string
}

export interface AnimationTimeline {
  width: number
  height: number
  fps: number
  /** Total frames to draw. */
  frames: number
  look: Avatar3DLook
  /** Cues in time order. */
  cues: TimelineCue[]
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
  for (const shot of shots) {
    const height = heights[shot.subject ?? 0] ?? heights[0] ?? 1.8
    const zoom = Math.min(shot.zoom, shot.dolly?.fromZoom ?? shot.zoom)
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
  const mouths = timeline.mouthBy?.map((letters, m) => speechMouthTrack(letters, { fps: timeline.fps, size: timeline.emphasisBy?.[m] }))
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
  // The turn each member was given (yaw cues); a forward walk turns away from it and back again.
  const facing = Array.from({ length: members }, (_, m) => timeline.cast?.[m]?.yaw ?? 0)
  const heading = Array.from({ length: members }, () => 0)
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
  const set =
    (timeline.set || timeline.setArt?.plate || timeline.setArt?.scenePlates) && options.set !== false
      ? buildSet(
          timeline.set ?? 'open-water',
          timeline.set ? timeline.setArt : { shadowOnlyFloor: true, ...timeline.setArt },
          plateCoverage(timeline, everyone.map(c => c.height)),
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
      dolly = cue.camera.dolly ? { start: cue.t, camera: cue.camera } : null
      if (!dolly) stage.setCamera(cue.camera)
    }
    if (cue.duck !== undefined) character?.setDuck(cue.duck)
    if (character && cue.jump && cue.jump.seconds > 0) {
      character.leap()
      jumps.set(who, { start: cue.t, ...cue.jump })
    }
    if (cue.pose) character?.setPose(cue.pose, cue.snap)
    if (cue.face) character?.setFace(cue.face, cue.snap)
    if (cue.react) character?.react(cue.react.kind, cue.react.side)
    if (cue.gesture) character?.gesture(cue.gesture.kind, cue.gesture.side, cue.gesture.amount)
    if (cue.yaw !== undefined) {
      facing[who] = cue.yaw
      if (!walks[who] || walks[who]!.sideways) stage.setMemberYaw(who, cue.yaw)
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
  const moveCamera = (t: number) => {
    if (!dolly) return
    const { camera, start } = dolly
    // The zoom already contains the easing. Bypass the stage's extra glide.
    stage.setCamera({ ...camera, zoom: dollyZoom(camera, t - start), cut: true })
    if (t - start >= camera.dolly!.seconds) dolly = null
  }
  return {
    /** Resolves when the set's art has loaded; wait for it before the first frame. */
    ready: set?.ready ?? Promise.resolve(),
    /** Draw frame `index` (the next one in order); frames skipped over are moved through, not drawn. */
    seek(index: number) {
      if (index <= drawn) throw new Error(`Frames must be drawn in order (asked for ${index} after ${drawn})`)
      while (drawn < index) {
        drawn++
        const t = drawn * dt
        while (next < cues.length && cues[next].t <= t + 1e-6) apply(cues[next++])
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
        for (let m = 0; m < members; m++) {
          const track = timeline.talkBy ? timeline.talkBy[m] : m === 0 ? timeline.talk : undefined
          const shape = timeline.mouthBy?.[m]?.[drawn]
          stage.member(m)?.setTalk(track?.[drawn] ?? 0, isMouthShape(shape) ? shape : null, mouths?.[m]?.[drawn] ?? null, timeline.accentBy?.[m]?.[drawn] ?? 0)
        }
        set?.update(t)
        stage.step(dt, drawn === index)
      }
    },
  }
}
