import React from 'react'

/**
 * The glass edge and outer glow for a round avatar that wears {@link GlassLens}. Put it on the
 * round, overflow-hidden frame itself.
 */
export const GLASS_FRAME_CLASS =
  'border border-white/20 shadow-[0_1px_4px_rgba(0,0,0,0.6),0_0_8px_rgba(0,195,255,0.22)]'

export interface GlassLensProps {
  /** Darken the rim like a lens (default true). */
  vignette?: boolean
  /** Light falling across the top, with its highlight line (default true). */
  sheen?: boolean
}

// One layer of light: sheen from above, the lens rim, and a cyan glow from below.
const SHEEN = 'radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.26) 0%, rgba(0,195,255,0.14) 35%, transparent 70%)'
const VIGNETTE = 'radial-gradient(circle at 50% 40%, transparent 58%, rgba(2,8,14,0.32) 80%, rgba(1,4,7,0.7) 100%)'
const UNDERGLOW = 'radial-gradient(ellipse 70% 28% at 50% 100%, rgba(0,195,255,0.2) 0%, transparent 100%)'

/**
 * The profile portrait's glass, scaled for small avatars: the same light, rim and glow, drawn in
 * percentages so it holds from 20px up, and in two plain layers (no blend modes) so a page
 * full of avatars stays cheap. Place it last inside a round, overflow-hidden, positioned frame.
 */
export function GlassLens({ vignette = true, sheen = true }: GlassLensProps) {
  const light = [sheen && SHEEN, vignette && VIGNETTE, UNDERGLOW].filter(Boolean).join(', ')
  return (
    <span
      aria-hidden
      data-testid="glass-lens"
      className="pointer-events-none absolute inset-0 z-20 rounded-full shadow-[inset_0_0_0_1px_rgba(34,211,238,0.22),inset_0_0_6px_rgba(0,195,255,0.24)]"
      style={{ background: light }}
    >
      {sheen && (
        <span className="absolute top-0 left-[22%] right-[22%] h-px bg-gradient-to-r from-transparent via-white/90 to-transparent" />
      )}
    </span>
  )
}

/** A quiet edge around full-body artwork. Keep the light neutral so a
 * chosen shell colour looks the same in the editor and on the set. */
export const GLASS_CASE_FRAME_CLASS = 'border border-line-subtle'

const CASE_LIGHT = [
  'radial-gradient(ellipse 84% 50% at 50% -12%, rgba(255,255,255,0.09), transparent 75%)',
  'radial-gradient(ellipse 72% 82% at 50% 48%, transparent 62%, rgba(1,4,7,0.42) 100%)',
].join(', ')

/** Leave the centre and feet clear. The stage supplies its own rim light
 * and contact shadows. The glass never captures drag or zoom gestures. */
export function GlassCase() {
  return (
    <span
      aria-hidden
      data-testid="glass-case"
      className="pointer-events-none absolute inset-0 z-20"
      style={{ background: CASE_LIGHT }}
    >
      <span className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
    </span>
  )
}
