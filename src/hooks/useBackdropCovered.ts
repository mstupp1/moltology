import { useEffect, useState } from 'react'

const BACKDROP_ATTRIBUTE_FILTER = ['style', 'class', 'aria-modal', 'role', 'open', 'data-state', 'inert']

/**
 * True when a full-screen overlay hides the app background: a dialog marked
 * aria-modal, or a sheet/menu that locked body scroll.
 */
export function isBackdropCovered(doc: Document = document): boolean {
  if (doc.body?.style.overflow === 'hidden') return true
  return doc.querySelector('[aria-modal="true"]') !== null
}

/**
 * Watches DOM modal/body-lock changes so the bubble canvas stops animating
 * behind overlays without polling on a background timer or rescanning on every text/stream tick.
 */
export function useBackdropCovered(): boolean {
  const [covered, setCovered] = useState(false)

  useEffect(() => {
    const sync = () => {
      const next = isBackdropCovered()
      setCovered((prev) => (prev === next ? prev : next))
    }
    sync()

    if (typeof MutationObserver !== 'function' || !document.body) {
      return
    }

    let rafId = 0
    const schedule = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        sync()
      })
    }

    const observer = new MutationObserver(schedule)
    observer.observe(document.body, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: BACKDROP_ATTRIBUTE_FILTER,
    })

    return () => {
      observer.disconnect()
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [])

  return covered
}
