import React, { useEffect, useRef } from 'react'
import type { HeroSceneHandle } from './engine'

export interface HeroParticleFieldProps {
  /** Box the shell is drawn into. It holds the sea, whose top edge is the horizon. */
  anchorRef: React.RefObject<HTMLElement | null>
  /** The hero section: the canvas is placed in it, and it reports the pointer. */
  hostRef: React.RefObject<HTMLElement | null>
  /** The headline and copy, which the drifting motes stay quiet behind. */
  copyRef?: React.RefObject<HTMLElement | null>
  className?: string
}

/**
 * Canvas for the homepage hero scene. Nothing runs on the server: the engine is a separate chunk
 * loaded once the page has loaded and gone idle, and the canvas fades in after its first frame,
 * so the headline and copy paint first and never wait on it.
 */
export const HeroParticleField: React.FC<HeroParticleFieldProps> = ({ anchorRef, hostRef, copyRef, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const anchor = anchorRef.current
    const host = hostRef.current
    const sea = anchor?.querySelector<HTMLElement>('.home-hero-sea')
    if (!canvas || !anchor || !host || !sea || typeof canvas.getContext !== 'function') return
    let handle: HeroSceneHandle | null = null
    let cancelled = false
    let idleId: number | undefined
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number }
    // Data saver gets the still frame; low-end devices start with fewer pixels.
    const reducedMotion =
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) || nav.connection?.saveData === true
    const lowEnd = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4
    // The CSS ripples wait for this, so first paint matches the WebGL water and they only fade in
    // when that water isn't coming.
    const setWater = (kind: 'css' | 'webgl') => host.setAttribute('data-water', kind)
    // Nothing after a few seconds (slow network, background tab): give the CSS sea its ripples.
    const fallbackId = setTimeout(() => {
      if (host.getAttribute('data-water') !== 'webgl') setWater('css')
    }, 4000)

    const boot = () => {
      if (cancelled) return
      import('./engine')
        .then(({ startHeroScene }) =>
          startHeroScene({
            canvas,
            host,
            anchor,
            sea,
            copy: copyRef?.current,
            moon: host.querySelector<HTMLElement>('.home-hero-moon'),
            reducedMotion,
            lowEnd,
            onReady: (water) => {
              canvas.setAttribute('data-ready', 'true')
              setWater(water ? 'webgl' : 'css')
            },
            onLost: () => {
              canvas.removeAttribute('data-ready')
              setWater('css')
            },
            onRestored: () => {
              handle?.destroy()
              handle = null
              boot()
            },
          }),
        )
        .then((started) => {
          if (cancelled) started?.destroy()
          else if (started) handle = started
          else setWater('css')
        })
        .catch(() => {
          // Decorative only: without the engine the hero keeps its static glow and CSS sea.
          setWater('css')
        })
    }
    // Wait for the page to finish loading and go idle, so the scene never competes with first
    // paint or hydration.
    const schedule = () => {
      if (typeof window.requestIdleCallback === 'function') idleId = window.requestIdleCallback(boot, { timeout: 1200 })
      else timeoutId = setTimeout(boot, 200)
    }
    if (document.readyState === 'complete') schedule()
    else window.addEventListener('load', schedule, { once: true })

    return () => {
      cancelled = true
      clearTimeout(fallbackId)
      window.removeEventListener('load', schedule)
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId)
      if (timeoutId !== undefined) clearTimeout(timeoutId)
      handle?.destroy()
    }
  }, [anchorRef, hostRef, copyRef])

  return <canvas ref={canvasRef} className={`home-hero-particles ${className}`} aria-hidden="true" data-testid="hero-particles" />
}
