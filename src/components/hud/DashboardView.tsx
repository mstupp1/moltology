import React from 'react'
import { ForumHubCard } from '@/components/hud/ForumHubCard'
import { ConnectionsHubCard } from '@/components/hud/ConnectionsHubCard'
import { ActivityStreamPanel } from '@/components/hud/ActivityStreamPanel'
import { PremiumDashboardBanner } from '@/components/hud/PremiumDashboardBanner'
import { DashboardTodayStrip } from '@/components/hud/dashboard/DashboardTodayStrip'
import { DailyQuestionCard } from '@/components/quiz/DailyQuestionCard'
import { DashboardPromoBanner } from '@/components/hud/dashboard/DashboardPromoBanner'
import { DashboardStorePanel } from '@/components/hud/dashboard/DashboardStorePanel'
import { DashboardNewsPanel } from '@/components/hud/dashboard/DashboardNewsPanel'
import { DashboardChangelogPanel } from '@/components/hud/dashboard/DashboardChangelogPanel'

/**
 * The member's home in the app. The member's own day comes first,
 * then their people, then places to go, then what is new. Nothing here rotates on its own.
 */
export default function DashboardView() {
  return (
    <div className="dashboard-workspace space-y-2 sm:space-y-4 lg:space-y-5 font-sans">
      <DashboardTodayStrip />

      <div className="dashboard-content empty:hidden">
        <DailyQuestionCard surface="dashboard" />
      </div>

      <div className="dashboard-content dashboard-grid grid gap-2 sm:gap-4 lg:gap-5" data-testid="dashboard-layout">
        <ForumHubCard />
        <ConnectionsHubCard />
        <ActivityStreamPanel />
        <div className="dashboard-feature @container grid min-w-0 empty:hidden">
          <DashboardPromoBanner />
        </div>
        <div className="dashboard-store grid min-w-0 empty:hidden">
          <DashboardStorePanel />
        </div>
        <DashboardNewsPanel />
        <DashboardChangelogPanel />
        <div className="col-span-full min-w-0 empty:hidden">
          <PremiumDashboardBanner />
        </div>
      </div>
    </div>
  )
}
