import React from 'react'
import { cn } from '@/lib/utils'

const PILL = 'inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-abyss/45 px-3 py-2 text-xs font-medium text-ink-body'

/** On touch screens, what each side of the screen does. It fades once a run is on, clear of the action. */
export function TouchHint({ left, right, faded }: { left: React.ReactNode; right: React.ReactNode; faded: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-0 bottom-0 flex justify-between pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] transition-opacity duration-700',
        faded ? 'opacity-0 delay-[4s]' : 'opacity-100',
      )}
    >
      <span className={PILL}>{left}</span>
      <span className={PILL}>{right}</span>
    </div>
  )
}
