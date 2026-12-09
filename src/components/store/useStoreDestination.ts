import { useStoreAccess } from '@/hooks/useStoreAccess'
import { useHiddenPageAccess } from '@/hooks/useHiddenPageAccess'
import { ETSY_STORE_HREF, NATIVE_STORE_PATH } from '@/lib/merch'

/**
 * Once the store is public everyone gets /store. Before that, guests and members keep the Etsy
 * store and admins get the on-site store once access has resolved. Until then the link stays on Etsy so members never see a flash of /store.
 */
export function useStoreDestination(): { href: string; external: boolean } {
  const { data } = useStoreAccess()
  const access = useHiddenPageAccess()
  const native = Boolean(data?.publicEnabled) || (!access.pending && access.canView)
  return native
    ? { href: NATIVE_STORE_PATH, external: false }
    : { href: ETSY_STORE_HREF, external: true }
}
