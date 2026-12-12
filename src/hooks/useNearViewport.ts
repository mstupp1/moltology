import { useEffect, useState, type RefObject } from 'react'

/** Mount nonessential media once, close to where it will be seen. Reserve its space in the parent. */
export function useNearViewport(ref: RefObject<HTMLElement | null>, rootMargin = '360px') {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') {
      setReady(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      setReady(true)
      observer.disconnect()
    }, { rootMargin })
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref, rootMargin])
  return ready
}
