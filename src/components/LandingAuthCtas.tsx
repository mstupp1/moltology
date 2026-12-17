/**
 * Session-aware CTA clusters for the landing page.
 * The header already reads the session. Render actions as soon as it resolves.
 */
import React from 'react'
import { ArrowRight, Cpu } from 'lucide-react'
import { BenthicCTAButton } from '@/components/hud/BenthicCTAButton'
import { LandingAuthCtaSkeleton, type LandingAuthCtaVariant } from '@/components/LandingAuthCtaSkeleton'
import { useAuthSession } from '@/hooks/useAuthSession'

export type { LandingAuthCtaVariant }

export interface LandingAuthCtasProps {
  variant: LandingAuthCtaVariant
  onNavigate: (path: string) => void
  onOpenAuth: (mode: 'login' | 'signup') => void
}

/**
 * Members get one way back to their dashboard. Guests get the same pair everywhere on the page:
 * join free, or look around the demo first.
 */
export function LandingAuthCtas({ variant, onNavigate, onOpenAuth }: LandingAuthCtasProps) {
  const buttonClass = variant === 'hero'
    ? 'w-full sm:w-auto min-h-[50px] sm:min-h-[54px] text-ui sm:text-sm px-3 sm:px-8'
    : 'w-full sm:w-auto min-h-[50px] sm:min-h-[54px] text-xs sm:text-sm px-6 sm:px-8'
  const iconClass = variant === 'hero' ? 'hidden sm:block size-4 shrink-0' : 'size-4 sm:size-4.5 shrink-0'
  const session = useAuthSession()
  const user = session.user

  if (user) {
    return (
      <BenthicCTAButton
        size="lg"
        variant="cyan"
        containerClassName="w-full sm:w-auto"
        className={buttonClass}
        onClick={() => onNavigate('/dashboard')}
      >
        <span className="flex items-center justify-center gap-2.5 leading-none">
          <Cpu className={iconClass} />
          <span>Enter dashboard</span>
          <ArrowRight className={iconClass} />
        </span>
      </BenthicCTAButton>
    )
  }

  if (session.isPending) return <LandingAuthCtaSkeleton variant={variant} />

  return (
    <>
      <BenthicCTAButton
        size="lg"
        variant="cyan"
        containerClassName="w-full sm:w-auto"
        className={buttonClass}
        onClick={() => onOpenAuth('signup')}
      >
        <span className="flex items-center justify-center gap-2.5 leading-none">
          <span>Join free</span>
          <ArrowRight className={iconClass} />
        </span>
      </BenthicCTAButton>
      <BenthicCTAButton
        size="lg"
        variant="dark"
        containerClassName="w-full sm:w-auto"
        className={buttonClass}
        onClick={() => onNavigate('/dashboard')}
      >
        <span className="flex items-center justify-center gap-2.5 leading-none">
          <Cpu className={iconClass} />
          <span>Try the demo</span>
        </span>
      </BenthicCTAButton>
    </>
  )
}
