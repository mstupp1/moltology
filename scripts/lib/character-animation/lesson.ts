/**
 * Animated lessons: a reviewed lesson script (scenes of narration plus direction) turned into a
 * frame-accurate timeline for the 3D character. Pure functions, so they are unit tested; the
 * renderer and compositor live in render.ts and compose.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { PerspectiveCamera, Vector3 } from 'three'
import { AVATAR_POSES, type AvatarPose } from '../../../src/lib/avatar/traits'
import { lookFromConfig, type Avatar3DLook } from '../../../src/lib/avatar3d/look'
import { FACES, isFace, type FaceName } from '../../../src/lib/avatar3d/faces'
import { GESTURES, GESTURE_SECONDS, jitter, REACTIONS as ALL_REACTIONS, type Gesture, type Reaction } from '../../../src/lib/avatar3d/motion'
import { PLATE, plateFrame, SET_NAMES, type SetName } from '../../../src/lib/avatar3d/sets'
import { CAMERA_MOVES, PICTURE_STYLES, plateCoverage, plateRuns, SHOTS, type AnimationTimeline, type CameraCue, type CameraMove, type ShotSpec, type PictureStyle, type ShotName, type TimelineCue } from '../../../src/lib/avatar3d/scripted'
import { AZIMUTH_MAX, FOV_MAX, FOV_MIN, frameShot, homeFraming, STAGE_FOV, TILT_MAX } from '../../../src/lib/avatar3d/camera'
import { parseLobsterAvatarConfig } from '../../../src/lib/lobster-avatar'
import { tokenizeScriptText, type WordBoundaryEvent } from '../tts-engine'
import { SFX_NAMES, type SfxCue, type SfxName } from './sfx'
import { hookTitleProblems, type HookTitle } from './hook-title'

/** How far a podcast-desk speaker shot aims below the default, in world units (see buildTimeline). */
const DESK_SHOT_DROP = 0.16
/** Keeps non-hook, non-monitor podcast-studio two-shots anchored in the lower frame instead of floating mid-screen. */
const PODCAST_TWO_LIFT = 0.65
/** Keeps non-hook portrait two-shots on standing sets anchored in the lower frame where painted floors sit. */
const TWO_LIFT = 0.52

export const MIN_CLIP_SECONDS = 1.5
export const MAX_CLIP_SECONDS = 9.5
export const MAX_TOTAL_CLIP_SECONDS = 16.0
export const MAX_CLIP_RATIO = 0.35

export interface SourceClip {
  /** Path to the trimmed ephemeral clip inside tmp/ (relative to lesson file or repo root). */
  path: string
  /** Offset in seconds inside `path` (usually 0 after `anim:clip fetch`). */
  start: number
  /** Duration in seconds (1.5s–9.5s). */
  duration: number
  /** Shown on the studio monitor attribution bar ("Channel · Video Title"). */
  attribution: string
  url?: string
  publishedAt?: string
  volume?: number
  layout?: 'monitor' | 'inset-only'
  transcript?: string
}

/** 16:9 image exhibit (e.g. native-image-gen graphic or chart) shown in the studio monitor while the cast speaks. */
export interface MonitorImage {
  /** Path to the 16:9 image file outside public/ and src/ (relative to lesson file or repo root). */
  path: string
  /** Optional caption bar label below the 16:9 frame (at most 90 characters). */
  label?: string
}

/** One side of a versus forum comparison card, or a highlighted reply entry. */
export interface ForumCardEntry {
  author: string
  stage?: 1 | 2 | 3 | 4
  excerpt: string
  upvotes?: number
  badge?: string
}

/** Programmatic Moltology forum card rendered cleanly inside the 960x540 studio monitor. */
export interface ForumCard {
  kind: 'post' | 'reply' | 'versus'
  board?: string
  title?: string
  author?: string
  stage?: 1 | 2 | 3 | 4
  excerpt?: string
  upvotes?: number
  repliesCount?: number
  badge?: string
  entries?: [ForumCardEntry, ForumCardEntry]
  /** Optional caption bar label below the 16:9 frame (at most 90 characters). */
  label?: string
}

/** Muted generative/B-roll video played inside the 960x540 studio monitor while the cast speaks below. */
export interface MonitorVideo {
  path: string
  start?: number
  loop?: boolean
  /** Optional caption bar label below the 16:9 frame (at most 90 characters). */
  label?: string
}

/** Full-screen muted B-roll cutaway (e.g. Gemini Omni 1.2 clip) while speakers talk over it. */
export interface BrollVideo {
  path: string
  start?: number
  loop?: boolean
}

/** Optional metadata linking a Molt Pod Forum episode back to the featured community thread. */
export interface ForumThreadMeta {
  url: string
  slug?: string
  board?: string
  title?: string
}

/** Timed studio/game-show sound effect attached to a scene. */
export interface SceneSfx {
  sound: SfxName
  at?: 'start' | 'end'
  word?: number
  delay?: number
  volume?: number
}

export type ClipWindowMap = Record<number, { start: number; end: number }>

export const REACTIONS: readonly Reaction[] = ALL_REACTIONS
export const LOOKS = ['camera', 'wander', 'left', 'right', 'down', 'up'] as const
export type LessonLook = (typeof LOOKS)[number]
export const FRAMES = ['center', 'left', 'right'] as const
export type LessonFrame = (typeof FRAMES)[number]
export const MOVES: readonly CameraMove[] = CAMERA_MOVES
export const MARKS = [
  'left',
  'center',
  'right',
  'front-left',
  'front-center',
  'front-right',
  'back-left',
  'back-center',
  'back-right',
  'stool',
  'podium-1',
  'podium-2',
  'podium-3',
  'host',
] as const
export type Mark = (typeof MARKS)[number]
/** Where each mark stands on the floor, in world units. */
const MARK_X: Record<Mark, number> = {
  left: -1.05,
  center: 0,
  right: 1.05,
  'front-left': -0.62,
  'front-center': 0,
  'front-right': 0.62,
  'back-left': -0.95,
  'back-center': 0,
  'back-right': 0.95,
  host: -4.85,
  stool: -2.55,
  'podium-1': 0.0,
  'podium-2': 1.45,
  'podium-3': 2.9,
}
const STAGE_MARK_Z: Partial<Record<Mark, number>> = {
  'front-left': 0.85,
  'front-center': 0.85,
  'front-right': 0.85,
  'back-left': -0.95,
  'back-center': -0.95,
  'back-right': -0.95,
  host: 0.15,
  stool: 0.2,
  'podium-1': 0,
  'podium-2': 0,
  'podium-3': 0,
}

/** Stage coordinates for a cast member: 3-character casts pull center slightly back in a shallow V so feet never clip. */
export function markPosition(mark: Mark, castCount: number): { x: number; z: number } {
  if (mark in STAGE_MARK_Z) {
    return { x: MARK_X[mark], z: STAGE_MARK_Z[mark]! }
  }
  if (castCount >= 3) {
    if (mark === 'left') return { x: -1.15, z: 0.15 }
    if (mark === 'right') return { x: 1.15, z: 0.15 }
    return { x: 0, z: -0.85 }
  }
  return { x: MARK_X[mark], z: 0 }
}

/** Places just out of frame, for entrances and exits. */
export const OFF_STAGE = ['off-left', 'off-right'] as const
export type OffStage = (typeof OFF_STAGE)[number]

/** Far enough out that even the wide shot of the active set can't see a character standing there. */
export function offStageX(set?: SetName, aspect?: Lesson['aspect']): number {
  return set === 'moltmatch-stage' || aspect === '16:9' ? 7.2 : 3.6
}

/** Where a mark or an off-stage place is on the floor. */
export function spotPosition(spot: Mark | OffStage, castCount: number, set?: SetName, aspect?: Lesson['aspect']): { x: number; z: number } {
  const offX = offStageX(set, aspect)
  if (spot === 'off-left') return { x: -offX, z: 0 }
  if (spot === 'off-right') return { x: offX, z: 0 }
  return markPosition(spot, castCount)
}

/** How fast a character walks between marks, in world units a second. */
const WALK_SPEED = 1.5

/** A new shot part way through a line, on a word of it. */
export interface CoverageCut {
  word: number
  /** Default: the scene's shot, a step tighter. */
  shot?: ShotName
  /** Who the camera goes to (a cast id, usually a listener for their reaction). Default: the scene's own subject. */
  focus?: string
  /** `cut` (default), `drift`, `push-in` or `crash`. */
  move?: (typeof CUT_MOVES)[number]
}
export const CUT_MOVES = ['cut', 'drift', 'push-in', 'crash'] as const

/** A walk to a mark, or off stage, starting on a word of the line (or as the scene starts). */
export interface WalkDirection {
  to: Mark | OffStage
  word?: number
  /** How long the walk takes; default from the distance at a steady pace. */
  seconds?: number
  /** `forward` (default): turns to face where it goes, walks, turns back. `sideways`: keeps facing the camera and scuttles like a crab. */
  style?: 'forward' | 'sideways'
}
/** The narrator: a voice with no body, so no mouth moves while it speaks. */
export const NARRATOR = 'narrator'

/**
 * How much a character acts on its own while it talks and listens: gestures on stressed words,
 * nods, head tilts on questions, weight shifts (see actingCues). "calm" is smaller and rarer.
 */
export const ACTING = ['auto', 'calm', 'none'] as const
export type Acting = (typeof ACTING)[number]

/**
 * A face for a scene: one name, pulled as the scene starts, or a list of faces each landing on a
 * word of the line (a face with no word lands as the scene starts). Faces carry over into later
 * scenes until changed; `own` goes back to the character's own expression.
 */
export type FaceDirection = FaceName | { face: FaceName; word?: number }[]

/** What one character does in a scene. */
export interface CharacterDirection {
  pose?: AvatarPose
  face?: FaceDirection
  walk?: WalkDirection
  react?: { kind: Reaction; word?: number; side?: 1 | -1 }[]
  /** Hand-placed talking gestures, each on a word of the line. Any here replace the automatic ones. */
  gesture?: { kind: Gesture; word?: number; side?: 1 | -1 }[]
  /** Automatic acting for this character in this scene (default: the lesson's). */
  acting?: Acting
  look?: LessonLook | 'other' | (string & {})
  /** Turn in degrees (positive turns to the viewer's right, negative to the viewer's left). */
  turn?: number
}

export interface LessonScene {
  /** What is said during this scene. The scenes' lines joined make the narration. */
  line: string
  /**
   * Who says it: a cast id (that character's mouth moves, in its own voice) or "narrator" (an
   * unseen voice; nobody's mouth moves). Default: the host.
   */
  speaker?: string
  /** Who the camera is on: a cast id, "all" for everyone, or "bachelors" (all podium-* marks). Default: everyone in a two-shot, else the speaker. */
  focus?: string
  shot: ShotName
  /** How the camera reaches the shot. The first scene always starts on it. Default glide. */
  move?: CameraMove
  /** Where the character stands in the frame. Default center. */
  frame?: LessonFrame
  /** Pose for the scene (the character blends into it). Default: keep the last one. */
  pose?: AvatarPose
  /** Face for the scene's subject (see FaceDirection). Default: keep the last one. */
  face?: FaceDirection
  /** The scene's subject walks to a mark or off stage. */
  walk?: WalkDirection
  /** A crash zoom on a word: the camera rams in (1.45x by default) with a jolt, and holds there. */
  punch?: { word: number; zoom?: number }
  /**
   * New shots during the line, each on a word. Without them a long line is covered on its own
   * (see `coverage`); an empty list holds the one shot.
   */
  cuts?: CoverageCut[]
  /** Horizontal camera orbit angle in degrees (-32 to 32). */
  angle?: number
  /** Camera roll (Dutch tilt) in degrees (-11 to 11). */
  roll?: number
  /** Vertical field of view in degrees (20 to 54). */
  fov?: number
  /** Multiplier applied over the shot's default zoom (0.5 to 1.8). */
  zoom?: number
  /** Explicit vertical camera aim offset in world units (-1.0 to 1.5). */
  lift?: number
  /** Reactions, each on a word of this scene's line (0-based), or at the start without one. */
  react?: { kind: Reaction; word?: number; side?: 1 | -1 }[]
  /** Hand-placed talking gestures on words of the line; any here replace the automatic ones. */
  gesture?: { kind: Gesture; word?: number; side?: 1 | -1 }[]
  /** Automatic acting for the scene's subject (default: the lesson's). */
  acting?: Acting
  /** Where the eyes go. Default camera alone; in a dialogue the speaker looks at the other ("other") or a cast id. */
  look?: LessonLook | 'other' | (string & {})
  /** Turn of the whole character in degrees (positive turns to the viewer's right, negative to the viewer's left). */
  turn?: number
  /** Slow turntable across the scene, in degrees per second. */
  spin?: number
  /** Backdrop image for this scene; default the lesson's. */
  backdrop?: string
  /**
   * Direction for the other characters, by cast id. The scene's own pose, react, look and turn
   * apply to its subject (the speaking character, or the host when the narrator speaks).
   * Listeners turn to the speaker on their own unless told otherwise here.
   */
  act?: Record<string, CharacterDirection>
  /** What the scene shows, for the reel ledger and review (one sentence). */
  description: string
  /** A full-frame 1080x1920 transparent PNG laid over this scene (a title card, a greeting), relative to the lesson file. */
  overlay?: string
  /** Third-party YouTube clip shown inside the Molt Pod studio monitor while the cast watches. */
  sourceClip?: SourceClip
  /** 16:9 image exhibit displayed inside the Molt Pod studio monitor while the cast speaks below it. */
  monitorImage?: MonitorImage
  /** Programmatic Moltology forum post, reply, or versus comparison card displayed in the studio monitor. */
  forumCard?: ForumCard
  /** Muted B-roll video displayed inside the Molt Pod studio monitor while the cast speaks below it. */
  monitorVideo?: MonitorVideo
  /** Full-screen muted B-roll cutaway while the cast speaks over it. */
  brollVideo?: BrollVideo
  /** Timed studio/game-show sound effects mixed onto the soundtrack for this scene. */
  sfx?: SceneSfx[]
  musicRest?: boolean
}

export interface Lesson {
  id: string
  title: string
  topic: string
  series: string
  episode: number
  /** `clip`: a block of scenes for a long-form video (create-longform), no hook, outro or captions. */
  format: 'short' | 'sketch' | 'reaction' | 'clip'
  /** Frame shape; long-form clips are 16:9. */
  aspect?: '9:16' | '16:9'
  /** Cast id from content/characters/cast.json: the main character. */
  host: string
  /**
   * Everyone on stage, with their marks. Default: just the host, centre. The camera's framing is
   * built around the host's size.
   */
  cast?: CastSpot[]
  /** Look of the finished picture (default natural): stop-motion, storybook, comic, noir or vhs. */
  style?: PictureStyle
  /** Set dressing in front of the backdrop: codex-study, reef-office, open-water or podcast-studio. */
  set?: SetName
  /** Optional seasonal variant of the set (e.g. "christmas", "winter", "autumn"). */
  setVariant?: string
  /** Optional holiday or seasonal anchor name recorded into draft.json and the reel ledger. */
  holidayOrEvent?: string
  /** Calendar band intensity applied to this piece. */
  seasonalTreatment?: 'evergreen' | 'season-only' | 'restrained' | 'strong'
  /**
   * `auto` (default): long lines are covered as an editor would, with a tighter angle at a pause or
   * a glimpse of whoever is listening. `none`: one shot a scene unless it lists `cuts`.
   */
  coverage?: 'auto' | 'none'
  /** How much the cast acts on their own while talking and listening. Default auto. */
  acting?: Acting
  /** The Codex passage taught, when there is one. */
  codex?: { id: string; title: string; url: string }
  /** How opening hook copy is presented: spoken word-matched (`spoken`, default) or independent title card (`title-card`). */
  hookMode?: 'spoken' | 'title-card'
  /** Duration in seconds for an independent opening title card when `hookMode` is `'title-card'` (default 1.6s). */
  hookDuration?: number
  /** Optional vertical center Y (1080x1920) override for kinetic body subtitles (800..1520). */
  captionY?: number
  /** The exact first sentence of the first scene's line, or standalone opening title card copy when `hookMode === 'title-card'`. */
  hookHeadline: string
  /** Deterministic high-converting portrait opening title rendered from curated typography styles. */
  hookTitle?: HookTitle
  /** Reviewed portrait opener. Measure the smallest lowercase body in the source PNG, excluding outlines. */
  hookSticker?: { path: string; lines: string[]; minLetterHeightPx: number }
  /** Default backdrop image (1080x1920 or larger), relative to the lesson file. */
  backdrop?: string
  /** A floor texture tile that replaces the set's floor (e.g. snow under a winter backdrop), relative to the lesson file. */
  floor?: string
  scenes: LessonScene[]
  caption: string
  hashtags: string[]
  firstComment: string
  youtubeTitle: string
  youtubeDescription: string
  youtubeTags?: string[]
  ctaGoal?: string
  /** Outro card image (ImageGen), relative to the lesson file, or 'none' for a hard cut on the punchline. */
  outro?: string
  /** Playbook loudness (1-5) for the continuity ledger. */
  loudness?: number
  /** Pause between speakers in seconds (default 0.35 for lessons, 0.14 for comedy sketches). */
  turnGap?: number
  /** Seconds of picture after the last word (default 0.8 for lessons, 0.3 for comedy sketches). */
  tail?: number
  /** Handheld camera drift (0 locked off, 1 subtle, the default; Molt Pod reactions default to 0). */
  handheld?: number
  /** Ambient music volume (default 0.14 for lessons, 0 for dry comedy sketches). */
  bgVolume?: number
  /** Custom instrumental direction or false to disable series scoring. */
  score?: string | false
  /** Optional Zernio queue ID override saved into draft.json. */
  queueId?: string
  /** Instagram AI label; defaults to false for deterministic 3D renders. Set true if photorealistic AI visuals are used. */
  isAiGenerated?: boolean
  /** YouTube synthetic-media disclosure; defaults to isAiGenerated ?? false. */
  containsSyntheticMedia?: boolean
  /** Optional metadata linking back to a featured /forum thread. */
  forumThread?: ForumThreadMeta
  /**
   * Default false: cast names are internal casting IDs and should stay out of viewer-facing
   * dialogue, captions, and YouTube titles. Set true only when a gag genuinely requires a name.
   */
  allowCastNames?: boolean
}

/**
 * A character on stage. `equipment` dresses them for this lesson only (a holiday outfit, a
 * costume), slot by slot over their usual gear, in the saved config's shape:
 * `{ "head": { "visualKey": "pilgrim-hat", "rarity": "rare" } }`.
 */
export interface CastSpot {
  id: string
  at: Mark
  /** Start out of frame and enter with a `walk` (usually to `at`). */
  from?: OffStage
  equipment?: Record<string, { visualKey: string; rarity: string }>
}

export interface CastMember {
  name?: string
  role: string
  /** The character's Fish voice (catalog name), used whenever it speaks. */
  voice?: string
  /** A saved character config, exactly as the site stores it. */
  config: Record<string, unknown>
}

/** The shared content cast (also used by the composite studio and `npm run cast:render`). */
export const CAST_PATH = path.resolve(process.cwd(), 'content/characters/cast.json')

/**
 * The cast by key, with every alias and first name as another key for the same member, so a
 * lesson can say `juno`, `host-crab` or `crab_juno_marsh`.
 */
export function loadCast(file = CAST_PATH): Record<string, CastMember> {
  const cast: Record<string, CastMember & { aliases?: string[] }> = JSON.parse(fs.readFileSync(file, 'utf8')).cast
  const out: Record<string, CastMember> = {}
  for (const [key, member] of Object.entries(cast)) {
    out[key] = member
    out[key.replace(/^(lobster|crab)_/, '')] = member
    for (const alias of member.aliases ?? []) out[alias] = member
  }
  return out
}

/** The 3D look for a cast member, resolved the way the site resolves a saved character. */
export function castLook(id: string, cast = loadCast(), equipment?: CastSpot['equipment']): Avatar3DLook {
  const member = cast[id]
  if (!member) throw new Error(`No cast member "${id}" in content/characters/cast.json (have: ${Object.keys(cast).join(', ')})`)
  // Lessons start everyone at rest; poses come from the scene cues.
  const own = (member.config.equipment ?? {}) as Record<string, unknown>
  const config = parseLobsterAvatarConfig({ pose: 'rest', ...member.config, ...(equipment ? { equipment: { ...own, ...equipment } } : {}) })
  if (!config) throw new Error(`Cast member "${id}" has an invalid character config`)
  for (const [slot, piece] of Object.entries(equipment ?? {})) {
    if (config.equipment?.[slot as keyof typeof config.equipment]?.visualKey !== piece.visualKey) throw new Error(`Cast member "${id}": "${piece.visualKey}" does not fit slot "${slot}" (or is not a gear key)`)
  }
  return lookFromConfig(config)
}

/** Everyone on stage, with marks; a lesson without a cast list has only its host, centre. */
export function castOf(lesson: Pick<Lesson, 'host' | 'cast'>): CastSpot[] {
  if (!lesson.cast?.length) return [{ id: lesson.host, at: 'center' }]
  // The host comes first: the camera's framing is built around it.
  return [...lesson.cast].sort((a, b) => Number(b.id === lesson.host) - Number(a.id === lesson.host))
}

/** Who speaks a scene: a cast id or the narrator. */
export function speakerOf(lesson: Pick<Lesson, 'host'>, scene: Pick<LessonScene, 'speaker'>): string {
  return scene.speaker ?? lesson.host
}

/** Words as the voice step counts them (hyphenated words split, spoken domains joined). */
export const wordsOf = (text: string) => tokenizeScriptText(text.trim())

/** The full narration: every spoken scene's line, in order. */
export function narrationOf(lesson: Pick<Lesson, 'scenes'>): string {
  return lesson.scenes
    .map((s) => s.line.trim())
    .filter(Boolean)
    .join(' ')
}

function isDisallowedMediaPath(rawPath: string): boolean {
  const norm = rawPath.replace(/\\/g, '/').replace(/^\.\//, '')
  return norm.startsWith('public/') || norm.startsWith('src/') || norm === 'public' || norm === 'src'
}

function createStageTracker(lesson: Pick<Lesson, 'host' | 'cast' | 'set' | 'aspect'>) {
  const cast = castOf(lesson)
  const ids = cast.map((c) => c.id)
  const offX = offStageX(lesson.set, lesson.aspect)
  let herePos = new Map(cast.map((c) => [c.id, spotPosition(c.from ?? c.at, cast.length, lesson.set, lesson.aspect)]))
  let afterPos = herePos
  const offStage = new Map(cast.map((c) => [c.id, Boolean(c.from)]))

  const advanceWalks = (scene: LessonScene, subject: string) => {
    herePos = afterPos
    afterPos = new Map(herePos)
    const walkOf = (id: string) => (id === subject ? scene.walk : scene.act?.[id]?.walk)
    for (const member of cast) {
      const w = walkOf(member.id)
      if (!w) continue
      if ([...MARKS, ...OFF_STAGE].includes(w.to)) {
        afterPos.set(member.id, spotPosition(w.to, cast.length, lesson.set, lesson.aspect))
      }
      if (OFF_STAGE.includes(w.to as OffStage)) offStage.set(member.id, true)
      else if (MARKS.includes(w.to as Mark)) offStage.set(member.id, false)
    }
  }

  const validateLook = (problems: string[], at: string, ownerId: string, lookVal: string | undefined, scene: LessonScene, speaker: string) => {
    if (lookVal === undefined) return
    if (!ids.includes(ownerId)) return
    if (lookVal === ownerId) {
      problems.push(`${at}: ${ownerId} cannot look at themselves`)
      return
    }
    if (!LOOKS.includes(lookVal as LessonLook) && lookVal !== 'other' && !ids.includes(lookVal)) {
      problems.push(`${at} look "${lookVal}" is not one of ${LOOKS.join(', ')}, other, or a cast id (${ids.join(', ')})`)
      return
    }
    if (
      cast.length >= 2 &&
      !scene.sourceClip &&
      speaker !== NARRATOR &&
      !scene.overlay &&
      !scene.brollVideo &&
      (lookVal === 'left' || lookVal === 'right') &&
      !offStage.get(ownerId)
    ) {
      const ownerX = afterPos.get(ownerId)?.x ?? 0
      const hasTargetOnSide = cast.some((c) => {
        if (c.id === ownerId) return false
        const ax = afterPos.get(c.id)?.x ?? 0
        const hx = herePos.get(c.id)?.x ?? 0
        const visible = Math.abs(ax) < offX - 0.5 || ax !== hx
        if (!visible) return false
        return lookVal === 'left' ? ax < ownerX - 0.1 || hx < ownerX - 0.1 : ax > ownerX + 0.1 || hx > ownerX + 0.1
      })
      if (!hasTargetOnSide) {
        const otherId = cast.find((c) => c.id !== ownerId)?.id ?? 'other'
        problems.push(
          `${at}: ${ownerId} has look "${lookVal}" but nobody stands to their viewer-${lookVal} — use a cast id (e.g. "${otherId}"), "other", or "camera"`,
        )
      }
    }
  }

  return { cast, ids, offStage, advanceWalks, validateLook }
}

function validateSceneCameraFields(problems: string[], at: string, scene: LessonScene) {
  if (scene.angle !== undefined && (typeof scene.angle !== 'number' || !Number.isFinite(scene.angle) || scene.angle < -32 || scene.angle > 32)) {
    problems.push(`${at} angle must be between -32 and 32 degrees`)
  }
  if (scene.roll !== undefined && (typeof scene.roll !== 'number' || !Number.isFinite(scene.roll) || scene.roll < -11 || scene.roll > 11)) {
    problems.push(`${at} roll must be between -11 and 11 degrees`)
  }
  if (scene.fov !== undefined && (typeof scene.fov !== 'number' || !Number.isFinite(scene.fov) || scene.fov < 20 || scene.fov > 54)) {
    problems.push(`${at} fov must be between 20 and 54 degrees`)
  }
  if (scene.zoom !== undefined && (typeof scene.zoom !== 'number' || !Number.isFinite(scene.zoom) || scene.zoom < 0.5 || scene.zoom > 1.8)) {
    problems.push(`${at} zoom must be between 0.5 and 1.8`)
  }
  if (scene.lift !== undefined && (typeof scene.lift !== 'number' || !Number.isFinite(scene.lift) || scene.lift < -1.0 || scene.lift > 1.5)) {
    problems.push(`${at} lift must be between -1.0 and 1.5`)
  }
}

/**
 * A long-form clip is a run of scenes cut into a longer video by create-longform: it needs a cast
 * and scenes the renderer can direct, but no hook, platform copy or word budget of a short.
 */
function clipProblems(lesson: Lesson): string[] {
  const problems: string[] = []
  if (!lesson.id?.trim() || !lesson.host?.trim()) problems.push('a clip needs an id and a host')
  if (!Array.isArray(lesson.scenes) || lesson.scenes.length < 1 || lesson.scenes.length > 16) problems.push('a clip has one to sixteen scenes')
  const tracker = createStageTracker(lesson)
  const { ids, offStage } = tracker
  if (!ids.includes(lesson.host)) problems.push('cast must include the host')
  if (lesson.set && !SET_NAMES.includes(lesson.set)) problems.push(`set "${lesson.set}" is not one of ${SET_NAMES.join(', ')}`)
  if (lesson.setVariant !== undefined && !/^[a-z0-9-]+$/.test(lesson.setVariant)) {
    problems.push('setVariant must be lowercase kebab-case (a-z, 0-9, -)')
  }
  if (Object.prototype.hasOwnProperty.call(lesson, 'tag') && (lesson as { tag?: unknown }).tag !== undefined) {
    problems.push('remove "tag" — floating top-left corner pills are not allowed')
  }
  lesson.scenes?.forEach((scene, i) => {
    const at = `scene ${i + 1}`
    if (!scene.line?.trim()) problems.push(`${at} has no line`)
    if (!(scene.shot in SHOTS)) problems.push(`${at} shot "${scene.shot}" is not one of ${Object.keys(SHOTS).join(', ')}`)
    validateSceneCameraFields(problems, at, scene)
    if (scene.speaker && scene.speaker !== NARRATOR && !ids.includes(scene.speaker)) problems.push(`${at} speaker "${scene.speaker}" is not in the cast`)
    const speaker = speakerOf(lesson, scene)
    const subject = speaker === NARRATOR ? lesson.host : speaker
    if (speaker !== NARRATOR && offStage.get(speaker)) {
      problems.push(
        `${at}: ${speaker} cannot speak while off stage or walking on from off stage — start them on their mark (remove "from") or have them enter silently before speaking`,
      )
    }
    tracker.advanceWalks(scene, subject)
    const directions: [string, CharacterDirection][] = [['scene', scene], ...Object.entries(scene.act ?? {})]
    for (const [who, d] of directions) {
      if (who !== 'scene' && !ids.includes(who)) problems.push(`${at} directs "${who}", who is not in the cast`)
      tracker.validateLook(problems, at, who === 'scene' ? subject : who, d.look, scene, speaker)
    }
    if (scene.brollVideo) {
      if (typeof scene.brollVideo.path !== 'string' || !scene.brollVideo.path.trim()) {
        problems.push(`${at} brollVideo needs a path`)
      } else if (isDisallowedMediaPath(scene.brollVideo.path)) {
        problems.push(`${at} brollVideo path must stay outside public/ and src/`)
      }
      if (scene.brollVideo.start !== undefined && (typeof scene.brollVideo.start !== 'number' || !Number.isFinite(scene.brollVideo.start) || scene.brollVideo.start < 0)) {
        problems.push(`${at} brollVideo start must be >= 0`)
      }
    }
  })
  return problems
}

const HOOK_JARGON = /\b(?:moltology|moltmatch|moltmaxxing|meltmaxxing|benthic|codex|ecdysis|carcinization|molt(?:ed|ing|s)?|[a-fs]-tier)\b/i

const COMMON_NOUN_CAST_NAMES = new Set(['kit', 'moss'])
const COMMON_NOUN_MODIFIERS = new Set([
  'a',
  'an',
  'the',
  'starter',
  'tool',
  'first-aid',
  'first aid',
  'art',
  'green',
  'wet',
  'sea',
  'irish',
  'spanish',
  'repair',
  'press',
  'media',
  'survival',
  'travel',
  'makeup',
  'sewing',
  'model',
  'test',
  'dev',
  'sdk',
  'ui',
  'design',
])

function defaultCastFirstNames(): Set<string> {
  return new Set(
    Object.values(loadCast())
      .map((member) => member.name?.split(' ')[0].toLowerCase())
      .filter((n): n is string => Boolean(n)),
  )
}

/**
 * Returns deduplicated lowercased cast first names found in viewer-facing text.
 * Strips URLs, @handles, and #hashtags first, and matches common-noun names (Kit, Moss)
 * only when capitalized and not preceded by ordinary modifiers (e.g. "Starter Kit").
 */
export function findCastNamesInText(text: string, castNames?: Set<string>): string[] {
  if (!text?.trim()) return []
  const names = castNames ?? defaultCastFirstNames()
  const cleaned = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/@[\p{L}\p{N}_.-]+/gu, ' ')
    .replace(/#[\p{L}\p{N}_-]+/gu, ' ')
  const found: string[] = []
  const seen = new Set<string>()
  const wordRe = /(?<![\p{L}\p{N}])([\p{L}]+)(?![\p{L}\p{N}])/gu
  for (const match of cleaned.matchAll(wordRe)) {
    const raw = match[1]
    const lower = raw.toLowerCase()
    if (!names.has(lower) || seen.has(lower)) continue
    if (COMMON_NOUN_CAST_NAMES.has(lower)) {
      if (!/^\p{Lu}/u.test(raw)) continue
      const idx = match.index ?? 0
      const before = cleaned.slice(0, idx)
      const prevMatch = before.match(/([\p{L}-]+(?:\s+[\p{L}-]+)?)\s+$/u)
      if (prevMatch) {
        const parts = prevMatch[1].toLowerCase().split(/\s+/)
        const last1 = parts[parts.length - 1]
        const last2 = parts.length >= 2 ? parts.slice(-2).join(' ') : ''
        if (COMMON_NOUN_MODIFIERS.has(last1) || (last2 && COMMON_NOUN_MODIFIERS.has(last2))) {
          continue
        }
      }
    }
    seen.add(lower)
    found.push(lower)
  }
  return found
}

/** Keep old scripts usable for silent blocking tests while requiring an opening title or sticker for finished shorts. */
function hookStickerProblems(lesson: Lesson, required: boolean): string[] {
  const sticker = lesson.hookSticker
  const title = lesson.hookTitle
  if (lesson.aspect === '16:9' || lesson.format === 'clip') {
    const out: string[] = []
    if (sticker) out.push('hookSticker is only for portrait shorts')
    if (title) out.push('hookTitle is only for portrait shorts')
    return out
  }
  if (sticker && title) return ['Use either hookTitle or hookSticker, not both']
  if (!sticker && !title && !required) return []
  const problems: string[] = []
  const headline = typeof lesson.hookHeadline === 'string' ? lesson.hookHeadline.trim() : ''
  const count = headline.split(/\s+/).filter(Boolean).length
  const minWords = lesson.hookMode === 'title-card' ? 2 : 3
  if (count < minWords || count > 6) problems.push(`hookHeadline needs ${minWords}–6 everyday words. Move the setup into scene 2.`)
  const names = defaultCastFirstNames()
  const named = headline.toLowerCase().split(/[^\p{L}\p{N}]+/u).find((word) => names.has(word))
  if (named) problems.push(`hookHeadline mentions cast member "${named}". Open on the situation instead.`)
  if (HOOK_JARGON.test(headline)) {
    problems.push('hookHeadline needs plain language a first-time viewer understands')
  }
  if (!lesson.allowCastNames) {
    ;(lesson.scenes ?? []).forEach((scene, i) => {
      if (scene.sourceClip || !scene.line?.trim()) return
      for (const name of findCastNamesInText(scene.line, names)) {
        problems.push(
          `scene ${i + 1} line mentions cast member "${name}". Drop character names from spoken dialogue (or set allowCastNames: true if a gag genuinely requires it).`,
        )
      }
    })
    for (const name of findCastNamesInText(lesson.caption ?? '', names)) {
      problems.push(
        `caption mentions cast member "${name}". Write captions for strangers who do not know character names (use stances or plain descriptions instead, or set allowCastNames: true).`,
      )
    }
    for (const name of findCastNamesInText(lesson.youtubeTitle ?? '', names)) {
      problems.push(
        `youtubeTitle mentions cast member "${name}". Keep titles plain for strangers who do not know character names (or set allowCastNames: true).`,
      )
    }
  }
  if (title) {
    for (const p of hookTitleProblems(title, headline, { hookMode: lesson.hookMode, castNames: names, jargonPattern: HOOK_JARGON })) {
      if (!problems.includes(p)) problems.push(p)
    }
    if (lesson.scenes?.[0]?.overlay) problems.push('Scene 1 is reserved for the hookTitle. Move the overlay to a later scene.')
    return problems
  }
  if (!sticker) return [...problems, 'Add a hookTitle (or hookSticker) for the opening line. See animated-lessons/references/lesson-format.md.']
  if (typeof sticker.path !== 'string' || !sticker.path.trim() || isDisallowedMediaPath(sticker.path)) {
    problems.push('hookSticker needs a transparent PNG path outside public/ and src/')
  }
  if (!Array.isArray(sticker.lines) || sticker.lines.length < 1 || sticker.lines.length > 2 ||
      sticker.lines.some((line) => typeof line !== 'string' || !line.trim() || /[\r\n]/.test(line) || line.length > 16) ||
      sticker.lines.join(' ') !== headline) {
    problems.push('hookSticker.lines must match hookHeadline exactly in 1–2 lines of at most 16 characters each')
  }
  if (!Number.isInteger(sticker.minLetterHeightPx) || sticker.minLetterHeightPx < 1) {
    problems.push('hookSticker.minLetterHeightPx needs the measured height of the smallest letter body in the source PNG')
  }
  if (lesson.scenes?.[0]?.overlay) problems.push('Scene 1 is reserved for the hookSticker. Move the overlay to a later scene.')
  return problems
}

/** Problems that would make a bad render or a bad short. */
export function lessonProblems(lesson: Lesson, { requireHookSticker = false } = {}): string[] {
  const problems = hookStickerProblems(lesson, requireHookSticker)
  if (lesson.allowCastNames !== undefined && typeof lesson.allowCastNames !== 'boolean') {
    problems.push('allowCastNames must be a boolean')
  }
  if (lesson.hookMode !== undefined && lesson.hookMode !== 'spoken' && lesson.hookMode !== 'title-card') {
    problems.push('hookMode must be "spoken" or "title-card"')
  }
  if (lesson.hookDuration !== undefined && (typeof lesson.hookDuration !== 'number' || !Number.isFinite(lesson.hookDuration) || lesson.hookDuration < 0.8 || lesson.hookDuration > 3.0)) {
    problems.push('hookDuration must be between 0.8 and 3.0 seconds')
  }
  if (lesson.captionY !== undefined && (typeof lesson.captionY !== 'number' || !Number.isInteger(lesson.captionY) || lesson.captionY < 800 || lesson.captionY > 1520)) {
    problems.push('captionY must be an integer between 800 and 1520')
  }
  if (Array.isArray(lesson.scenes) && lesson.scenes.some(s => s.musicRest !== undefined && typeof s.musicRest !== 'boolean')) problems.push('musicRest must be boolean')
  if (lesson.score !== undefined && lesson.score !== false && (typeof lesson.score !== 'string' || !lesson.score.trim())) problems.push('score needs musical direction or false')
  if (lesson.format === 'clip') return [...problems, ...clipProblems(lesson)]
  for (const key of ['id', 'title', 'topic', 'series', 'host', 'hookHeadline', 'caption', 'firstComment', 'youtubeTitle', 'youtubeDescription'] as const) {
    if (typeof lesson[key] !== 'string' || !lesson[key].trim()) problems.push(`needs ${key}`)
  }
  if (lesson.format !== 'short' && lesson.format !== 'sketch' && lesson.format !== 'reaction') {
    problems.push('format must be "short", "sketch", "reaction" or "clip"')
  }
  const cast = castOf(lesson)
  const multiCast = cast.length > 1
  const isSketch = lesson.format === 'sketch'
  const isReaction = lesson.format === 'reaction'
  const minScenes = isSketch ? 4 : isReaction ? 5 : 6
  const maxScenes = isReaction || (!isSketch && multiCast) ? 12 : 10
  if (!Array.isArray(lesson.scenes) || lesson.scenes.length < minScenes || lesson.scenes.length > maxScenes) {
    problems.push(
      isSketch
        ? 'a sketch has four to ten scenes'
        : isReaction
          ? 'a reaction has five to twelve scenes'
          : !multiCast || lesson.scenes?.length < minScenes
            ? 'a short has six to ten scenes'
            : 'a multi-cast short has six to twelve scenes',
    )
  }
  const ids = cast.map((c) => c.id)
  if (!ids.includes(lesson.host)) problems.push('cast must include the host')
  if (new Set(cast.map((c) => c.at)).size !== cast.length) problems.push('each cast member needs their own mark')
  if (cast.some((c) => !MARKS.includes(c.at))) problems.push(`cast marks are ${MARKS.join(', ')}`)
  for (const c of cast) {
    if (c.from && !OFF_STAGE.includes(c.from)) problems.push(`${c.id} starts "${c.from}"; entrances start ${OFF_STAGE.join(' or ')}`)
    const walks = (lesson.scenes ?? []).some((sc) => (speakerOf(lesson, sc) === c.id || (speakerOf(lesson, sc) === NARRATOR && c.id === lesson.host) ? sc.walk : sc.act?.[c.id]?.walk))
    if (c.from && !walks) problems.push(`${c.id} starts off stage but never walks on`)
  }
  if (lesson.acting && !ACTING.includes(lesson.acting)) problems.push(`acting "${lesson.acting}" is not one of ${ACTING.join(', ')}`)
  if (Object.prototype.hasOwnProperty.call(lesson, 'tag') && (lesson as { tag?: unknown }).tag !== undefined) {
    problems.push('remove "tag" — floating top-left corner pills are not allowed')
  }
  if (lesson.set && !SET_NAMES.includes(lesson.set)) problems.push(`set "${lesson.set}" is not one of ${SET_NAMES.join(', ')}`)
  if (lesson.setVariant !== undefined && !/^[a-z0-9-]+$/.test(lesson.setVariant)) {
    problems.push('setVariant must be lowercase kebab-case (a-z, 0-9, -)')
  }
  if (
    lesson.seasonalTreatment !== undefined &&
    !['evergreen', 'season-only', 'restrained', 'strong'].includes(lesson.seasonalTreatment)
  ) {
    problems.push('seasonalTreatment must be evergreen, season-only, restrained or strong')
  }
  if (lesson.isAiGenerated !== undefined && typeof lesson.isAiGenerated !== 'boolean') {
    problems.push('isAiGenerated must be a boolean')
  }
  if (lesson.containsSyntheticMedia !== undefined && typeof lesson.containsSyntheticMedia !== 'boolean') {
    problems.push('containsSyntheticMedia must be a boolean')
  }
  if (!Array.isArray(lesson.hashtags) || lesson.hashtags.length > 3) problems.push('at most three hashtags')
  const scenes = Array.isArray(lesson.scenes) ? lesson.scenes : []
  const tracker = createStageTracker(lesson)
  let clipCount = 0
  let totalClipDuration = 0
  scenes.forEach((scene, i) => {
    const at = `scene ${i + 1}`
    const activeMedia = [
      scene.sourceClip ? 'sourceClip' : null,
      scene.monitorImage ? 'monitorImage' : null,
      scene.forumCard ? 'forumCard' : null,
      scene.monitorVideo ? 'monitorVideo' : null,
      scene.brollVideo ? 'brollVideo' : null,
    ].filter((m): m is string => Boolean(m))
    if (activeMedia.length > 1) {
      if (activeMedia.length === 2 && scene.sourceClip && scene.monitorImage) {
        problems.push(`${at} cannot have both sourceClip and monitorImage`)
      } else {
        problems.push(`${at} can only use one of sourceClip, monitorImage, forumCard, monitorVideo or brollVideo`)
      }
    }
    if (scene.monitorImage) {
      if (i === 0) problems.push('scene 1 cannot have a monitorImage (the hookHeadline occupies the monitor zone)')
      const mi = scene.monitorImage
      if (typeof mi.path !== 'string' || !mi.path.trim()) {
        problems.push(`${at} monitorImage needs a path`)
      } else if (isDisallowedMediaPath(mi.path)) {
        problems.push(`${at} monitorImage path must stay outside public/ and src/`)
      }
      if (mi.label !== undefined && (typeof mi.label !== 'string' || mi.label.trim().length > 90)) {
        problems.push(`${at} monitorImage label must be at most 90 characters`)
      }
    }
    if (scene.forumCard) {
      if (i === 0) problems.push('scene 1 cannot have a forumCard (the hookHeadline occupies the monitor zone)')
      const fc = scene.forumCard
      const validStage = (s: unknown) => s === undefined || s === 1 || s === 2 || s === 3 || s === 4
      if (!['post', 'reply', 'versus'].includes(fc.kind)) {
        problems.push(`${at} forumCard kind must be "post", "reply" or "versus"`)
      }
      if (fc.label !== undefined && (typeof fc.label !== 'string' || fc.label.trim().length > 90)) {
        problems.push(`${at} forumCard label must be at most 90 characters`)
      }
      if (!validStage(fc.stage)) {
        problems.push(`${at} forumCard stage must be 1, 2, 3 or 4`)
      }
      if (fc.upvotes !== undefined && (typeof fc.upvotes !== 'number' || !Number.isFinite(fc.upvotes) || fc.upvotes < 0)) {
        problems.push(`${at} forumCard upvotes must be >= 0`)
      }
      if (fc.repliesCount !== undefined && (typeof fc.repliesCount !== 'number' || !Number.isFinite(fc.repliesCount) || fc.repliesCount < 0)) {
        problems.push(`${at} forumCard repliesCount must be >= 0`)
      }
      if (fc.kind === 'post') {
        if (typeof fc.title !== 'string' || !fc.title.trim() || fc.title.trim().length > 140) {
          problems.push(`${at} forumCard post needs a title (1–140 chars)`)
        }
        if (typeof fc.author !== 'string' || !fc.author.trim()) {
          problems.push(`${at} forumCard post needs an author`)
        }
        if (typeof fc.excerpt !== 'string' || !fc.excerpt.trim() || fc.excerpt.trim().length > 280) {
          problems.push(`${at} forumCard post needs an excerpt (1–280 chars)`)
        }
      } else if (fc.kind === 'reply') {
        if (typeof fc.author !== 'string' || !fc.author.trim()) {
          problems.push(`${at} forumCard reply needs an author`)
        }
        if (typeof fc.excerpt !== 'string' || !fc.excerpt.trim() || fc.excerpt.trim().length > 280) {
          problems.push(`${at} forumCard reply needs an excerpt (1–280 chars)`)
        }
      } else if (fc.kind === 'versus') {
        if (!Array.isArray(fc.entries) || fc.entries.length !== 2) {
          problems.push(`${at} forumCard versus needs 2 entries`)
        } else {
          fc.entries.forEach((entry, idx) => {
            if (!entry || typeof entry.author !== 'string' || !entry.author.trim()) {
              problems.push(`${at} forumCard versus entry ${idx + 1} needs an author`)
            }
            if (!entry || typeof entry.excerpt !== 'string' || !entry.excerpt.trim() || entry.excerpt.trim().length > 180) {
              problems.push(`${at} forumCard versus entry ${idx + 1} needs an excerpt (1–180 chars)`)
            }
            if (!validStage(entry?.stage)) {
              problems.push(`${at} forumCard versus entry ${idx + 1} stage must be 1, 2, 3 or 4`)
            }
            if (entry?.upvotes !== undefined && (typeof entry.upvotes !== 'number' || !Number.isFinite(entry.upvotes) || entry.upvotes < 0)) {
              problems.push(`${at} forumCard versus entry ${idx + 1} upvotes must be >= 0`)
            }
          })
        }
      }
    }
    if (scene.monitorVideo) {
      if (i === 0) problems.push('scene 1 cannot have a monitorVideo (the hookHeadline occupies the monitor zone)')
      const mv = scene.monitorVideo
      if (typeof mv.path !== 'string' || !mv.path.trim()) {
        problems.push(`${at} monitorVideo needs a path`)
      } else if (isDisallowedMediaPath(mv.path)) {
        problems.push(`${at} monitorVideo path must stay outside public/ and src/`)
      }
      if (mv.start !== undefined && (typeof mv.start !== 'number' || !Number.isFinite(mv.start) || mv.start < 0)) {
        problems.push(`${at} monitorVideo start must be >= 0`)
      }
      if (mv.label !== undefined && (typeof mv.label !== 'string' || mv.label.trim().length > 90)) {
        problems.push(`${at} monitorVideo label must be at most 90 characters`)
      }
    }
    if (scene.brollVideo) {
      const bv = scene.brollVideo
      if (typeof bv.path !== 'string' || !bv.path.trim()) {
        problems.push(`${at} brollVideo needs a path`)
      } else if (isDisallowedMediaPath(bv.path)) {
        problems.push(`${at} brollVideo path must stay outside public/ and src/`)
      }
      if (bv.start !== undefined && (typeof bv.start !== 'number' || !Number.isFinite(bv.start) || bv.start < 0)) {
        problems.push(`${at} brollVideo start must be >= 0`)
      }
    }
    if (scene.sourceClip) {
      clipCount++
      if (!isReaction) problems.push(`${at}: sourceClip is only supported on "reaction" episodes`)
      if (i === 0) problems.push('scene 1 cannot be a sourceClip (put the spoken hookHeadline first)')
      if (scene.line?.trim()) problems.push(`${at} has a sourceClip so line must be empty`)
      const sc = scene.sourceClip
      if (typeof sc.path !== 'string' || !sc.path.trim()) {
        problems.push(`${at} sourceClip needs a path`)
      } else if (isDisallowedMediaPath(sc.path)) {
        problems.push(`${at} sourceClip path must stay outside public/ and src/`)
      }
      if (typeof sc.start !== 'number' || !Number.isFinite(sc.start) || sc.start < 0) {
        problems.push(`${at} sourceClip start must be >= 0`)
      }
      if (typeof sc.duration !== 'number' || !Number.isFinite(sc.duration) || sc.duration < MIN_CLIP_SECONDS || sc.duration > MAX_CLIP_SECONDS) {
        problems.push(`${at} sourceClip duration must be between ${MIN_CLIP_SECONDS}s and ${MAX_CLIP_SECONDS}s`)
      } else {
        totalClipDuration += sc.duration
      }
      if (typeof sc.attribution !== 'string' || !sc.attribution.trim() || sc.attribution.trim().length > 90) {
        problems.push(`${at} sourceClip needs attribution of at most 90 characters`)
      }
      if (sc.layout !== undefined && sc.layout !== 'monitor' && sc.layout !== 'inset-only') {
        problems.push(`${at} sourceClip layout must be "monitor" or "inset-only"`)
      }
    } else if (!scene.line?.trim()) {
      problems.push(`${at} has no line`)
    }
    if (!scene.description?.trim()) problems.push(`${at} has no description`)
    if (!(scene.shot in SHOTS)) problems.push(`${at} shot "${scene.shot}" is not one of ${Object.keys(SHOTS).join(', ')}`)
    validateSceneCameraFields(problems, at, scene)
    if (scene.move && !MOVES.includes(scene.move)) problems.push(`${at} move "${scene.move}" is not one of ${MOVES.join(', ')}`)
    if (scene.frame && !FRAMES.includes(scene.frame)) problems.push(`${at} frame "${scene.frame}" is not one of ${FRAMES.join(', ')}`)
    if (scene.speaker && scene.speaker !== NARRATOR && !ids.includes(scene.speaker)) problems.push(`${at} speaker "${scene.speaker}" is not in the cast`)
    if (scene.focus && scene.focus !== 'all' && scene.focus !== 'bachelors' && !ids.includes(scene.focus)) problems.push(`${at} focus "${scene.focus}" is not in the cast`)
    if (scene.punch && (typeof scene.punch.word !== 'number' || scene.punch.word < 0 || scene.punch.word >= wordsOf(scene.line ?? '').length)) problems.push(`${at} punch word ${scene.punch.word} is outside its line`)
    if (scene.punch?.zoom !== undefined && !(scene.punch.zoom >= 1.1 && scene.punch.zoom <= 2.2)) problems.push(`${at} punch zoom should be 1.1 to 2.2`)
    const count = wordsOf(scene.line ?? '').length
    let lastCut = 0
    for (const cut of scene.cuts ?? []) {
      if (!Number.isInteger(cut.word) || cut.word < 1 || cut.word >= count) problems.push(`${at} cut word ${cut.word} must be 1 to ${count - 1}`)
      else if (cut.word <= lastCut) problems.push(`${at} cuts must be in word order`)
      else lastCut = cut.word
      if (cut.shot && !(cut.shot in SHOTS)) problems.push(`${at} cut shot "${cut.shot}" is not one of ${Object.keys(SHOTS).join(', ')}`)
      if (cut.focus && !ids.includes(cut.focus)) problems.push(`${at} cut focus "${cut.focus}" is not in the cast`)
      if (cut.move && !CUT_MOVES.includes(cut.move)) problems.push(`${at} cut move "${cut.move}" is not one of ${CUT_MOVES.join(', ')}`)
    }
    if (scene.cuts?.length && (scene.sourceClip || scene.monitorImage || scene.forumCard || scene.monitorVideo || scene.brollVideo || scene.overlay)) problems.push(`${at} can't cut inside a monitor, clip, B-roll or overlay scene`)
    if (scene.cuts?.length && scene.punch) problems.push(`${at} use either cuts or a punch, not both`)
    for (const fx of scene.sfx ?? []) {
      if (!SFX_NAMES.includes(fx.sound)) {
        problems.push(`${at} sfx "${fx.sound}" is not one of ${SFX_NAMES.join(', ')}`)
      }
      if (fx.at !== undefined && fx.at !== 'start' && fx.at !== 'end') {
        problems.push(`${at} sfx at must be "start" or "end"`)
      }
      if (fx.word !== undefined && (scene.sourceClip || fx.word < 0 || fx.word >= count)) {
        problems.push(`${at} sfx word ${fx.word} is outside its ${count}-word line`)
      }
      if (fx.volume !== undefined && (typeof fx.volume !== 'number' || !Number.isFinite(fx.volume) || fx.volume < 0.05 || fx.volume > 2.0)) {
        problems.push(`${at} sfx volume should be 0.05 to 2.0`)
      }
      if (fx.delay !== undefined && (typeof fx.delay !== 'number' || !Number.isFinite(fx.delay) || fx.delay < -2 || fx.delay > 10)) {
        problems.push(`${at} sfx delay should be -2 to 10`)
      }
    }
    const sceneSpeaker = scene.sourceClip ? NARRATOR : speakerOf(lesson, scene)
    const sceneSubject = sceneSpeaker === NARRATOR ? lesson.host : sceneSpeaker
    if (!scene.sourceClip && sceneSpeaker !== NARRATOR && tracker.offStage.get(sceneSpeaker)) {
      problems.push(
        `${at}: ${sceneSpeaker} cannot speak while off stage or walking on from off stage — start them on their mark (remove "from") or have them enter silently before speaking`,
      )
    }
    tracker.advanceWalks(scene, sceneSubject)
    const directions: [string, CharacterDirection][] = [['scene', scene], ...Object.entries(scene.act ?? {})]
    for (const [who, d] of directions) {
      if (who !== 'scene' && !ids.includes(who)) problems.push(`${at} directs "${who}", who is not in the cast`)
      tracker.validateLook(problems, at, who === 'scene' ? sceneSubject : who, d.look, scene, sceneSpeaker)
      if (d.pose && !AVATAR_POSES.includes(d.pose)) problems.push(`${at} pose "${d.pose}" is not one of ${AVATAR_POSES.join(', ')}`)
      // The think pose holds a claw at the chin, right over the mouth: fine for a listener, but it
      // hides the lip sync on a character who is talking.
      const talking = !scene.sourceClip && (who === 'scene' ? speakerOf(lesson, scene) !== NARRATOR : who === speakerOf(lesson, scene))
      if (talking && d.pose === 'think') problems.push(`${at}: the speaker can't use the think pose (its claw covers the mouth); give it to a listener`)
      if (d.acting && !ACTING.includes(d.acting)) problems.push(`${at} acting "${d.acting}" is not one of ${ACTING.join(', ')}`)
      if (d.walk) {
        if (![...MARKS, ...OFF_STAGE].includes(d.walk.to)) problems.push(`${at} walk to "${d.walk.to}" is not one of ${[...MARKS, ...OFF_STAGE].join(', ')}`)
        if (d.walk.word !== undefined && (scene.sourceClip || d.walk.word < 0 || d.walk.word >= count)) problems.push(`${at} walk word ${d.walk.word} is outside its ${count}-word line`)
        if (d.walk.style !== undefined && d.walk.style !== 'forward' && d.walk.style !== 'sideways') problems.push(`${at} walk style "${d.walk.style}" is forward or sideways`)
        if (d.walk.seconds !== undefined && !(d.walk.seconds >= 0.3 && d.walk.seconds <= 6)) problems.push(`${at} walk seconds should be 0.3 to 6`)
      }
      for (const f of facesOf(d.face)) {
        if (!isFace(f.face)) problems.push(`${at} face "${f.face}" is not one of ${FACES.join(', ')}`)
        if (f.word !== undefined && (scene.sourceClip || f.word < 0 || f.word >= count)) problems.push(`${at} face word ${f.word} is outside its ${count}-word line`)
      }
      for (const g of d.gesture ?? []) {
        if (!GESTURES.includes(g.kind)) problems.push(`${at} gesture "${g.kind}" is not one of ${GESTURES.join(', ')}`)
        if (scene.sourceClip || (g.word !== undefined && (g.word < 0 || g.word >= count))) {
          problems.push(`${at} gesture word ${g.word ?? '(none)'} is outside its ${count}-word line`)
        }
      }
      for (const r of d.react ?? []) {
        if (!REACTIONS.includes(r.kind)) problems.push(`${at} reaction "${r.kind}" is not one of ${REACTIONS.join(', ')}`)
        if (scene.sourceClip || (r.word !== undefined && (r.word < 0 || r.word >= count))) {
          problems.push(`${at} reaction word ${r.word ?? '(none)'} is outside its ${count}-word line`)
        }
      }
    }
  })
  if (isReaction && (clipCount < 1 || clipCount > 3)) {
    problems.push('a reaction needs 1 to 3 sourceClip scenes')
  }
  if (totalClipDuration > MAX_TOTAL_CLIP_SECONDS) {
    problems.push(`total sourceClip duration is ${totalClipDuration.toFixed(1)}s; keep under ${MAX_TOTAL_CLIP_SECONDS}s`)
  }
  const first = scenes[0]?.line?.trim() ?? ''
  // Scene 1 is the hook alone: its framing leaves room for the headline, and body subtitles would
  // land on the cast in that framing.
  const isTitleCard = lesson.hookMode === 'title-card'
  if (typeof lesson.hookHeadline === 'string' && lesson.hookHeadline) {
    if (!isTitleCard && first !== lesson.hookHeadline.trim()) problems.push('scene 1 must be exactly the hookHeadline (put the rest of the line in scene 2)')
    if (!requireHookSticker && !lesson.hookSticker && !lesson.hookTitle && wordsOf(lesson.hookHeadline).length >= 14) problems.push('hookHeadline must be under 14 words')
  }
  const words = wordsOf(narrationOf({ scenes })).length
  const maxShortWords = multiCast ? 105 : 80
  if (isSketch ? words < 18 || words > 65 : isReaction ? words < 45 || words > 115 : words < 40 || words > maxShortWords) {
    problems.push(
      isSketch
        ? `narration is ${words} words; aim for 25 to 55 for a comedy sketch`
        : isReaction
          ? `narration is ${words} words; aim for 45 to 115 for a reaction`
          : multiCast
            ? `narration is ${words} words; aim for 40 to 105 for a multi-cast short`
            : `narration is ${words} words; aim for 50 to 65 (up to 75 for a dialogue)`,
    )
  }
  return problems
}

/**
 * Word timings for a silent test render: about 2.6 words a second with pauses at punctuation,
 * so cues and mouth movement land roughly where a real voice would put them.
 */
export function estimateWords(text: string, wordsPerSecond = 2.6): WordBoundaryEvent[] {
  const out: WordBoundaryEvent[] = []
  let t = 150
  for (const word of wordsOf(text)) {
    const ms = Math.max(160, (1000 / wordsPerSecond) * (0.55 + 0.09 * word.replace(/[^a-z0-9]/gi, '').length))
    const sentence = /[.!?]["')\]]?$/.test(word)
    const clause = /[,;:]$/.test(word)
    out.push({ word, startMs: Math.round(t), endMs: Math.round(t + ms), durationMs: Math.round(ms), isSentenceEnd: sentence, isClauseEnd: clause })
    t += ms + (sentence ? 380 : clause ? 180 : 40)
  }
  return out
}

/**
 * A speech level per frame from word timings, for when there is no audio to measure (silent
 * tests): each word opens and closes the mouth about once per syllable.
 */
export function talkFromWords(words: WordBoundaryEvent[], fps: number, frames: number): number[] {
  const talk = new Array<number>(frames).fill(0)
  for (const w of words) {
    const syllables = Math.max(1, (w.word.toLowerCase().match(/[aeiouy]+/g) ?? []).length)
    const from = Math.floor((w.startMs / 1000) * fps)
    const to = Math.ceil((w.endMs / 1000) * fps)
    for (let f = Math.max(0, from); f < Math.min(frames, to); f++) {
      const p = (f / fps - w.startMs / 1000) / Math.max(w.durationMs / 1000, 1e-3)
      talk[f] = Math.max(talk[f], 0.35 + 0.6 * Math.abs(Math.sin(p * Math.PI * syllables)))
    }
  }
  return talk
}

/** When each scene starts and ends, in seconds, from where its first word is spoken or clip plays. */
export function sceneWindows(
  lesson: Pick<Lesson, 'scenes'>,
  words: WordBoundaryEvent[],
  total: number,
  clipWindows?: ClipWindowMap,
): { start: number; end: number; firstWord: number }[] {
  let index = 0
  const firsts = lesson.scenes.map((scene) => {
    const first = index
    index += wordsOf(scene.line).length
    return first
  })
  if (index !== words.length) {
    throw new Error(`Voice has ${words.length} words but the scenes have ${index}; re-run the voice step after editing lines`)
  }
  const LEAD = 0.12
  if (!clipWindows) {
    // A scene cuts in a little before its first word, as an editor would.
    const starts = firsts.map((w, i) => (i === 0 ? 0 : Math.max(0, words[w].startMs / 1000 - LEAD)))
    return starts.map((start, i) => ({ start, end: i + 1 < starts.length ? starts[i + 1] : total, firstWord: firsts[i] }))
  }
  const windows: { start: number; end: number; firstWord: number }[] = []
  for (let i = 0; i < lesson.scenes.length; i++) {
    const prevFloor = i === 0 ? 0 : clipWindows[i - 1] ? clipWindows[i - 1].end : windows[i - 1].start
    const clip = clipWindows[i]
    let start: number
    if (i === 0) {
      start = 0
    } else if (clip) {
      start = clip.start
    } else if (clipWindows[i - 1]) {
      // Snap cleanly back to the studio right as the preceding source clip ends.
      start = clipWindows[i - 1].end
    } else {
      const w = words[firsts[i]]
      start = w ? Math.max(prevFloor, w.startMs / 1000 - LEAD) : prevFloor
    }
    if (i > 0 && start < prevFloor) start = prevFloor
    windows.push({ start, end: total, firstWord: firsts[i] })
  }
  for (let i = 0; i < windows.length; i++) {
    const clip = clipWindows[i]
    if (clip) {
      windows[i].end = clip.end
      if (i + 1 < windows.length && windows[i + 1].start < clip.end) {
        windows[i + 1].start = clip.end
      }
    } else if (i + 1 < windows.length) {
      windows[i].end = windows[i + 1].start
    }
  }
  return windows
}

const PAN = { center: 0, left: 0.22, right: -0.22 } as const
const LOOK_AT: Record<LessonLook, { x: number; y: number } | null> = {
  camera: { x: 0, y: 0 },
  wander: null,
  left: { x: -1.4, y: 0 },
  right: { x: 1.4, y: 0 },
  down: { x: 0, y: -1.2 },
  up: { x: 0, y: 1.2 },
}
const deg = (d: number) => (d * Math.PI) / 180

function pickSpeakerPartner(
  cast: readonly CastSpot[],
  sceneSpeakers: readonly string[],
  sceneIndex: number,
  subject: string,
  isOnStage: (id: string) => boolean,
): string | null {
  for (let k = sceneIndex - 1; k >= 0; k--) {
    const sp = sceneSpeakers[k]
    if (sp !== NARRATOR && sp !== subject && isOnStage(sp)) return sp
  }
  for (let k = sceneIndex + 1; k < sceneSpeakers.length; k++) {
    const sp = sceneSpeakers[k]
    if (sp !== NARRATOR && sp !== subject && isOnStage(sp)) return sp
  }
  return cast.find((c) => c.id !== subject && isOnStage(c.id))?.id ?? cast.find((c) => c.id !== subject)?.id ?? null
}

/** A settled framing, with every part of it filled in. */
type Framing = Required<Pick<CameraCue, 'zoom' | 'tilt' | 'pan' | 'lift' | 'azimuth' | 'roll' | 'fov' | 'targetZ' | 'subject'>>

/** How long a whip pan takes. */
const WHIP_SECONDS = 0.22
/** A cut on a word comes a few frames before it, as the eye needs a moment to find the new subject. */
const CUT_LEAD = 0.1

/** A crash zoom: open well wide, ram into the shot in a fifth of a second and jolt on arrival. */
const crashCues = (t: number, camera: Framing): TimelineCue[] => [
  { t, camera: { ...camera, zoom: camera.zoom * 0.62, cut: true } },
  { t: t + 0.02, camera: { ...camera, rate: 16 } },
  { t: t + 0.16, shake: 1.2 },
]

/** A slow slide past the subject that never quite stops. */
const driftCue = (t: number, camera: Framing, seconds: number, way: number): TimelineCue => {
  const slide = (0.09 / Math.max(0.6, camera.zoom)) * way
  return { t, camera: { ...camera, pan: camera.pan + slide, zoom: camera.zoom * 1.03, dolly: { fromZoom: camera.zoom * 0.97, seconds, ease: 'steady', from: { pan: camera.pan - slide } }, cut: true } }
}

/** A shot has to last this long to be read; a glimpse of a listener can be a little shorter. */
const SHORTEST_SHOT = 1.35
const GLIMPSE = 1.05

/**
 * How an editor covers one long line: hold the first shot to a pause near the middle, then come in
 * closer. On a longer line with someone listening, the second shot is a glimpse of them taking it
 * in, and the talker comes back closer after it. Short lines are left alone.
 */
export function coverLine(
  words: readonly WordBoundaryEvent[],
  start: number,
  end: number,
  scene: number,
  listener: string | undefined,
  zoom: number,
): { t: number; cut: Omit<CoverageCut, 'word'>; tighter: number }[] {
  const length = end - start
  if (length < 3.4 || words.length < 7) return []
  // Places to cut: the start of a word after a breath, best at the end of a sentence.
  const places = words.slice(1).map((w, k) => {
    const before = words[k]
    const gap = (w.startMs - before.endMs) / 1000
    const stop = /[.!?…]["')\]]?$/.test(before.word) ? 1 : /[,;:—-]["')\]]?$/.test(before.word) ? 0.6 : 0
    return { t: w.startMs / 1000 - CUT_LEAD, worth: stop + Math.min(0.5, gap * 1.5) }
  })
  const best = (target: number, from: number, to: number) =>
    places
      .filter((p) => p.t >= from && p.t <= to)
      .map((p) => ({ ...p, worth: p.worth - Math.abs(p.t - target) / length }))
      .sort((a, b) => b.worth - a.worth)[0]
  // Nothing closer than a face: a tight scene covers itself by easing back instead.
  const tighter = zoom < 1.75 ? 1.3 : 0.78
  const glimpse = listener && length >= 4.8 && jitter(scene * 17 + words.length) < 0.75
  if (glimpse) {
    const away = best(start + length * 0.42, start + SHORTEST_SHOT, end - SHORTEST_SHOT - GLIMPSE)
    const back = away && best(away.t + 1.3, away.t + GLIMPSE, Math.min(away.t + 2, end - SHORTEST_SHOT))
    if (away && back) return [{ t: away.t, cut: { shot: 'close', focus: listener }, tighter: 0.92 }, { t: back.t, cut: {}, tighter }]
  }
  const first = best(start + length * 0.5, start + SHORTEST_SHOT, end - SHORTEST_SHOT)
  if (!first) return []
  const out: ReturnType<typeof coverLine> = [{ t: first.t, cut: {}, tighter }]
  // A very long line comes back out again.
  const second = length > 7.5 ? best(first.t + (end - first.t) * 0.55, first.t + 2, end - SHORTEST_SHOT) : undefined
  if (second) out.push({ t: second.t, cut: {}, tighter: 1 })
  return out
}

export interface TimelineOptions {
  width: number
  height: number
  fps: number
  /** Seconds of picture after the last word. */
  tail?: number
  /** Aim this far higher (world units) during the spoken hook so the character sits below the headline. */
  hookLift?: number
}

/**
 * The frame-by-frame plan for one lesson: camera, pose, reactions, gaze and turn cues on the
 * timings of the actual voice, plus each character's speech level per frame (`talkBy`, in cast
 * order; a character that never speaks gets an empty track).
 */
export function buildTimeline(
  lesson: Lesson,
  looks: Record<string, Avatar3DLook>,
  words: WordBoundaryEvent[],
  talkBy: number[][],
  options: TimelineOptions & {
    set?: SetName
    mouthBy?: string[]
    emphasisBy?: number[][]
    accentBy?: number[][]
    clipWindows?: ClipWindowMap
  },
): { timeline: AnimationTimeline; windows: ReturnType<typeof sceneWindows>; hookEnd: number } {
  const fps = options.fps
  const portrait = options.height > options.width
  const activeSet = options.set ?? lesson.set
  const offX = offStageX(activeSet, lesson.aspect)
  const cast = castOf(lesson)
  const index = new Map(cast.map((c, i) => [c.id, i]))
  const homeX = (id: string) => markPosition(cast[index.get(id)!].at, cast.length).x
  // Where everyone stands as the current scene starts (walks move them) and where they end it.
  const startOf = (c: CastSpot) => spotPosition(c.from ?? c.at, cast.length, activeSet, lesson.aspect)
  let here = new Map(cast.map((c) => [c.id, startOf(c)]))
  let after = here
  const xOf = (id: string) => here.get(id)!.x
  const posForGaze = (id: string) => (Math.abs(after.get(id)!.x) < offX - 0.5 ? after.get(id)! : here.get(id)!)
  const lastWord = words.length ? words[words.length - 1].endMs / 1000 : 0
  const lastClipEnd = options.clipWindows ? Math.max(0, ...Object.values(options.clipWindows).map((w) => w.end)) : 0
  const longest = Math.max(0, ...talkBy.map((t) => t.length))
  const duration = Math.max(Math.max(lastWord, lastClipEnd) + (options.tail ?? 0.8), longest / fps)
  const frames = Math.ceil(duration * fps)
  const windows = sceneWindows(lesson, words, duration, options.clipWindows)
  const isTitleCard = lesson.hookMode === 'title-card'
  const hookWords = !isTitleCard && lesson.hookHeadline ? wordsOf(lesson.hookHeadline).length : 0
  const hookEnd = isTitleCard
    ? Math.min(windows[0]?.end ?? duration, Math.max(0.8, lesson.hookDuration ?? 1.6))
    : hookWords && words[hookWords - 1]
      ? words[hookWords - 1].endMs / 1000
      : 0
  const cues: TimelineCue[] = []
  const solo = cast.length === 1
  const others = (id: string) => cast.filter((c) => c.id !== id)
  /** The eyes of `from` turned toward `to`, as a pointer offset (viewer's right is +x). */
  const toward = (from: string, to: string) => ({ x: Math.sign(posForGaze(to).x - posForGaze(from).x) * 1.5, y: 0, partner: index.get(to) })
  const sceneSpeakers = lesson.scenes.map((s) => (s.sourceClip ? NARRATOR : speakerOf(lesson, s)))

  // Everyone opens on their first pose with no blend in.
  const firstPose = (id: string) => {
    const s0 = lesson.scenes[0]
    const subject0 = speakerOf(lesson, s0) === NARRATOR ? lesson.host : speakerOf(lesson, s0)
    return (id === subject0 ? s0.pose : s0.act?.[id]?.pose) ?? looks[id].pose
  }
  let lastCamera: Framing | null = null
  const hasSceneBackdrops = lesson.scenes.some((s) => Boolean(s.backdrop))
  const hasAnyMonitor = lesson.scenes.some((s) => Boolean(s.sourceClip || s.monitorImage || s.forumCard || s.monitorVideo))

  lesson.scenes.forEach((scene, i) => {
    const { start: t0, end: t1, firstWord } = windows[i]
    const isClipScene = Boolean(scene.sourceClip)
    const hasMonitorOverlay = Boolean(scene.monitorImage || scene.forumCard || scene.monitorVideo)
    const hasBroll = Boolean(scene.brollVideo)
    const afterMonitorScene =
      i > 0 &&
      Boolean(
        lesson.scenes[i - 1]?.sourceClip ||
          lesson.scenes[i - 1]?.monitorImage ||
          lesson.scenes[i - 1]?.forumCard ||
          lesson.scenes[i - 1]?.monitorVideo ||
          lesson.scenes[i - 1]?.brollVideo,
      )
    const monitorLayout = (isClipScene && scene.sourceClip?.layout !== 'inset-only') || hasMonitorOverlay
    const speaker = isClipScene ? NARRATOR : speakerOf(lesson, scene)
    const subject = speaker === NARRATOR ? lesson.host : speaker
    const isTwoShot = scene.shot === 'two' || scene.shot === 'two-angled'
    // A two-shot takes in everyone; other shots go to whoever is talking.
    const focus = scene.focus ?? (isTwoShot && !solo ? 'all' : speaker !== NARRATOR ? speaker : solo ? lesson.host : 'all')
    const shot: { zoom: number; tilt: number; azimuth?: number; fov?: number; roll?: number } = SHOTS[scene.shot]
    // Walks in this scene: everyone ends it where their walk takes them.
    here = after
    after = new Map(here)
    const walkOf = (id: string) => (id === subject ? scene.walk : scene.act?.[id]?.walk)
    for (const member of cast) {
      const w = walkOf(member.id)
      if (w) after.set(member.id, spotPosition(w.to, cast.length, activeSet, lesson.aspect))
    }
    // Where the camera finds someone at `t`. In a scene with cuts, a shot before their walk starts is
    // taken where they still stand; a scene held in one shot waits for them where they end up.
    const standing = (id: string, t: number) => {
      const w = walkOf(id)
      const waits = scene.cuts?.length && w?.word !== undefined && words[firstWord + w.word] && t + CUT_LEAD + 1e-3 < words[firstWord + w.word].startMs / 1000
      return waits && Math.abs(here.get(id)!.x) < offX - 0.5 ? here.get(id)! : after.get(id)!
    }
    // Centre the camera on its subject (or between everyone on stage / bachelors), then nudge for the frame
    // setting. It frames where people end up, so an entrance walks into a shot that waits for it.
    const onStage = cast.filter((c) => Math.abs(after.get(c.id)!.x) < offX - 0.5)
    const bachelorSpots = onStage.filter((c) => c.at.startsWith('podium-'))
    const stageMain = activeSet === 'moltmatch-stage' ? onStage.filter((c) => c.at !== 'host') : onStage
    const stagePool = stageMain.length ? stageMain : onStage
    const stageXs = stagePool.map((c) => after.get(c.id)!.x)
    const stageMid = stageXs.length ? (Math.min(...stageXs) + Math.max(...stageXs)) / 2 : 0
    const centre =
      focus === 'bachelors'
        ? (bachelorSpots.length ? bachelorSpots : onStage).reduce((sum, c) => sum + after.get(c.id)!.x, 0) /
          Math.max(1, (bachelorSpots.length ? bachelorSpots : onStage).length)
        : focus === 'all'
          ? activeSet === 'moltmatch-stage'
            ? stageMid
            : stagePool.reduce((sum, c) => sum + after.get(c.id)!.x, 0) / Math.max(1, stagePool.length)
          : Math.abs(standing(focus, t0).x) < offX - 0.5
            ? standing(focus, t0).x
            : xOf(focus)
    const hasDepthMark = onStage.some((c) => c.at.startsWith('front-') || c.at.startsWith('back-'))
    const targetZ =
      focus === 'bachelors' || (focus === 'all' && !hasDepthMark)
        ? 0
        : focus === 'all'
          ? stagePool.reduce((sum, c) => sum + after.get(c.id)!.z, 0) / Math.max(1, stagePool.length)
          : Math.abs(standing(focus, t0).x) < offX - 0.5
            ? standing(focus, t0).z
            : 0
    const pan = centre + PAN[scene.frame ?? 'center']
    // The opening shot looks a little higher, so the characters stand lower in the frame and the
    // hook headline has room above them. It holds for the whole first scene and goes on the cut to
    // the second (a glide there becomes a cut), so the frame never visibly slides.
    // Monitor and B-roll cutaway scenes also cut cleanly in and out so the camera never slides past the monitor.
    const move =
      i === 0 || isClipScene || hasMonitorOverlay || hasBroll || afterMonitorScene || (i === 1 && options.hookLift && (scene.move ?? 'glide') === 'glide')
        ? 'cut'
        : (scene.move ?? 'glide')
    // Every move but these opens on a new shot, so nobody is seen getting into position for it.
    const cuts = move !== 'glide' && move !== 'whip'
    // A two-shot is framed wider, so it needs less lift to clear the headline; more would strand the
    // pair high above an empty floor.
    const isHookTwo = i === 0 && Boolean(options.hookLift) && isTwoShot
    let hook = 0
    if (i === 0 && options.hookLift) {
      if (lesson.hookTitle && scene.lift === undefined) {
        const pos = lesson.hookTitle.position ?? (lesson.hookTitle.behindCast ? 'upper' : 'top')
        if (pos === 'lower') hook = isTwoShot ? 0.35 : -0.1
        else if (lesson.hookTitle.behindCast) hook = isTwoShot ? 0.68 : 0.58
        else if (isTwoShot) hook = options.hookLift * 0.8
        else if (scene.shot === 'wide') hook = options.hookLift
        else hook = Math.round(options.hookLift * Math.min(1, 0.72 / Math.max(shot.zoom, 0.85)) * 100) / 100
      } else {
        hook = options.hookLift * (isTwoShot ? 0.8 : 1)
      }
    }
    // Leave a lane between the monitor (y 288..920) and the hosts' eyes
    // for subtitles at y 1180. Silent source clips can keep the desk in view.
    const monitorPairLift = hasMonitorOverlay && portrait ? 1.94 : 1.02
    const monitorLift = monitorLayout ? (isTwoShot ? monitorPairLift : 1.05) : 0
    const isBachelorsFocus = focus === 'bachelors'
    const isMoltmatchAll = activeSet === 'moltmatch-stage' && focus === 'all' && (isTwoShot || scene.shot === 'wide')
    const isPodcastTwo = activeSet === 'podcast-studio' && !monitorLayout && isTwoShot && !isHookTwo
    const isPortraitTwo = portrait && !monitorLayout && !isBachelorsFocus && !isMoltmatchAll && isTwoShot && !isHookTwo
    const twoLift = isPodcastTwo ? PODCAST_TWO_LIFT : isPortraitTwo ? TWO_LIFT : 0
    // Seated presenters and contestants stand lower behind their furniture.
    // Keep the mouth above the subtitle band at 61% of frame height.
    const single = i > 0 && !monitorLayout && !isTwoShot && focus !== 'all'
    const podium = portrait && activeSet === 'moltmatch-stage' && cast.some((m) => m.id === focus && m.at.startsWith('podium-'))
    const deskDrop = single && activeSet === 'podcast-studio' ? DESK_SHOT_DROP : single && podium ? 0.3 : 0
    const lift =
      scene.lift !== undefined
        ? scene.lift
        : isBachelorsFocus
          ? hook + (portrait ? 0.38 : 0.08)
          : isMoltmatchAll
            ? hook + (portrait ? 0.44 : 0.1)
            : hook + monitorLift + twoLift - deskDrop
    // The hook's two-shot and portrait two-shots come in a step closer so feet anchor into the floor zone.
    const baseZoom = isBachelorsFocus
      ? portrait
        ? 0.45
        : 0.55
      : isMoltmatchAll
        ? portrait
          ? 0.33
          : 0.45
        : (isHookTwo && scene.shot === 'two') || (monitorLayout && isTwoShot) || (isPodcastTwo && scene.shot === 'two') || (isPortraitTwo && scene.shot === 'two')
          ? 0.56
          : shot.zoom
    const zoom = Math.max(0.25, Math.min(3, baseZoom * (scene.zoom ?? 1)))
    const azimuth = scene.angle !== undefined ? deg(scene.angle) : (shot.azimuth ?? 0)
    const roll = scene.roll !== undefined ? deg(scene.roll) : (shot.roll ?? 0)
    const fov = scene.fov ?? shot.fov ?? STAGE_FOV
    const camera: Framing = {
      zoom,
      tilt: shot.tilt,
      pan,
      lift,
      azimuth,
      roll,
      fov,
      targetZ,
      subject: focus === 'all' || focus === 'bachelors' ? 0 : index.get(focus)!,
    }
    if (scene.shot === 'over-shoulder' && scene.angle === undefined && focus !== 'all' && focus !== 'bachelors') {
      // Swing round behind whoever is listening, and let their shoulder into the picture.
      const near = onStage.filter((c) => c.id !== focus).sort((a, b) => Math.abs(after.get(a.id)!.x - pan) - Math.abs(after.get(b.id)!.x - pan))[0]
      if (near) {
        const side = after.get(near.id)!.x >= pan ? 1 : -1
        camera.azimuth = side * azimuth
        camera.pan += side * 0.72
      }
    }
    const length = Math.max(1 / fps, t1 - t0 - 1 / fps)
    // Moves with a side to them go the other way next time.
    const way = i % 2 ? 1 : -1
    if (move === 'push-in' || move === 'pull-out') {
      // A two-shot opens at its normal width so a pull never crops the outer claws.
      const pullPair = move === 'pull-out' && isTwoShot
      const fromZoom = move === 'push-in' ? zoom * 0.82 : pullPair ? zoom : zoom * 1.22
      cues.push({ t: t0, camera: { ...camera, zoom: pullPair ? zoom * 0.9 : zoom, dolly: { fromZoom, seconds: length }, cut: true } })
    } else if (move === 'crash') cues.push(...crashCues(t0, camera))
    else if (move === 'orbit') {
      const swing = 0.17 * way
      const arc = (a: number) => Math.max(-AZIMUTH_MAX, Math.min(AZIMUTH_MAX, camera.azimuth + a))
      cues.push({ t: t0, camera: { ...camera, azimuth: arc(swing), dolly: { fromZoom: zoom * 0.95, seconds: length, ease: 'steady', from: { azimuth: arc(-swing) } }, cut: true } })
    } else if (move === 'crane') {
      const high = Math.min(TILT_MAX, camera.tilt + 0.42)
      cues.push({ t: t0, camera: { ...camera, dolly: { fromZoom: zoom * 0.72, seconds: Math.min(length, 2.2), from: { tilt: high } }, cut: true } })
    } else if (move === 'drift') cues.push(driftCue(t0, camera, length, way))
    else if (move === 'whip') {
      // Flicks over from wherever the last shot was looking, too fast to see anything but blur.
      const from = lastCamera ?? camera
      const { zoom: fromZoom, tilt, pan: fromPan, lift: fromLift, azimuth: fromAzimuth, roll: fromRoll, fov: fromFov, targetZ: fromZ } = from
      cues.push({ t: t0, camera: { ...camera, dolly: { fromZoom, seconds: WHIP_SECONDS, from: { tilt, pan: fromPan, lift: fromLift, azimuth: fromAzimuth, roll: fromRoll, fov: fromFov, targetZ: fromZ } }, cut: true } })
    } else if (move === 'dolly-zoom') {
      cues.push({ t: t0, camera: { ...camera, fov: Math.min(FOV_MAX, Math.max(46, fov)), dolly: { fromZoom: zoom * 0.94, seconds: Math.min(length, 2.4), from: { fov: FOV_MIN } }, cut: true } })
    } else cues.push({ t: t0, camera: { ...camera, cut: move === 'cut' } })
    lastCamera = camera
    if (scene.punch && !isClipScene) {
      const at = Math.max(t0, words[firstWord + scene.punch.word].startMs / 1000 - 0.08)
      cues.push({ t: at, camera: { ...camera, zoom: zoom * (scene.punch.zoom ?? 1.45), rate: 18 } })
      cues.push({ t: at + 0.12, shake: 0.9 })
    }
    // More than one shot in a scene: the ones asked for, or an editor's usual cover of a long line.
    const count = wordsOf(scene.line).length
    const coverable = !isClipScene && !hasMonitorOverlay && !hasBroll && !scene.overlay
    const auto =
      scene.cuts === undefined && (lesson.coverage ?? 'auto') === 'auto' && coverable && i > 0 && !scene.punch && !scene.walk && !scene.spin &&
      ['cut', 'glide', 'drift'].includes(move) && focus !== 'bachelors' &&
      // A long two-shot goes in to whoever is talking, unless it is the closing picture.
      (focus !== 'all' || (speaker !== NARRATOR && activeSet !== 'moltmatch-stage' && t1 - t0 > 4 && i < lesson.scenes.length - 1))
    const listener = onStage.find((c) => c.id !== focus && !walkOf(c.id) )
    const covers: { t: number; cut: Omit<CoverageCut, 'word'>; tighter: number }[] = auto
      ? focus === 'all'
        ? coverLine(words.slice(firstWord, firstWord + count), t0, t1, i, undefined, 1).slice(0, 1).map((c) => ({ ...c, cut: { shot: 'medium' as const, focus: speaker }, tighter: 1.15 }))
        : coverLine(words.slice(firstWord, firstWord + count), t0, t1, i, listener?.id, SHOTS[scene.shot].zoom)
      : coverable
        ? (scene.cuts ?? []).map((cut) => ({ t: Math.max(t0 + 2 / fps, words[firstWord + cut.word].startMs / 1000 - CUT_LEAD), cut, tighter: cut.shot || cut.focus ? 1 : 1.3 }))
        : []
    covers.sort((a, b) => a.t - b.t)
    covers.forEach(({ t, cut, tighter }, k) => {
      const on = cut.focus && index.has(cut.focus) ? cut.focus : focus
      const spec: ShotSpec = SHOTS[cut.shot ?? scene.shot]
      const spot = index.has(on) ? standing(on, t) : { x: centre, z: targetZ }
      const wideNow = cut.shot === 'two' || cut.shot === 'two-angled' || cut.shot === 'wide'
      const seat = activeSet === 'podcast-studio' ? DESK_SHOT_DROP : portrait && cast.some((m) => m.id === on && m.at.startsWith('podium-')) ? 0.3 : 0
      const next: Framing = {
        ...camera,
        zoom: Math.min(3, (cut.shot ? spec.zoom : zoom) * tighter),
        tilt: spec.tilt,
        pan: wideNow ? stageMid : index.has(on) ? spot.x + PAN[scene.frame ?? 'center'] : pan,
        lift: wideNow ? (portrait ? TWO_LIFT : 0) : scene.lift !== undefined && on === focus ? scene.lift : -seat,
        // The cutaway is taken from the talker's side, so eyelines still meet across the cut.
        azimuth: cut.shot ? (spec.azimuth ?? 0) : on === focus ? -camera.azimuth * 0.6 : Math.sign(centre - spot.x) * 0.2,
        fov: cut.shot ? (spec.fov ?? STAGE_FOV) : fov,
        roll: cut.shot ? (spec.roll ?? 0) : 0,
        targetZ: wideNow ? 0 : spot.z,
        subject: index.get(on) ?? 0,
      }
      const until = covers[k + 1]?.t ?? t1
      const kind = cut.move ?? 'cut'
      if (kind === 'crash') cues.push(...crashCues(t, next))
      else if (kind === 'drift') cues.push(driftCue(t, next, until - t, way))
      else if (kind === 'push-in') cues.push({ t, camera: { ...next, dolly: { fromZoom: next.zoom * 0.86, seconds: until - t }, cut: true } })
      else cues.push({ t, camera: { ...next, cut: true } })
      lastCamera = next
    })

    const isOnStageNow = (id: string) => Math.abs(after.get(id)!.x) < offX - 0.5
    for (const member of cast) {
      const who = index.get(member.id)!
      const own: CharacterDirection = member.id === subject ? scene : (scene.act?.[member.id] ?? {})
      const partner =
        member.id === subject
          ? pickSpeakerPartner(cast, sceneSpeakers, i, subject, isOnStageNow)
          : speaker !== NARRATOR
            ? speaker
            : subject
      // While watching a source clip, cast members default to looking up at the studio monitor.
      const defaultLook: CharacterDirection['look'] = isClipScene
        ? 'up'
        : solo
          ? 'camera'
          : member.id === speaker
            ? 'other'
            : speaker !== NARRATOR
              ? 'other'
              : 'camera'
      const look = own.look ?? defaultLook
      const lookTargetId = index.has(look) ? look : look === 'other' ? partner : null
      const lookCue =
        look === 'other' || index.has(look)
          ? lookTargetId
            ? toward(member.id, lookTargetId)
            : LOOK_AT.camera
          : LOOK_AT[look as LessonLook]
      // Listeners (and anyone told to look at a partner or left/right) turn a little toward where they look.
      const facing = lookTargetId
        ? Math.sign(posForGaze(lookTargetId).x - posForGaze(member.id).x) * 18
        : look === 'left'
          ? -18
          : look === 'right'
            ? 18
            : 0
      // On a cut the new shot opens already in its pose: a blend there only shows as a limb sweeping
      // across the frame (and through whoever stands beside it).
      if (own.pose && i > 0) cues.push({ t: t0, who, pose: own.pose, ...(cuts ? { snap: true } : {}) })
      for (const f of facesOf(own.face)) {
        const at = f.word === undefined || isClipScene ? t0 : words[firstWord + f.word].startMs / 1000 - FACE_LEAD
        // On a cut the new shot opens already wearing its face.
        cues.push({ t: Math.max(t0, Math.min(at, t1)), who, face: f.face, ...(f.word === undefined && cuts ? { snap: true } : {}) })
      }
      cues.push({ t: t0, who, look: lookCue, ...(i === 0 || cuts ? { snap: true } : {}) })
      const walk = walkOf(member.id)
      if (walk) {
        const from = here.get(member.id)!
        const to = after.get(member.id)!
        const at = walk.word === undefined || isClipScene ? t0 : words[firstWord + walk.word].startMs / 1000
        // Anyone standing in the way is passed round the back, upstage of them.
        const lo = Math.min(from.x, to.x) + 0.3
        const hi = Math.max(from.x, to.x) - 0.3
        const inWay = cast.flatMap((c) => (c.id === member.id ? [] : [here.get(c.id)!, after.get(c.id)!])).filter((p) => p.x > lo && p.x < hi)
        const front = inWay.some((p) => p.z > -0.4)
        const back = inWay.some((p) => p.z <= -0.4)
        // Behind those at the front; in front of a back-row character; well behind everyone if both.
        const arc = front && back ? -2.1 : front ? -1.25 : back ? 0.9 : 0
        const blocked = arc !== 0
        const seconds = walk.seconds ?? Math.min(4.5, Math.max(0.6, (Math.hypot(to.x - from.x, to.z - from.z) + (blocked ? 1.2 : 0)) / WALK_SPEED))
        cues.push({ t: Math.max(t0, at), who, walk: { x: to.x, z: to.z, seconds, ...(arc ? { arc } : {}), ...(walk.style === 'sideways' ? { sideways: true } : {}) } })
      }
      cues.push({ t: t0, who, yaw: deg(own.turn ?? facing), ...(i === 0 || cuts ? { snap: true } : {}) })
      if (!isClipScene) {
        for (const r of own.react ?? []) {
          const at = r.word === undefined ? t0 : words[firstWord + r.word].startMs / 1000
          let side = r.side
          if (side === undefined && (r.kind === 'doubletake' || r.kind === 'recoil')) {
            if (lookCue && Math.abs(lookCue.x) > 0.1) side = lookCue.x > 0 ? 1 : -1
            else if (partner) side = posForGaze(partner).x < posForGaze(member.id).x ? -1 : 1
          }
          cues.push({ t: Math.min(at, t1), who, react: { kind: r.kind, side } })
        }
        for (const g of own.gesture ?? []) {
          // A gesture starts a moment before its word so the hit lands on it.
          const at = g.word === undefined ? t0 : words[firstWord + g.word].startMs / 1000 - GESTURE_LEAD
          cues.push({ t: Math.max(t0, Math.min(at, t1)), who, gesture: { kind: g.kind, side: g.side ?? 1 } })
        }
      }
    }
    cues.push({ t: t0, spin: deg(scene.spin ?? 0) })
    if (hasSceneBackdrops) cues.push({ t: t0, plate: scene.backdrop ? `scene-${i}` : 'default' })
  })
  cues.push(...actingCues(lesson, words, windows, cues, homeX))
  cues.sort((a, b) => a.t - b.t)
  const castLooks = cast.map((c) => {
    const pos = startOf(c)
    return { look: { ...looks[c.id], pose: firstPose(c.id) }, x: pos.x, ...(pos.z ? { z: pos.z } : {}), mark: c.at }
  })
  const tracks = cast.map((_, i) => (talkBy[i] ?? []).slice(0, frames))
  return {
    timeline: {
      width: options.width,
      height: options.height,
      fps,
      frames,
      look: castLooks[0].look,
      cues,
      talk: tracks[0],
      talkBy: tracks,
      mouthBy: options.mouthBy?.map((m) => m.slice(0, frames)),
      emphasisBy: options.emphasisBy?.map((m) => m.slice(0, frames)),
      accentBy: options.accentBy?.map((m) => m.slice(0, frames)),
      cast: solo ? undefined : castLooks,
      set: options.set ?? lesson.set,
      lighting: 'scene',
      // The Molt Pod monitor is laid over the picture afterwards, so its studio camera stays locked.
      handheld: lesson.handheld ?? (lesson.format === 'reaction' || hasAnyMonitor ? 0 : 1),
    },
    windows,
    hookEnd,
  }
}

/** Resolves scene-attached SFX descriptors into absolute timeline seconds for audio mixing. */
export function resolveLessonSfxCues(
  lesson: Pick<Lesson, 'scenes'>,
  words: WordBoundaryEvent[],
  windows: ReturnType<typeof sceneWindows>,
): SfxCue[] {
  const cues: SfxCue[] = []
  lesson.scenes.forEach((scene, i) => {
    const w = windows[i]
    if (!w || !scene.sfx?.length) return
    for (const fx of scene.sfx) {
      let t = fx.at === 'end' ? Math.max(w.start, w.end - 0.15) : w.start
      if (fx.word !== undefined && words[w.firstWord + fx.word]) {
        t = words[w.firstWord + fx.word].startMs / 1000
      }
      t = Math.max(0, t + (fx.delay ?? 0))
      cues.push({
        sound: fx.sound,
        t,
        volume: fx.volume ?? 0.55,
      })
    }
  })
  return cues.sort((a, b) => a.t - b.t)
}

export interface GroundingSceneReport {
  scene: number
  shot: ShotName
  /** Highest projected foot y-position as fraction from top of frame (0..1). */
  footYFrac: number
  /** Lowest projected y-position along the 3D back plate as fraction from top of plate (0..1). */
  plateYFrac: number
  /** Non-empty when a portrait full-body shot risks putting feet over a painted wall/door. */
  warning?: string
}

export interface GroundingReport {
  scenes: GroundingSceneReport[]
  warnings: string[]
}

/**
 * Projects cast standing marks through the settled camera of each full-body (`two` / `wide`) scene
 * to catch floating feet or backdrop-horizon mismatches before rendering.
 */
export function groundingReport(
  lesson: Lesson,
  looks: Record<string, Avatar3DLook>,
  timeline: AnimationTimeline,
  windows: ReturnType<typeof sceneWindows>,
): GroundingReport {
  const cast = castOf(lesson)
  const aspect = timeline.width / Math.max(1, timeline.height)
  const portrait = timeline.height > timeline.width
  const heights = cast.map(({ id }) => (looks[id]?.race === 'crab' ? 1.53 : 1.77) * (looks[id]?.heightScale ?? 1))
  const home = homeFraming(heights[0], aspect)
  // Use the library's portrait artwork dimensions for this preflight, sized shot by shot as the player does.
  // The live stage reads the exact aspect when it decodes the image.
  const runs = plateRuns(timeline, heights)
  const speakerOfScene = (s: LessonScene) => (s.sourceClip ? NARRATOR : speakerOf(lesson, s))

  const offX = offStageX(lesson.set, lesson.aspect)
  let here = new Map(cast.map((c) => [c.id, spotPosition(c.from ?? c.at, cast.length, lesson.set, lesson.aspect)]))
  let after = here
  const scenes: GroundingSceneReport[] = []
  const warnings: string[] = []

  lesson.scenes.forEach((scene, i) => {
    const speaker = speakerOfScene(scene)
    const subject = speaker === NARRATOR ? lesson.host : speaker
    here = after
    after = new Map(here)
    for (const member of cast) {
      const w = member.id === subject ? scene.walk : scene.act?.[member.id]?.walk
      if (w) after.set(member.id, spotPosition(w.to, cast.length, lesson.set, lesson.aspect))
    }
    if (scene.brollVideo || lesson.set === 'moltmatch-stage' || (scene.shot !== 'two' && scene.shot !== 'two-angled' && scene.shot !== 'wide')) return
    const { start: t0, end: t1 } = windows[i]
    const camCues = timeline.cues.filter((c) => c.camera && c.t >= t0 - 1e-6 && c.t <= Math.min(t1, t0 + 0.05) + 1e-6)
    const cam = (camCues[camCues.length - 1] ?? timeline.cues.find((c) => c.camera && c.t <= t0 + 1e-6))?.camera
    if (!cam) return
    const plate = plateFrame(9 / 16, runs.filter((r) => r.cue.t <= t0 + 0.05 + 1e-6).at(-1)?.coverage)
    const plateH = plate.height
    const plateTop = plate.centreY + plateH / 2

    const height = heights[cam.subject ?? 0] ?? heights[0]
    const camera = new PerspectiveCamera(cam.fov ?? STAGE_FOV, aspect, 0.1, 50)
    const camPos = camera.position
    const target = new Vector3()
    frameShot(home, height * 0.8, cam.zoom, cam.tilt, cam.pan, cam.lift ?? 0, camPos, target, {
      azimuth: cam.azimuth,
      fov: cam.fov,
      targetZ: cam.targetZ,
    })
    camera.lookAt(target)
    if (cam.roll) camera.rotateZ(cam.roll)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()

    const onStage = cast.filter((c) => Math.abs(after.get(c.id)!.x) < offX - 0.5)
    const marks = onStage.length ? onStage.map((c) => after.get(c.id)!) : [{ x: 0, z: 0 }]
    let minFootYFrac = 1
    let minPlateYFrac = 1
    for (const p of marks) {
      const foot = new Vector3(p.x, 0, p.z)
      const ndc = foot.clone().project(camera)
      const footYFrac = (1 - ndc.y) / 2
      minFootYFrac = Math.min(minFootYFrac, footYFrac)
      const denom = foot.z - camPos.z
      if (Math.abs(denom) > 1e-5) {
        const t = (PLATE.z - camPos.z) / denom
        const plateY = camPos.y + t * (foot.y - camPos.y)
        const plateYFrac = (plateTop - plateY) / plateH
        minPlateYFrac = Math.min(minPlateYFrac, plateYFrac)
      }
    }
    const footPct = Math.round(minFootYFrac * 1000) / 1000
    const platePct = Math.round(minPlateYFrac * 1000) / 1000
    let warning: string | undefined
    if (portrait && (footPct < 0.67 || platePct < 0.64)) {
      warning = `scene ${i + 1} (${scene.shot}): feet project to ${Math.round(footPct * 100)}% of frame and ${Math.round(platePct * 100)}% of back plate (aim >= 67% / >= 64% so characters stand on floor instead of floating over walls)`
      warnings.push(warning)
    }
    scenes.push({ scene: i + 1, shot: scene.shot, footYFrac: footPct, plateYFrac: platePct, ...(warning ? { warning } : {}) })
  })

  return { scenes, warnings }
}

/** How far ahead of its word a gesture starts, so the hit lands on the word. */
const GESTURE_LEAD = 0.12
/** Faces change a moment before their word: an expression reads before the voice confirms it. */
const FACE_LEAD = 0.1

/** A face direction as a list. */
export function facesOf(face: FaceDirection | undefined): { face: FaceName; word?: number }[] {
  if (!face) return []
  return typeof face === 'string' ? [{ face }] : face
}

const strip = (word: string) => word.replace(/[^a-z0-9']/gi, '')
/** Words worth a gesture: long ones, numbers and anything said with an exclamation. */
const stressed = (word: string) => strip(word).length >= 5 || /\d/.test(word) || /!$/.test(word)
/** Words that say no, which a speaker shakes the head on. */
const NEGATIONS = new Set(['no', 'not', 'never', 'nope', 'nothing', 'nobody', "don't", "can't", "won't", "isn't", "doesn't", "didn't", "aren't", 'cannot'])
/** Words with a gesture of their own. The claw goes to the chest on the first, up in a shrug on the second... */
const SAYS: [Gesture, RegExp, number][] = [
  ['me', /^(?:i|i'm|i've|i'll|me|my|mine|myself)$/, 0.3],
  ['shrug', /^(?:whatever|maybe|guess|dunno|somehow|apparently|supposedly|probably)$/, 0.75],
  ['dismiss', /^(?:fine|forget|anyway|boring|ridiculous|nonsense|please)$/, 0.6],
  ['whisper', /^(?:secret|secretly|quietly|whisper|psst)$/, 0.85],
  ['pump', /^(?:yes|finally|won|win|victory|champion)$/, 0.6],
  ['stop', /^(?:stop|wait|hold|enough)$/, 0.65],
]
/** Tiny function words never carry a beat, however they are spelled. */
const LIGHT = new Set(['because', 'through', 'without', 'another', 'something', 'anything', 'everything', 'really', 'should', 'would', 'could'])

/**
 * The cast acting on their own, so nobody stands frozen through a line: the speaker beats a claw
 * on stressed words, opens both claws out or offers one to whoever is listening, tilts the head
 * on a question and shifts weight between thoughts; listeners nod at the ends of sentences and
 * tilt at questions. Choices come from a fixed hash of the scene and word, so a re-render acts
 * the same way. Nothing lands near a hand-written reaction, gesture or pose change.
 */
export function actingCues(
  lesson: Lesson,
  words: WordBoundaryEvent[],
  windows: ReturnType<typeof sceneWindows>,
  written: TimelineCue[],
  xOf: (id: string) => number,
): TimelineCue[] {
  const cast = castOf(lesson)
  const ids = cast.map((c) => c.id)
  const sceneSpeakers = lesson.scenes.map((s) => (s.sourceClip ? NARRATOR : speakerOf(lesson, s)))
  const out: TimelineCue[] = []
  const busy = (who: number, t: number, before: number, after: number) =>
    written.some((c) => (c.who ?? 0) === who && (c.react || c.gesture || (c.pose && c.t > 0.01)) && t > c.t - before && t < c.t + after)
  const last = new Map<string, number>()
  const lastKind = new Map<string, Gesture>()
  const add = (who: number, t: number, kind: Gesture, side: 1 | -1, amount: number) => {
    out.push({ t, who, gesture: { kind, side, amount: Math.round(amount * 100) / 100 }, auto: true })
    last.set(`${who}`, t)
    lastKind.set(`${who}`, kind)
  }
  lesson.scenes.forEach((scene, i) => {
    if (scene.sourceClip) return
    const { start: t0, end: t1, firstWord } = windows[i]
    const count = wordsOf(scene.line).length
    const speaker = speakerOf(lesson, scene)
    const sceneWords = words.slice(firstWord, firstWord + count)
    // Close shots crop the claws, so gestures there are smaller and mostly in the head.
    const close = scene.shot === 'close' || scene.shot === 'extreme'
    cast.forEach((member, who) => {
      const subject = speaker === NARRATOR ? lesson.host : speaker
      const own: CharacterDirection = member.id === subject ? scene : (scene.act?.[member.id] ?? {})
      const acting = own.acting ?? lesson.acting ?? 'auto'
      if (acting === 'none' || own.gesture?.length) return
      const calm = acting === 'calm'
      const scale = (calm ? 0.6 : 1) * (close ? 0.75 : 1)
      const explicitId = own.look && ids.includes(own.look) ? own.look : null
      const defaultPartnerId =
        member.id === subject
          ? pickSpeakerPartner(cast, sceneSpeakers, i, subject, () => true)
          : speaker !== NARRATOR
            ? speaker
            : subject
      const partner = cast.find((c) => c.id === (explicitId ?? defaultPartnerId)) ?? cast.find((c) => c.id !== member.id)
      // The side facing the other character (1 is the character's own left, the viewer's right).
      const near: 1 | -1 = partner ? (xOf(partner.id) > xOf(member.id) ? 1 : -1) : 1
      const gap = calm ? 2.2 : 0.95
      const key = `${who}`
      const free = (t: number) => t - (last.get(key) ?? -10) >= gap && !busy(who, t, 0.5, 0.8) && t >= t0 + 0.15 && t <= t1 - 0.35

      if (member.id === speaker) {
        let beats = 0
        sceneWords.forEach((w, k) => {
          const t = w.startMs / 1000 - GESTURE_LEAD
          const sentenceEnd = sceneWords.slice(k).find((x) => /[.!?]["')\]]?$/.test(x.word))
          const question = sentenceEnd ? /\?["')\]]?$/.test(sentenceEnd.word) : false
          const isLast = w === sentenceEnd
          if (question && isLast && free(t)) {
            add(who, t, 'tilt', jitter(i * 31 + k) > 0.5 ? 1 : -1, scale)
            return
          }
          const plain = strip(w.word).toLowerCase()
          // "No", "never", "can't": a shake of the head. "You": a claw at whoever is meant, the
          // other character in a dialogue, else the viewer.
          if (NEGATIONS.has(plain) && free(t) && jitter(i * 41 + k * 5 + who) < 0.75) {
            add(who, t, 'headshake', 1, scale * 0.9)
            return
          }
          if ((plain === 'you' || plain === 'your' || plain === "you're") && !close && free(t) && jitter(i * 59 + k * 3 + who) < 0.45) {
            const looksAtPartner = partner && ((own.look ?? 'other') === 'other' || Boolean(explicitId))
            add(who, t, looksAtPartner ? 'point' : 'jab', looksAtPartner ? near : beats % 2 ? -1 : 1, scale * 0.85)
            beats++
            return
          }
          const own_ = SAYS.find(([, match]) => match.test(plain))
          if (own_ && !close && free(t) && jitter(i * 67 + k * 11 + who) < own_[2]) {
            add(who, t, own_[0], partner ? (-near as 1 | -1) : beats % 2 ? -1 : 1, scale * (own_[0] === 'me' ? 0.8 : 0.95))
            beats++
            return
          }
          if (!stressed(w.word) || LIGHT.has(plain) || !free(t)) return
          const roll = jitter(i * 97 + k * 13 + who)
          let kind: Gesture
          if (close) kind = roll < 0.55 ? 'beat' : roll < 0.8 ? 'tilt' : 'nod'
          else if (roll < 0.45) kind = 'beat'
          // Both claws out needs room on both sides, so only a character alone on stage opens up.
          else if (roll < 0.7) kind = partner ? 'offer' : lastKind.get(key) === 'open' ? 'beat' : 'open'
          else if (roll < 0.85) kind = partner ? 'beat' : 'offer'
          else kind = beats % 2 ? 'shift' : 'beat'
          if (kind === 'tilt' && w === sceneWords[0]) kind = 'beat'
          // Beats use the claw away from a neighbour, alternating when alone; offers reach toward them.
          const side: 1 | -1 = kind === 'offer' ? near : partner ? (-near as 1 | -1) : beats % 2 ? -1 : 1
          add(who, t, kind, side, scale * (kind === 'beat' ? 0.8 + 0.3 * jitter(k + i) : 1))
          beats++
        })
        // Nobody holds eye contact through a whole thought: at a breath inside a line the eyes go off
        // to find the next words, and come back as they arrive.
        const home = [...written].reverse().find((c) => (c.who ?? 0) === who && c.look !== undefined && c.t <= t0 + 1e-6)?.look
        let glanced = t0
        if (home && !own.look)
          sceneWords.slice(1).forEach((w, k) => {
            const before = sceneWords[k]
            const gap = (w.startMs - before.endMs) / 1000
            const at = before.endMs / 1000 - 0.05
            if ((gap < 0.09 && !/[,;:…]$/.test(before.word)) || at - glanced < 1.8 || at > t1 - 0.8 || busy(who, at, 0.3, 0.6)) return
            if (jitter(i * 43 + k * 19 + who) > (calm ? 0.3 : 0.6)) return
            const away = (home.x || 0) > 0.1 ? -0.35 : (home.x || 0) < -0.1 ? 0.35 : jitter(k + i * 5) > 0.5 ? 0.85 : -0.85
            out.push({ t: at, who, look: { x: away, y: jitter(k * 3 + i) > 0.35 ? 0.62 : -0.5 }, auto: true }, { t: Math.max(at + 0.34, w.startMs / 1000 + 0.12), who, look: home, auto: true })
            glanced = at
          })
        return
      }
      // A glimpse of a listener is about them: they take it in, then catch the viewer's eye.
      const seen = written.find((c) => c.camera?.cut && c.camera.subject === who && c.t > t0 + 0.5 && c.t < t1)
      if (seen && !own.look && !own.react?.length) {
        const home = [...written].reverse().find((c) => (c.who ?? 0) === who && c.look !== undefined && c.t <= t0 + 1e-6)?.look
        if (free(seen.t + 0.25)) add(who, seen.t + 0.25, jitter(i * 7 + who) > 0.5 ? 'tilt' : 'nod', near, scale * 0.9)
        if (home && jitter(i * 23 + who) < 0.5) out.push({ t: seen.t + 0.5, who, look: { x: 0, y: 0 }, auto: true }, { t: Math.min(t1, seen.t + 1.5), who, look: home, auto: true })
      }
      // Listening: a nod at the end of most sentences, a tilt at a question, and a shift of weight
      // now and then on a long line, all a beat after the words that prompt them.
      sceneWords.forEach((w, k) => {
        if (!/[.!?]["')\]]?$/.test(w.word)) return
        const t = w.endMs / 1000 + 0.08
        if (!free(t)) return
        const roll = jitter(i * 53 + k * 7 + who * 3)
        if (/\?/.test(w.word)) add(who, t, 'tilt', near, scale * 0.8)
        else if (roll < 0.6) add(who, t, 'nod', 1, scale * (/!/.test(w.word) ? 1 : 0.7))
        else if (roll < 0.8) add(who, t, 'shift', jitter(k) > 0.5 ? 1 : -1, scale * 0.8)
        else if (roll < 0.9 && !close) add(who, t, 'chin', -near as 1 | -1, scale * 0.9)
      })
    })
  })
  return out
}

/**
 * Tones down automatic gestures that make parts pass through each other: each one playing on a
 * clipping frame for a character involved is halved, and dropped once it would be too small to
 * read. Returns how many were changed; hand-written direction is never touched.
 */
export function softenClippingGestures(timeline: AnimationTimeline, clips: { frame: number; who: number; other: number }[]): number {
  let changed = 0
  const hit = new Set<TimelineCue>()
  for (const clip of clips) {
    const t = clip.frame / timeline.fps
    for (const cue of timeline.cues) {
      if (!cue.auto || !cue.gesture) continue
      const who = cue.who ?? 0
      if (who !== clip.who && who !== clip.other) continue
      if (t >= cue.t && t <= cue.t + GESTURE_SECONDS[cue.gesture.kind]) hit.add(cue)
    }
  }
  for (const cue of hit) {
    const amount = (cue.gesture!.amount ?? 1) * 0.5
    if (amount < 0.3) {
      timeline.cues.splice(timeline.cues.indexOf(cue), 1)
    } else cue.gesture!.amount = Math.round(amount * 100) / 100
    changed++
  }
  return changed
}

/** The reel draft `npm run reel:create -- --custom-video` needs to archive and queue the finished file. */
export function reelDraftFrom(lesson: Lesson): Record<string, unknown> {
  const baseCast = loadCast()
  const wardrobeSet = new Set<string>()
  for (const spot of castOf(lesson)) {
    if (!spot.equipment) continue
    const own = (baseCast[spot.id]?.config?.equipment ?? {}) as Record<string, { visualKey?: string }>
    for (const [slot, piece] of Object.entries(spot.equipment)) {
      if (!piece?.visualKey) continue
      if (own[slot]?.visualKey !== piece.visualKey) wardrobeSet.add(piece.visualKey)
    }
  }
  const wardrobe = [...wardrobeSet].sort()
  const sourceClips = lesson.scenes
    .filter((s) => s.sourceClip)
    .map((s) => ({
      ...(s.sourceClip!.url ? { url: s.sourceClip!.url } : {}),
      attribution: s.sourceClip!.attribution,
      ...(s.sourceClip!.publishedAt ? { publishedAt: s.sourceClip!.publishedAt } : {}),
      start: s.sourceClip!.start,
      duration: s.sourceClip!.duration,
      ...(s.sourceClip!.transcript ? { transcript: s.sourceClip!.transcript } : {}),
    }))
  const isAiGenerated = lesson.isAiGenerated ?? false
  const containsSyntheticMedia = lesson.containsSyntheticMedia ?? lesson.isAiGenerated ?? false
  return {
    title: lesson.title,
    topic: lesson.topic,
    series: lesson.series,
    episode: lesson.episode,
    format:
      lesson.format === 'sketch'
        ? 'animated-sketch'
        : lesson.format === 'reaction'
          ? 'molt-pod-reaction'
          : 'animated-lesson',
    isAiGenerated,
    containsSyntheticMedia,
    cast: castOf(lesson).map((c) => c.id),
    ...(lesson.loudness !== undefined ? { loudness: lesson.loudness } : {}),
    ...(lesson.queueId ? { queueId: lesson.queueId } : {}),
    ...(lesson.holidayOrEvent?.trim() ? { holidayOrEvent: lesson.holidayOrEvent.trim() } : {}),
    ...(lesson.seasonalTreatment ? { seasonalTreatment: lesson.seasonalTreatment } : {}),
    ...(lesson.setVariant?.trim() ? { setVariant: lesson.setVariant.trim() } : {}),
    ...(wardrobe.length ? { wardrobe } : {}),
    ...(sourceClips.length ? { sourceClips } : {}),
    ...(lesson.forumThread ? { forumThread: lesson.forumThread } : {}),
    ...(lesson.hookMode ? { hookMode: lesson.hookMode } : {}),
    hookHeadline: lesson.hookHeadline,
    narrationScript: narrationOf(lesson),
    // reel:create stores exactly six scene prompts; longer dialogues fold neighbouring scenes together.
    scenePrompts: Array.from({ length: 6 }, (_, k) => {
      const from = Math.floor((k * lesson.scenes.length) / 6)
      const to = Math.floor(((k + 1) * lesson.scenes.length) / 6)
      return lesson.scenes.slice(from, Math.max(to, from + 1)).map((s) => s.description).join(' ')
    }),
    caption: lesson.caption,
    hashtags: lesson.hashtags,
    firstComment: lesson.firstComment,
    youtubeTitle: lesson.youtubeTitle,
    youtubeDescription: lesson.youtubeDescription,
    youtubeTags: lesson.youtubeTags ?? [],
    ctaGoal: lesson.ctaGoal,
    characterArc: `${castOf(lesson).map((c) => c.id).join(', ')} (animated 3D cast)`,
  }
}
