import { useEffect, useMemo, useState, type CSSProperties, type RefObject } from 'react'
import { useAvatar3D } from '@/hooks/useAvatar3D'
import { forgetStoredStill, readyStill3D, requestStill3D, type StillShot } from '@/lib/avatar3d-portrait-queue'
import { sceneStyle3D } from '@/lib/avatar3d-scene'
import type { LobsterAvatarConfig } from '@/lib/lobster-avatar'

let sharedObserver: IntersectionObserver | null = null
const observerCallbacks = new Map<Element, () => void>()

function observeInView(el: Element, onVisible: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onVisible()
    return () => {}
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const cb = observerCallbacks.get(entry.target)
          if (!cb) continue
          observerCallbacks.delete(entry.target)
          sharedObserver?.unobserve(entry.target)
          cb()
        }
      },
      { rootMargin: '600px' },
    )
  }
  observerCallbacks.set(el, onVisible)
  sharedObserver.observe(el)
  return () => {
    observerCallbacks.delete(el)
    sharedObserver?.unobserve(el)
  }
}

export interface Still3D {
  /** The still, ready to use as an image `src`, or null until it is drawn. */
  url: string | null
  /** `loading` until the still is drawn; `unavailable` when this browser cannot draw 3D. */
  status: 'loading' | 'ready' | 'unavailable'
  /** The character's chosen scene colours, to sit behind the still. */
  scene: CSSProperties | undefined
  /** Call when the image would not load: a stored portrait is dropped and the still is drawn here. */
  failed: () => void
}

/**
 * A 3D still of this character: its face by default, the whole figure, or a gear close-up.
 *
 * `frameRef` is the element the picture sits in. A still is only drawn once it is on screen, or
 * about to be, so a long list never draws pictures nobody scrolls to.
 *
 * `settle` (ms): once a still has been drawn, wait this long after the character last changed
 * before drawing the next one, so a run of quick picks draws only the picture it ends on.
 */
export function useStill3D(
  config: LobsterAvatarConfig | null | undefined,
  px: number,
  frameRef: RefObject<Element | null>,
  shot: StillShot = 'portrait',
  settle = 0,
): Still3D {
  const support = useAvatar3D()
  // Callers often hand over a freshly parsed config each render, so compare by content.
  const key = config?.seed ? JSON.stringify(config) : null
  const [still, setStill] = useState<{ key: string; shot: StillShot; px: number; url: string } | null>(null)
  const [retry, setRetry] = useState(0)
  const hadStill = still !== null

  useEffect(() => {
    const frame = frameRef.current
    if (!key || !frame || support !== true) return
    const parsed = JSON.parse(key) as LobsterAvatarConfig
    if (readyStill3D(parsed, px, shot)) return
    let cancelled = false
    const stop = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const request = () => {
      void requestStill3D(parsed, px, shot, stop.signal).then((url) => {
        if (!cancelled && url) setStill({ key, shot, px, url })
      })
    }
    const draw = () => {
      if (settle > 0 && hadStill) timer = setTimeout(request, settle)
      else request()
    }
    const unobserve = observeInView(frame, draw)
    return () => {
      cancelled = true
      clearTimeout(timer)
      stop.abort()
      unobserve()
    }
    // hadStill only decides whether to wait; it must not redraw by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, px, shot, frameRef, support, retry, settle])

  const drawn = key && still?.key === key && still.shot === shot && still.px === px ? still.url : null
  // A still drawn earlier this visit shows on the first render, with no loader.
  // A stored portrait is a plain image, so it shows even where 3D cannot run.
  const url = drawn ?? (key ? readyStill3D(JSON.parse(key) as LobsterAvatarConfig, px, shot) : null)
  return useMemo(() => {
    const scene = key ? sceneStyle3D(JSON.parse(key) as LobsterAvatarConfig) : undefined
    const failed = () => {
      if (!url || url.startsWith('data:')) return
      forgetStoredStill(url)
      setStill(null)
      setRetry((n) => n + 1)
    }
    if (support === false && !url) return { url: null, status: 'unavailable', scene, failed }
    return { url, status: url ? 'ready' : 'loading', scene, failed }
  }, [url, key, support])
}

/** The face still for a small avatar. */
export function usePortrait3D(config: LobsterAvatarConfig | null | undefined, px: number, frameRef: RefObject<Element | null>): Still3D {
  return useStill3D(config, px, frameRef, 'portrait')
}
