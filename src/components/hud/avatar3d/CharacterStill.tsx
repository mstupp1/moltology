import React, { useEffect, useRef, useState } from 'react'
import { useStill3D } from '@/hooks/usePortrait3D'
import type { StillShot } from '@/lib/avatar3d-portrait-queue'
import type { LobsterAvatarConfig } from '@/lib/lobster-avatar'
import { cn } from '@/lib/utils'
import { LobsterAvatarSilhouette } from '../LobsterAvatarSilhouette'

/** Bounded cache of still URLs that already finished loading in this tab, so revisits paint instantly. */
const loadedStillUrls = new Set<string>()
const MAX_LOADED_STILLS = 1000

function rememberLoadedUrl(url: string): void {
  if (loadedStillUrls.has(url)) return
  loadedStillUrls.add(url)
  if (loadedStillUrls.size > MAX_LOADED_STILLS) {
    const oldest = loadedStillUrls.values().next().value
    if (oldest) loadedStillUrls.delete(oldest)
  }
}

export interface CharacterStillProps {
  config: LobsterAvatarConfig | null | undefined
  /** Pixels to draw at (the picture is square). */
  px: number
  shot?: StillShot
  alt: string
  /** Classes for the picture itself (it fills the parent). */
  imgClassName?: string
  /** Draw the character's chosen scene behind it, as on the full character. */
  scene?: boolean
  /** Load immediately with high fetch priority (above-the-fold portraits). */
  eager?: boolean
  /** Shown when there is no character, or this browser cannot draw 3D. Defaults to the plain dome. */
  placeholder?: React.ReactNode
  /**
   * For pictures that follow a character being edited: keep the last picture up while the next
   * is drawn, wait for the edits to settle, then cross-fade, instead of blanking on every change.
   */
  follow?: boolean
}

/** How long a following picture waits for quick edits to stop before it is redrawn. */
const FOLLOW_SETTLE_MS = 350

/**
 * One 3D still filling its parent: a soft pulse while it is drawn, then the picture fades in.
 * Stored CDN portraits paint at full opacity immediately so SSR/cached avatars never flash.
 */
export function CharacterStill({ config, px, shot = 'portrait', alt, imgClassName, scene = false, eager = false, placeholder, follow = false }: CharacterStillProps) {
  const frameRef = useRef<HTMLSpanElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const still = useStill3D(config, px, frameRef, shot, follow ? FOLLOW_SETTLE_MS : 0)
  const isStoredUrl = Boolean(still.url && !still.url.startsWith('data:'))
  const [shownUrl, setShownUrl] = useState<string | null>(() =>
    still.url && (isStoredUrl || loadedStillUrls.has(still.url)) ? still.url : null,
  )
  const [fadingFrom, setFadingFrom] = useState<string | null>(null)
  const failedRef = useRef(still.failed)
  failedRef.current = still.failed

  useEffect(() => {
    const url = still.url
    if (!url) return
    if (loadedStillUrls.has(url)) {
      setShownUrl(url)
      return
    }
    const img = imgRef.current
    if (!img || !img.complete) return
    if (img.naturalWidth > 0) {
      rememberLoadedUrl(url)
      setShownUrl(url)
    } else if (!url.startsWith('data:')) {
      failedRef.current()
    }
  }, [still.url])

  // The picture kept under the new one until it has faded in (following pictures only).
  const behind = follow ? (shownUrl && shownUrl !== still.url ? shownUrl : fadingFrom) : null
  const isVisible = Boolean(still.url && (isStoredUrl || shownUrl === still.url || loadedStillUrls.has(still.url)))
  const empty = !config?.seed || still.status === 'unavailable'
  return (
    <span
      ref={frameRef}
      className="absolute inset-0 block overflow-hidden"
      style={scene && !empty ? still.scene : undefined}
      data-renderer="3d"
      data-state={empty ? 'placeholder' : still.status}
    >
      {empty ? (
        (placeholder ?? (
          <span className="flex h-full w-full items-center justify-center">
            <LobsterAvatarSilhouette alt={alt} className="h-full w-full" />
          </span>
        ))
      ) : (
        <>
          {behind && (
            <img
              src={behind}
              alt=""
              aria-hidden
              width={px}
              height={px}
              draggable={false}
              className={cn('absolute inset-0 h-full w-full object-cover', imgClassName)}
            />
          )}
          {!behind && !isVisible && (
            <span aria-hidden data-testid="character-still-loading" className="absolute inset-0 animate-pulse bg-white/[0.05] motion-reduce:animate-none" />
          )}
          {still.url && (
            <img
              ref={imgRef}
              src={still.url}
              alt={alt}
              width={px}
              height={px}
              loading={eager ? 'eager' : undefined}
              fetchPriority={eager ? 'high' : undefined}
              decoding="async"
              draggable={false}
              onLoad={() => {
                if (still.url) rememberLoadedUrl(still.url)
                if (follow && shownUrl !== still.url) setFadingFrom(shownUrl)
                setShownUrl(still.url)
              }}
              onTransitionEnd={() => setFadingFrom(null)}
              onError={still.failed}
              data-testid="character-still"
              className={cn(
                'relative h-full w-full object-cover transition-opacity duration-200 motion-reduce:transition-none',
                isVisible ? 'opacity-100' : 'opacity-0',
                imgClassName,
              )}
            />
          )}
        </>
      )}
    </span>
  )
}
