import { useOptionalToast } from '@/components/ui/ToastProvider'
import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { authClient } from '../lib/auth-client'
import { isGoogleAuthEnabled } from '../lib/auth-config'
import { takePendingSignup } from '../lib/auth-email-verification'
import { SIGN_IN_CODE_COPY } from '../lib/auth-sign-in-code'
import { useAuthSession } from '../hooks/useAuthSession'
import { startGoogleSignIn } from '../lib/auth-session'
import { getAuthJWTToken } from '../lib/jwt'
import { getUserProfileFn } from '../lib/server/api'
import { HudCard, HudButton } from '@/components/ui'
import { EmailCodeForm } from '@/components/auth/EmailCodeForm'
import { GoogleIcon } from '@/components/auth/GoogleIcon'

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

  const [step, setStep] = useState<'email' | 'code'>('email')
  const [error, setError] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)

  useEffect(() => {
    // Each open starts on a fresh email step.
    setStep('email')
    setError(null)
    setFormKey((k) => k + 1)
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
      if (onSuccess) onSuccess()
      onClose()
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [user, isOpen, openedAs])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || openedAs !== 'guest') return null


  const finishAuthenticatedEntry = async (opts: {
    emailOptIn?: boolean
    userId?: string
    source: string
  }) => {
    const token = await getAuthJWTToken()
    await getUserProfileFn({ data: { token: token ?? undefined, userId: opts.userId } }).catch(() => {})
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
          className="absolute top-3 right-3 z-10 min-w-10 min-h-10 flex items-center justify-center text-ink-muted hover:text-ink transition-colors rounded-control hover:bg-surface-2 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6">
          <h2 className="text-2xl font-semibold font-grotesk text-ink tracking-tight">
            {step === 'code' ? SIGN_IN_CODE_COPY.codeTitle : SIGN_IN_CODE_COPY.emailTitle[initialMode]}
          </h2>
          {step === 'email' ? (
            <p className="eyebrow mt-1">
              {initialMode === 'signup' && subtitle ? subtitle : SIGN_IN_CODE_COPY.emailSubtitle}
            </p>
          ) : null}
        </div>

        {/* Google OAuth Option */}
        {isGoogleAuthEnabled() && step === 'email' && (
        <div className="mb-5 space-y-4">
          <HudButton variant="dark" fullWidth onClick={handleGoogleSignIn} icon={<GoogleIcon />}>
            Continue with Google
          </HudButton>

          {/* Standard Centered OR Divider */}
          <div className="relative flex items-center justify-center my-3">
            <div className="border-t border-line-subtle w-full" />
            <span className="bg-surface-1 px-3 text-xs text-ink-muted font-medium absolute">or</span>
          </div>
        </div>
        )}

        <EmailCodeForm
          key={formKey}
          intent={initialMode}
          destination={authModalDestination()}
          externalError={error}
          onStepChange={(next) => {
            setStep(next)
            setError(null)
          }}
          onSignedIn={({ emailPreferenceError }) => {
            // The signed-in effect above refreshes the profile and closes the modal.
            if (emailPreferenceError) {
              toast?.warning('You’re signed in, but your email subscription could not be saved. Try again in settings.')
            }
          }}
        />
      </HudCard>
    </div>
  )

  return createPortal(modalContent, document.body)
}
