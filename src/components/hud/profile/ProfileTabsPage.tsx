import React, { Suspense, lazy } from 'react'
import { UserAvatar } from '@/components/UserAvatar'
import { CharacterOverlay } from '@/components/hud/CharacterOverlay'
import { BandSectionNav, type BandSection } from '@/components/hud/BandSectionNav'
import { HudWorkspaceGhost } from '@/components/hud/HudGhostSkeletons'
import { PendingBar } from '@/components/ui/PendingBar'
import { useAccountProfile } from '@/hooks/useAccountProfile'
import { usePendingFriendRequests } from '@/hooks/usePendingFriendRequests'
import { profilePageSection, type ProfilePageSection, type ProfilePageTab } from '@/lib/connections'
import { parseLobsterAvatarConfig } from '@/lib/lobster-avatar'
import { resolveMemberPublicName } from '@/lib/member-handle'

const LazyMemberProfilePage = lazy(() =>
  import('@/components/hud/member/MemberProfilePage').then((m) => ({ default: m.MemberProfilePage }))
)
const LazyActivityStreamPage = lazy(() =>
  import('@/components/hud/ActivityStreamPage').then((m) => ({ default: m.ActivityStreamPage }))
)
const LazyConnectionsPage = lazy(() =>
  import('@/components/hud/connections/ConnectionsPage').then((m) => ({ default: m.ConnectionsPage }))
)
const LazyMoltmatchPage = lazy(() =>
  import('@/components/hud/moltmatch/MoltmatchPage').then((m) => ({ default: m.MoltmatchPage }))
)

/** Each section and the tab its link opens, so the address always names a real tab. */
const SECTIONS: Array<{ id: ProfilePageSection; label: string; tab: ProfilePageTab | undefined }> = [
  { id: 'profile', label: 'Overview', tab: undefined },
  { id: 'activity', label: 'Activity', tab: 'activity' },
  { id: 'friends', label: 'Friends', tab: 'friends' },
  { id: 'requests', label: 'Requests', tab: 'requests' },
  { id: 'moltmatch', label: 'Moltmatch', tab: 'moltmatch' },
]

/** The profile area's section tabs (pass as the band's `sections`): Overview, Activity, Friends, Requests, Moltmatch. */
export function ProfileSectionNav({ current, requestCount = 0 }: { current: ProfilePageSection; requestCount?: number }) {
  const sections: BandSection<ProfilePageSection>[] = SECTIONS.map((section) => ({
    id: section.id,
    label: section.label,
    to: '/profile',
    search: { tab: section.tab },
    replace: true,
    badge: section.id === 'requests' ? requestCount : 0,
  }))
  return (
    <BandSectionNav
      label="Profile sections"
      sections={sections}
      current={current}
      className="[&_ul]:gap-3.5 sm:[&_ul]:gap-5"
    />
  )
}

function ProfileIdentityBand({ profileId, section }: { profileId: string; section: ProfilePageSection }) {
  const { profile } = useAccountProfile(profileId)
  const requestCount = usePendingFriendRequests(profileId)
  const [showCharacter, setShowCharacter] = React.useState(false)
  const closeCharacter = React.useCallback(() => setShowCharacter(false), [])
  const loading = profile === undefined
  const name = loading ? null : resolveMemberPublicName({ userId: profileId, handle: profile?.handle, larvaId: profile?.larvaId })
  const config = parseLobsterAvatarConfig(profile?.avatarConfig)

  return (
    <header className="hud-title-band has-sections space-y-2 border-b border-line-subtle bg-surface-2">
      <div className="hud-band-with-pill-space flex min-w-0 items-center gap-3 py-1 sm:gap-4" data-testid="profile-identity">
        {name ? (
          <button
            type="button"
            onClick={() => setShowCharacter(true)}
            aria-label={`View ${name}'s full character`}
            aria-haspopup="dialog"
            className="shrink-0 cursor-zoom-in rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <UserAvatar name={name} config={config} alt="" size="xl" />
          </button>
        ) : (
          <UserAvatar pending alt="Loading your portrait" size="xl" />
        )}
        <div className="min-w-0 space-y-1">
          <h1 id="member-name" className="wrap-anywhere font-grotesk text-xl font-medium tracking-tight text-ink sm:text-2xl">
            {name ?? <PendingBar label="Loading your name" width="14ch" />}
          </h1>
          {profile?.handle && profile.larvaId && name !== profile.larvaId ? (
            <p className="text-xs text-ink-muted">{profile.larvaId}</p>
          ) : null}
        </div>
      </div>
      <ProfileSectionNav current={section} requestCount={requestCount} />
      {name ? <CharacterOverlay name={name} config={config} isOpen={showCharacter} onClose={closeCharacter} /> : null}
    </header>
  )
}

/**
 * Your own profile page: the profile itself, your full activity feed, your
 * friends with member search, and friend requests.
 */
export function ProfileTabsPage({
  profileId,
  tab,
  onTabChange,
}: {
  profileId: string
  tab?: ProfilePageTab
  onTabChange: (tab: ProfilePageTab) => void
}) {
  const section = profilePageSection(tab)

  return (
    <div className="space-y-2 sm:space-y-4 lg:space-y-5">
      <ProfileIdentityBand profileId={profileId} section={section} />
      <Suspense fallback={<HudWorkspaceGhost />}>
        {section === 'profile' ? (
          <LazyMemberProfilePage profileId={profileId} identityInHeader />
        ) : section === 'activity' ? (
          <LazyActivityStreamPage />
        ) : section === 'friends' ? (
          <LazyConnectionsPage view="friends" tab="friends" />
        ) : section === 'moltmatch' ? (
          <LazyMoltmatchPage />
        ) : (
          <LazyConnectionsPage
            view="requests"
            tab={tab === 'sent' ? 'sent' : 'incoming'}
            onTabChange={(next) => onTabChange(next === 'incoming' ? 'requests' : next)}
          />
        )}
      </Suspense>
    </div>
  )
}
