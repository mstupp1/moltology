import React, { useState } from 'react'
import { Loader2, Pointer } from 'lucide-react'
import { HudButton } from '@/components/ui/HudButton'
import { useToast } from '@/components/ui/ToastProvider'
import { useHudPersist } from '@/hooks/useHudPersist'
import { useNotifications } from '@/hooks/useNotifications'
import { getAuthJWTToken } from '@/lib/jwt'
import { pokeSentToast, type PokeActionId, type PokeState } from '@/lib/pokes'
import { sendPokeFn } from '@/lib/server/api'
import { PokeMenu } from './PokeMenu'

export interface PokeButtonProps {
  profileId: string
  displayName: string
  poke: PokeState
  onPoked: (next: PokeState) => void
}

/**
 * "Poke" (or "Poke back" when it's the viewer's turn) opens the action list. After a poke
 * the button rests as "Poked" until the other member pokes back.
 */
export const PokeButton: React.FC<PokeButtonProps> = ({ profileId, displayName, poke, onPoked }) => {
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()
  const persist = useHudPersist()
  const { refresh } = useNotifications()

  if (poke.turn === 'waiting') {
    return (
      <HudButton
        type="button"
        variant="secondary"
        size="sm"
        disabled
        icon={<Pointer className="w-3.5 h-3.5" />}
        title={`Waiting for ${displayName} to poke back`}
        aria-label={`Poked. Waiting for ${displayName} to poke back`}
      >
        Poked
      </HudButton>
    )
  }

  const send = async (action: PokeActionId) => {
    if (busy) return
    setBusy(true)
    persist.begin('poke')
    try {
      const token = await getAuthJWTToken()
      const next = await sendPokeFn({ data: { targetId: profileId, action, token: token ?? undefined } })
      onPoked(next)
      toast.success(pokeSentToast(action, displayName))
      // A poke back clears the matching bell row on the server.
      if (poke.turn === 'yourTurn') void refresh({ force: true })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send that poke.')
    } finally {
      persist.end('poke')
      setBusy(false)
    }
  }

  return (
    <PokeMenu
      onPick={(action) => void send(action)}
      trigger={
        <HudButton
          type="button"
          variant={poke.turn === 'yourTurn' ? 'primary' : 'secondary'}
          size="sm"
          disabled={busy}
          icon={busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Pointer className="w-3.5 h-3.5" />}
        >
          {poke.turn === 'yourTurn' ? 'Poke back' : 'Poke'}
        </HudButton>
      }
    />
  )
}
