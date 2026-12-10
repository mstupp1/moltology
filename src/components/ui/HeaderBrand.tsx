import React from 'react'
import { BrandIcon } from './BrandMark'

export const BRAND_TAGLINE = 'The Synaptic Path'

export interface HeaderBrandProps {
  brandTitle?: string
  /** Line under the title. Defaults to the tagline lockup; pass null to hide it. */
  subtext?: string | null
  isCollapsed?: boolean
  onClick?: () => void
  className?: string
  collapsedEmblemClassName?: string
  /** lg: the public site header (20px phone, 26px from 1024px). */
  logoSize?: 'sm' | 'md' | 'lg'
  badge?: React.ReactNode
}

export const HeaderBrand: React.FC<HeaderBrandProps> = ({
  brandTitle = 'Moltology',
  subtext = BRAND_TAGLINE,
  isCollapsed = false,
  onClick,
  className = '',
  collapsedEmblemClassName,
  logoSize = 'md',
  badge,
}) => {
  const sizeClasses =
    logoSize === 'sm'
      ? 'w-6 h-6 sm:w-7 sm:h-7'
      : logoSize === 'lg'
        ? 'w-9 h-9 lg:w-[42px] lg:h-[42px]'
        : 'w-8 h-8 sm:w-9 sm:h-9'
  const titleSizeClasses =
    logoSize === 'sm' ? 'text-base' : logoSize === 'lg' ? 'text-[20px] lg:text-[26px]' : 'text-lg sm:text-[22px]'
  const isTagline = subtext === BRAND_TAGLINE
  const emblemSize = (isCollapsed && collapsedEmblemClassName) || sizeClasses
  const brandContent = (
    <>
      {/* Emblem Logo */}
      <div className={`${emblemSize} flex items-center justify-center shrink-0`}>
        <BrandIcon className="w-full h-full shrink-0" />
      </div>

      {/* Brand Title & Subtext */}
      {!isCollapsed && (
        <div
          className={`min-w-0 animate-in fade-in slide-in-from-left-2 duration-300 motion-reduce:animate-none ${
            isTagline ? `brand-lockup ${titleSizeClasses}` : 'overflow-hidden whitespace-nowrap'
          }`}
        >
          <div
            className={`font-grotesk font-semibold ${isTagline ? '' : titleSizeClasses} tracking-tight flex items-center gap-2 transition-all duration-300 leading-none text-ink group-hover:text-white`}
          >
            <span>{brandTitle}</span>
          </div>
          {subtext && isTagline && (
            <div className="brand-lockup-caption text-ink-muted">
              <span className="sr-only">{subtext}</span>
              {/* Letters spread across the title's width so the two lines read as one block. */}
              <span aria-hidden="true" className="brand-lockup-letters">
                {Array.from(subtext.toUpperCase()).map((char, index) =>
                  char === ' ' ? (
                    <span key={index} className="brand-lockup-gap" />
                  ) : (
                    <span key={index}>{char}</span>
                  )
                )}
              </span>
            </div>
          )}
          {subtext && !isTagline && (
            <div
              className="eyebrow truncate mt-0.5"
            >
              <span>{subtext}</span>
            </div>
          )}
        </div>
      )}
    </>
  )

  if (badge) {
    const BrandTrigger = onClick ? 'button' : 'div'
    return (
      <div
        className={`inline-flex items-center gap-2.5 shrink-0 select-none max-w-full overflow-hidden text-left ${className}`}
      >
        <BrandTrigger
          {...(onClick ? { type: 'button' as const, onClick } : {})}
          className={`inline-flex items-center gap-2.5 sm:gap-3 group shrink-0 select-none max-w-full overflow-hidden text-left ${
            onClick
              ? 'cursor-pointer rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'
              : ''
          }`}
        >
          {brandContent}
        </BrandTrigger>

        {!isCollapsed && (
          <div data-header-badge="true" className="shrink-0 flex items-center">
            {badge}
          </div>
        )}
      </div>
    )
  }

  const Container = onClick ? 'button' : 'div'
  return (
    <Container
      {...(onClick ? { type: 'button' as const } : {})}
      onClick={onClick}
      className={`inline-flex items-center gap-2.5 sm:gap-3 group shrink-0 select-none max-w-full overflow-hidden text-left ${
        onClick
          ? 'cursor-pointer rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'
          : ''
      } ${className}`}
    >
      {brandContent}
    </Container>
  )
}
