import React from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import { AdminSectionNav, type AdminSection } from '@/components/admin/AdminSectionNav'
import { BandStat } from '@/components/hud/BandSectionNav'
import { HudTitlePanel } from '@/components/hud/HudTitlePanel'
import { HudButton } from '@/components/ui/HudButton'
import {
  HudDropdownMenu,
  HudDropdownMenuContent,
  HudDropdownMenuItem,
  HudDropdownMenuTrigger,
} from '@/components/ui/HudDropdownMenu'
import { PendingBar } from '@/components/ui/PendingBar'
import { useAuthSession } from '@/hooks/useAuthSession'
import { authToken, useAppQuery, useAppQueryClient } from '@/lib/query/account'
import { FRESH } from '@/lib/query/content'
import { getAdminTelemetryFn, type AdminTelemetry } from '@/lib/server/api'

const TelemetryReload = React.createContext<() => Promise<void> | void>(() => {})

/** Refreshes the admin readouts after a tab changes something they count. */
export function useAdminTelemetryReload() {
  return React.useContext(TelemetryReload)
}

/** The /admin layout keeps the header and readouts mounted across tabs. */
export function AdminShell({ current, children }: { current: AdminSection; children: React.ReactNode }) {
  const { userId, isPending } = useAuthSession()
  const queryClient = useAppQueryClient()
  const queryKey = ['account', userId, 'admin-telemetry'] as const
  const query = useAppQuery<AdminTelemetry>({
    queryKey,
    queryFn: async () => getAdminTelemetryFn({ data: { userId: userId ?? undefined, token: await authToken() } }),
    enabled: Boolean(userId) && !isPending,
    staleTime: FRESH.panel,
    refetchInterval: FRESH.panel,
    refetchOnWindowFocus: true,
  })
  const loadTelemetry = () => queryClient.invalidateQueries({ queryKey, exact: true })
  const telemetryError = query.isError || query.data?.healthy === false
  const telemetry = !telemetryError && query.data?.healthy ? query.data : undefined

  return (
    <TelemetryReload.Provider value={loadTelemetry}>
      <div className="space-y-2 sm:space-y-4 lg:space-y-5 font-sans">
        <HudTitlePanel
          treatment="band"
          title="Admin"
          className="hud-title-band-compact"
          titleClassName="font-medium text-base sm:text-base tracking-normal"
          sections={<AdminSectionNav current={current} pendingFlags={telemetry?.pendingFlags} />}
          actions={<AdminTools />}
        />
        {current === 'watch' ? (
          <div
            className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card border border-line-subtle bg-surface-1 px-3 py-2.5 sm:px-4"
            data-testid="admin-telemetry"
            aria-label="System status"
            role="group"
          >
            <BandStat
              label="Sessions"
              value={telemetryError ? '—' : telemetry ? String(telemetry.activeSessions) : <PendingBar width="3ch" />}
            />
            <BandStat
              label="Health"
              value={telemetryError ? 'Unavailable' : telemetry ? 'Healthy' : <PendingBar width="7ch" />}
              tone={telemetryError ? 'amber' : 'cyan'}
            />
            {telemetryError ? (
              <p className="text-xs text-amber-400" data-testid="admin-telemetry-error">
                System status could not be read.
              </p>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </TelemetryReload.Provider>
  )
}

const TOOLS = [
  { title: 'Storefront', detail: 'The shop as members see it', to: '/store' as const },
  { title: 'Oracle MAX', detail: 'Membership tools for this account', to: '/max' as const },
  { title: 'Composite Studio', detail: 'Preview render layouts', to: '/render/composite' as const },
]

/** Shortcuts to tools outside the admin tabs. */
function AdminTools() {
  return (
    <HudDropdownMenu modal={false}>
      <HudDropdownMenuTrigger asChild>
        <HudButton
          type="button"
          variant="secondary"
          size="sm"
          icon={<ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
          iconPosition="right"
        >
          Tools
        </HudButton>
      </HudDropdownMenuTrigger>
      <HudDropdownMenuContent align="end" aria-label="Admin tools" data-testid="admin-sectors">
        {TOOLS.map((tool) => (
          <HudDropdownMenuItem key={tool.to} asChild>
            <Link to={tool.to} title={tool.detail}>{tool.title}</Link>
          </HudDropdownMenuItem>
        ))}
      </HudDropdownMenuContent>
    </HudDropdownMenu>
  )
}
