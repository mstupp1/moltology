import { useEffect, useState } from 'react'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import { equipmentAppearance } from '@/lib/character-appearance'
import type { CatalogRef } from '@/lib/chassis-loadout'
import { GEAR_CATALOG } from '@/lib/equipment-seed-data'
import { guestStarterItems, readGuestCharacter } from '@/lib/guest-character'
import { LOBSTER_AVATAR_STYLE, type LobsterAvatarConfig } from '@/lib/lobster-avatar'

/** Stable fallback character for brand-new guests and members without a saved character. */
export const DEFAULT_STAGE_CHARACTER: LobsterAvatarConfig = {
  style: LOBSTER_AVATAR_STYLE,
  seed: 'molt-stage-preview',
  race: 'lobster',
  shellColor: 'coral',
  shellFinish: 'satin',
  eyeColor: 'emerald',
  pose: 'rest',
}

/**
 * The character shown growing through Stages 1–4 on `/character/progress`:
 * the signed-in member's saved character, a guest's local draft, or a stable stand-in once known.
 * Returns `undefined` while loading (or before hydration) so placeholders avoid flashing a default.
 */
export function useProgressCharacter(): LobsterAvatarConfig | undefined {
  const session = useAuthSession()
  const { profile } = useAccountProfile(session.userId)
  const [guestCharacter, setGuestCharacter] = useState<LobsterAvatarConfig | undefined>(undefined)

  useEffect(() => {
    if (session.isPending || session.userId) return
    const stored = readGuestCharacter()
    if (stored.config?.seed) {
      const items = stored.items ?? guestStarterItems()
      const equipment = equipmentAppearance(items, GEAR_CATALOG as unknown as CatalogRef[])
      setGuestCharacter({ ...stored.config, equipment })
    } else {
      setGuestCharacter(DEFAULT_STAGE_CHARACTER)
    }
  }, [session.isPending, session.userId])

  if (session.isPending) return undefined
  if (session.userId) {
    if (profile === undefined) return undefined
    const saved = profile?.avatarConfig as LobsterAvatarConfig | null | undefined
    return saved?.seed ? saved : DEFAULT_STAGE_CHARACTER
  }
  return guestCharacter
}
