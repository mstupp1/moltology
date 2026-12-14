import React from 'react'

export interface OracleCoreGlyphProps {
  /** Layout size in pixels. The orbits can extend slightly beyond the box. */
  size: number
  /** Pulse while the first-visit tip points at the launcher. */
  beacon?: boolean
  /** Fold the mobile launcher down to its central light while the big core is live. */
  drained?: boolean
  /** Let the open chat take visual precedence. */
  dimmed?: boolean
  /** Static artwork for the header and message history. */
  quiet?: boolean
  /** Match the live canvas's body diameter during loading or without WebGL. */
  fullSize?: boolean
  className?: string
}

/** Two transparent layers rendered by npm run oracle:bake from the live scene.
 * CSS handles motion and reverses the handoff if the view switches mid-flight. */
export function OracleCoreGlyph({
  size,
  beacon = false,
  drained = false,
  dimmed = false,
  quiet = false,
  fullSize = false,
  className = '',
}: OracleCoreGlyphProps) {
  return (
    <span
      aria-hidden
      data-testid="oracle-core-glyph"
      data-beacon={beacon || undefined}
      data-drain={drained ? 'drained' : undefined}
      data-dimmed={(dimmed && !drained) || undefined}
      data-quiet={quiet || undefined}
      data-full-size={fullSize || undefined}
      className={`oracle-core ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="oracle-core__art" />
    </span>
  )
}
