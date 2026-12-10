import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** The Dashboard opens with its member readouts and the next action. */
export function DashboardProgressHeader({ children, action }: {
  children?: ReactNode
  action: ReactNode
}) {
  return (
    <header className="hud-title-band border-b border-line-subtle bg-surface-2">
      <h1 className="sr-only">Dashboard</h1>
      <div className="dashboard-content flex flex-wrap items-center gap-x-5 gap-y-3">
        {children ? (
          <section aria-label="Progress and daily alignment" data-testid="dashboard-today" className="min-w-0 flex-[1_1_28rem]">
            <dl className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-y-1.5 divide-x divide-line-subtle sm:grid-cols-3">
              {children}
            </dl>
          </section>
        ) : null}
        <div className={cn('flex w-full min-w-0 sm:w-auto sm:min-w-40', children && 'ml-auto')}>
          {action}
        </div>
      </div>
    </header>
  )
}

export function DashboardProgressReadout({ label, children, track, detail }: {
  label: string
  children: ReactNode
  track?: ReactNode
  detail?: ReactNode
}) {
  return (
    <div className="row-span-4 grid min-w-0 grid-rows-subgrid px-2 first:pl-0 last:pr-0 sm:px-4">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="row-span-3 grid grid-rows-subgrid">
        <div className="break-words font-grotesk text-base font-semibold leading-tight tabular-nums text-ink sm:text-lg">{children}</div>
        <div>{track}</div>
        <div className="text-2xs text-ink-muted">{detail}</div>
      </dd>
    </div>
  )
}
