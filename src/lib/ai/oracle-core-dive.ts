/** The launcher and the floating core share a flight path. Only the artwork
 * travels, leaving the controls upright and the HUD layout stable. */
export const CORE_DIVE_IN_MS = 680
export const CORE_DIVE_OUT_MS = 520
/** The chat view fades this long before the core opens, and after it closes. */
export const CORE_CHAT_FADE_MS = 140

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** True when the dive should play: animations exist and motion is welcome. */
export function canPlayCoreMotion(el: Element | null | undefined): el is HTMLElement {
  return Boolean(el && typeof (el as HTMLElement).animate === 'function' && !prefersReducedMotion())
}

const settle = (animation: Animation) =>
  animation.finished.then(
    () => undefined,
    () => undefined,
  )

function flyCore(layer: HTMLElement, origin: Element | null, entering: boolean): Promise<void> {
  if (!canPlayCoreMotion(layer)) return Promise.resolve()
  const stage = layer.querySelector<HTMLElement>('[data-core-flight]')
  const space = layer.querySelector<HTMLElement>('[data-core-space]')
  if (!stage || !space) return Promise.resolve()

  const box = stage.getBoundingClientRect()
  const target = space.getBoundingClientRect()
  const button = origin?.getBoundingClientRect()
  const cx = target.left + target.width / 2
  const cy = target.top + target.height / 2
  const dx = (button ? button.left + button.width / 2 : box.right - 32) - cx
  const dy = (button ? button.top + button.height / 2 : box.top) - cy
  stage.style.transformOrigin = `${cx - box.left}px ${cy - box.top}px`

  // Bend the path toward the center first. The pearl arrives just ahead of
  // its rings, and gathers into a point before returning to the launcher.
  const home = `translate(${dx}px, ${dy}px) scale(0.08) rotate(-64deg)`
  const arc = `translate(${dx * 0.34}px, ${dy * 0.63}px) scale(0.38) rotate(-30deg)`
  const duration = entering ? CORE_DIVE_IN_MS : CORE_DIVE_OUT_MS
  const frames = entering
    ? [
        { transform: home, opacity: 0.4 },
        { transform: arc, opacity: 1, offset: 0.36 },
        { transform: 'scale(1.06) rotate(3deg)', offset: 0.78 },
        { transform: 'none' },
      ]
    : [
        { transform: 'none' },
        { transform: 'scale(1.055) rotate(6deg)', offset: 0.21 },
        { transform: 'scale(0.38) rotate(-18deg)', offset: 0.54 },
        { transform: arc, opacity: 1, offset: 0.77 },
        { transform: home, opacity: 0 },
      ]
  const timing: KeyframeAnimationOptions = {
    duration,
    easing: entering ? 'cubic-bezier(0.35, 0.15, 0.26, 1)' : 'cubic-bezier(0.4, 0, 0.65, 0.96)',
    fill: entering ? 'backwards' : 'forwards',
  }
  const controls = layer.querySelector<HTMLElement>('[data-core-controls]')
  const quiet = { opacity: 0, transform: 'translateY(12px)' }
  const visible = { opacity: 1, transform: 'none' }
  controls?.animate(entering ? [quiet, visible] : [visible, quiet], {
    ...timing,
    duration: entering ? 380 : 180,
    delay: entering ? 160 : 0,
  })
  const echo = layer.querySelector<HTMLElement>('[data-core-echo]')
  echo?.animate(
    [
      { transform: 'scale(0.28)', opacity: 0 },
      { transform: 'scale(0.86)', opacity: 0.85, offset: 0.32 },
      { transform: 'scale(1.64)', opacity: 0 },
    ],
    { duration: entering ? 680 : 380, delay: entering ? 220 : 60, easing: 'ease-out' },
  )
  return settle(stage.animate(frames, timing))
}

export function diveIntoCore(layer: HTMLElement, origin: Element | null): Promise<void> {
  return flyCore(layer, origin, true)
}

export function surfaceFromCore(layer: HTMLElement, origin: Element | null): Promise<void> {
  return flyCore(layer, origin, false)
}

export function fadeOutChat(el: Element | null): Promise<void> {
  if (!canPlayCoreMotion(el)) return Promise.resolve()
  return settle(
    el.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(0.97)' },
      ],
      {
        duration: CORE_CHAT_FADE_MS,
        easing: 'ease-in',
        fill: 'forwards',
      },
    ),
  )
}

export function fadeInChat(el: Element | null): void {
  if (!canPlayCoreMotion(el)) return
  el.animate(
    [
      { opacity: 0, transform: 'scale(0.97)' },
      { opacity: 1, transform: 'scale(1)' },
    ],
    {
      duration: 240,
      easing: 'ease-out',
    },
  )
}
