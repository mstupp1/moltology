import React, { useId } from 'react'

const portrait = 28
const gapInner = 1.5
const xpStroke = 2.5
const gapOuter = 2.5
const notchStroke = 2.5
const xpRadius = portrait / 2 + gapInner + xpStroke / 2
const notchRadius = xpRadius + xpStroke / 2 + gapOuter + notchStroke / 2
const box = Math.ceil(2 * (notchRadius + notchStroke / 2))
export const XP_RING_GEOMETRY = { portrait, xpStroke, xpRadius, notchStroke, notchRadius, box, center: box / 2 }

const NOTCH_GAP = 7

function point(c: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180
  return [c + r * Math.cos(rad), c + r * Math.sin(rad)] as const
}

export function arcPath(c: number, r: number, from: number, to: number): string {
  const [x0, y0] = point(c, r, from)
  const [x1, y1] = point(c, r, to)
  const large = to - from > 180 ? 1 : 0
  return `M ${x0.toFixed(3)} ${y0.toFixed(3)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(3)} ${y1.toFixed(3)}`
}

export interface XpRingProps {
  portrait: React.ReactNode
  /** 0..1 progress to the next sub-stage. */
  ratio: number
  /** Today's tasks done, out of `total`. */
  done: number
  total: number
  /** Turns off the arc's slide (used for the instant reset after a sub-stage is reached). */
  instant?: boolean
  /** Plays the one-off sub-stage pulse; change the key to replay it. */
  pulseKey?: number
  /** Index of a notch that just lit, so it can pop. */
  poppedNotch?: number | null
}

/**
 * The member's portrait wrapped in two rings: the inner arc is XP towards the next
 * sub-stage, the outer eight notches are today's alignment tasks.
 */
export function XpRing({ portrait, ratio, done, total, instant, pulseKey, poppedNotch }: XpRingProps) {
  const g = XP_RING_GEOMETRY
  const gradientId = `xp-grad-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const glowId = `${gradientId}-glow`
  const clamped = Math.min(1, Math.max(0, ratio))
  const allDone = total > 0 && done >= total
  // A small break at the bottom shows where the XP arc starts.
  const arcSweep = 344
  const arcStart = 180 + (360 - arcSweep) / 2
  const notchSweep = arcSweep / Math.max(total, 1)
  const track = arcPath(g.center, g.xpRadius, arcStart, arcStart + arcSweep)

  return (
    <span
      key={pulseKey}
      data-testid="xp-ring"
      className={`relative inline-flex items-center justify-center shrink-0 ${pulseKey ? 'xp-level-pulse' : ''}`}
      style={{ width: g.box, height: g.box }}
    >
      <svg
        aria-hidden="true"
        width={g.box}
        height={g.box}
        viewBox={`0 0 ${g.box} ${g.box}`}
        className="absolute inset-0 overflow-visible pointer-events-none"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="1" x2="1" y2="0">
            {/* style, not the stopColor prop: the renderer does not map that attribute */}
            <stop offset="0" style={{ stopColor: '#00c3ff' }} />
            <stop offset="1" style={{ stopColor: '#00ffcc' }} />
          </linearGradient>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="1.6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* XP towards the next sub-stage */}
        {/* Empty rails are faint; the medallion's solid disc sits behind them */}
        <path d={track} fill="none" strokeWidth={g.xpStroke} strokeLinecap="round" className="stroke-ink/15" />
        <path
          data-testid="xp-ring-fill"
          data-ratio={clamped.toFixed(3)}
          d={track}
          fill="none"
          pathLength={1}
          stroke={`url(#${gradientId})`}
          strokeWidth={g.xpStroke}
          strokeLinecap="round"
          strokeDasharray={`${clamped} 1`}
          opacity={clamped > 0.001 ? 1 : 0}
          className={instant ? '' : 'transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none'}
        />

        {/* Today's tasks, one notch each */}
        <g filter={allDone ? `url(#${glowId})` : undefined} data-testid="xp-ring-notches" data-done={done}>
          {Array.from({ length: total }, (_, i) => {
            const from = arcStart + i * notchSweep + NOTCH_GAP / 2
            const lit = i < done
            return (
              <path
                key={`${i}-${i === poppedNotch ? 'pop' : ''}`}
                d={arcPath(g.center, g.notchRadius, from, from + notchSweep - NOTCH_GAP)}
                fill="none"
                strokeWidth={g.notchStroke}
                strokeLinecap="round"
                style={{ '--notch-w': `${g.notchStroke}px` } as React.CSSProperties}
                className={`transition-colors duration-300 ${
                  lit ? (allDone ? 'stroke-emerald-400' : 'stroke-amber-300') : 'stroke-ink/15'
                } ${i === poppedNotch ? 'xp-notch-pop' : ''}`}
              />
            )
          })}
        </g>
      </svg>

      <span className="relative rounded-full overflow-hidden" style={{ width: g.portrait, height: g.portrait }}>
        {portrait}
      </span>

    </span>
  )
}
