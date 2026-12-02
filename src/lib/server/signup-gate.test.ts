import { describe, expect, it, vi } from 'vitest'
import { SIGNUP_HONEYPOT_MESSAGE } from '../signup-telemetry'
import { readEmailSignupGate } from './signup-gate'

function signupRequest(body: Record<string, unknown>): Request {
  return new Request('https://moltology.org/api/auth/sign-up/email', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-ipcountry': 'US',
    },
    body: JSON.stringify(body),
  })
}

describe('email signup gate', () => {
  it('passes non-signup requests without telemetry', async () => {
    const request = new Request('https://moltology.org/api/auth/sign-in/email', { method: 'POST' })
    await expect(readEmailSignupGate(request)).resolves.toEqual({ kind: 'pass', telemetry: null })
  })

  it('gates sending an email code and signing in with one (both can create accounts)', async () => {
    for (const path of ['email-otp/send-verification-otp', 'sign-in/email-otp']) {
      const request = new Request(`https://moltology.org/api/auth/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'bot@example.com', confirm_website: 'spam.example' }),
      })
      const gate = await readEmailSignupGate(request, { record: vi.fn() })
      expect(gate.kind).toBe('reject')
    }
    const clean = new Request('https://moltology.org/api/auth/sign-in/email-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ada@example.com', otp: '123456', confirm_website: '', emailOptIn: true, signupElapsedMs: 9000 }),
    })
    await expect(readEmailSignupGate(clean)).resolves.toEqual({ kind: 'pass', telemetry: { elapsedMs: 9000, fast: false, emailOptIn: true } })
  })

  it('passes a blank honeypot and keeps a fast completion as telemetry', async () => {
    const gate = await readEmailSignupGate(signupRequest({ email: 'ada@example.com', confirm_website: '', signupElapsedMs: 400 }))
    expect(gate).toEqual({ kind: 'pass', telemetry: { elapsedMs: 400, fast: true, emailOptIn: false } })
  })

  it('only accepts an explicit boolean marketing choice', async () => {
    for (const [value, expected] of [[true, true], [false, false], ['true', false]]) {
      const gate = await readEmailSignupGate(signupRequest({ emailOptIn: value }))
      expect(gate.kind === 'pass' && gate.telemetry?.emailOptIn).toBe(expected)
    }
  })

  it('rejects a filled honeypot without calling the model and records the event', async () => {
    const record = vi.fn().mockResolvedValue(undefined)
    const gate = await readEmailSignupGate(
      signupRequest({ email: 'bot@mailinator.com', confirm_website: 'https://spam.example', signupElapsedMs: 100 }),
      { record },
    )
    expect(gate.kind).toBe('reject')
    if (gate.kind !== 'reject') return
    expect(gate.response.status).toBe(400)
    await expect(gate.response.json()).resolves.toEqual({ message: SIGNUP_HONEYPOT_MESSAGE })
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'block',
      reason: 'honeypot',
      userId: null,
      emailDomain: 'mailinator.com',
      country: 'US',
      fastSubmission: true,
    }))
  })
})
