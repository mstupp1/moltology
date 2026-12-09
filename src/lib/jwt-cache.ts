type CachedJwt = {
  token: string
  expMs: number
}

let cachedJwt: CachedJwt | null = null
let cacheGeneration = 0

export function getJwtCacheGeneration(): number {
  return cacheGeneration
}

export function peekCachedJwt(): CachedJwt | null {
  return cachedJwt
}

export function setCachedJwt(token: string, expMs: number): void {
  cachedJwt = { token, expMs }
}

export function clearCachedJwt(): void {
  cacheGeneration += 1
  cachedJwt = null
}
