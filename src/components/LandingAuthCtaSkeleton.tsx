import React from 'react'

export type LandingAuthCtaVariant = 'hero' | 'bottom'

export function LandingAuthCtaSkeleton({ variant }: { variant: LandingAuthCtaVariant }) {
  return (
    <div
      className={`flex sm:flex-row gap-3 sm:gap-4 w-full sm:w-auto ${variant === 'hero' ? 'flex-row' : 'flex-col'}`}
      data-testid={`${variant}-auth-skeleton`}
    >
      <div className="w-full flex-1 sm:flex-none sm:w-44 min-h-[50px] sm:min-h-[54px] rounded-control bg-surface-1 border border-line-subtle motion-safe:animate-pulse" />
      <div className="w-full flex-1 sm:flex-none sm:w-48 min-h-[50px] sm:min-h-[54px] rounded-control bg-surface-1 border border-line-subtle motion-safe:animate-pulse" />
    </div>
  )
}
