import React, { useEffect, useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowDownRight, Plus, ShoppingBag } from 'lucide-react'
import { useAuthSession } from '@/hooks/useAuthSession'
import { getAuthJWTToken } from '@/lib/jwt'
import { merchPriceLabel, uniqueVariantLabels, type MerchProductView } from '@/lib/merch'
import { MERCH_CUTOUTS } from '@/lib/merch-cutouts'
import { getAssetUrl } from '@/lib/assets'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'
import { getMerchCatalogFn } from '@/lib/server/merch-api'
import { pillTabClass } from '@/components/ui/pillTab'
import { StorePolicies } from './StorePolicies'
import { MerchImage, MerchThumbnailFrame } from './MerchImage'
import { useMerchCart } from './MerchCartProvider'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'
const PRODUCT_GRID = 'grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 sm:gap-y-10'

const STORE_COLLECTIONS = [
  { id: 'field-essentials', title: 'Field essentials', categories: ['Tees', 'Crewnecks', 'Hoodies', 'Hats', 'Beanies', 'Totes'] },
  { id: 'desk-and-rituals', title: 'Desk & rituals', categories: ['Desk mats', 'Notebooks', 'Mugs', 'Water bottles'] },
]

export function StoreCatalog({
  category,
  checkout,
  initialProducts = null,
}: {
  category?: string
  checkout?: 'success' | 'cancel'
  initialProducts?: MerchProductView[] | null
}) {
  const session = useAuthSession()
  const cart = useMerchCart()

  const consumeCheckoutResult = cart.consumeCheckoutResult
  useEffect(() => {
    consumeCheckoutResult(checkout)
  }, [checkout, consumeCheckoutResult])

  const catalog = useAppQuery<MerchProductView[]>({
    queryKey: contentKeys.merchCatalog(session.userId),
    queryFn: async () => {
      const token = await getAuthJWTToken()
      return getMerchCatalogFn({
        data: { token: token ?? undefined, userId: session.userId ?? undefined },
      })
    },
    initialData: initialProducts ?? undefined,
    initialDataUpdatedAt: initialProducts ? Date.now() : undefined,
    staleTime: FRESH.content,
    retry: false,
  })
  const products = catalog.data ?? null
  const error = catalog.error
    ? catalog.error instanceof Error && catalog.error.message
      ? catalog.error.message
      : 'Could not load the store. Try again.'
    : null

  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const product of products ?? []) counts.set(product.category, (counts.get(product.category) ?? 0) + 1)
    return [...counts.entries()]
  }, [products])

  const visible = useMemo(() => {
    if (!products) return []
    if (!category) return products
    return products.filter((product) => product.category === category)
  }, [category, products])

  const collections = STORE_COLLECTIONS.map(({ id, title, categories }) => ({
    id,
    title,
    items: categories.flatMap((name) => visible.filter((product) => product.category === name)),
  }))
  const otherItems = visible.filter((product) => !collections.some(({ items }) => items.includes(product)))
  const shelves = category
    ? [{ id: 'category-results', title: category, items: visible }]
    : [...collections, { id: 'more-products', title: 'More products', items: otherItems }].filter(({ items }) => items.length > 0)

  return (
    <div>
      <header className="relative isolate flex min-h-[620px] items-end overflow-hidden bg-surface-1 sm:min-h-[500px] sm:items-center lg:min-h-[560px]">
        <picture className="absolute inset-0 -z-20">
          <source media="(max-width: 639px)" srcSet={getAssetUrl('images/merch/hero/field-issue-mobile-v1.png')} width={1024} height={1536} />
          <img
            src={getAssetUrl('images/merch/hero/field-issue-everyday-v1.png')}
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            width={1774}
            height={887}
            className="store-hero-image h-full w-full object-cover object-top"
          />
        </picture>
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-abyss via-abyss/70 via-35% to-transparent to-65% sm:bg-gradient-to-r sm:from-abyss/95 sm:via-abyss/40 sm:via-50% sm:to-transparent sm:to-100%" />
        <div className="relative mx-auto w-full max-w-7xl px-5 pb-7 pt-80 sm:px-6 sm:py-16 lg:px-8">
          <div className="store-hero-copy max-w-md space-y-6">
            <div>
              <p className="flex items-center gap-3 eyebrow text-cyan-glow"><span aria-hidden="true" className="h-px w-8 bg-cyan-glow" />Moltology Store</p>
              <h1 className="mt-4 font-grotesk text-5xl font-semibold leading-none tracking-tight text-ink sm:text-6xl lg:text-7xl">Field Issue</h1>
              <p className="mt-5 max-w-xs text-base leading-relaxed text-ink-body sm:text-lg">
                Merch carrying the Synaptic Path. Printed when you order it.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <a href="#store-collection" className={`group inline-flex min-h-12 items-center gap-4 rounded-control bg-cyan-glow px-5 font-grotesk text-sm font-semibold text-abyss transition-colors hover:bg-cyan-hover ${FOCUS}`}>
                Explore the merch
                <ArrowDownRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:translate-y-0.5 motion-reduce:transform-none" aria-hidden="true" />
              </a>
              {cart.canOrder ? (
                <button
                  type="button"
                  onClick={() => cart.setOpen(true)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-control border border-line bg-surface-1 px-4 text-sm text-ink hover:border-line-strong hover:bg-surface-2 ${FOCUS}`}
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  Cart
                  {cart.count > 0 ? (
                    <span className="rounded-chip bg-cyan-glow px-1.5 text-xs font-semibold text-abyss">{cart.count}</span>
                  ) : null}
                </button>
              ) : cart.ordering === 'closed' ? (
                <p className="text-sm text-ink-muted" data-testid="store-ordering-closed">
                  Ordering opens soon. Have a look around.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div id="store-collection" className="mx-auto max-w-7xl scroll-mt-28 space-y-8 px-4 pt-8 sm:px-6 sm:pt-10 lg:px-8">
        {!category && shelves.length > 1 ? (
          <nav aria-label="Collections" className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line-subtle pb-3 sm:gap-x-10">
            {shelves.map(({ id, title }) => (
              <a key={id} href={`#${id}`} className={`group inline-flex min-h-10 items-center gap-2 rounded-control text-sm font-medium text-ink transition-colors hover:text-cyan-glow ${FOCUS}`}>
                {title}
                <ArrowDownRight className="h-4 w-4 text-ink-muted transition-transform group-hover:translate-y-0.5 group-hover:text-cyan-glow motion-reduce:transform-none" aria-hidden="true" />
              </a>
            ))}
          </nav>
        ) : null}

        <nav className="flex flex-wrap items-center gap-1" aria-label="Product categories">
          <CategoryLink label="All" count={products?.length} to="/store" active={!category} />
          {categories.map(([name, count]) => (
            <CategoryLink key={name} label={name} count={count} to="/store" search={{ category: name }} active={category === name} />
          ))}
        </nav>

        {error ? <p className="text-sm text-crimson-text">{error}</p> : null}

        {products === null && !error ? (
          <div className={`${PRODUCT_GRID} lg:grid-cols-3`}>
            {[0, 1, 2, 3, 4, 5].map((key) => (
              <div key={key} className="space-y-3">
                <div className="aspect-[4/3] animate-pulse rounded-card bg-surface-3" />
                <div className="h-4 w-1/2 animate-pulse rounded-chip bg-surface-1" />
              </div>
            ))}
          </div>
        ) : null}

        {products && visible.length === 0 ? (
          <p className="text-sm text-ink-muted">{category ? 'Nothing is listed in this category.' : 'Nothing is listed yet.'}</p>
        ) : null}

        {visible.length > 0 ? (
          <div className="space-y-10 sm:space-y-12">
            {shelves.map(({ id, title, items }, shelfIndex) => (
              <section key={id} id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24 border-t border-line-subtle pt-5 sm:scroll-mt-28 sm:pt-6">
                <h2 id={`${id}-heading`} className="mb-4 font-grotesk text-xl font-semibold tracking-tight text-ink sm:mb-5 sm:text-2xl">{title}</h2>
                <ul className={`${PRODUCT_GRID} ${items.length === 6 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
                  {items.map((product, index) => (
                    <li key={product.id}>
                      <ProductCard product={product} eager={shelfIndex === 0 && index < 4} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : null}

        <section aria-label="How orders work" className="grid gap-px overflow-hidden rounded-card border border-line-subtle bg-surface-3 sm:grid-cols-3">
          <StorePromise title="Printed to order" body="Nothing sits in a warehouse. Your piece is printed after you check out." />
          <StorePromise title="Shipping quoted before payment" body="Enter your delivery address for current shipping options and cost." />
          <StorePromise title="Checkout on Stripe" body="Payment happens on Stripe's secure page. We never see your card number." />
        </section>
        <StorePolicies />
      </div>
    </div>
  )
}

function StorePromise({ title, body }: { title: string; body: string }) {
  return (
    <div className="bg-surface-1 p-5">
      <p className="font-grotesk text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">{body}</p>
    </div>
  )
}

function CategoryLink({
  label,
  count,
  active,
  to,
  search,
}: {
  label: string
  count?: number
  active: boolean
  to: '/store'
  search?: { category: string }
}) {
  return (
    <Link
      to={to}
      search={search ?? {}}
      aria-current={active ? 'page' : undefined}
      className={pillTabClass(active)}
    >
      {label}
      {count != null ? <span className="text-2xs text-ink-muted">{count}</span> : null}
    </Link>
  )
}

function ProductCard({ product, eager }: { product: MerchProductView; eager: boolean }) {
  const cart = useMerchCart()
  const colors = product.variants.filter(
    (variant, index, all) => variant.color && all.findIndex((item) => item.color === variant.color) === index,
  )
  const cutout = MERCH_CUTOUTS[product.slug]
  const firstColor = product.variants[0]?.color ?? null
  const quickSizes = uniqueVariantLabels(
    product.variants.filter((variant) => variant.color === firstColor),
    'size',
  )

  const quickAdd = (size: string) => {
    const variant = product.variants.find((item) => item.color === firstColor && item.size === size)
    if (!variant) return
    cart.addLine({
      variantId: variant.id,
      productSlug: product.slug,
      productTitle: product.title,
      variantTitle: variant.title,
      size: variant.size,
      color: variant.color,
      colorHex: variant.colorHex,
      imageUrl: variant.imageUrl || product.featuredImageUrl,
      unitPriceCents: variant.priceCents,
      quantity: 1,
    })
  }

  return (
    <article className="group relative">
      <MerchThumbnailFrame className="relative aspect-[4/3] rounded-card">
        <Link to="/store/$slug" params={{ slug: product.slug }} className={`block h-full w-full rounded-card ${FOCUS}`}>
          <span className="sr-only">{product.title}</span>
          <MerchImage
            src={cutout?.src ?? product.featuredImageUrl}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : undefined}
            className={`h-full w-full transition duration-500 ease-out group-hover:scale-[1.03] ${cutout ? 'object-contain p-2 sm:p-5' : 'object-cover'}`}
          />
        </Link>
        {quickSizes.length > 0 && cart.canOrder ? (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 hidden translate-y-2 opacity-0 transition duration-300 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 md:block">
            <div className="flex flex-wrap items-center gap-1.5 rounded-card border border-line-subtle bg-abyss/85 p-2 backdrop-blur">
              <span className="px-1 text-xs text-ink-muted">
                <Plus className="inline h-3 w-3" aria-hidden="true" /> Add{firstColor && colors.length > 1 ? ` ${firstColor.toLowerCase()}` : ''}
              </span>
              {quickSizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => quickAdd(size)}
                  aria-label={`Add ${product.title}, ${firstColor ? `${firstColor}, ` : ''}${size}, to cart`}
                  className={`min-h-8 min-w-8 rounded-control border border-line bg-surface-1 px-2 text-xs text-ink hover:border-line-strong hover:bg-surface-2 ${FOCUS}`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </MerchThumbnailFrame>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-ink sm:text-base">
            <Link to="/store/$slug" params={{ slug: product.slug }} className={`rounded-control hover:text-cyan-glow ${FOCUS}`}>
              {product.title}
            </Link>
          </h3>
          <p className="mt-0.5 text-sm text-ink-body">{merchPriceLabel(product)}</p>
        </div>
        {colors.length > 1 ? (
          <div className="flex shrink-0 gap-1.5 sm:pt-1.5" aria-label={`${colors.length} colors`}>
            {colors.map((variant) => (
              <span
                key={variant.color}
                title={variant.color ?? ''}
                className="h-3.5 w-3.5 rounded-full border border-line"
                style={{ backgroundColor: variant.colorHex ?? undefined }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </article>
  )
}
