import { useAccountProfile } from '@/hooks/useAccountProfile'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useHiddenPageAccess } from '@/hooks/useHiddenPageAccess'

export type PremiumMembership = { hasPurchasedPremium: boolean; isPremium: boolean }

/**
 * The signed-in member's Premium state, or null while loading, signed out,
 * or when the member cannot open the soft-launch Premium page.
 * Derived from the shared account profile query to avoid a second RPC on HUD mount.
 */
export function usePremiumMembership(): {
  membership: PremiumMembership | null
  canViewPremium: boolean
} {
  const access = useHiddenPageAccess('premium')
  const session = useAuthSession()
  const userId = session.userId
  const enabled = Boolean(userId) && !access.pending && access.canView
  const { profile } = useAccountProfile(enabled ? userId : null)

  return {
    membership:
      enabled && profile
        ? {
            hasPurchasedPremium: Boolean(profile.hasPurchasedPremium),
            isPremium: Boolean(profile.isPremium),
          }
        : null,
    canViewPremium: !access.pending && access.canView,
  }
}
