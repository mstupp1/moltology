import type { ReactNode } from 'react'

/** The compact header for the forum feed and its boards. */
export function ForumPageBar({ title, children, actions, details }: {
  title: string
  children: ReactNode
  actions?: ReactNode
  details?: ReactNode
}) {
  return (
    <header className="hud-title-band hud-band-with-pill-space space-y-1.5 border-b border-line-subtle bg-surface-2">
      <h1 className="sr-only">{title}</h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-[1_1_9rem]">{children}</div>
        {actions ? <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {details}
    </header>
  )
}
