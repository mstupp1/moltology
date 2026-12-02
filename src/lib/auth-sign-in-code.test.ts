import { beforeEach, describe, expect, it } from 'vitest'
import {
  buildSignInCodeUrl,
  clearPendingCodeSignIn,
  isCompleteSignInCode,
  normalizeSignInCode,
  readPendingCodeSignIn,
  readSignInCodeFromHash,
  savePendingCodeSignIn,
  signInCodeErrorMessage,
  SIGN_IN_CODE_COPY,
} from './auth-sign-in-code'
import { isEmailCodeSignup } from './server/welcome-email'

describe('email sign-in code helpers', () => {
  beforeEach(() => localStorage.clear())

  it('puts the code in the URL fragment, never the query', () => {
    const url = buildSignInCodeUrl('https://moltology.org/', 'a+b@example.com', '012345')
    expect(url).toBe('https://moltology.org/auth?email=a%2Bb%40example.com#code=012345')
    expect(new URL(url).search).not.toContain('012345')
    expect(readSignInCodeFromHash(new URL(url).hash)).toBe('012345')
  })

  it('accepts pasted codes with spaces or dashes and rejects short ones', () => {
    expect(normalizeSignInCode(' 123-456 ')).toBe('123456')
    expect(isCompleteSignInCode('12345')).toBe(false)
    expect(readSignInCodeFromHash('#code=123')).toBeNull()
    expect(readSignInCodeFromHash('')).toBeNull()
  })

  it('maps Better Auth errors to plain copy', () => {
    expect(signInCodeErrorMessage({ code: 'OTP_EXPIRED' })).toBe(SIGN_IN_CODE_COPY.expiredCode)
    expect(signInCodeErrorMessage({ code: 'TOO_MANY_ATTEMPTS' })).toBe(SIGN_IN_CODE_COPY.tooManyAttempts)
    expect(signInCodeErrorMessage({ code: 'INVALID_OTP' })).toBe(SIGN_IN_CODE_COPY.invalidCode)
  })

  it('keeps the landing page and opt-in for the same email until it expires', () => {
    savePendingCodeSignIn({ email: 'Ada@example.com', destination: '/character', emailOptIn: true }, 1_000)
    expect(readPendingCodeSignIn('ada@example.com', 2_000)?.destination).toBe('/character')
    expect(readPendingCodeSignIn('other@example.com', 2_000)).toBeNull()
    expect(readPendingCodeSignIn('ada@example.com', 1_000 + 16 * 60 * 1000)).toBeNull()
    clearPendingCodeSignIn()
    expect(readPendingCodeSignIn('ada@example.com', 2_000)).toBeNull()
  })

  it('sends the welcome email for accounts created by an email code', () => {
    const user = { id: 'u1', email: 'a@example.com', emailVerified: true }
    expect(isEmailCodeSignup(user, { path: '/sign-in/email-otp' })).toBe(true)
    expect(isEmailCodeSignup({ ...user, emailVerified: false }, { path: '/sign-in/email-otp' })).toBe(false)
    expect(isEmailCodeSignup(user, { path: '/sign-in/email' })).toBe(false)
  })
})
