import { describe, it, expect, beforeEach, vi } from 'vitest'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import { clearLocalJwksCache, verifyAuthJWTLocal } from './jwks-local'

function makeMockDb(getRows: () => unknown[]) {
  const from = vi.fn(async () => getRows())
  const select = vi.fn(() => ({ from }))
  return { select, from }
}

describe('jwks-local.ts', () => {
  beforeEach(() => {
    clearLocalJwksCache()
  })

  it('verifies a valid JWT against local DB JWKS keys and rejects tampered tokens', async () => {
    const { publicKey, privateKey } = await generateKeyPair('EdDSA')
    const publicJwk = await exportJWK(publicKey)
    const kid = 'kid-primary'
    const db = makeMockDb(() => [
      {
        id: kid,
        publicKey: JSON.stringify(publicJwk),
        alg: 'EdDSA',
        crv: 'Ed25519',
        expiresAt: null,
      },
    ])

    const jwt = await new SignJWT({ sub: 'user-1', role: 'user' })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(privateKey)

    const ok = await verifyAuthJWTLocal(jwt, { db: db as any })
    expect(ok).not.toBeNull()
    expect(ok?.valid).toBe(true)
    expect(ok?.payload?.sub).toBe('user-1')

    const tampered = `${jwt.slice(0, -4)}xxxx`
    const bad = await verifyAuthJWTLocal(tampered, { db: db as any })
    expect(bad).not.toBeNull()
    expect(bad?.valid).toBe(false)
    expect(bad?.payload).toBeNull()
  })

  it('reloads keys once on ERR_JWKS_NO_MATCHING_KEY (key rotation)', async () => {
    const first = await generateKeyPair('EdDSA')
    const second = await generateKeyPair('EdDSA')
    const firstPub = await exportJWK(first.publicKey)
    const secondPub = await exportJWK(second.publicKey)

    let call = 0
    const db = makeMockDb(() => {
      call += 1
      if (call === 1) {
        return [
          {
            id: 'kid-old',
            publicKey: JSON.stringify(firstPub),
            alg: 'EdDSA',
            crv: 'Ed25519',
            expiresAt: null,
          },
        ]
      }
      return [
        {
          id: 'kid-new',
          publicKey: JSON.stringify(secondPub),
          alg: 'EdDSA',
          crv: 'Ed25519',
          expiresAt: null,
        },
      ]
    })

    const rotatedJwt = await new SignJWT({ sub: 'user-rotated' })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'kid-new' })
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(second.privateKey)

    const result = await verifyAuthJWTLocal(rotatedJwt, { db: db as any })
    expect(db.select).toHaveBeenCalledTimes(2)
    expect(result?.valid).toBe(true)
    expect(result?.payload?.sub).toBe('user-rotated')
  })

  it('returns null when DB holds no usable non-expired keys so remote JWKS fallback can run', async () => {
    const { publicKey, privateKey } = await generateKeyPair('EdDSA')
    const publicJwk = await exportJWK(publicKey)
    const db = makeMockDb(() => [
      {
        id: 'kid-expired',
        publicKey: JSON.stringify(publicJwk),
        alg: 'EdDSA',
        crv: 'Ed25519',
        expiresAt: new Date(Date.now() - 60_000),
      },
    ])

    const jwt = await new SignJWT({ sub: 'user-1' })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'kid-expired' })
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(privateKey)

    const result = await verifyAuthJWTLocal(jwt, { db: db as any })
    expect(result).toBeNull()
  })
})
