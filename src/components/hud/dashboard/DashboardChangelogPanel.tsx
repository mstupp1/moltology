import React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { GitCommit } from 'lucide-react'
import { getPublicChangelogs, type ChangelogEntry } from '@/lib/changelogs'
import { PendingBar, REVEAL_CLASS } from '@/components/ui/PendingBar'
import { cn } from '@/lib/utils'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'
import { DASHBOARD_FOCUS, DashboardEmptyRow, DashboardPanel } from './DashboardPanel'

export const DASHBOARD_CHANGELOG_LIMIT = 5

/** Fixed time zone so the server and the browser print the same day. */
export function formatReleaseDay(value: string | Date): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function DashboardChangelogPanel() {
  const navigate = useNavigate()
  const { data } = useAppQuery<ChangelogEntry[]>({
    queryKey: contentKeys.changelogs,
    queryFn: () => getPublicChangelogs(DASHBOARD_CHANGELOG_LIMIT),
    staleTime: FRESH.content,
  })

  return (
    <DashboardPanel
      icon={<GitCommit />}
      title="What’s new"
      action={{ label: 'All releases', onClick: () => navigate({ to: '/changelog' }) }}
      className="dashboard-changelog"
      data-testid="dashboard-changelog"
    >
      {!data ? (
        <ul className="divide-y divide-line-subtle -my-1">
          {Array.from({ length: DASHBOARD_CHANGELOG_LIMIT }, (_, i) => (
            <li key={i} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-2 py-2 sm:py-2.5">
              <PendingBar width="4ch" className="text-2xs mt-1" label="Loading a release" />
              <span className="min-w-0 flex flex-col gap-0.5" aria-hidden="true">
                <span className="text-sm leading-snug"><PendingBar width="75%" /></span>
                {/* Titles wrap to a second line on phones. */}
                <span className="text-sm leading-snug sm:hidden"><PendingBar width="45%" /></span>
                <span className="text-xs leading-relaxed"><PendingBar width="95%" /></span>
              </span>
            </li>
          ))}
        </ul>
      ) : data.length === 0 ? (
        <DashboardEmptyRow title="Release notes did not load" body="Open all releases to try again." />
      ) : (
        <ol className={cn('divide-y divide-line-subtle -my-1', REVEAL_CLASS)}>
          {data.map((entry) => (
            <li key={entry.slug || entry.version}>
              <Link
                to="/changelog/$slug"
                params={{ slug: entry.slug }}
                className={cn('group grid grid-cols-[2.75rem_minmax(0,1fr)] gap-2 py-2 sm:py-2.5 rounded-control hover:bg-surface-2 -mx-2 px-2 transition-colors', DASHBOARD_FOCUS)}
              >
                <span className="text-2xs font-semibold text-ink-muted tabular-nums pt-0.5">{formatReleaseDay(entry.releasedAt)}</span>
                <span className="min-w-0 flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-ink group-hover:text-cyan-glow transition-colors leading-snug line-clamp-2">
                    {entry.title}
                  </span>
                  <span className="text-xs text-ink-muted leading-relaxed line-clamp-1">{entry.summary}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </DashboardPanel>
  )
}
