/**
 * Client-safe helpers for passwordless email sign-in (Better Auth emailOTP).
 * One email holds a 6-digit code and a button. The button opens
 * /auth?email=…#code=…; the code rides in the fragment so it never reaches
 * server logs or Referer headers, and nothing signs in until the visitor taps.
 */
import { SIGN_IN_CODE_LENGTH } from './auth-config'

export const SIGN_IN_CODE_COPY = {
  emailTitle: {
    signup: 'Create account',
    login: 'Welcome back',
  },
  emailSubtitle: 'Enter your email and we’ll send you a code',
  emailButton: 'Continue with email',
  codeTitle: 'Check your email',
  codeBody: (email: string) => `We sent a 6-digit code to ${email}. Enter it below or tap the button in the email.`,
  linkTitle: 'Finish signing in',
  linkBody: (email: string) => `Tap Sign in to continue as ${email}.`,
  codeLabel: 'Code',
  codeButton: 'Sign in',
  resend: 'Send a new code',
  resendIn: (seconds: number) => `Send a new code in ${seconds}s`,
  resent: 'New code sent.',
  changeEmail: 'Use a different email',
  newHere: 'New here? The same code creates your free account.',
  sendFailed: 'Could not send the code. Please try again.',
  invalidCode: 'That code didn’t work. Check it, or send a new one.',
  expiredCode: 'That code has expired. Send a new one.',
  tooManyAttempts: 'Too many tries. Send a new code.',
} as const

export const SIGN_IN_CODE_RESEND_SECONDS = 30

export function buildSignInCodeUrl(baseURL: string, email: string, code: string): string {
  const base = baseURL.replace(/\/$/, '')
  return `${base}/auth?email=${encodeURIComponent(email)}#code=${encodeURIComponent(code)}`
}

/** Digits only, capped at the code length (handles pasted "123 456" or "123-456"). */
export function normalizeSignInCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, SIGN_IN_CODE_LENGTH)
}

export function isCompleteSignInCode(value: string): boolean {
  return normalizeSignInCode(value).length === SIGN_IN_CODE_LENGTH
}

/** Reads the code from an email-link fragment ("#code=123456"). */
export function readSignInCodeFromHash(hash: string | null | undefined): string | null {
  if (!hash) return null
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const code = normalizeSignInCode(params.get('code') || '')
  return code.length === SIGN_IN_CODE_LENGTH ? code : null
}

/** Maps Better Auth emailOTP errors to plain copy. */
export function signInCodeErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
): string {
  const code = (error?.code || '').toUpperCase()
  if (code === 'OTP_EXPIRED') return SIGN_IN_CODE_COPY.expiredCode
  if (code === 'TOO_MANY_ATTEMPTS') return SIGN_IN_CODE_COPY.tooManyAttempts
  if (code === 'INVALID_OTP') return SIGN_IN_CODE_COPY.invalidCode
  return error?.message || SIGN_IN_CODE_COPY.invalidCode
}

/**
 * Where to land and the news opt-in, kept in localStorage so the email button
 * (often opened in a new tab) finishes the same way. Expires with the code.
 */
const PENDING_KEY = 'moltology.pendingCodeSignIn'
const PENDING_MAX_AGE_MS = 15 * 60 * 1000

export type PendingCodeSignIn = {
  email: string
  destination: string
  emailOptIn: boolean
  signupElapsedMs?: number
  savedAt: number
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function savePendingCodeSignIn(data: Omit<PendingCodeSignIn, 'savedAt'>, now = Date.now()): void {
  try {
    storage()?.setItem(PENDING_KEY, JSON.stringify({ ...data, savedAt: now }))
  } catch {
    // Private mode: the link still works, it just lands on the default page.
  }
}

export function readPendingCodeSignIn(email?: string, now = Date.now()): PendingCodeSignIn | null {
  try {
    const raw = storage()?.getItem(PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PendingCodeSignIn
    if (!parsed?.email || now - (parsed.savedAt || 0) > PENDING_MAX_AGE_MS) return null
    if (email && parsed.email.toLowerCase() !== email.toLowerCase()) return null
    return parsed
  } catch {
    return null
  }
}

export function clearPendingCodeSignIn(): void {
  try {
    storage()?.removeItem(PENDING_KEY)
  } catch {
    // ignore
  }
}
