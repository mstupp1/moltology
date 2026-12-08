import { createFileRoute } from '@tanstack/react-router'
import { AcademyCertificateIndex } from '@/components/academy/AcademyCertificateViews'
import { AcademyCrumbs, AcademyFrame } from '@/components/academy/AcademyChrome'
import { HudSectionGhost } from '@/components/hud/HudGhostSkeletons'
import { EMPTY_ACADEMY_HOME } from '@/lib/academy'
import { seo } from '@/lib/seo'
import { getAcademyHomeFn } from '@/lib/server/academy-api'

export const Route = createFileRoute('/_hud/academy/_sections/certificates/')({
  loader: async () => {
    try {
      const home = await getAcademyHomeFn()
      return { home: home ?? EMPTY_ACADEMY_HOME }
    } catch (error) {
      console.warn('Academy certificates loader error:', error)
      return { home: EMPTY_ACADEMY_HOME }
    }
  },
  head: () => ({
    meta: [
      ...seo({
        title: 'Certificates | Academy | Moltology',
        description: 'Course and track certificates issued by Molt Academy.',
        canonical: 'https://moltology.org/academy/certificates',
        siteName: 'Moltology',
        twitterSite: '@moltology',
      }),
    ],
    links: [{ rel: 'canonical', href: 'https://moltology.org/academy/certificates' }],
  }),
  component: AcademyCertificatesRoute,
  pendingComponent: HudSectionGhost,
})

function AcademyCertificatesRoute() {
  const { home } = Route.useLoaderData()
  return (
    <AcademyFrame>
      <header className="hud-title-band hud-title-band-compact hud-band-with-pill-space flex items-center border-b border-line-subtle bg-surface-2">
        <h1 className="sr-only">Certificates</h1>
        <AcademyCrumbs items={[{ label: 'Certificates' }]} />
      </header>
      <AcademyCertificateIndex data={home} />
    </AcademyFrame>
  )
}
