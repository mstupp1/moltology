import React from 'react'
import { HudTitlePanel } from '@/components/hud/HudTitlePanel'
import { HudGhostSkeleton, HudGhostCard, HudGhostStatBox } from '@/components/ui/HudGhostLoader'

/** Card shell overrides so ghost primitives match the live card shape. */
const GHOST_CARD = 'rounded-card border-line-subtle bg-surface-1 shadow-none'

/**
 * Clean Ghost Skeleton composite for Initiate Activity Feed list.
 */
export function ActivityFeedGhost() {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="rounded-card border border-line-subtle bg-surface-2 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1">
            <HudGhostSkeleton variant="neutral" preset="avatar" width={28} height={28} />
            <div className="space-y-1 flex-1">
              <HudGhostSkeleton variant="neutral" preset="heading" width="40%" height={13} />
              <HudGhostSkeleton variant="neutral" preset="text" width="70%" height={11} />
            </div>
          </div>
          <div className="text-right space-y-1 shrink-0">
            <HudGhostSkeleton variant="neutral" preset="badge" width={70} height={18} />
            <HudGhostSkeleton variant="neutral" preset="text" width={50} height={9} />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Standard Ghost Skeleton composite for the Hub Workspace outlet.
 * Used during route transitions across hub pages.
 */
export function HudWorkspaceGhost() {
  return (
    <div className="space-y-4 font-sans select-none animate-in fade-in duration-150" data-testid="hud-workspace-ghost">
      {/* Top Banner Skeleton */}
      <div className="rounded-card border border-line-subtle bg-surface-1 hud-sheen p-3 sm:p-4 lg:p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HudGhostSkeleton variant="cyan" preset="avatar" width={32} height={32} />
            <div className="space-y-1">
              <HudGhostSkeleton variant="cyan" preset="heading" width={180} height={18} />
              <HudGhostSkeleton variant="neutral" preset="text" width={260} height={12} />
            </div>
          </div>
          <HudGhostSkeleton variant="cyan" preset="badge" width={90} height={24} />
        </div>
      </div>

      {/* Main Grid Content Skeletons */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <HudGhostCard variant="neutral" lines={4} className={`${GHOST_CARD} md:col-span-2 min-h-[220px]`} />
        <div className="space-y-3 flex flex-col justify-between">
          <HudGhostStatBox variant="cyan" className={GHOST_CARD} />
          <HudGhostStatBox variant="neutral" className={GHOST_CARD} />
        </div>
      </div>

      {/* Secondary Row Skeletons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HudGhostCard variant="neutral" lines={3} className={GHOST_CARD} />
        <HudGhostCard variant="neutral" lines={3} className={GHOST_CARD} />
      </div>
    </div>
  )
}


/**
 * Content-only placeholder for a tab whose header band stays on screen (the layout routes of
 * Character, Academy and Admin): no fake title card, just the cards below it.
 */
export function HudSectionGhost() {
  return (
    <div className="space-y-4 font-sans select-none animate-in fade-in duration-150" data-testid="hud-section-ghost">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <HudGhostCard variant="neutral" lines={4} className={`${GHOST_CARD} md:col-span-2 min-h-[220px]`} />
        <div className="space-y-3 flex flex-col justify-between">
          <HudGhostStatBox variant="cyan" className={GHOST_CARD} />
          <HudGhostStatBox variant="neutral" className={GHOST_CARD} />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HudGhostCard variant="neutral" lines={3} className={GHOST_CARD} />
        <HudGhostCard variant="neutral" lines={3} className={GHOST_CARD} />
      </div>
    </div>
  )
}

/** Dashboard first paint: the page heading, daily stats and community panels. */
export function DashboardGhost() {
  return (
    <div className="space-y-2 sm:space-y-4 lg:space-y-5 font-sans select-none animate-in fade-in duration-150" data-testid="dashboard-ghost">
      <HudTitlePanel
        title="Dashboard"
        treatment="band"
        actions={<HudGhostSkeleton variant="neutral" preset="button" width="10rem" height="2rem" />}
      />
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] divide-x divide-line-subtle rounded-card border border-line-subtle bg-surface-1 p-3 sm:grid-cols-3 sm:p-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="min-w-0 space-y-2 px-2 first:pl-0 last:pr-0 sm:px-4">
            <HudGhostSkeleton variant="neutral" preset="text" width="50%" height={12} />
            <HudGhostSkeleton variant="neutral" preset="heading" width="70%" height={20} />
            <HudGhostSkeleton variant="neutral" preset="text" width="80%" height={10} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-2 sm:gap-4 lg:gap-5">
        {Array.from({ length: 3 }).map((_, i) => (
          <HudGhostCard key={i} variant="neutral" lines={3} className={GHOST_CARD} />
        ))}
      </div>
    </div>
  )
}
