import React, { Suspense, lazy } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { HudWorkspaceGhost } from '@/components/hud/HudGhostSkeletons'
import { seo } from '@/lib/seo'

const LazyReefRushPage = lazy(() => import('@/components/arcade/ArcadePages').then((m) => ({ default: m.ReefRushPage })))

function ReefRushRoute() {
  return (
    <Suspense fallback={<HudWorkspaceGhost />}>
      <LazyReefRushPage />
    </Suspense>
  )
}

export const Route = createFileRoute('/_hud/arcade/reef-rush')({
  head: () => ({
    meta: seo({
      title: 'Reef Rush | Moltology Arcade',
      description: 'Run and jump the reef as your own character: stomp snails, clear pits and vents, and molt into a bigger shell. Weekly top scores win Chitin Gems.',
    }),
  }),
  component: ReefRushRoute,
  pendingComponent: HudWorkspaceGhost,
})
