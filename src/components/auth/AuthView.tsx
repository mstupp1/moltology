import { useOptionalToast } from '@/components/ui/ToastProvider'
import React, { useState, useEffect } from 'react'
import { BrandIcon } from '@/components/ui/BrandMark'
import { GlowEmblem } from '@/components/ui/GlowEmblem'
import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ListChecks, MessageCircle, Shell, Users } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { isGoogleAuthEnabled } from '@/lib/auth-config'
import { useAuthSession } from '@/hooks/useAuthSession'
import { abandonOAuthPendingIfCallbackError, startGoogleSignIn } from '@/lib/auth-session'
import { mapOAuthCallbackError } from '@/lib/auth-oauth-errors'
import { takePendingSignup } from '@/lib/auth-email-verification'
import { SIGN_IN_CODE_COPY, readSignInCodeFromHash } from '@/lib/auth-sign-in-code'
import type { AuthSearch } from '@/lib/auth-search'
import { getAuthJWTToken } from '@/lib/jwt'
import { getUserProfileFn } from '@/lib/server/api'
import { getAssetUrl } from '@/lib/assets'
import { MainFooter } from '@/components/MainFooter'
import { HudButton, HeaderBrand } from '@/components/ui'
import { HudGhostSkeleton } from '@/components/ui/HudGhostLoader'
import { EmailCodeForm, type EmailCodeSignedIn } from '@/components/auth/EmailCodeForm'
import { GoogleIcon } from '@/components/auth/GoogleIcon'

const AUTH_SCENE = '/images/auth/auth-scene-shed.jpg'

const PITCH = {
  signup: {
    headline: 'Shed the forty-seven open tabs.',
    body: 'A free account gets you a daily routine that takes minutes, an Oracle to think out loud with, and people working on the same things you are.',
    footer: 'Free to join. No card needed.',
    footerNote: 'Leave any time.',
  },
  login: {
    headline: 'Your spot on the seabed is saved.',
    body: 'Your streak, your crab and your Oracle chats are right where you left them.',
    footer: 'Pick up where you left off.',
    footerNote: 'Today’s practices are waiting.',
  },
} as const

const BENEFITS = [
  {
    icon: ListChecks,
    title: 'Eight small practices a day',
    body: 'Pick your one thing, do some deep work, close the day. Most take a minute or two.',
  },
  {
    icon: MessageCircle,
    title: 'An Oracle to think out loud with',
    body: 'Plan your week, get unstuck, or ask what a Codex passage means. Free every day.',
  },
  {
    icon: Shell,
    title: 'A crab that grows with you',
    body: 'Build your own 3D character. Every finished day adds XP and levels it up.',
  },
  {
    icon: Users,
    title: 'A forum that stays kind',
    body: 'Share wins and setbacks with members who all started somewhere.',
  },
] as const

export default function AuthView({ search }: { search: AuthSearch }) {
  const toast = useOptionalToast()?.toast
  abandonOAuthPendingIfCallbackError(search.error)
  const navigate = useNavigate()
  const session = useAuthSession()
  const user = session.user

  const intent = search.mode === 'signup' ? 'signup' : 'login'
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [error, setError] = useState<string | null>(() => mapOAuthCallbackError(search.error))
  // Email button lands on /auth?email=…#code=…; the fragment is read after mount.
  const [linkCode, setLinkCode] = useState<string | null>(null)
  const [linkReady, setLinkReady] = useState(false)
  const codeSignInRef = React.useRef(false)
  const defaultDestination = search.redirect || '/dashboard'

  useEffect(() => {
    const code = search.email ? readSignInCodeFromHash(window.location.hash) : null
    if (code) {
      setLinkCode(code)
      // Drop the code from the address bar and history once read.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    }
    setLinkReady(true)
  }, [search.email])

  useEffect(() => {
    const mapped = mapOAuthCallbackError(search.error)
    if (mapped) setError(mapped)
  }, [search.error])

  // Signed in already (or after a legacy verify-email link): finish pending opt-in then redirect.
  useEffect(() => {
    if (!user || codeSignInRef.current) return
    let cancelled = false
    const run = async () => {
      const pending = takePendingSignup()
      if (pending) {
        const token = await getAuthJWTToken()
        await getUserProfileFn({ data: { token: token ?? undefined, userId: user.id } }).catch(() => {})
      }
      if (cancelled || codeSignInRef.current) return
      const destination = search.redirect || pending?.callbackURL || '/dashboard'
      navigate({ to: destination as any })
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [user, navigate, search.redirect])

  const handleGoogleSignIn = async () => {
    setError(null)
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://moltology.org'
      const destination = defaultDestination
      const callbackURL = `${origin}${destination.startsWith('/') ? destination : `/${destination}`}`

      const user = await startGoogleSignIn({
        signInSocial: (args) => authClient.signIn.social(args),
        callbackURL,
        destination,
      })
      if (user) {
        navigate({ to: destination as any })
      }
    } catch (err: any) {
      console.error('Google OAuth Error:', err)
      setError(err?.message || 'Could not sign in with Google. Please try again.')
    }
  }

  const handleCodeSignedIn = async (result: EmailCodeSignedIn) => {
    codeSignInRef.current = true
    if (result.emailPreferenceError) {
      toast?.warning('You’re signed in, but your email subscription could not be saved. Try again in settings.')
    }
    const token = await getAuthJWTToken()
    await getUserProfileFn({ data: { token: token ?? undefined, userId: result.user?.id } }).catch(() => {})
    navigate({ to: (search.redirect || result.destination) as any })
  }

  const fromLink = Boolean(search.email && linkCode)
  const title = fromLink
    ? SIGN_IN_CODE_COPY.linkTitle
    : step === 'code'
      ? SIGN_IN_CODE_COPY.codeTitle
      : SIGN_IN_CODE_COPY.emailTitle[intent]

  const pitch = PITCH[intent]

  const backHome = (
    <button
      type="button"
      onClick={() => navigate({ to: '/' })}
      className="inline-flex items-center gap-1.5 rounded-control px-2 py-1.5 -mr-2 text-ui font-medium text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
    >
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
      <span>Back to home</span>
    </button>
  )

  return (
    <div className="min-h-dvh bg-abyss text-ink-body font-sans flex flex-col">
      <main className="flex-1 flex flex-col lg:flex-row w-full">
        {/* Pitch: below the form on phones, left half from 1024px */}
        <section className="relative order-2 lg:order-1 w-full lg:w-1/2 lg:min-h-dvh flex flex-col px-4 sm:px-8 lg:px-16 py-10 lg:py-12 overflow-hidden border-t lg:border-t-0 lg:border-r border-line-subtle bg-surface-1 lg:bg-abyss">
          {/* Desktop: the scene fills the panel, crab and shed shell along the bottom */}
          <img
            src={getAssetUrl(AUTH_SCENE)}
            alt=""
            aria-hidden="true"
            fetchPriority="low"
            className="hidden lg:block absolute inset-0 w-full h-full object-cover object-bottom opacity-90"
          />
          <div className="hidden lg:block absolute inset-0 bg-gradient-to-b from-abyss/90 via-abyss/30 via-50% to-abyss/50" />

          <div className="relative z-10 hidden lg:block">
            <HeaderBrand
              onClick={() => navigate({ to: '/' })}
              logoSize="md"
              className="hover:opacity-90 transition-opacity"
            />
          </div>

          <div className="relative z-10 max-w-lg lg:max-w-xl space-y-8 lg:space-y-7 lg:pt-12 lg:pb-12 lg:mb-auto">
            {/* Phone: a cropped strip of the same scene above the pitch */}
            <img
              src={getAssetUrl(AUTH_SCENE)}
              alt="A crab on a dark seabed beside the shell it just shed"
              loading="lazy"
              className="lg:hidden w-full aspect-[16/9] object-cover object-bottom rounded-card border border-line-subtle"
            />
            <div className="space-y-3">
              <h1 className="text-2xl lg:text-4xl font-semibold font-grotesk text-ink tracking-tight leading-tight">
                {pitch.headline}
              </h1>
              <p className="text-md lg:text-base text-ink-body leading-relaxed">{pitch.body}</p>
            </div>

            <ul className="grid gap-5 lg:grid-cols-2 lg:gap-3">
              {BENEFITS.map(({ icon: Icon, title: itemTitle, body }) => (
                <li key={itemTitle} className="flex items-start lg:items-center gap-3.5 lg:gap-3">
                  <span className="flex items-center justify-center w-9 h-9 shrink-0 rounded-control bg-surface-2 border border-line-subtle text-cyan-glow">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-medium text-ink">{itemTitle}</h2>
                    <p className="text-sm text-ink-muted leading-relaxed lg:hidden">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative z-10 flex items-center gap-3 pt-5 border-t border-line-subtle max-w-lg">
            <div className="flex -space-x-2">
              <BrandIcon className="w-7 h-7 rounded-full border border-line-subtle bg-surface-2 object-cover" label="" />
              <img className="w-7 h-7 rounded-full border border-line-subtle object-cover" src={getAssetUrl('/images/stage2_softshed.png')} alt="" />
              <img className="w-7 h-7 rounded-full border border-line-subtle object-cover" src={getAssetUrl('/images/stage3_exoshell.png')} alt="" />
            </div>
            <p className="text-xs text-ink-muted">
              <span className="font-medium text-ink">{pitch.footer}</span> {pitch.footerNote}
            </p>
          </div>
        </section>

        {/* Form: first on phones, right half from 1024px */}
        <section className="order-1 lg:order-2 w-full lg:w-1/2 lg:min-h-dvh flex flex-col px-4 sm:px-8 lg:px-14 pt-3 pb-8 sm:pt-6 lg:py-12">
          <div className="w-full max-w-md mx-auto flex items-center justify-between lg:justify-end min-h-12">
            <div className="lg:hidden">
              <HeaderBrand onClick={() => navigate({ to: '/' })} logoSize="sm" />
            </div>
            {backHome}
          </div>

          <div className="w-full max-w-md mx-auto my-auto pt-4 sm:pt-8 lg:pt-0">
            {session.isPending ? (
              <div
                className="w-full p-5 sm:p-8 rounded-panel bg-surface-1 border border-line-subtle space-y-4"
                data-testid="auth-session-skeleton"
              >
                <HudGhostSkeleton variant="neutral" preset="heading" width="55%" height={28} className="mx-auto" />
                <HudGhostSkeleton variant="neutral" preset="text" width="70%" height={14} className="mx-auto" />
                <HudGhostSkeleton variant="neutral" preset="button" width="100%" height={44} />
                <HudGhostSkeleton variant="neutral" preset="button" width="100%" height={44} />
              </div>
            ) : (
              <div className="w-full p-5 sm:p-8 rounded-panel bg-surface-1 border border-line-subtle">
                <div className="text-center mb-6">
                  <GlowEmblem size={48} className="mb-4" />
                  <h2 className="text-xl sm:text-2xl font-semibold font-grotesk text-ink tracking-tight">
                    {title}
                  </h2>
                  {step === 'email' && !fromLink ? (
                    <p className="mt-1.5 text-sm text-ink-muted">{SIGN_IN_CODE_COPY.emailSubtitle}</p>
                  ) : null}
                </div>

                {search.invitedBy && step === 'email' && !fromLink && (
                  <p className="mb-4 rounded-control border border-line-subtle bg-cyan-soft p-3 text-sm text-ink-body">
                    Invited by <strong className="font-medium text-ink">{search.invitedBy}</strong>. After signing in or creating your account, you can send them a friend request.
                  </p>
                )}

                {isGoogleAuthEnabled() && step === 'email' && !fromLink && (
                  <div className="mb-5 space-y-5">
                    <HudButton variant="dark" size="lg" fullWidth onClick={handleGoogleSignIn} icon={<GoogleIcon />}>
                      Continue with Google
                    </HudButton>
                    <div className="flex items-center gap-3" aria-hidden="true">
                      <div className="h-px flex-1 bg-line-subtle" />
                      <span className="text-xs text-ink-muted">or</span>
                      <div className="h-px flex-1 bg-line-subtle" />
                    </div>
                  </div>
                )}

                {linkReady ? (
                  <EmailCodeForm
                    key={linkCode ? 'link' : 'form'}
                    intent={intent}
                    destination={defaultDestination}
                    linkEmail={linkCode ? search.email : null}
                    linkCode={linkCode}
                    externalError={error}
                    onStepChange={(next) => {
                      setStep(next)
                      setError(null)
                    }}
                    onSignedIn={handleCodeSignedIn}
                  />
                ) : null}
              </div>
            )}
          </div>
        </section>
      </main>

      <MainFooter />
    </div>
  )
}
