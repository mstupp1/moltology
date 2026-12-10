import React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { ShoppingBag } from 'lucide-react'
import { MerchImage, MerchThumbnailFrame } from '@/components/store/MerchImage'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useHiddenPageAccess } from '@/hooks/useHiddenPageAccess'
import { useStoreAccess } from '@/hooks/useStoreAccess'
import { getAuthJWTToken } from '@/lib/jwt'
import { merchPriceLabel, type MerchProductView } from '@/lib/merch'
import { MERCH_CUTOUTS } from '@/lib/merch-cutouts'
import { getMerchCatalogFn } from '@/lib/server/merch-api'
import { cn } from '@/lib/utils'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'
import { DASHBOARD_FOCUS, DashboardPanel } from './DashboardPanel'

export const DASHBOARD_STORE_LIMIT = 4

/**
 * Store pieces on the member dashboard. Hidden until the catalog loads, and for anyone the store
 * is not open to yet. Prices show only once ordering is open, so nothing reads as on sale early.
 */
export function DashboardStorePanel() {
  const navigate = useNavigate()
  const session = useAuthSession()
  const hiddenAccess = useHiddenPageAccess()
  const access = useStoreAccess()
  const storeAccessible =
    access.data?.publicEnabled !== false || (!hiddenAccess.pending && hiddenAccess.canView)
  // A viewer the store is not open to gets an error here. Save that as an empty catalog so the
  // panel stays out without asking again on every visit (failed reads retry on mount).
  const catalog = useAppQuery<MerchProductView[]>({
    queryKey: contentKeys.merchCatalog(session.userId),
    queryFn: async () => {
      const token = await getAuthJWTToken()
      try {
        return await getMerchCatalogFn({ data: { token: token ?? undefined, userId: session.userId ?? undefined } })
      } catch {
        return []
      }
    },
    enabled: !session.isPending && !access.isPending && storeAccessible,
    staleTime: FRESH.content,
    retry: false,
  })
  const products = access.data ? (catalog.data ?? []).slice(0, DASHBOARD_STORE_LIMIT) : []
  const orderingOpen = Boolean(access.data?.orderingOpen && !access.data.checkoutPaused)

  if (products.length === 0) return null

  return (
    <DashboardPanel
      icon={<ShoppingBag />}
      title="Store"
      action={{ label: 'Visit the store', onClick: () => navigate({ to: '/store' }) }}
      className="@container"
      data-testid="dashboard-store"
    >
      <ul className="grid grid-cols-2 @min-[24rem]:grid-cols-4 @min-[76rem]/dashboard:grid-cols-2 gap-3">
        {products.map((product) => {
          const image = MERCH_CUTOUTS[product.slug]
          return (
            <li key={product.id} className="min-w-0">
              <Link
                to="/store/$slug"
                params={{ slug: product.slug }}
                className={cn('group block rounded-control -m-1 p-1 hover:bg-surface-2 transition-colors', DASHBOARD_FOCUS)}
              >
                <MerchThumbnailFrame className="w-full aspect-[4/3] max-h-36 @min-[76rem]/dashboard:aspect-video @min-[76rem]/dashboard:max-h-28 rounded-control border border-line-subtle">
                  <MerchImage
                    src={image?.src ?? product.featuredImageUrl}
                    alt={image?.alt ?? product.title}
                    className={cn('h-full w-full transition duration-500 group-hover:scale-[1.03]', image ? 'object-contain p-3' : 'object-cover')}
                  />
                </MerchThumbnailFrame>
                <span className="mt-2 block text-sm font-semibold text-ink group-hover:text-cyan-glow transition-colors leading-snug line-clamp-2">
                  {product.title}
                </span>
                <span className="block text-xs text-ink-muted">{orderingOpen ? merchPriceLabel(product) : 'Coming soon'}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </DashboardPanel>
  )
}
