import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GearIcon } from '../avatar3d/GearIcon'
import { gearStill } from '@/lib/avatar3d-gear-icon'
import { LocalTime } from '@/components/ui/LocalTime'
import { Link, useNavigate } from '@tanstack/react-router'
import { Calendar, Shell, UserPlus } from 'lucide-react'
import { LobsterAvatarFullBody } from '@/components/hud/LobsterAvatarFullBody'
import { LobsterAvatarPortrait } from '@/components/hud/LobsterAvatarPortrait'
import { CharacterOverlay } from '@/components/hud/CharacterOverlay'
import { BonusList, VectorSheetPanel } from '@/components/hud/chassis/VectorSheetPanel'
import { PremiumBadge } from '@/components/hud/PremiumBadge'
import { RankCrest, RankRecordChip } from '@/components/leaderboard/RankCrest'
import { FriendRequestButton } from './FriendRequestButton'
import { PokeButton } from './PokeButton'
import { ProfileLinkButton } from './ProfileLinkButton'
import { AuthModal } from '@/components/AuthModal'
import { HudButton } from '@/components/ui/HudButton'
import { HudWorkspaceGhost } from '@/components/hud/HudGhostSkeletons'
import { getAuthJWTToken } from '@/lib/jwt'
import { cn } from '@/lib/utils'
import { reactAvatars } from '@/lib/avatar3d-events'
import { getPublicProfileFn, getMemberLoadoutFn } from '@/lib/server/api'
import type { PublicProfileView } from '@/lib/connections'
import { useAuthSession } from '@/hooks/useAuthSession'
import { accountKeys, useAppQuery, useAppQueryClient } from '@/lib/query/account'
import { FRESH } from '@/lib/query/content'
import {
  EQUIP_SLOT_IDS,
  EQUIP_SLOT_LABELS,
  RARITY_STYLES,
  gearBonuses,
  type CatalogRef,
  type EquipSlotId,
  type GearItemState,
  type LoadoutTotals,
} from '@/lib/chassis-loadout'
import { buildVectorSheet, emptyVectors, formatBonus, resolveVectorBase, type VectorBase } from '@/lib/vectors'
import {
  parseLobsterAvatarConfig,
  type LobsterAvatarConfig,
} from '@/lib/lobster-avatar'
import { resolveMemberDossierRedirect } from '@/lib/member-handle'

export interface MemberProfilePageProps {
  profileId: string
  /** Public `/member/$profileId` only. `/profile` stays the signed-in self dossier. */
  canonicalizePath?: boolean
  /** The profile opens the page (no header band above it), so its hero becomes the band. */
  opensPage?: boolean
  /** The signed-in Profile layout already shows the portrait and member name. */
  identityInHeader?: boolean
}

type MemberLoadout = {
  catalog: CatalogRef[]
  items: GearItemState[]
  totals: LoadoutTotals
  vectorBase?: VectorBase
}

export const MemberProfilePage: React.FC<MemberProfilePageProps> = ({
  profileId,
  canonicalizePath = false,
  opensPage = false,
  identityInHeader = false,
}) => {
  const navigate = useNavigate()
  const session = useAuthSession()
  const queryClient = useAppQueryClient()
  const profileKey = accountKeys.memberProfile(session.userId ?? null, profileId)
  // Kept between visits; friend actions invalidate it (see invalidateConnections).
  const dossier = useAppQuery<{ profile: PublicProfileView; loadout: MemberLoadout | null }>({
    queryKey: profileKey,
    queryFn: async () => {
      const token = await getAuthJWTToken()
      const [nextProfile, nextLoadout] = await Promise.all([
        getPublicProfileFn({ data: { profileId, token: token ?? undefined } }),
        getMemberLoadoutFn({ data: { profileId, token: token ?? undefined } }),
      ])
      if (!nextProfile) throw new Error('Member not found.')
      return { profile: nextProfile, loadout: nextLoadout }
    },
    // Dossiers are public; a signed-in viewer's token only adds the friend relationship.
    enabled: !session.isPending,
    staleTime: FRESH.panel,
    retry: false,
  })
  const profile = dossier.data?.profile ?? null
  const loadout = dossier.data?.loadout ?? null
  const error = dossier.error ? dossier.error.message || 'Could not load this profile.' : null
  const loaded = dossier.isSuccess || dossier.isError
  const setProfile = (update: (prev: PublicProfileView | null) => PublicProfileView | null) => {
    queryClient.setQueryData<{ profile: PublicProfileView; loadout: MemberLoadout | null }>(profileKey, (prev) => {
      if (!prev) return prev
      const next = update(prev.profile)
      return next ? { ...prev, profile: next } : prev
    })
  }
  const [showCharacter, setShowCharacter] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  // The portrait jolts once per poke; re-adding the class restarts the animation.
  const portraitRef = useRef<HTMLButtonElement>(null)
  const joltPortrait = useCallback(() => {
    const el = portraitRef.current
    if (!el) return
    el.classList.remove('poke-jolt')
    void el.offsetWidth
    el.classList.add('poke-jolt')
  }, [])
  const closeCharacter = useCallback(() => setShowCharacter(false), [])

  useEffect(() => {
    if (!canonicalizePath || !profile) return
    const dest = resolveMemberDossierRedirect(profileId, profile)
    if (!dest) return
    void navigate({
      to: '/member/$profileId',
      params: { profileId: dest },
      replace: true,
    })
  }, [canonicalizePath, navigate, profile, profileId])

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogRef>()
    for (const item of loadout?.catalog ?? []) map.set(item.id, item)
    return map
  }, [loadout])

  const effectiveAvatarConfig = useMemo((): LobsterAvatarConfig | undefined => {
    if (!profile) return undefined
    const parsed = parseLobsterAvatarConfig(profile.avatarConfig)
    if (parsed?.seed) return parsed

    return undefined
  }, [profile])

  if (!loaded) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading member profile.</span>
        <HudWorkspaceGhost />
      </div>
    )
  }

  if (error || !profile) {
    return (
      <div className="space-y-2 sm:space-y-4 lg:space-y-5 font-sans relative">
        <div className="rounded-card p-5 border border-crimson-aggro/40 bg-surface-crimson hud-sheen text-crimson-text">
          {identityInHeader ? (
            <h2 className="font-grotesk text-sm font-semibold">Profile unavailable</h2>
          ) : (
            <h1 className="font-grotesk text-sm font-semibold">Profile unavailable</h1>
          )}
          <p className="text-xs mt-2 text-ink-muted">{error || 'Member not found.'}</p>
          <Link to="/profile" search={{ tab: 'friends' }} className="inline-block mt-4 text-xs text-cyan-glow underline rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow">
            Back to friends
          </Link>
        </div>
      </div>
    )
  }


  const sheet = buildVectorSheet(
    loadout?.vectorBase ?? resolveVectorBase(null, profile.id),
    loadout?.totals ?? emptyVectors(),
  )
  const isSelf = profile.relationship === 'self'
  const worn = loadout?.items.filter((i) => i.equippedSlot) ?? []
  const auditTaken = sheet.source === 'audit' && profile.moltmax?.score != null

  return (
    <div className={cn('space-y-2 sm:space-y-4 lg:space-y-5 font-sans relative', opensPage && 'hud-page-hero-top')}>
      <section
        aria-labelledby={identityInHeader ? undefined : 'member-name'}
        aria-label={identityInHeader ? 'Profile overview' : undefined}
        className={cn(
          opensPage && 'hud-band-hero',
          identityInHeader && 'hud-band-hero hud-band-hero-joined',
          'relative overflow-hidden rounded-card border border-line-subtle bg-surface-1 shadow-sheen-inset',
        )}
      >
        {/* Quiet depth light behind the portrait; no motion. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(0,195,255,0.14),transparent_55%)]"
        />
        <div className="relative p-4 sm:p-5 lg:p-6 space-y-5">
          <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6 sm:text-left', !identityInHeader && 'items-center text-center')}>
            {!identityInHeader && (
              <button
                ref={portraitRef}
                type="button"
                onClick={() => setShowCharacter(true)}
                aria-label={`View ${profile.displayName}'s full character`}
                aria-haspopup="dialog"
                className="shrink-0 rounded-card bg-abyss/80 p-1.5 ring-1 ring-line cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-glow"
              >
                <LobsterAvatarPortrait
                  config={effectiveAvatarConfig}
                  className="w-28 h-28 sm:w-36 sm:h-36"
                  size={256}
                  interactive
                />
              </button>
            )}
            {session.isGuest && (
              <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} initialMode="signup" />
            )}
            <CharacterOverlay
              isOpen={showCharacter}
              onClose={closeCharacter}
              config={effectiveAvatarConfig}
              name={profile.displayName}
            />
            <div className="min-w-0 flex-1 w-full space-y-3">
              <div>
                <div className="min-w-0 space-y-1.5">
                  {!identityInHeader && (
                    <h1
                      id="member-name"
                      className="font-grotesk text-2xl sm:text-3xl font-semibold text-ink tracking-tight break-words"
                    >
                      {profile.displayName}
                    </h1>
                  )}
                  {!identityInHeader && profile.handle && profile.displayName !== profile.larvaId && (
                    <p className="text-xs text-ink-muted font-mono">{profile.larvaId}</p>
                  )}
                  <div className={cn('flex flex-wrap items-center gap-2 pt-0.5', !identityInHeader && 'justify-center sm:justify-start')}>
                    <span className="px-2 py-0.5 text-2xs font-semibold border border-cyan-glow/40 text-cyan-glow bg-cyan-soft rounded-chip">
                      Stage {profile.stage} · {profile.stageLabel}
                    </span>
                    {profile.isPremium ? <PremiumBadge /> : null}
                    <RankCrest userId={profile.id} variant="chip" />
                    <RankRecordChip userId={profile.id} />
                  </div>
                </div>
              </div>
              {profile.bio && (
                <p className="text-sm text-ink-body leading-relaxed max-w-prose mx-auto sm:mx-0">{profile.bio}</p>
              )}
              {(profile.traits ?? []).length > 0 && (
                <ul className="flex flex-wrap justify-center sm:justify-start gap-1.5">
                  {(profile.traits ?? []).map((trait) => (
                    <li
                      key={trait.id}
                      className="px-2 py-0.5 text-2xs font-medium text-ink border border-line-subtle bg-surface-2 rounded-chip"
                    >
                      {trait.label}
                    </li>
                  ))}
                </ul>
              )}
              {/* Actions follow the profile text instead of the top-right corner, where the
                  floating search pill sits on desktop. */}
              <div
                className="flex flex-wrap justify-center sm:justify-start items-center gap-2 pt-1 max-sm:[&>*]:flex-1"
              >
                {isSelf && <ProfileLinkButton userId={profile.id} handle={profile.handle} />}
                {session.isGuest ? (
                  <>
                    {/* Guests can already dress a starter character, so this is the shortest path to sign-up. */}
                    <HudButton
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => void navigate({ to: '/character' })}
                      icon={<Shell className="w-3.5 h-3.5" />}
                    >
                      Build your own
                    </HudButton>
                    <HudButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setAuthOpen(true)}
                      icon={<UserPlus className="w-3.5 h-3.5" />}
                    >
                      Sign up to add friend
                    </HudButton>
                  </>
                ) : (
                <FriendRequestButton
                  profileId={profile.id}
                  relationship={profile.relationship}
                  pendingRequestId={profile.pendingRequestId}
                  onRelationshipChange={(next) =>
                    setProfile((prev) =>
                      prev
                        ? {
                            ...prev,
                            relationship: next.relationship,
                            pendingRequestId: next.pendingRequestId,
                          }
                        : prev
                    )
                  }
                />
                )}
                {!session.isGuest && !isSelf && profile.poke && (
                  <PokeButton
                    profileId={profile.id}
                    displayName={profile.displayName}
                    poke={profile.poke}
                    onPoked={(next) => {
                      setProfile((prev) => (prev ? { ...prev, poke: next } : prev))
                      joltPortrait()
                      // The live character in the Character card flinches too.
                      reactAvatars('poke')
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <HeroStat label="Moltmax rating">
              <span className="text-ink">{sheet.rating.base}</span>
              <span className={`ml-1 text-sm ${sheet.rating.gear > 0 ? 'text-cyan-glow' : 'text-ink-muted'}`}>
                ({formatBonus(sheet.rating.gear)})
              </span>
            </HeroStat>
            <HeroStat label="Audit clearance">
              {auditTaken ? (
                <span className="text-ink">{profile.moltmax?.clearance ?? '—'}</span>
              ) : isSelf ? (
                <Link to="/moltmax" className="text-sm text-cyan-glow hover:text-ink">
                  Take the audit
                </Link>
              ) : (
                <span className="text-sm text-ink-muted">Not taken</span>
              )}
            </HeroStat>
            <HeroStat label="Gear worn">
              <span className="text-ink">{worn.length}</span>
              <span className="ml-1 text-sm text-ink-muted">/ {EQUIP_SLOT_IDS.length}</span>
            </HeroStat>
            <HeroStat label="Member since">
              <span className="text-sm text-ink inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                <LocalTime value={profile.memberSince} />
              </span>
            </HeroStat>
          </dl>

          {(profile.joinStory || (profile.bonds ?? []).length > 0) && (
            <div className="border-t border-line-subtle pt-3 flex flex-wrap justify-center sm:justify-start gap-x-4 gap-y-1">
              {profile.joinStory && (
                profile.referredBy ? (
                  <Link
                    to="/member/$profileId"
                    params={{ profileId: profile.referredBy.handle || profile.referredBy.id }}
                    className="text-xs text-cyan-glow hover:underline rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                  >
                    {profile.joinStory}
                  </Link>
                ) : (
                  <p className="text-xs text-ink-muted">{profile.joinStory}</p>
                )
              )}
              {(profile.bonds ?? []).map((bond) => (
                <Link
                  key={`${bond.kind}-${bond.memberId}`}
                  to="/member/$profileId"
                  params={{ profileId: bond.memberHandle || bond.memberId }}
                  className="text-xs text-ink-muted hover:text-cyan-glow hover:underline rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                >
                  {bond.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Character sheet: the whole character beside stats and gear from lg, above them on phones. */}
      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[420px_minmax(0,1fr)] gap-2 sm:gap-4 lg:gap-5 items-stretch">
      <section
        aria-labelledby="member-character-heading"
        className="rounded-card border border-line-subtle bg-surface-1 hud-sheen shadow-sheen-inset p-3 sm:p-4 lg:p-5 flex flex-col gap-3 min-w-0"
        data-testid="member-character-card"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="member-character-heading" className="font-grotesk text-sm font-semibold text-ink">Character</h2>
          <button
            type="button"
            onClick={() => setShowCharacter(true)}
            aria-haspopup="dialog"
            className="text-xs text-cyan-glow hover:text-ink rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            Full view
          </button>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <LobsterAvatarFullBody
            config={effectiveAvatarConfig}
            alt={`${profile.displayName}'s character`}
            className="w-full max-w-[280px] sm:max-w-[320px] lg:max-w-none aspect-[4/5]"
          />
        </div>
      </section>

      <section
        aria-label="Stats and gear"
        className="rounded-card border border-line-subtle bg-surface-1 hud-sheen shadow-sheen-inset p-3 sm:p-4 lg:p-5 grid grid-cols-1 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-5 xl:gap-8 min-w-0"
      >
        <VectorSheetPanel sheet={sheet} self={isSelf} bare hideRating />
        <div className="space-y-3 min-w-0 xl:border-l xl:border-line-subtle xl:pl-8 max-xl:border-t max-xl:border-line-subtle max-xl:pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-grotesk text-sm font-semibold text-ink">Equipped gear</h2>
            {isSelf && (
              <Link to="/character" className="text-xs text-cyan-glow hover:text-ink">
                Change gear
              </Link>
            )}
          </div>
          {worn.length > 0 ? (
            <ul className="divide-y divide-line-subtle">
              {EQUIP_SLOT_IDS.map((slot) => {
                const item = worn.find((i) => i.equippedSlot === slot)
                const cat = item ? catalogById.get(item.catalogItemId) : undefined
                return <GearRow key={slot} slot={slot} catalog={cat} />
              })}
            </ul>
          ) : (
            <p className="text-xs text-ink-muted py-6 text-center">No gear equipped yet.</p>
          )}
        </div>
      </section>
      </div>
    </div>
  )
}

function HeroStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-control border border-line-subtle bg-abyss/40 px-3 py-2.5 min-w-0">
      <dt className="eyebrow truncate">{label}</dt>
      <dd className="mt-1 font-grotesk text-xl font-semibold tabular-nums leading-none truncate">{children}</dd>
    </div>
  )
}

function GearRow({ slot, catalog }: { slot: EquipSlotId; catalog?: CatalogRef }) {
  const iconKey = catalog ? catalog.appearanceKey || catalog.slug : null
  return (
    <li className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
      <span className="grid place-items-center w-10 h-10 shrink-0 rounded-control bg-abyss/70 border border-line-subtle">
        {gearStill(iconKey) ? (
          <GearIcon appearanceKey={iconKey} className="w-8 h-8" />
        ) : (
          <span className="w-4 h-4 rounded-full border border-dashed border-line" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="eyebrow block">{EQUIP_SLOT_LABELS[slot]}</span>
        {catalog ? (
          <span className={`block text-ui font-semibold truncate ${RARITY_STYLES[catalog.rarity].text}`}>
            {catalog.name}
          </span>
        ) : (
          <span className="block text-ui text-ink-muted">Empty</span>
        )}
      </span>
      {catalog && <BonusList bonuses={gearBonuses(catalog)} className="shrink-0 text-xs text-ink-body text-right" />}
    </li>
  )
}
