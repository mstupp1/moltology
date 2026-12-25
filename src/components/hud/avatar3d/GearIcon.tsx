import React, { useEffect, useRef, useState } from 'react'
import { GEAR_ICON_PX } from '@/lib/avatar-still'
import { gearStaticUrl, gearStill, isBrokenGearIcon, markBrokenGearIcon } from '@/lib/avatar3d-gear-icon'
import { cn } from '@/lib/utils'
import { CharacterStill } from './CharacterStill'

export interface GearIconProps {
  /** The item's appearance key (or slug). */
  appearanceKey: string | null | undefined
  /** Size and placement; the icon fills this box. */
  className?: string
  imgClassName?: string
  alt?: string
  /** Load immediately with high fetch priority (above-the-fold cards). */
  eager?: boolean
  /** Shown when the key has no 3D build. */
  fallback?: React.ReactNode
}

/**
 * A gear item worn on a plain mannequin, seen close up. Loads the pre-rendered WebP from CDN
 * instantly and falls back to browser 3D rendering only if the static icon fails to load.
 */
export function GearIcon({ appearanceKey, className, imgClassName, alt = '', eager = false, fallback = null }: GearIconProps) {
  const still = gearStill(appearanceKey)
  const staticUrl = gearStaticUrl(appearanceKey)
  const imgRef = useRef<HTMLImageElement>(null)
  const [use3DFallback, setUse3DFallback] = useState(() => !staticUrl || isBrokenGearIcon(staticUrl))

  useEffect(() => {
    setUse3DFallback(!staticUrl || isBrokenGearIcon(staticUrl))
  }, [staticUrl])

  useEffect(() => {
    if (use3DFallback || !staticUrl) return
    const img = imgRef.current
    if (img && img.complete && img.naturalWidth === 0) {
      markBrokenGearIcon(staticUrl)
      setUse3DFallback(true)
    }
  }, [use3DFallback, staticUrl])

  if (!still) return <>{fallback}</>

  return (
    <span className={cn('relative inline-block shrink-0', className)} data-testid="gear-icon">
      {!use3DFallback && staticUrl ? (
        <img
          ref={imgRef}
          src={staticUrl}
          alt={alt}
          width={GEAR_ICON_PX}
          height={GEAR_ICON_PX}
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={eager ? 'high' : undefined}
          decoding="async"
          draggable={false}
          onError={() => {
            markBrokenGearIcon(staticUrl)
            setUse3DFallback(true)
          }}
          className={cn('block h-full w-full object-contain', imgClassName)}
        />
      ) : (
        <CharacterStill config={still.config} px={128} shot={still.shot} alt={alt} eager={eager} imgClassName={cn('object-contain', imgClassName)} placeholder={<span />} />
      )}
    </span>
  )
}
