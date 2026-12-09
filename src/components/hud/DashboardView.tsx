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

const GAP = 'gap-2 sm:gap-4 lg:gap-5'
const STACK = '2xl:space-y-5'

/**
 * The member's home in the app. The member's own day comes first,
 * then their people, then places to go, then what is new. Nothing here rotates on its own.
 *
 * One tree, two layouts. Below 2xl every card flows in one grid in `order`. From 2xl the
 * page splits into a main column and a right rail (Activity, What's new, MAX); the
 * wrappers are `display: contents` below 2xl so their cards join the outer grid.
 */
export default function DashboardView() {
  return (
    <div className="space-y-2 sm:space-y-4 lg:space-y-5 font-sans">
      <DashboardTodayStrip />

      <div className="empty:hidden">
        <DailyQuestionCard surface="dashboard" />
      </div>

      <div
        className={`grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_380px] ${GAP} items-stretch 2xl:items-start`}
        data-testid="dashboard-layout"
      >
        <div className={`contents 2xl:block 2xl:min-w-0 ${STACK}`}>
          <div className={`contents 2xl:grid 2xl:grid-cols-2 ${GAP} 2xl:items-stretch`}>
            <div className="order-1 flex flex-col min-w-0 [&>*]:flex-1"><ForumHubCard /></div>
            <div className="order-2 flex flex-col min-w-0 [&>*]:flex-1"><ConnectionsHubCard /></div>
          </div>
          <div className="order-5 lg:col-span-2 min-w-0 empty:hidden"><DashboardPromoBanner /></div>
          <div className={`contents 2xl:grid 2xl:grid-cols-2 ${GAP} 2xl:items-start`}>
            <div className="order-7 min-w-0"><DashboardNewsPanel /></div>
            <div className="order-6 lg:col-span-2 2xl:col-span-1 min-w-0 empty:hidden"><DashboardStorePanel /></div>
          </div>
        </div>

        <aside className={`contents 2xl:block 2xl:min-w-0 ${STACK}`} aria-label="Latest">
          <div className="order-3 lg:col-span-2 flex flex-col min-w-0"><ActivityStreamPanel /></div>
          <div className="order-8 min-w-0"><DashboardChangelogPanel /></div>
          <div className="order-4 lg:col-span-2 min-w-0 empty:hidden"><PremiumDashboardBanner /></div>
        </aside>
      </div>
    </div>
  )
}
