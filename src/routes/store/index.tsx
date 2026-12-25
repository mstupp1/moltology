import { getMerchCatalogFn, getStoreAccessFn } from '@/lib/server/merch-api'
import { createFileRoute } from '@tanstack/react-router'
import { StoreCatalog } from '@/components/store/StoreCatalog'
import { privatePageSeo, seo, xRobotsNoindexHeaders } from '@/lib/seo'

type StoreSearch = {
  category?: string
  checkout?: 'success' | 'cancel'
}

export const Route = createFileRoute('/store/')({
  validateSearch: (search: Record<string, unknown>): StoreSearch => {
    const category = typeof search.category === 'string' && search.category.trim() ? search.category.trim() : undefined
    const checkout = search.checkout === 'success' || search.checkout === 'cancel' ? search.checkout : undefined
    return { category, checkout }
  },
  loader: async () => {
    const access = await getStoreAccessFn()
    const initialProducts = access.publicEnabled ? await getMerchCatalogFn({ data: {} }).catch(() => null) : null
    return { ...access, initialProducts }
  },
  headers: ({ loaderData }) => loaderData?.indexingEnabled ? {} : xRobotsNoindexHeaders(),
  head: ({ loaderData }) => ({
    meta: [
      ...(loaderData?.indexingEnabled ? seo : privatePageSeo)({
        title: 'Store | Moltology',
        description: 'Browse Moltology apparel, accessories, and desk essentials.',
      }),
    ],
  }),
  component: StoreIndexPage,
})

function StoreIndexPage() {
  const search = Route.useSearch()
  const loaderData = Route.useLoaderData()
  return <StoreCatalog category={search.category} checkout={search.checkout} initialProducts={loaderData?.initialProducts ?? null} />
}
