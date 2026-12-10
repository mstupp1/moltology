import React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { GitCommit } from 'lucide-react'
import { INITIAL_CHANGELOGS, type ChangelogEntry } from '@/lib/changelogs-data'
import { getPublicChangelogs } from '@/lib/changelogs'
import { cn } from '@/lib/utils'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'
import { DASHBOARD_FOCUS, DashboardPanel } from './DashboardPanel'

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
    queryFn: async () => {
      const fetched = await getPublicChangelogs()
      // An empty read keeps the bundled entries.
      return fetched.length > 0 ? fetched : INITIAL_CHANGELOGS
    },
    staleTime: FRESH.content,
  })
  const entries = data ?? INITIAL_CHANGELOGS

  return (
    <DashboardPanel
      icon={<GitCommit />}
      title="What’s new"
      action={{ label: `All ${entries.length} releases`, onClick: () => navigate({ to: '/changelog' }) }}
      className="dashboard-changelog"
      data-testid="dashboard-changelog"
    >
      <ol className="divide-y divide-line-subtle -my-1">
        {entries.slice(0, DASHBOARD_CHANGELOG_LIMIT).map((entry) => (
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
    </DashboardPanel>
  )
}
