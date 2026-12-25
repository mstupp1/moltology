/**
 * Even motion on any screen. Browsers report frame times with a little jitter, and a fixed step
 * that does not divide the screen's refresh leaves the world moving by uneven amounts; both read as
 * stutter. These helpers have no DOM or three.js in them, so tests can drive them.
 */

/** Longest step the rules are run at. */
export const MAX_STEP = 1 / 120
/** A stall longer than this plays on from where it was rather than leaping ahead into something. */
const LONGEST_FRAME_MS = 50

/**
 * Evens out frame times: a frame close to the running average counts as exactly average, and what
 * is left over is paid back a little at a time, so the clock never drifts from real time.
 */
export function createFrameSmoother() {
  let average = 0
  let owed = 0
  return {
    /** Real milliseconds since the last frame in, milliseconds to play out. */
    next(ms: number): number {
      if (ms > LONGEST_FRAME_MS) {
        owed = 0
        return LONGEST_FRAME_MS
      }
      if (average === 0) average = ms
      if (Math.abs(ms - average) > average * 0.3) {
        // A real change of pace (a dropped frame, or a screen that changed its rate).
        average += (ms - average) * 0.12
        return ms
      }
      average += (ms - average) * 0.05
      owed += ms - average
      const back = owed * 0.1
      owed -= back
      return average + back
    },
    reset() {
      average = 0
      owed = 0
    },
  }
}

/**
 * How to cut a frame into equal steps no longer than MAX_STEP. Nothing is carried to the next
 * frame, so what is drawn is always exactly up to date.
 */
export function stepsFor(seconds: number): { count: number; dt: number } {
  if (seconds <= 0) return { count: 0, dt: 0 }
  const count = Math.max(1, Math.ceil(seconds / MAX_STEP - 0.02))
  return { count, dt: seconds / count }
}

/**
 * Picks how many pixels to draw. It starts sharp and steps down while frames come slower than about
 * 50 a second. If two steps down bring no gain (a phone in low power mode caps the rate itself), it
 * goes back to sharp and leaves it there.
 */
export function createResolutionGovernor(full: number, least: number) {
  const floor = Math.min(full, least)
  let ratio = full
  let average = 16
  let quiet = 90
  let before = 0
  let wasted = 0
  let settled = false
  return {
    ratio: () => ratio,
    /** Feed one frame's real time; true when the ratio has just changed. */
    frame(ms: number): boolean {
      if (settled || ms <= 0 || ms > 250) return false
      average += (Math.min(ms, 60) - average) * 0.05
      if (quiet > 0) {
        quiet--
        return false
      }
      if (before > 0) {
        wasted = average > before * 0.92 ? wasted + 1 : 0
        before = 0
        if (wasted >= 2) {
          settled = true
          const changed = ratio !== full
          ratio = full
          return changed
        }
      }
      if (average < 20.5 || ratio <= floor) return false
      before = average
      ratio = Math.max(floor, Math.round(ratio * 0.82 * 100) / 100)
      quiet = 75
      return true
    },
  }
}
