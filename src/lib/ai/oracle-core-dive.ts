export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** True when the dive should play: animations exist and motion is welcome. */
export function canPlayCoreMotion(el: Element | null | undefined): el is HTMLElement {
  return Boolean(el && typeof (el as HTMLElement).animate === 'function' && !prefersReducedMotion())
}
