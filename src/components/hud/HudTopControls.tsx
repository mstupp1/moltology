import React from 'react'
import { Search, UserPlus } from 'lucide-react'
import { BrandIcon } from '@/components/ui/BrandMark'
import { HudGhostSkeleton } from '@/components/ui/HudGhostLoader'
import { type UserAvatarMenuProps } from '../UserAvatarMenu'
import { AccountHub } from './AccountHub'
import { XP_RING_GEOMETRY } from './XpRing'
import { HUDTaskBar } from './HUDTaskBar'
import { NotificationsBell } from './NotificationsBell'

const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

export interface HudTopControlsProps {
  variant: 'phone' | 'desktop'
  user: UserAvatarMenuProps['user'] | null
  userRole?: string | null
  displayName?: string | null
  isSessionPending: boolean
  /** Waiting friend requests, shown on the Profile link in the account menu. */
  pendingFriendRequests?: number
  onNavigate: (path: string) => void
  onSignUp: () => void
}

function openSearch() {
  window.dispatchEvent(new CustomEvent('open-command-palette'))
}

/**
 * Search, notifications and account controls share the same order on desktop and phone.
 * The phone bar also links back to the public homepage through the emblem.
 */
export function HudTopControls({
  variant,
  user,
  userRole,
  displayName,
  isSessionPending,
  pendingFriendRequests = 0,
  onNavigate,
  onSignUp,
}: HudTopControlsProps) {
  const ring = XP_RING_GEOMETRY
  // Members: one portrait medallion (XP ring + today's task notches) that opens account and tasks.
  // Guests: today's tasks keep their own button next to Sign up.
  const account = isSessionPending ? (
    <span
      className="flex items-center justify-center"
      style={{ width: ring.box, height: ring.box }}
      data-testid="top-controls-auth-skeleton"
    >
      <HudGhostSkeleton variant="neutral" preset="avatar" width={ring.portrait} height={ring.portrait} />
    </span>
  ) : user ? (
    <AccountHub
      variant={variant}
      user={user}
      userRole={userRole}
      displayName={displayName}
      pendingFriendRequests={pendingFriendRequests}
      onNavigate={onNavigate}
    />
  ) : (
    <button
      type="button"
      onClick={onSignUp}
      aria-label="Sign up"
      title="Sign up"
      className={`h-9 px-3 mx-1 inline-flex items-center gap-1.5 rounded-full bg-cyan-glow text-abyss text-xs font-semibold hover:bg-cyan-hover transition-colors active:scale-95 ${focusRing}`}
    >
      <UserPlus className="w-4 h-4" aria-hidden="true" />
      <span>Sign up</span>
    </button>
  )

  // The medallion has a solid disc so page content stays clear of the portrait's rings.
  const medallion = Boolean(user) || isSessionPending
  const medallionLayer = medallion ? (
    <span
      data-testid="top-controls-medallion"
      className="relative shrink-0 flex rounded-full bg-surface-1 border border-line-subtle shadow-menu"
    >
      {account}
    </span>
  ) : null

  const controls = (
    <>
      <button
        type="button"
        onClick={openSearch}
        aria-label="Search"
        title="Search pages and members"
        className={`size-[44px] inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors active:scale-95 shrink-0 ${focusRing}`}
      >
        <Search size={18} aria-hidden="true" />
      </button>
      <NotificationsBell variant="header" />
      {!user && !isSessionPending && <HUDTaskBar variant="header" />}
      {!medallion && account}
    </>
  )

  const isPhone = variant === 'phone'
  return (
    <div
      data-testid="top-controls"
      className={`flex items-center font-sans ${isPhone ? 'justify-between gap-2 w-full min-w-0' : ''}`}
    >
      {isPhone && (
        <button
          type="button"
          onClick={() => onNavigate('/')}
          aria-label="Moltology home"
          title="Moltology home"
          className={`size-[44px] shrink-0 inline-flex items-center justify-center rounded-full hover:bg-surface-2 transition-colors active:scale-95 ${focusRing}`}
        >
          <BrandIcon className="size-[var(--top-bar-emblem-size)]" />
        </button>
      )}
      <div className={`flex items-center gap-0.5 shrink-0 ${isPhone ? '-mr-1.5' : ''}`}>
        {controls}
        {medallionLayer}
      </div>
    </div>
  )
}
