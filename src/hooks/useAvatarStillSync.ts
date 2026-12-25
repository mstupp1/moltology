import { useEffect } from 'react'
import { avatarStillHash, LARGE_STILL_PX, STORED_STILL_PX } from '@/lib/avatar-still'
import { primeStillCache, requestStill3D } from '@/lib/avatar3d-portrait-queue'
import { getAuthJWTToken } from '@/lib/jwt'
import type { LobsterAvatarConfig } from '@/lib/lobster-avatar'

const tried = new Set<string>()
const RETRY_AFTER_MS = 24 * 60 * 60 * 1000
const memo = (hash: string) => `moltology:avatar-still-tried:${hash}`

function triedLately(hash: string): boolean {
  if (tried.has(hash)) return true
  try {
    return Date.now() - Number(localStorage.getItem(memo(hash)) ?? 0) < RETRY_AFTER_MS
  } catch {
    return false
  }
}

async function downscaleWebp(dataUrl: string, px: number): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null
  const img = new Image()
  const loaded = await new Promise<boolean>((resolve) => {
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = dataUrl
  })
  if (!loaded) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, px, px)
  const out = canvas.toDataURL('image/webp', 0.9)
  return out.startsWith('data:image/webp') ? out : null
}

/**
 * Keeps the signed-in member's stored portrait up to date. When their character has no stored
 * picture for its current look, this draws one once the page has settled (single 512px render
 * downscaled to 256px) and sends it to be stored, so every other browser can show a plain image
 * instead of drawing the character.
 */
export function useAvatarStillSync(userId: string | null | undefined, config: LobsterAvatarConfig | null | undefined): void {
  const key = config?.seed ? JSON.stringify(config) : null
  useEffect(() => {
    if (!userId || !key) return
    const look = JSON.parse(key) as LobsterAvatarConfig
    const hash = avatarStillHash(look)
    if (!hash || look.still === hash || triedLately(hash)) return
    let cancelled = false
    let idleId: number | undefined
    let timer: number | undefined
    const run = async () => {
      tried.add(hash)
      try {
        const large = await requestStill3D(look, LARGE_STILL_PX, 'portrait')
        // Browsers that cannot write WebP hand back a PNG, which is not stored.
        if (cancelled || !large?.startsWith('data:image/webp')) return
        const small = (await downscaleWebp(large, STORED_STILL_PX)) ?? (await requestStill3D(look, STORED_STILL_PX, 'portrait'))
        if (cancelled || !small?.startsWith('data:image/webp')) return
        primeStillCache(look, STORED_STILL_PX, 'portrait', small)
        primeStillCache(look, 128, 'portrait', small)
        const token = await getAuthJWTToken()
        const { saveAvatarStillFn } = await import('@/lib/server/api')
        const result = await saveAvatarStillFn({
          data: { userId, token: token ?? undefined, image: small, drawn: hash, large },
        })
        if (result.still) window.dispatchEvent(new CustomEvent('profile-avatar-changed'))
        else localStorage.setItem(memo(hash), String(Date.now()))
      } catch {
        // Not stored this time: the character is still drawn in the browser as before.
      }
    }
    const schedule = () => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(() => void run(), { timeout: 500 })
      } else {
        void run()
      }
    }
    timer = window.setTimeout(schedule, 500)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId)
    }
  }, [userId, key])
}
