/**
 * Public Better Auth helpers (safe to import from client + server).
 * Server-only secrets stay in auth-server.ts.
 */

export const DEFAULT_AUTH_URL = 'http://localhost:3000'
export const DEV_AUTH_SECRET = 'dev-only-better-auth-secret-min-32-chars!!'
export const EMAIL_VERIFICATION_EXPIRES_IN_SECONDS = 3600

/** Email sign-in codes (Better Auth emailOTP): 6 digits, 10 minutes, 5 tries. */
export const SIGN_IN_CODE_LENGTH = 6
export const SIGN_IN_CODE_EXPIRES_IN_SECONDS = 600
export const SIGN_IN_CODE_ALLOWED_ATTEMPTS = 5

function readProcessEnv(key: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) return undefined
  const value = process.env[key]
  return value && value.length > 0 ? value : undefined
}

function readViteEnv(key: string): string | undefined {
  if (typeof import.meta === 'undefined' || !(import.meta as { env?: Record<string, unknown> }).env) {
    return undefined
  }
  const value = (import.meta as { env: Record<string, unknown> }).env[key]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function getAuthBaseUrl(): string {
  const explicit =
    readProcessEnv('BETTER_AUTH_URL') ||
    readViteEnv('BETTER_AUTH_URL') ||
    readViteEnv('VITE_BETTER_AUTH_URL')
  if (explicit) return explicit.replace(/\/$/, '')

  const vercelHost = readProcessEnv('VERCEL_URL')
  if (vercelHost) {
    return vercelHost.startsWith('http') ? vercelHost.replace(/\/$/, '') : `https://${vercelHost}`
  }

  return DEFAULT_AUTH_URL
}

export function getAuthJwksUrl(): string {
  return `${getAuthBaseUrl()}/api/auth/jwks`
}

/**
 * Better Auth client revalidation. Default `refetchOnWindowFocus: true` hits
 * GET `/api/auth/get-session` on every tab focus. Idle signed-in HUD tabs
 * were the remaining Vercel Fluid Active CPU + Neon wake after #138/#139.
 * Sign-in, sign-out, OAuth, and cross-tab storage events still fetch.
 */
export const AUTH_SESSION_CLIENT_OPTIONS = {
  refetchInterval: 0,
  refetchOnWindowFocus: false,
  refetchWhenOffline: false,
} as const

/**
 * Signed `session_data` cookie so `getSession` can skip Postgres within maxAge.
 * HMAC-signed (Better Auth compact strategy). Revocation can lag up to maxAge;
 * mutating server fns still verify JWTs. 5 minutes is Better Auth's default.
 */
/** Minimum length for new email/password passwords. Sign-in accepts existing shorter ones. */
export const MIN_PASSWORD_LENGTH = 8

export const AUTH_SESSION_COOKIE_CACHE = {
  enabled: true,
  maxAge: 5 * 60,
} as const

/** First get-session in a JS context may reuse chrome cache this long. Later fetches hit the network. */
export const AUTH_SESSION_MOUNT_SHORT_CIRCUIT_MS = AUTH_SESSION_COOKIE_CACHE.maxAge * 1000

/**
 * JWKS private-key heal is for mint/sign paths, not the chatty get-session read.
 */
export function authRequestNeedsJwksHeal(urlOrPath: string): boolean {
  const raw = typeof urlOrPath === 'string' ? urlOrPath : ''
  let path = raw
  try {
    if (/^https?:\/\//i.test(raw)) {
      path = new URL(raw).pathname
    }
  } catch {
    return true
  }
  const normalized = path.replace(/\/+$/, '').toLowerCase()
  return !normalized.endsWith('/get-session')
}

/**
 * Explicit public display flag. Vite inlines `VITE_*` into both SSR and the
 * browser, so this must never read unprefixed `GOOGLE_*` secrets.
 */
export function isExplicitPublicFlag(value?: string): boolean | null {
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return null
}

/**
 * Build-time value for `VITE_GOOGLE_AUTH_ENABLED`.
 * An explicit Vite flag wins. Otherwise both server secrets mean "show Google".
 */
export function resolveViteGoogleAuthEnabled(env: {
  VITE_GOOGLE_AUTH_ENABLED?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}): 'true' | 'false' {
  const explicit = isExplicitPublicFlag(env.VITE_GOOGLE_AUTH_ENABLED)
  if (explicit !== null) return explicit ? 'true' : 'false'
  return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? 'true' : 'false'
}

/**
 * Client-safe Google button gate. Only `VITE_GOOGLE_AUTH_ENABLED=true|1`.
 * A raw `VITE_GOOGLE_CLIENT_ID` is not an enable flag.
 */
export function isGoogleAuthEnabled(): boolean {
  const flag = readViteEnv('VITE_GOOGLE_AUTH_ENABLED') || readProcessEnv('VITE_GOOGLE_AUTH_ENABLED')
  return isExplicitPublicFlag(flag) === true
}

/**
 * Build-time value for `VITE_GOOGLE_CLIENT_ID`. The OAuth client ID is public
 * (Google shows it in every sign-in URL); only the secret stays server-side.
 * Empty when Google sign-in is off, so One Tap never loads without it.
 */
export function resolveViteGoogleClientId(env: {
  googleAuthEnabled: 'true' | 'false'
  VITE_GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_ID?: string
}): string {
  if (env.googleAuthEnabled !== 'true') return ''
  return (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || '').trim()
}

/** Client-safe Google client ID for One Tap. Empty string when unavailable. */
export function getPublicGoogleClientId(): string {
  if (!isGoogleAuthEnabled()) return ''
  return readViteEnv('VITE_GOOGLE_CLIENT_ID') || readProcessEnv('VITE_GOOGLE_CLIENT_ID') || ''
}

export function getGoogleClientCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = readProcessEnv('GOOGLE_CLIENT_ID') || readProcessEnv('VITE_GOOGLE_CLIENT_ID')
  const clientSecret = readProcessEnv('GOOGLE_CLIENT_SECRET')
  if (clientId && clientSecret) return { clientId, clientSecret }
  return null
}


/**
 * Server + build gate for email verification.
 * Only `EMAIL_VERIFICATION_ENABLED=true|1` or the Vite mirror enables it.
 * Default off until Resend domain DNS (DKIM) is verified.
 */
export function isEmailVerificationEnabled(): boolean {
  const flag =
    readViteEnv('VITE_EMAIL_VERIFICATION_ENABLED') ||
    readProcessEnv('VITE_EMAIL_VERIFICATION_ENABLED') ||
    readProcessEnv('EMAIL_VERIFICATION_ENABLED')
  return isExplicitPublicFlag(flag) === true
}

/**
 * Build-time value for `VITE_EMAIL_VERIFICATION_ENABLED`.
 * Explicit Vite flag wins; otherwise mirrors `EMAIL_VERIFICATION_ENABLED`.
 */
export function resolveViteEmailVerificationEnabled(env: {
  VITE_EMAIL_VERIFICATION_ENABLED?: string
  EMAIL_VERIFICATION_ENABLED?: string
}): 'true' | 'false' {
  const explicit = isExplicitPublicFlag(env.VITE_EMAIL_VERIFICATION_ENABLED)
  if (explicit !== null) return explicit ? 'true' : 'false'
  return isExplicitPublicFlag(env.EMAIL_VERIFICATION_ENABLED) === true ? 'true' : 'false'
}
