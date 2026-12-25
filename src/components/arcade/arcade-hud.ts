/**
 * The live score and the little moments around it, kept out of React state: a runner's score
 * changes a dozen times a second, and only the score itself should redraw for that.
 */
export type HudMoment = 'milestone' | 'crash' | 'best'

export interface ArcadeHud {
  score: () => number
  setScore: (next: number) => void
  subscribe: (fn: () => void) => () => void
  /** A milestone (the score swells), a crash (the screen flashes), or passing the player's best. */
  play: (moment: HudMoment) => void
  onMoment: (fn: (moment: HudMoment) => void) => () => void
}

export function createArcadeHud(): ArcadeHud {
  let score = 0
  const watchers = new Set<() => void>()
  const listeners = new Set<(moment: HudMoment) => void>()
  return {
    score: () => score,
    setScore(next) {
      if (next === score) return
      score = next
      for (const fn of watchers) fn()
    },
    subscribe(fn) {
      watchers.add(fn)
      return () => watchers.delete(fn)
    },
    play(moment) {
      for (const fn of listeners) fn(moment)
    },
    onMoment(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
