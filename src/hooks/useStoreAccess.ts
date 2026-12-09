import { getStoreAccessFn } from '@/lib/server/merch-api'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'

export type StoreAccess = Awaited<ReturnType<typeof getStoreAccessFn>>

/**
 * Shared read of public store availability, policies, and enabled destinations.
 * Deduplicated across header, footer, store shell, cart, checkout, and dashboard.
 */
export function useStoreAccess() {
  return useAppQuery<StoreAccess>({
    queryKey: contentKeys.storeAccess,
    queryFn: () => getStoreAccessFn(),
    staleTime: FRESH.content,
    refetchOnWindowFocus: false,
    retry: false,
  })
}
