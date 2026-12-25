import React, { Suspense, lazy } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { HudWorkspaceGhost } from '@/components/hud/HudGhostSkeletons'
import { getPublicChangelogs } from '@/lib/changelogs'
import { seo } from '@/lib/seo'

const LazySupportPortalView = lazy(() => import('@/components/hud/SupportPortalView'))

function SupportPortalRoute() {
  const loaderData = Route.useLoaderData()
  return (
    <Suspense fallback={<HudWorkspaceGhost />}>
      <LazySupportPortalView changelogs={loaderData.changelogs} />
    </Suspense>
  )
}

export const Route = createFileRoute('/_hud/support')({
  loader: async () => {
    return { changelogs: await getPublicChangelogs(3) }
  },
  component: SupportPortalRoute,
  pendingComponent: HudWorkspaceGhost,
  head: () => ({
    meta: seo({ title: 'Support | Moltology' }),
  }),
})
