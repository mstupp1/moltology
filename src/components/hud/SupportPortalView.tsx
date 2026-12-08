import { ArrowRight, Coffee, ExternalLink, GitCommit } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { HudTitlePanel } from '@/components/hud/HudTitlePanel'
import { DashboardPanel, DASHBOARD_FOCUS } from '@/components/hud/dashboard/DashboardPanel'
import { formatReleaseDay } from '@/components/hud/dashboard/DashboardChangelogPanel'
import SupportTicketForm from '@/components/hud/SupportTicketForm'
import type { ChangelogEntry } from '@/lib/changelogs'
import { SUPPORT_PAGE_COPY } from '@/lib/support-tickets'
import { TIP_JAR_COPY, TIP_JAR_URL } from '@/lib/tip-jar'

export default function SupportPortalView({ changelogs }: { changelogs: ChangelogEntry[] }) {
  const latestChangelogs = [...changelogs]
    .sort((a, b) => new Date(b.releasedAt).getTime() - new Date(a.releasedAt).getTime())
    .slice(0, 3)

  return (
    <div className="space-y-2 sm:space-y-4 lg:space-y-5 font-sans text-ink">
      <HudTitlePanel
        treatment="band"
        title={SUPPORT_PAGE_COPY.contactTitle}
        className="hud-title-band-compact"
        titleClassName="font-medium text-base sm:text-base tracking-normal"
        actions={
          <Link
            to="/changelog"
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-control px-2 text-xs font-medium text-ink-muted hover:bg-surface-3 hover:text-ink ${DASHBOARD_FOCUS}`}
          >
            {SUPPORT_PAGE_COPY.changelogLink}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        }
      />

      <div className="grid gap-2 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="rounded-card border border-line-subtle bg-surface-1 p-3 sm:p-4 lg:p-5" aria-label={SUPPORT_PAGE_COPY.contactTitle}>
          <SupportTicketForm />
        </section>

        <div className="space-y-2 sm:space-y-4">
          {latestChangelogs.length > 0 && (
            <DashboardPanel icon={<GitCommit />} title="What’s new" className="hidden lg:block">
              <ol className="divide-y divide-line-subtle -my-1">
                {latestChangelogs.map((entry) => (
                  <li key={entry.version} className="py-2">
                    <p className="text-sm font-semibold text-ink leading-snug line-clamp-2">{entry.title}</p>
                    {formatReleaseDay(entry.releasedAt) && (
                      <time
                        dateTime={new Date(entry.releasedAt).toISOString()}
                        className="text-2xs text-ink-muted tabular-nums"
                      >
                        {formatReleaseDay(entry.releasedAt)}
                      </time>
                    )}
                  </li>
                ))}
              </ol>
            </DashboardPanel>
          )}

          <section
            aria-label="Tip jar"
            className="rounded-card border border-line-subtle bg-surface-1 p-3 sm:p-4 flex flex-col gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{TIP_JAR_COPY.supportTitle}</p>
              <p className="text-xs text-ink-muted leading-relaxed">{TIP_JAR_COPY.supportBody}</p>
            </div>
            <a
              href={TIP_JAR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center justify-center gap-1.5 self-start rounded-control border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-ink hover:border-line-strong hover:bg-surface-3 transition-colors ${DASHBOARD_FOCUS}`}
            >
              <Coffee className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              {TIP_JAR_COPY.supportCta}
              <ExternalLink className="w-3 h-3 opacity-70" aria-hidden="true" />
            </a>
          </section>
        </div>
      </div>
    </div>
  )
}
