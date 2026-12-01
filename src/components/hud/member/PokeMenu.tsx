import React from 'react'
import { AudioWaveform, Antenna, Bubbles, Grab, Pointer, Shell, type LucideIcon } from 'lucide-react'
import {
  HudDropdownMenu,
  HudDropdownMenuContent,
  HudDropdownMenuItem,
  HudDropdownMenuTrigger,
} from '@/components/ui/HudDropdownMenu'
import { POKE_ACTIONS, type PokeActionId } from '@/lib/pokes'

export const POKE_ACTION_ICONS: Record<PokeActionId, LucideIcon> = {
  tap: Pointer,
  pinch: Grab,
  snap: AudioWaveform,
  antenna: Antenna,
  bubble: Bubbles,
  bump: Shell,
}

export interface PokeMenuProps {
  /** The button that opens the list. Rendered with `asChild`, so pass one element. */
  trigger: React.ReactElement
  onPick: (action: PokeActionId) => void
  align?: 'start' | 'end'
  className?: string
}

/** The six poke actions, as a small menu under whatever trigger opens it. */
export const PokeMenu: React.FC<PokeMenuProps> = ({ trigger, onPick, align = 'start', className }) => (
  <HudDropdownMenu modal={false}>
    <HudDropdownMenuTrigger asChild>{trigger}</HudDropdownMenuTrigger>
    <HudDropdownMenuContent align={align} className={className} aria-label="Pick a poke" data-poke-menu="">
      {POKE_ACTIONS.map((action) => {
        const Icon = POKE_ACTION_ICONS[action.id]
        return (
          <HudDropdownMenuItem key={action.id} onSelect={() => onPick(action.id)}>
            <Icon className="w-4 h-4 text-cyan-glow shrink-0" aria-hidden="true" />
            {action.label}
          </HudDropdownMenuItem>
        )
      })}
    </HudDropdownMenuContent>
  </HudDropdownMenu>
)
