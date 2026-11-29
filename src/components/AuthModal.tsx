import { useOptionalToast } from '@/components/ui/ToastProvider'
import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from '@tanstack/react-router'
import { X, Lock, Mail, AlertCircle, Loader2 } from 'lucide-react'
import { authClient } from '../lib/auth-client'
import { isEmailVerificationEnabled, isGoogleAuthEnabled, MIN_PASSWORD_LENGTH } from '../lib/auth-config'
import {
  EMAIL_VERIFICATION_COPY,
  isEmailNotVerifiedError,
  shouldHoldSignupForVerification,
  stashPendingSignup,
  takePendingSignup,
} from '../lib/auth-email-verification'
import { useAuthSession } from '../hooks/useAuthSession'
import { rememberSessionUser, startGoogleSignIn } from '../lib/auth-session'
import { getAuthJWTToken } from '../lib/jwt'
import { getUserProfileFn } from '../lib/server/api'
import { HudCard, HudInput, HudButton } from '@/components/ui'
import { TurnstileWidget, type TurnstileWidgetRef } from '@/components/TurnstileWidget'
import { SignupHoneypot, useSignupSignals } from '@/components/auth/SignupSignals'

interface AuthModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
  initialMode?: 'login' | 'signup'
  /** Replaces the sign-up line under the title, e.g. to say what signing up keeps. */
  subtitle?: string
}

/** Pages a guest signs up from that they should land back on. */
const STAY_ON_PATHS = ['/member/', '/character']

function authModalDestination(): string {
  return typeof window !== 'undefined' &&
    STAY_ON_PATHS.some((p) => window.location.pathname.startsWith(p))
    ? window.location.pathname
    : '/dashboard'
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'signup',
  subtitle,
}) => {
  const toast = useOptionalToast()?.toast
  const session = useAuthSession()
  const user = session.user
  const router = useRouter({ warn: false })

  // Who opened the modal, settled once the session is known. A member who taps a sign-up
  // button (landing CTAs don't all check the session) has nothing to do here, so the modal
  // never draws for them; it used to flash open and close as the sign-in effect below fired.
  const openedAsRef = React.useRef<'guest' | 'member' | null>(null)
  if (!isOpen) openedAsRef.current = null
  else if (openedAsRef.current === null && (user || !session.isPending)) {
    openedAsRef.current = user ? 'member' : 'guest'
  }
  const openedAs = openedAsRef.current

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailOptIn, setEmailOptIn] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const turnstileRef = React.useRef<TurnstileWidgetRef>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null)
  const [resendBusy, setResendBusy] = useState(false)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const signupSignals = useSignupSignals(mode === 'signup')

  useEffect(() => {
    setMode(initialMode)
    setError(null)
    setTurnstileToken(null)
    turnstileRef.current?.reset()
  }, [initialMode, isOpen])

  useEffect(() => {
    if (!(user && isOpen)) return
    if (openedAs === 'member') {
      // Already signed in: take them where signing up would have, instead of a blank close.
      if (onSuccess) onSuccess()
      onClose()
      const destination = authModalDestination()
      if (!onSuccess && router && typeof window !== 'undefined' && window.location.pathname !== destination) {
        void router.navigate({ to: destination })
      }
      return
    }
    let cancelled = false
    const run = async () => {
      const pending = takePendingSignup()
      if (pending) {
        await finishAuthenticatedEntry({
          emailOptIn: pending.emailOptIn,
          userId: user.id,
          source: 'auth_modal',
        })
      } else {
        await getUserProfileFn().catch(() => {})
      }
      if (cancelled) return
      setPendingVerificationEmail(null)
      if (onSuccess) onSuccess()
      onClose()
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [user, isOpen, openedAs])

  if (!isOpen || openedAs !== 'guest') return null


  const finishAuthenticatedEntry = async (opts: {
    emailOptIn?: boolean
    userId?: string
    source: string
  }) => {
    const token = await getAuthJWTToken()
    await getUserProfileFn({ data: { token: token ?? undefined, userId: opts.userId } }).catch(() => {})
  }

  const handleResendVerification = async () => {
    if (!pendingVerificationEmail) return
    setResendBusy(true)
    setResendMessage(null)
    setError(null)
    try {
      const callbackURL =
        typeof window !== 'undefined'
          ? `${window.location.origin}${authModalDestination()}`
          : authModalDestination()
      const res = await authClient.sendVerificationEmail({
        email: pendingVerificationEmail,
        callbackURL,
      })
      if (res?.error) {
        setError(res.error.message || 'Could not resend confirmation. Please try again.')
      } else {
        setResendMessage(EMAIL_VERIFICATION_COPY.resendSuccess)
      }
    } catch (err: any) {
      setError(err?.message || 'Could not resend confirmation. Please try again.')
    } finally {
      setResendBusy(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError(null)
    try {
      const user = await startGoogleSignIn({
        signInSocial: (args) => authClient.signIn.social(args),
        callbackURL: `${window.location.origin}${authModalDestination()}`,
        destination: authModalDestination(),
      })
      if (user) {
        if (onSuccess) onSuccess()
        onClose()
      }
    } catch (err: any) {
      console.error('Google OAuth Error:', err)
      setError(err?.message || 'Could not sign in with Google. Please try again.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      if (mode === 'signup') {
        const callbackURL =
          typeof window !== 'undefined' ? `${window.location.origin}${authModalDestination()}` : authModalDestination()
        const res = await authClient.signUp.email({
          email,
          password,
          name: 'Initiate',
          callbackURL,
          ...signupSignals.fields(),
          ...{ emailOptIn },
        })
        if ((res?.data as { emailPreferenceError?: boolean } | undefined)?.emailPreferenceError) {
          toast?.warning('Your account was created, but your email subscription could not be saved. Try again in settings.')
        }
        if (res?.error) {
          setError(res.error.message || 'Could not create account. Please check your details and try again.')
        } else if (shouldHoldSignupForVerification(res, isEmailVerificationEnabled())) {
          stashPendingSignup({
            emailOptIn,
            email,
            callbackURL: authModalDestination(),
          })
          setPendingVerificationEmail(email)
          setResendMessage(null)
        } else {
          const createdUser = (res as any)?.data?.user || (res as any)?.user
          rememberSessionUser(createdUser)
          await finishAuthenticatedEntry({
            emailOptIn,
            userId: createdUser?.id,
            source: 'auth_modal',
          })
          if (onSuccess) onSuccess()
          onClose()
        }
      } else {
        const res = await authClient.signIn.email({
          email,
          password,
        })
        if (res?.error) {
          if (isEmailNotVerifiedError(res.error)) {
            setPendingVerificationEmail(email)
            setError(EMAIL_VERIFICATION_COPY.loginBlocked)
          } else {
            setError(res.error.message || 'Invalid email or password. Please try again.')
          }
        } else {
          rememberSessionUser((res as any)?.data?.user || (res as any)?.user)
          await getUserProfileFn().catch(() => {})
          if (onSuccess) onSuccess()
          onClose()
        }
      }
    } catch (err: any) {
      console.error('Auth error:', err)
      setError(err?.message || 'Authentication failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 font-sans overflow-y-auto"
      onClick={onClose}
    >
      <HudCard
        variant="teal"
        className="relative w-full max-w-md my-auto p-6 sm:p-8 rounded-panel bg-surface-1 border-line-subtle shadow-[0_20px_60px_rgba(0,0,0,0.5)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 text-ink-muted hover:text-ink transition-colors p-1 rounded-control hover:bg-surface-2 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6">
          <h2 className="text-2xl font-semibold font-grotesk text-ink tracking-tight">
            {mode === 'signup' ? 'Create account' : 'Welcome back'}
          </h2>
          <p className="eyebrow mt-1">
            {mode === 'signup'
              ? (subtitle ?? 'Create your free account to save your progress')
              : 'Sign in to pick up where you left off'}
          </p>
        </div>

        {pendingVerificationEmail ? (
          <div className="space-y-4" data-testid="email-verification-pending">
            <div className="text-center space-y-2">
              <Mail className="w-8 h-8 text-cyan-glow mx-auto" aria-hidden="true" />
              <h3 className="text-lg font-semibold font-grotesk text-ink">
                {EMAIL_VERIFICATION_COPY.title}
              </h3>
              <p className="text-sm text-ink-body font-sans">
                {EMAIL_VERIFICATION_COPY.body(pendingVerificationEmail)}
              </p>
            </div>
            {error ? (
              <div
                role="alert"
                className="mb-2 p-3 rounded-control bg-crimson-soft border border-crimson-aggro/55 flex items-start gap-2.5 text-crimson-text text-xs font-sans"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-crimson-text mt-0.5" />
                <span>{error}</span>
              </div>
            ) : null}
            {resendMessage ? (
              <div className="p-3 rounded-control bg-cyan-soft border border-cyan-glow/40 text-cyan-glow text-xs font-sans">
                {resendMessage}
              </div>
            ) : null}
            <HudButton
              type="button"
              variant="cyan"
              fullWidth
              disabled={resendBusy || loading}
              onClick={() => void handleResendVerification()}
            >
              {resendBusy ? 'Sending…' : EMAIL_VERIFICATION_COPY.resend}
            </HudButton>
            <button
              type="button"
              className="w-full rounded-control text-xs text-ink-muted hover:text-ink font-sans focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              onClick={() => {
                setPendingVerificationEmail(null)
                setResendMessage(null)
                setError(null)
                setMode('login')
              }}
            >
              Back to sign in
            </button>
          </div>
        ) : (
        <>
        {/* Tab Selector */}
        <div className="flex border-b border-line-subtle mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('signup')
              setError(null)
            }}
            className={`flex-1 py-2.5 text-xs font-semibold font-grotesk text-center border-b-2 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow ${
              mode === 'signup'
                ? 'border-cyan-glow text-ink'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login')
              setError(null)
            }}
            className={`flex-1 py-2.5 text-xs font-semibold font-grotesk text-center border-b-2 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow ${
              mode === 'login'
                ? 'border-cyan-glow text-ink'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Sign In
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-4 p-3 bg-crimson-soft border border-crimson-aggro/55 rounded-control flex items-start gap-2.5 text-crimson-text text-xs font-sans">
            <AlertCircle className="w-4 h-4 shrink-0 text-crimson-text mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Google OAuth Option */}
        {isGoogleAuthEnabled() && (
        <div className="mb-5 space-y-4">
          <HudButton
            variant="dark"
            fullWidth
            onClick={handleGoogleSignIn}
            icon={
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            }
          >
            Continue with Google
          </HudButton>

          {/* Standard Centered OR Divider */}
          <div className="relative flex items-center justify-center my-3">
            <div className="border-t border-line-subtle w-full" />
            <span className="bg-surface-1 px-3 text-xs text-ink-muted font-semibold absolute">OR</span>
          </div>
        </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <SignupHoneypot
            active={mode === 'signup'}
            value={signupSignals.honeypot}
            onChange={signupSignals.setHoneypot}
          />
          <HudInput
            label="Email Address"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            startIcon={<Mail className="w-4 h-4 text-ink-muted" />}
          />

          <HudInput
            label="Password"
            type="password"
            required
            minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            startIcon={<Lock className="w-4 h-4 text-ink-muted" />}
          />

          <div className="mt-6 flex justify-center">
            <HudButton
              type="submit"
              disabled={loading}
              variant="cyan"
              size="lg"
              fullWidth
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing...</span>
                </span>
              ) : mode === 'signup' ? (
                'Create Account'
              ) : (
                'Sign In'
              )}
            </HudButton>
          </div>

          {mode === 'signup' && (
            <div className="pt-2 text-left">
              <label className="flex items-start gap-2.5 cursor-pointer group select-none">
                <input
                  type="checkbox"
                  checked={emailOptIn}
                  onChange={(e) => setEmailOptIn(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded-chip border-line bg-surface-2 text-cyan-glow focus:ring-cyan-glow focus:ring-offset-0 cursor-pointer accent-cyan-glow"
                />
                <span className="text-xs text-ink-muted group-hover:text-ink-body transition-colors font-sans leading-tight">
                  Keep me updated with Moltology news, articles, and product updates.
                </span>
              </label>
              <p className="text-2xs text-ink-muted mt-1 pl-6 font-sans">
                Zero spam. Unsubscribe at any time.
              </p>
            </div>
          )}

          <TurnstileWidget
            ref={turnstileRef}
            action={mode === 'signup' ? 'signup' : 'login'}
            size="flexible"
            onVerify={(token) => setTurnstileToken(token)}
            onExpire={() => setTurnstileToken(null)}
          />
        </form>
        </>
        )}
      </HudCard>
    </div>
  )

  return createPortal(modalContent, document.body)
}
