import React, { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { PublicHeader } from '@/components/PublicHeader'
import { HomeHero } from '@/components/HomeHero'
import { HomeFaq, HomeFinalCta, HomeQuiz, HomeRoutine, HomeStages, HomeIdea, HomeCommunity } from '@/components/home/HomeSections'
import { MainFooter } from '@/components/MainFooter'
import { ShellCompanion } from '@/components/home/hero-particles/ShellCompanion'
import { useDeferredStylesheet } from '@/hooks/useDeferredStylesheet'
import '@/styles/pbr-textures.css'

const AuthModal = React.lazy(() => import('@/components/AuthModal').then((m) => ({ default: m.AuthModal })))
const MoltmaxGuideModal = React.lazy(() => import('@/components/guide/MoltmaxGuideModal').then((m) => ({ default: m.MoltmaxGuideModal })))

function loadLandingCrtStyles() {
  return import('@/styles/crt.css')
}

export const LandingPage: React.FC = () => {
  const navigate = useNavigate()
  const onNavigate = (path: string) => navigate({ to: path })
  useDeferredStylesheet(loadLandingCrtStyles)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false)

  const openAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode)
    setIsAuthModalOpen(true)
  }

  const sectionProps = { onNavigate, onOpenAuth: openAuth }

  return (
    <div className="min-h-dvh bg-abyss text-ink-body font-sans selection:bg-cyan-glow/30 selection:text-ink flex flex-col overflow-x-clip">
      {isAuthModalOpen && (
        <React.Suspense fallback={null}>
          <AuthModal
            isOpen={isAuthModalOpen}
            initialMode={authMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={() => onNavigate('/dashboard')}
          />
        </React.Suspense>
      )}

      <PublicHeader activePage="home" onOpenAuth={openAuth} />

      <HomeHero {...sectionProps} />

      <main className="flex-1 w-full relative isolate">
        {/* The hero's moonlight carried down the page, fading with depth (one light, see .lit-surface). */}
        <div aria-hidden="true" className="public-moonlight pointer-events-none absolute inset-0 -z-20" />
        <HomeQuiz />
        <HomeRoutine onOpenGuide={() => setIsGuideModalOpen(true)} />
        <HomeStages />
        <HomeIdea />
        <HomeCommunity />
        <HomeFaq />
        <HomeFinalCta {...sectionProps} />
      </main>

      <MainFooter />

      <ShellCompanion />

      {isGuideModalOpen && (
        <React.Suspense fallback={null}>
          <MoltmaxGuideModal
            isOpen={isGuideModalOpen}
            onClose={() => setIsGuideModalOpen(false)}
            source="homepage_routine"
            onOpenAuthSignup={() => openAuth('signup')}
          />
        </React.Suspense>
      )}
    </div>
  )
}
