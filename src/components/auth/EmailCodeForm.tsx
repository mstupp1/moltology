import React, { useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowLeft, Loader2, Mail } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { SIGN_IN_CODE_LENGTH } from '@/lib/auth-config'
import {
  SIGN_IN_CODE_COPY,
  SIGN_IN_CODE_RESEND_SECONDS,
  clearPendingCodeSignIn,
  isCompleteSignInCode,
  normalizeSignInCode,
  readPendingCodeSignIn,
  savePendingCodeSignIn,
  signInCodeErrorMessage,
} from '@/lib/auth-sign-in-code'
import { SIGNUP_HONEYPOT_FIELD } from '@/lib/signup-telemetry'
import { rememberSessionUser, type AuthSessionUser } from '@/lib/auth-session'
import { HudButton, HudInput } from '@/components/ui'
import { TurnstileWidget } from '@/components/TurnstileWidget'
import { SignupHoneypot, useSignupSignals } from '@/components/auth/SignupSignals'

export interface EmailCodeSignedIn {
  user: AuthSessionUser | null
  /** Where the visitor asked to land (from this tab, or saved before the email link). */
  destination: string
  emailPreferenceError: boolean
}

export interface EmailCodeFormProps {
  /** Only changes the news opt-in: shown when the visitor came to sign up. */
  intent: 'signup' | 'login'
  destination: string
  /** From the email button: /auth?email=…#code=… */
  linkEmail?: string | null
  linkCode?: string | null
  /** Shown above the form steps (errors from Google sign-in, for example). */
  externalError?: string | null
  /** Tells the parent which step is showing so it can swap the title. */
  onStepChange?: (step: 'email' | 'code') => void
  onSignedIn: (result: EmailCodeSignedIn) => void | Promise<void>
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="p-3 bg-crimson-soft border border-crimson-aggro/55 rounded-control flex items-start gap-2.5 text-crimson-text text-xs font-sans"
    >
      <AlertCircle className="w-4 h-4 shrink-0 text-crimson-text mt-0.5" />
      <span>{message}</span>
    </div>
  )
}

/**
 * Passwordless email sign-in. Step 1 sends a 6-digit code (one email that also
 * holds a sign-in button); step 2 signs in with it. New emails get a new account.
 */
export function EmailCodeForm({
  intent,
  destination,
  linkEmail,
  linkCode,
  externalError,
  onStepChange,
  onSignedIn,
}: EmailCodeFormProps) {
  const fromLink = Boolean(linkEmail && linkCode)
  const [step, setStep] = useState<'email' | 'code'>(fromLink ? 'code' : 'email')
  const [email, setEmail] = useState(linkEmail ?? '')
  const [code, setCode] = useState(linkCode ? normalizeSignInCode(linkCode) : '')
  const [emailOptIn, setEmailOptIn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resendIn, setResendIn] = useState(fromLink ? 0 : SIGN_IN_CODE_RESEND_SECONDS)
  const elapsedRef = useRef<number | undefined>(undefined)
  const codeInputRef = useRef<HTMLInputElement>(null)
  const signals = useSignupSignals(true)

  const firstStepRef = useRef(true)
  useEffect(() => {
    // Report changes only, so a banner passed in (e.g. a Google error) survives the first paint.
    if (firstStepRef.current) {
      firstStepRef.current = false
      if (step === 'code') onStepChange?.(step)
      return
    }
    onStepChange?.(step)
    if (step === 'code') codeInputRef.current?.focus()
  }, [step])

  useEffect(() => {
    if (step !== 'code' || resendIn <= 0) return
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [step, resendIn])

  const sendCode = async (): Promise<boolean> => {
    const fields = signals.fields()
    elapsedRef.current = typeof fields.signupElapsedMs === 'number' ? fields.signupElapsedMs : undefined
    const res = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: 'sign-in',
      ...fields,
    } as Parameters<typeof authClient.emailOtp.sendVerificationOtp>[0])
    if (res?.error) {
      setError(res.error.message || SIGN_IN_CODE_COPY.sendFailed)
      return false
    }
    savePendingCodeSignIn({
      email: email.trim(),
      destination,
      emailOptIn,
      ...(elapsedRef.current == null ? {} : { signupElapsedMs: elapsedRef.current }),
    })
    return true
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      if (await sendCode()) {
        setCode('')
        setResendIn(SIGN_IN_CODE_RESEND_SECONDS)
        setStep('code')
      }
    } catch {
      setError(SIGN_IN_CODE_COPY.sendFailed)
    } finally {
      setBusy(false)
    }
  }

  const handleResend = async () => {
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      if (await sendCode()) {
        setCode('')
        setResendIn(SIGN_IN_CODE_RESEND_SECONDS)
        setNotice(SIGN_IN_CODE_COPY.resent)
        codeInputRef.current?.focus()
      }
    } catch {
      setError(SIGN_IN_CODE_COPY.sendFailed)
    } finally {
      setBusy(false)
    }
  }

  const verify = async (value: string) => {
    if (busy || !isCompleteSignInCode(value)) return
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      // The email button may open in a new tab: take the destination and opt-in saved at send time.
      const pending = readPendingCodeSignIn(email.trim())
      const optIn = pending ? pending.emailOptIn : emailOptIn
      const elapsed = pending?.signupElapsedMs ?? elapsedRef.current
      const res = await authClient.signIn.emailOtp({
        email: email.trim(),
        otp: normalizeSignInCode(value),
        name: 'Initiate',
        emailOptIn: optIn,
        ...(elapsed == null ? {} : { signupElapsedMs: elapsed }),
        [SIGNUP_HONEYPOT_FIELD]: signals.honeypot,
      } as Parameters<typeof authClient.signIn.emailOtp>[0])
      if (res?.error) {
        setError(signInCodeErrorMessage(res.error))
        return
      }
      clearPendingCodeSignIn()
      const data = res?.data as { user?: AuthSessionUser; emailPreferenceError?: boolean } | undefined
      const user = rememberSessionUser(data?.user)
      await onSignedIn({
        user,
        destination: pending?.destination || destination,
        emailPreferenceError: data?.emailPreferenceError === true,
      })
    } catch {
      setError(SIGN_IN_CODE_COPY.invalidCode)
    } finally {
      setBusy(false)
    }
  }

  const shownError = error ?? externalError ?? null

  if (step === 'code') {
    return (
      <form
        className="space-y-4"
        data-testid="email-code-step"
        onSubmit={(e) => {
          e.preventDefault()
          void verify(code)
        }}
      >
        <div className="text-center space-y-2">
          <Mail className="w-8 h-8 text-cyan-glow mx-auto" aria-hidden="true" />
          <p className="text-sm text-ink-body font-sans">
            {fromLink ? SIGN_IN_CODE_COPY.linkBody(email) : SIGN_IN_CODE_COPY.codeBody(email)}
          </p>
        </div>
        {shownError ? <ErrorAlert message={shownError} /> : null}
        {notice ? (
          <div role="status" className="p-3 rounded-control bg-cyan-soft border border-cyan-glow/40 text-cyan-glow text-xs font-sans">
            {notice}
          </div>
        ) : null}
        <HudInput
          ref={codeInputRef}
          label={SIGN_IN_CODE_COPY.codeLabel}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={SIGN_IN_CODE_LENGTH + 2}
          required
          value={code}
          onChange={(e) => {
            const next = normalizeSignInCode(e.target.value)
            setCode(next)
            // Typing or autofilling the last digit signs in; no extra tap needed.
            if (!fromLink && isCompleteSignInCode(next)) void verify(next)
          }}
          placeholder="123456"
          className="text-center text-lg tracking-[0.4em] font-mono"
        />
        <HudButton type="submit" disabled={busy || !isCompleteSignInCode(code)} variant="cyan" size="lg" fullWidth>
          {busy ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing in…</span>
            </span>
          ) : (
            SIGN_IN_CODE_COPY.codeButton
          )}
        </HudButton>
        <div className="flex items-center justify-between gap-3 text-xs font-sans">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-control text-ink-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            onClick={() => {
              setStep('email')
              setCode('')
              setError(null)
              setNotice(null)
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {SIGN_IN_CODE_COPY.changeEmail}
          </button>
          <button
            type="button"
            disabled={busy || resendIn > 0}
            className="rounded-control text-ink-muted hover:text-ink disabled:opacity-60 disabled:hover:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            onClick={() => void handleResend()}
          >
            {resendIn > 0 ? SIGN_IN_CODE_COPY.resendIn(resendIn) : SIGN_IN_CODE_COPY.resend}
          </button>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={handleSend} className="space-y-4" data-testid="email-code-request">
      <SignupHoneypot active value={signals.honeypot} onChange={signals.setHoneypot} />
      {shownError ? <ErrorAlert message={shownError} /> : null}
      <HudInput
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="name@example.com"
        startIcon={<Mail className="w-4 h-4 text-ink-muted" />}
      />
      <HudButton type="submit" disabled={busy} variant="cyan" size="lg" fullWidth>
        {busy ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Sending code…</span>
          </span>
        ) : (
          SIGN_IN_CODE_COPY.emailButton
        )}
      </HudButton>
      {intent === 'signup' ? (
        <label className="flex items-start gap-2.5 cursor-pointer group select-none pt-1">
          <input
            type="checkbox"
            checked={emailOptIn}
            onChange={(e) => setEmailOptIn(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded-chip border-line bg-surface-2 text-cyan-glow focus:ring-cyan-glow focus:ring-offset-0 cursor-pointer accent-cyan-glow"
          />
          <span className="text-xs text-ink-muted group-hover:text-ink-body transition-colors font-sans leading-tight">
            Send me Moltology news and product updates. Unsubscribe any time.
          </span>
        </label>
      ) : (
        <p className="text-2xs text-ink-muted text-center font-sans">{SIGN_IN_CODE_COPY.newHere}</p>
      )}
      <TurnstileWidget action={intent} size="flexible" onVerify={() => {}} />
    </form>
  )
}
