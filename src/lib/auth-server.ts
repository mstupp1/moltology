import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { emailOTP, jwt, oneTap } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb } from '../db'
import {
  authAccount,
  authJwks,
  authSession,
  authUser,
  authVerification,
} from '../db/schema'
import {
  AUTH_SESSION_COOKIE_CACHE,
  DEFAULT_AUTH_URL,
  DEV_AUTH_SECRET,
  EMAIL_VERIFICATION_EXPIRES_IN_SECONDS,
  getAuthBaseUrl,
  getGoogleClientCredentials,
  isEmailVerificationEnabled,
  MIN_PASSWORD_LENGTH,
  SIGN_IN_CODE_ALLOWED_ATTEMPTS,
  SIGN_IN_CODE_EXPIRES_IN_SECONDS,
  SIGN_IN_CODE_LENGTH,
} from './auth-config'
import { EMAIL_VERIFICATION_COPY } from './auth-email-verification'
import { sendEmailVerificationEmail, sendSignInCodeEmail } from './server/mail'
import { SIGN_IN_CODE_COPY, buildSignInCodeUrl } from './auth-sign-in-code'
import { readSignupTelemetry } from './server/signup-request-state'
import { confirmSignupMarketing, handleMarketingSignup } from './server/email-opt-in'
import { persistAdmittedSignup, signupAuthAfterHook, validateSignupUser } from './server/signup-auth'
import { isEmailCodeSignup, isVerifiedGoogleSignup, sendWelcomeForVerifiedUser } from './server/welcome-email'

/**
 * Better Auth `sendVerificationEmail` hook. Throws when Resend did not send
 * so signup/resend can surface an error instead of a false check-email screen.
 */
export async function sendVerificationEmail({
  user,
  url,
}: {
  user: { email: string }
  url: string
}): Promise<void> {
  const result = await sendEmailVerificationEmail({ to: user.email, url })
  if (result.sent !== true) {
    throw new Error(EMAIL_VERIFICATION_COPY.sendFailed)
  }
}

/**
 * Better Auth emailOTP hook. Only the passwordless "sign-in" code is used; it
 * signs in existing members and creates new accounts. Throws when Resend did
 * not send so the form shows an error instead of waiting for an email.
 */
export async function sendSignInCode({
  email,
  otp,
  type,
}: {
  email: string
  otp: string
  type: string
}): Promise<void> {
  if (type !== 'sign-in') return
  const result = await sendSignInCodeEmail({
    to: email,
    code: otp,
    url: buildSignInCodeUrl(getAuthBaseUrl(), email, otp),
  })
  if (result.sent !== true) throw new Error(SIGN_IN_CODE_COPY.sendFailed)
}

function getAuthSecret(): string {
  const secret = typeof process !== 'undefined' ? process.env.BETTER_AUTH_SECRET : undefined
  if (secret && secret.length >= 16) return secret

  const nodeEnv = typeof process !== 'undefined' ? process.env.NODE_ENV : undefined
  if (nodeEnv === 'production') {
    throw new Error('BETTER_AUTH_SECRET must be set in production (min 16 characters).')
  }
  return DEV_AUTH_SECRET
}

export function getTrustedOrigins(baseURL: string): string[] {
  const origins = new Set<string>([
    baseURL,
    DEFAULT_AUTH_URL,
    'http://127.0.0.1:3000',
    'https://moltology.org',
    'https://www.moltology.org',
  ])

  const extra = typeof process !== 'undefined' ? process.env.BETTER_AUTH_TRUSTED_ORIGINS : undefined
  if (extra) {
    for (const origin of extra.split(',')) {
      const trimmed = origin.trim()
      if (trimmed) origins.add(trimmed)
    }
  }

  // Previews answer on the per-deploy URL and the branch URL (moltology-git-<branch>-…).
  for (const key of ['VERCEL_URL', 'VERCEL_BRANCH_URL'] as const) {
    const host = typeof process !== 'undefined' ? process.env[key] : undefined
    if (host) origins.add(host.startsWith('http') ? host : `https://${host}`)
  }

  return [...origins]
}

const google = getGoogleClientCredentials()
const baseURL = getAuthBaseUrl()

const emailVerificationEnabled = isEmailVerificationEnabled()

/**
 * Google is a trusted IdP, but Google sign-in only auto-links onto an existing
 * account whose email is already verified here. Otherwise anyone could register
 * someone else's address with a password and keep access after the real owner
 * signs in with Google. An unverified member links Google from Settings while
 * signed in (explicit linking is not affected by this flag).
 */
export const ACCOUNT_LINKING_OPTIONS = {
  enabled: true,
  trustedProviders: ['google'] as const,
  requireLocalEmailVerified: true,
}

export function getAuthApiErrorUrl(origin: string): string {
  return `${origin.replace(/\/$/, '')}/auth`
}

export const auth = betterAuth({
  baseURL,
  secret: getAuthSecret(),
  database: drizzleAdapter(getDb(), {
    provider: 'pg',
    camelCase: true,
    transaction: false,
    schema: {
      user: authUser,
      session: authSession,
      account: authAccount,
      verification: authVerification,
      jwks: authJwks,
    },
  }),
  // Passwords stay only for scripted test accounts (dev:verify-login); members
  // sign in with an email code or Google, and nobody can sign up with a password.
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    autoSignIn: true,
    requireEmailVerification: emailVerificationEnabled,
  },
  // The sender stays configured when the global flag is off so a challenged
  // signup can still confirm the inbox and resend. Clean signups are not
  // forced through verification unless the flag is on.
  emailVerification: {
    sendOnSignUp: emailVerificationEnabled,
    sendOnSignIn: emailVerificationEnabled,
    autoSignInAfterVerification: true,
    expiresIn: EMAIL_VERIFICATION_EXPIRES_IN_SECONDS,
    sendVerificationEmail,
    afterEmailVerification: async (user) => {
      try { await confirmSignupMarketing(user) }
      catch { console.warn('[marketing] Could not activate signup subscription; retry in account settings.') }
      await sendWelcomeForVerifiedUser(user)
    },
  },
  account: {
    accountLinking: {
      enabled: ACCOUNT_LINKING_OPTIONS.enabled,
      trustedProviders: [...ACCOUNT_LINKING_OPTIONS.trustedProviders],
      requireLocalEmailVerified: ACCOUNT_LINKING_OPTIONS.requireLocalEmailVerified,
    },
  },
  onAPIError: {
    errorURL: getAuthApiErrorUrl(baseURL),
  },
  socialProviders: google
    ? {
        google: {
          clientId: google.clientId,
          clientSecret: google.clientSecret,
        },
      }
    : undefined,
  trustedOrigins: getTrustedOrigins(baseURL),
  session: {
    cookieCache: {
      enabled: AUTH_SESSION_COOKIE_CACHE.enabled,
      maxAge: AUTH_SESSION_COOKIE_CACHE.maxAge,
    },
  },
  advanced: {
    useSecureCookies: baseURL.startsWith('https://'),
  },
  user: {
    validateUserInfo: async ({ user, source }, context) => {
      return validateSignupUser({ user, source, request: context.request })
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user, context) => {
          const { ensureUserProfile } = await import('./user-sync')
          await ensureUserProfile(user.id)
          const { captureSignupReferral } = await import('./server/referrals')
          try { await captureSignupReferral(user.id, context?.request) }
          catch { console.warn('[referrals] Could not record signup attribution.') }
          await persistAdmittedSignup(user)
          const telemetry = readSignupTelemetry()
          try {
            await handleMarketingSignup(user, telemetry?.emailOptIn === true, emailVerificationEnabled)
          } catch {
            if (telemetry) telemetry.marketingError = true
            console.warn('[marketing] Could not update signup subscription; retry in account settings.')
          }
          if (isVerifiedGoogleSignup(user, context) || isEmailCodeSignup(user, context)) {
            await sendWelcomeForVerifiedUser(user)
          }
        },
      },
    },
  },
  hooks: {
    after: signupAuthAfterHook,
  },
  plugins: [
    jwt({
      jwt: {
        definePayload: ({ user }) => ({
          id: user.id,
          email: user.email,
          name: user.name,
        }),
      },
    }),
    // Google One Tap: verifies Google's ID token with the same client ID as
    // socialProviders.google, then runs the normal OAuth user/link path
    // (signup screening, account-linking rules, new-user hooks).
    oneTap(),
    // Passwordless email: one email with a 6-digit code and a sign-in button.
    // Codes are stored hashed; a new request replaces the old code.
    emailOTP({
      otpLength: SIGN_IN_CODE_LENGTH,
      expiresIn: SIGN_IN_CODE_EXPIRES_IN_SECONDS,
      allowedAttempts: SIGN_IN_CODE_ALLOWED_ATTEMPTS,
      storeOTP: 'hashed',
      sendVerificationOTP: sendSignInCode,
    }),
    tanstackStartCookies(),
  ],
})

export function isGoogleSocialConfigured(): boolean {
  return Boolean(google)
}

let jwksValidated = false

/**
 * Validates that existing JWKS keys in the database can be decrypted by the
 * currently active auth secret. If a secret was rotated, or if a dev database
 * was reset from a production branch with a different secret, any undecryptable
 * keys are safely pruned so Better Auth can auto-mint fresh keys without throwing
 * 500 "Failed to decrypt private key".
 */
export async function ensureValidJwks(): Promise<void> {
  if (jwksValidated) return

  try {
    const db = getDb()
    const rows = await db.select().from(authJwks)
    if (rows.length === 0) {
      jwksValidated = true
      return
    }

    const { symmetricDecrypt } = await import('better-auth/crypto')
    const { eq } = await import('drizzle-orm')
    const secret = getAuthSecret()

    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.privateKey)
        await symmetricDecrypt({ key: secret, data: parsed })
      } catch {
        console.warn(
          `[Better Auth] JWKS key ${row.id} cannot be decrypted with the active secret. Pruning to allow auto-minting.`,
        )
        await db.delete(authJwks).where(eq(authJwks.id, row.id))
      }
    }

    jwksValidated = true
  } catch (err) {
    console.error('[Better Auth] Error during JWKS validation:', err)
  }
}

