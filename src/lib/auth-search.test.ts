import { describe, it, expect } from 'vitest'
import { authSearchSchema, oauthErrorSearchSchema, settingsSearchSchema } from './auth-search'

describe('authSearchSchema', () => {
  it('parses valid auth search parameters', () => {
    expect(
      authSearchSchema.parse({
        mode: 'signup',
        redirect: '/dashboard',
        error: 'access_denied',
        invitedBy: 'crab_one',
        email: 'user@example.com',
      }),
    ).toEqual({
      mode: 'signup',
      redirect: '/dashboard',
      error: 'access_denied',
      invitedBy: 'crab_one',
      email: 'user@example.com',
    })
  })

  it('catches invalid mode, overlong invitedBy, and invalid email', () => {
    expect(
      authSearchSchema.parse({
        mode: 'invalid',
        invitedBy: 'x'.repeat(101),
        email: 'not-an-email',
      }),
    ).toEqual({
      mode: 'login',
    })
  })

  it('keeps mode undefined when absent', () => {
    expect(authSearchSchema.parse({})).toEqual({})
  })
})

describe('settingsSearchSchema & oauthErrorSearchSchema', () => {
  it('parses optional error strings cleanly', () => {
    expect(settingsSearchSchema.parse({ error: 'oauth_failed', extra: 1 })).toEqual({ error: 'oauth_failed' })
    expect(settingsSearchSchema.parse({ error: 123 })).toEqual({})
    expect(oauthErrorSearchSchema.parse({ error: 'failed', error_description: 'desc' })).toEqual({
      error: 'failed',
      error_description: 'desc',
    })
  })
})
