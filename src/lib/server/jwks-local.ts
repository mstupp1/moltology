import { createLocalJWKSet, jwtVerify, type JSONWebKeySet, type JWTPayload } from 'jose'
import { getDb } from '../../db'
import { authJwks } from '../../db/schema'

type Db = ReturnType<typeof getDb>
type LocalKeySet = ReturnType<typeof createLocalJWKSet>

const JWKS_TTL_MS = 10 * 60 * 1000

let cachedKeySet: { keySet: LocalKeySet; expiresAt: number } | null = null
let inFlightKeySet: Promise<LocalKeySet | null> | null = null

export function clearLocalJwksCache(): void {
  cachedKeySet = null
}

function buildLocalKeySet(
  rows: Array<{
    id: string
    publicKey: string
    alg: string | null
    crv: string | null
    expiresAt: Date | null
  }>,
  now = Date.now(),
): LocalKeySet | null {
  const keys: JSONWebKeySet['keys'] = []
  for (const row of rows) {
    if (row.expiresAt && row.expiresAt.getTime() <= now) continue
    try {
      const parsed = JSON.parse(row.publicKey) as JSONWebKeySet['keys'][number]
      if (!parsed || typeof parsed !== 'object') continue
      keys.push({
        ...parsed,
        kid: parsed.kid ?? row.id,
        ...(row.alg && !parsed.alg ? { alg: row.alg } : {}),
        ...(row.crv && !parsed.crv ? { crv: row.crv } : {}),
      })
    } catch {
      // Ignore malformed stored key rows so healthy keys keep working.
    }
  }
  return keys.length > 0 ? createLocalJWKSet({ keys }) : null
}

async function fetchLocalKeySet(db: Db): Promise<LocalKeySet | null> {
  const rows = await db
    .select({
      id: authJwks.id,
      publicKey: authJwks.publicKey,
      alg: authJwks.alg,
      crv: authJwks.crv,
      expiresAt: authJwks.expiresAt,
    })
    .from(authJwks)
  return buildLocalKeySet(rows)
}

async function loadLocalKeySet(options?: { db?: Db; forceRefresh?: boolean }): Promise<LocalKeySet | null> {
  if (options?.db) {
    return fetchLocalKeySet(options.db)
  }

  const now = Date.now()
  if (!options?.forceRefresh && cachedKeySet && now < cachedKeySet.expiresAt) {
    return cachedKeySet.keySet
  }

  if (options?.forceRefresh) {
    clearLocalJwksCache()
  }

  if (inFlightKeySet) return inFlightKeySet

  inFlightKeySet = fetchLocalKeySet(getDb())
    .then((keySet) => {
      if (keySet) {
        cachedKeySet = { keySet, expiresAt: Date.now() + JWKS_TTL_MS }
      } else {
        clearLocalJwksCache()
      }
      return keySet
    })
    .finally(() => {
      inFlightKeySet = null
    })

  return inFlightKeySet
}

export async function verifyAuthJWTLocal(
  token: string,
  options?: { db?: Db; forceRefresh?: boolean },
): Promise<{ valid: boolean; payload: JWTPayload | null; error: string | null } | null> {
  let keySet: LocalKeySet | null
  try {
    keySet = await loadLocalKeySet(options)
  } catch {
    return null
  }
  if (!keySet) return null

  try {
    const { payload } = await jwtVerify(token, keySet)
    return { valid: true, payload, error: null }
  } catch (error: any) {
    if (!options?.forceRefresh && error?.code === 'ERR_JWKS_NO_MATCHING_KEY') {
      try {
        clearLocalJwksCache()
        const refreshed = await loadLocalKeySet({ db: options?.db, forceRefresh: true })
        if (!refreshed) return null
        const { payload } = await jwtVerify(token, refreshed)
        return { valid: true, payload, error: null }
      } catch (retryError: any) {
        return { valid: false, payload: null, error: retryError?.message || 'Invalid JWT token' }
      }
    }
    return { valid: false, payload: null, error: error?.message || 'Invalid JWT token' }
  }
}
