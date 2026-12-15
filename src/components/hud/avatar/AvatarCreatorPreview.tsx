import React, { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { HudButton } from '@/components/ui/HudButton'
import { useAvatar3D } from '@/hooks/useAvatar3D'
import { CharacterOverlay } from '../CharacterOverlay'
import type { LobsterAvatarConfig } from '@/lib/lobster-avatar'
import { LobsterAvatarFullBody } from '../LobsterAvatarFullBody'
import { LobsterAvatarPortrait } from '../LobsterAvatarPortrait'

export interface AvatarCreatorPreviewProps {
  config: LobsterAvatarConfig
  className?: string
  /** 3D only: the gear slot the camera features, or null for the whole figure. */
  focus?: string | null
  onResetFocus?: () => void
  /** On small screens, stand the portrait beside the character instead of over its corner. */
  portraitBeside?: boolean
  /** Allow a closer look at the whole draft from the character editor. */
  expandable?: boolean
}

/**
 * Live creator preview: the animated full body, with the static portrait inset
 * so members see how they will look in forums and member lists while they edit.
 */
export const AvatarCreatorPreview: React.FC<AvatarCreatorPreviewProps> = ({
  config, className = '', focus = null, onResetFocus, portraitBeside = false, expandable = false,
}) => {
  const support = useAvatar3D()
  const [expanded, setExpanded] = useState(false)
  return (
    <div className={`relative w-full ${className}`} data-testid="avatar-creator-preview">
      <LobsterAvatarFullBody
        config={config}
        size={360}
        alt="Your character"
        className="w-full aspect-square rounded-card"
        focus={focus}
        paused={expanded}
        onResetFocus={onResetFocus}
      />
      {expandable && support && !focus && (
        <HudButton
          type="button"
          variant="secondary"
          size="sm"
          aria-haspopup="dialog"
          aria-label="Expand view"
          title="Expand view"
          className="absolute bottom-2 left-2 z-10 max-lg:bottom-[84px] max-lg:left-full max-lg:ml-2 max-lg:w-8 max-lg:px-0"
          onClick={() => setExpanded(true)}
          icon={<Maximize2 className="size-3.5 text-cyan-glow" aria-hidden />}
        >
          <span className="max-lg:sr-only">Expand view</span>
        </HudButton>
      )}
      {expandable && <CharacterOverlay config={config} isOpen={expanded} onClose={() => setExpanded(false)} />}
      <div
        className={`absolute flex flex-col items-center gap-1 rounded-card bg-abyss/80 border border-line-subtle p-1.5 backdrop-blur-sm ${
          portraitBeside ? 'max-lg:bottom-0 max-lg:left-full max-lg:ml-2 max-lg:p-1 lg:bottom-2 lg:right-2' : 'bottom-2 right-2'
        }`}
      >
        <LobsterAvatarPortrait config={config} size={128} alt="Your portrait" className="size-12 max-[379px]:size-11 lg:size-16" />
        <span className="text-2xs font-sans text-ink-muted">Portrait</span>
      </div>
    </div>
  )
}
