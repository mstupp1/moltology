import React from 'react'
import type { ExperimentId } from '@/lib/experiments'
import { useHiddenPageAccess } from '@/hooks/useHiddenPageAccess'

export interface HiddenPageGuardProps {
  children: React.ReactNode
  skeleton?: React.ReactNode
  experiment?: ExperimentId
}

/**
 * Renders a hidden page for admins.
 * Everyone else gets a plain unavailable notice, with no preview of the page.
 */
export const HiddenPageGuard: React.FC<HiddenPageGuardProps> = ({ children, skeleton, experiment }) => {
  const access = useHiddenPageAccess(experiment)

  if (access.pending) {
    return <>{skeleton ?? null}</>
  }

  if (access.canView) {
    return <>{children}</>
  }

  return (
    <div
      data-testid="hidden-page-unavailable"
      className="flex min-h-[50vh] items-center justify-center px-4 py-16 font-sans"
    >
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-lg font-semibold text-ink">This page is not available</h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          Your account does not have access to this page.
        </p>
        <a
          href="/dashboard"
          className="inline-flex min-h-[44px] items-center justify-center rounded-control border border-line-subtle bg-surface-2 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-3 hover:border-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
        >
          Back to Dashboard
        </a>
      </div>
    </div>
  )
}
