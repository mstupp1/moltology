import { useOptionalToast } from '@/components/ui/ToastProvider'
import React, { useState, useEffect } from 'react'
import { BrandIcon } from '@/components/ui/BrandMark'
import { GlowEmblem } from '@/components/ui/GlowEmblem'
import { useNavigate } from '@tanstack/react-router'
import { Activity, Cpu, CheckCircle2, ArrowLeft } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { isGoogleAuthEnabled } from '@/lib/auth-config'
import { useAuthSession } from '@/hooks/useAuthSession'
import { abandonOAuthPendingIfCallbackError, startGoogleSignIn } from '@/lib/auth-session'
import { mapOAuthCallbackError } from '@/lib/auth-oauth-errors'
import { takePendingSignup } from '@/lib/auth-email-verification'
import { SIGN_IN_CODE_COPY, readSignInCodeFromHash } from '@/lib/auth-sign-in-code'
import type { AuthSearch } from '@/lib/auth-search'
import '@/styles/crt.css'
import { getAuthJWTToken } from '@/lib/jwt'
import { getUserProfileFn } from '@/lib/server/api'
import { getAssetUrl } from '@/lib/assets'
import { MainFooter } from '@/components/MainFooter'
import { HudCard, HudButton, HeaderBrand } from '@/components/ui'
import { HudGhostSkeleton } from '@/components/ui/HudGhostLoader'
import { EmailCodeForm, type EmailCodeSignedIn } from '@/components/auth/EmailCodeForm'
import { GoogleIcon } from '@/components/auth/GoogleIcon'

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

  return (
    <div className="min-h-screen bg-abyss text-ink-body font-sans flex flex-col justify-between selection:bg-cyan-glow selection:text-abyss">
      {/* Main Full-Height 50/50 Split Screen */}
      <main className="relative flex-1 flex flex-col lg:flex-row w-full">
        
        {/* Left Half: Mobile-Optimized Full-Bleed Image Panel & HeaderBrand */}
        <div className="relative w-full lg:w-1/2 min-h-0 lg:min-h-screen flex flex-col justify-between p-5 sm:p-8 lg:p-16 overflow-hidden border-b lg:border-b-0 lg:border-r border-line-subtle bg-abyss">
          {/* Full-Bleed Background Image */}
          <img
            src={getAssetUrl('/images/benthic_abyss_hero.jpg')}
            alt="The Synaptic Path - Benthic Sanctuary"
            fetchPriority="high"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40 mix-blend-luminosity scale-105"
          />
          {/* Ambient Benthic Gradient Overlays */}
          <div className="absolute inset-0 bg-gradient-to-t from-abyss via-abyss/85 to-abyss/50" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-abyss/30 to-abyss/85" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_25%_25%,rgba(0,195,255,0.18),transparent_65%)]" />

          {/* Top Brand Identity & Headlines */}
          <div className="relative z-10 space-y-4 sm:space-y-6 max-w-xl">
            {/* Shared Header Brand Component Linking Back to Home */}
            <div className="pt-1 sm:pt-2">
              <HeaderBrand
                onClick={() => navigate({ to: '/' })}
                logoSize="md"
                className="hover:opacity-90 transition-opacity"
              />
            </div>

            {/* Main Headline */}
            <div className="space-y-2.5 sm:space-y-3 pt-1 sm:pt-2">
              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-semibold font-grotesk text-ink tracking-tight leading-[1.15]">
                Leave the noise at the surface. <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-teal-200 to-white">
                  Build a shell that holds.
                </span>
              </h1>
              <p className="text-xs sm:text-base text-ink-body leading-relaxed font-sans">
                Create a free account to track your daily routine, talk with the Oracle, and join a community that remembers everyone starts soft.
              </p>
            </div>
          </div>

          {/* Middle: Prominent & Larger Value Propositions */}
          <div className="relative z-10 my-6 sm:my-8 space-y-3 sm:space-y-4 max-w-xl">
            <div className="flex items-start gap-3 sm:gap-4 p-3.5 sm:p-5 rounded-card bg-surface-1/80 hud-sheen border border-line-subtle backdrop-blur-md transition-all hover:border-line hover:bg-surface-2/80 shadow-sheen-inset">
              <div className="p-2 sm:p-3 rounded-control bg-cyan-soft border border-line-subtle text-cyan-glow shrink-0">
                <Activity className="w-4 h-4 sm:w-6 sm:h-6" />
              </div>
              <div className="space-y-0.5 sm:space-y-1">
                <h2 className="eyebrow sm:text-base">
                  Daily routine and streaks
                </h2>
                <p className="text-2xs sm:text-sm text-ink-body font-sans leading-relaxed">
                  Eight small daily practices that keep your focus steady, even on busy weeks.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 sm:gap-4 p-3.5 sm:p-5 rounded-card bg-surface-1/80 hud-sheen border border-line-subtle backdrop-blur-md transition-all hover:border-line hover:bg-surface-2/80 shadow-sheen-inset">
              <div className="p-2 sm:p-3 rounded-control bg-cyan-soft border border-line-subtle text-cyan-glow shrink-0">
                <Cpu className="w-4 h-4 sm:w-6 sm:h-6" />
              </div>
              <div className="space-y-0.5 sm:space-y-1">
                <h2 className="eyebrow sm:text-base">
                  The Synaptic Oracle
                </h2>
                <p className="text-2xs sm:text-sm text-ink-body font-sans leading-relaxed">
                  A calm guide for planning your day, getting unstuck, and talking through the Codex.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 sm:gap-4 p-3.5 sm:p-5 rounded-card bg-surface-1/80 hud-sheen border border-line-subtle backdrop-blur-md transition-all hover:border-line hover:bg-surface-2/80 shadow-sheen-inset">
              <div className="p-2 sm:p-3 rounded-control bg-cyan-soft border border-line-subtle text-cyan-glow shrink-0">
                <CheckCircle2 className="w-4 h-4 sm:w-6 sm:h-6" />
              </div>
              <div className="space-y-0.5 sm:space-y-1">
                <h2 className="eyebrow sm:text-base">
                  Everything saved in one place
                </h2>
                <p className="text-2xs sm:text-sm text-ink-body font-sans leading-relaxed">
                  Your progress, audit readings, saved character, and conversations stay with your account.
                </p>
              </div>
            </div>
          </div>

          {/* Bottom: Warm ground line */}
          <div className="relative z-10 pt-3 sm:pt-4 border-t border-line-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 max-w-xl">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="flex -space-x-2">
                <BrandIcon className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-line object-cover" label="Ascendant 1" />
                <img className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-line object-cover" src={getAssetUrl('/images/stage2_softshed.png')} alt="Ascendant 2" />
                <img className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-line object-cover" src={getAssetUrl('/images/stage3_exoshell.png')} alt="Ascendant 3" />
              </div>
              <div className="text-2xs sm:text-xs">
                <p className="text-ink font-semibold font-grotesk">Free to join. No card needed.</p>
              </div>
            </div>

            <div className="text-2xs sm:text-xs text-ink-body italic max-w-xs font-sans">
              Everyone down here started soft. Bring one habit you are ready to drop.
            </div>
          </div>
        </div>

        {/* Right Half: Greenish Scanline Backdrop + Responsive Form Card */}
        <div className="relative w-full lg:w-1/2 min-h-0 lg:min-h-screen flex flex-col items-center justify-center p-4 sm:p-8 lg:p-14 py-8 sm:py-12 bg-abyss overflow-hidden">
          {/* Ambient Greenish CRT Scanlines & Glow Overlay from Homepage */}
          <div className="absolute inset-0 bg-benthic-vignette pointer-events-none z-0 opacity-70" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,195,255,0.14)_0%,transparent_75%)] pointer-events-none z-0" />
          <div className="absolute inset-0 bg-sacred-grid pointer-events-none z-0 opacity-20" />
          <div className="absolute inset-0 crt-scanlines pointer-events-none z-0 opacity-35 sm:opacity-45" />

          {/* Quick Back-to-Home Top Right Control */}
          <div className="w-full max-w-md mb-3 sm:mb-4 flex justify-end items-center z-10">
            <button
              type="button"
              onClick={() => navigate({ to: '/' })}
              className="inline-flex items-center gap-1.5 rounded-control text-xs text-ink-muted hover:text-ink transition-colors font-sans cursor-pointer py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </button>
          </div>

          <div className="w-full max-w-md my-auto relative z-10">
            {session.isPending ? (
              <HudCard
                variant="teal"
                className="relative w-full p-5 sm:p-8 rounded-panel bg-surface-1 border-line-subtle shadow-[0_20px_60px_rgba(0,0,0,0.5)] space-y-4"
                data-testid="auth-session-skeleton"
              >
                <HudGhostSkeleton variant="cyan" preset="heading" width="55%" height={28} className="mx-auto" />
                <HudGhostSkeleton variant="neutral" preset="text" width="70%" height={14} className="mx-auto" />
                <HudGhostSkeleton variant="neutral" preset="button" width="100%" height={44} />
                <HudGhostSkeleton variant="cyan" preset="button" width="100%" height={44} />
              </HudCard>
            ) : (
              <HudCard
                variant="teal"
                className="relative w-full p-5 sm:p-8 rounded-panel bg-surface-1 border-line-subtle shadow-[0_20px_60px_rgba(0,0,0,0.5)]"
              >
              {/* Header */}
              <div className="text-center mb-5 sm:mb-6">
                <GlowEmblem size={56} className="mb-4 sm:mb-5" />
                <h2 className="text-xl sm:text-2xl font-semibold font-grotesk text-ink tracking-tight">
                  {title}
                </h2>
                {step === 'email' && !fromLink ? (
                  <p className="eyebrow mt-1">{SIGN_IN_CODE_COPY.emailSubtitle}</p>
                ) : null}
              </div>

              {search.invitedBy && step === 'email' && !fromLink && (
                <p className="mb-4 rounded-control border border-cyan-glow/30 bg-cyan-soft p-3 text-sm text-ink-body">
                  Invited by <strong>{search.invitedBy}</strong>. After signing in or creating your account, you can send them a friend request.
                </p>
              )}

              {/* Google OAuth Option */}
              {isGoogleAuthEnabled() && step === 'email' && !fromLink && (
              <div className="mb-5 space-y-4">
                <HudButton
                  variant="dark"
                  fullWidth
                  onClick={handleGoogleSignIn}
                  icon={<GoogleIcon />}
                >
                  Continue with Google
                </HudButton>

                {/* Standard Centered OR Divider */}
                <div className="relative flex items-center justify-center my-3">
                  <div className="border-t border-line-subtle w-full" />
                  <span className="bg-surface-1 px-3 text-xs text-ink-muted font-semibold absolute">
                    OR
                  </span>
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
              </HudCard>
            )}

            {/* Landing Page Trust Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-2xs text-ink-muted text-center">
              <span>✓ Free account</span>
              <span className="hidden sm:inline">·</span>
              <span>✓ Daily routine &amp; Oracle</span>
              <span className="hidden sm:inline">·</span>
              <span>✓ Leave any time</span>
            </div>
          </div>
        </div>

      </main>

      {/* Main Footer */}
      <MainFooter />
    </div>
  )
}


