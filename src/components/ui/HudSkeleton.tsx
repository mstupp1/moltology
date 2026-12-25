import React from 'react'
import { cn } from '@/lib/utils'

export interface HudSkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'cyan' | 'crimson' | 'neutral'
  width?: string | number
  height?: string | number
}

export const HudSkeleton = React.forwardRef<HTMLDivElement, HudSkeletonProps>(
  (
    {
      variant = 'cyan',
      width,
      height,
      className = '',
      style,
      ...props
    },
    ref
  ) => {
    const variantStyles = {
      cyan: 'bg-surface-2 border border-line-subtle',
      crimson: 'bg-surface-crimson border border-crimson-aggro/20',
      neutral: 'bg-surface-2 border border-line-subtle/60',
    }[variant]

    const inlineStyles: React.CSSProperties = {
      width: width !== undefined ? (typeof width === 'number' ? `${width}px` : width) : undefined,
      height: height !== undefined ? (typeof height === 'number' ? `${height}px` : height) : undefined,
      ...style,
    }

    return (
      <div
        ref={ref}
        style={inlineStyles}
        className={cn(
          'relative rounded-control animate-pulse motion-reduce:animate-none overflow-hidden select-none',
          variantStyles,
          className
        )}
        {...props}
      />
    )
  }
)

HudSkeleton.displayName = 'HudSkeleton'
