import React from 'react'
import { Link } from '@tanstack/react-router'
import { Box, ExternalLink, Info, RotateCcw, Sparkles } from 'lucide-react'
import { CharacterStill } from '@/components/hud/avatar3d/CharacterStill'
import { GearIcon } from '@/components/hud/avatar3d/GearIcon'
import { GLASS_CASE_FRAME_CLASS, GlassCase } from '@/components/hud/GlassLens'
import { LobsterAvatarSilhouette } from '@/components/hud/LobsterAvatarSilhouette'
import { PremiumBadge } from '@/components/hud/PremiumBadge'
import { HudButton } from '@/components/ui/HudButton'
import { gearStill } from '@/lib/avatar3d-gear-icon'
import { RARITY_STYLES } from '@/lib/chassis-loadout'
import { resolveMemberPublicParam } from '@/lib/member-handle'
import type { MoltmatchCard as MoltmatchCardData } from '@/lib/moltmatch'
import { cn } from '@/lib/utils'

export interface MoltmatchCardProps {
  card: MoltmatchCardData
  flipped: boolean
  onToggleFlip: () => void
  onInspect3D: () => void
  /** Drag progress ratios in [0, 1] for visual swipe stamps. */
  likeAlpha?: number
  passAlpha?: number
  superAlpha?: number
  interactive?: boolean
}

export const MoltmatchCard: React.FC<MoltmatchCardProps> = React.memo(({
  card,
  flipped,
  onToggleFlip,
  onInspect3D,
  likeAlpha = 0,
  passAlpha = 0,
  superAlpha = 0,
  interactive = true,
}) => {
  const memberParam = resolveMemberPublicParam(card)

  if (flipped) {
    return (
      <div
        data-testid={`moltmatch-card-${card.id}`}
        data-flipped="true"
        className="w-full h-full rounded-panel border border-line-subtle bg-surface-1 shadow-menu flex flex-col overflow-hidden select-none"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line-subtle bg-surface-2 shrink-0">
          <div className="min-w-0">
            <h2 className="font-grotesk text-base font-semibold text-ink truncate">
              {card.displayName}
            </h2>
            <p className="text-xs text-ink-muted truncate">
              Stage {card.stage} · {card.stageLabel} · {card.shellLabel} {card.raceLabel}
            </p>
          </div>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onToggleFlip()
            }}
            aria-label="Back to card front"
            className="shrink-0 w-9 h-9 rounded-full bg-surface-3 border border-line-subtle flex items-center justify-center text-ink hover:border-line-strong transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4 text-left">
          {card.bio ? (
            <p className="text-sm text-ink-body leading-relaxed">{card.bio}</p>
          ) : (
            <p className="text-sm text-ink-muted leading-relaxed">
              {card.finishLabel} {card.shellLabel.toLowerCase()} {card.raceLabel.toLowerCase()} moving through Stage {card.stage}.
            </p>
          )}

          {card.traits.length > 0 && (
            <div className="space-y-1.5">
              <div className="eyebrow">Traits</div>
              <ul className="flex flex-wrap gap-1.5">
                {card.traits.map((trait) => (
                  <li
                    key={trait.id}
                    className="px-2 py-0.5 text-2xs font-medium text-ink border border-line-subtle bg-surface-2 rounded-chip"
                  >
                    {trait.label}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="eyebrow">Shell readings</div>
            <dl className="grid grid-cols-3 gap-2">
              <div className="rounded-control border border-line-subtle bg-abyss/50 px-2.5 py-2">
                <dt className="eyebrow">Shell</dt>
                <dd className="font-grotesk text-base font-semibold tabular-nums text-ink mt-0.5">
                  {card.moltmax.shellHardness}
                </dd>
              </div>
              <div className="rounded-control border border-line-subtle bg-abyss/50 px-2.5 py-2">
                <dt className="eyebrow">Torque</dt>
                <dd className="font-grotesk text-base font-semibold tabular-nums text-ink mt-0.5">
                  {card.moltmax.pincerTorque}
                </dd>
              </div>
              <div className="rounded-control border border-line-subtle bg-abyss/50 px-2.5 py-2">
                <dt className="eyebrow">Depth</dt>
                <dd className="font-grotesk text-base font-semibold tabular-nums text-ink mt-0.5">
                  {card.moltmax.depth}
                </dd>
              </div>
            </dl>
          </div>

          {card.gearIcons.length > 0 && (
            <div className="space-y-1.5">
              <div className="eyebrow">Equipped gear ({card.gearIcons.length})</div>
              <ul className="grid grid-cols-2 gap-1.5">
                {card.gearIcons.slice(0, 4).map((gear) => (
                  <li
                    key={gear.slot}
                    className="flex items-center gap-2 rounded-control border border-line-subtle bg-surface-2 px-2 py-1.5 min-w-0"
                  >
                    <span className="w-7 h-7 rounded-control bg-abyss/70 border border-line-subtle grid place-items-center shrink-0">
                      {gearStill(gear.appearanceKey) ? (
                        <GearIcon appearanceKey={gear.appearanceKey} className="w-6 h-6" />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-full bg-cyan-glow/40" aria-hidden="true" />
                      )}
                    </span>
                    <span className={cn('text-2xs font-medium truncate', RARITY_STYLES[gear.rarity].text)}>
                      {gear.name}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {card.bonds.length > 0 && (
            <div className="space-y-1">
              <div className="eyebrow">Trench bonds</div>
              <p className="text-xs text-ink-muted">
                {card.bonds.map((b) => b.label).join(' · ')}
              </p>
            </div>
          )}
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="px-4 py-3 border-t border-line-subtle bg-surface-2 flex items-center gap-2 shrink-0"
        >
          <HudButton
            type="button"
            variant="secondary"
            size="sm"
            className="flex-1"
            onClick={(e) => {
              e.stopPropagation()
              onInspect3D()
            }}
            icon={<Box className="w-3.5 h-3.5 text-cyan-glow" />}
          >
            Inspect 3D
          </HudButton>
          <Link
            to="/member/$profileId"
            params={{ profileId: memberParam }}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center justify-center gap-1.5 px-3 min-h-8 text-xs font-medium rounded-control border border-line-subtle bg-surface-1 text-ink hover:bg-surface-3 hover:border-line transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
          >
            <span>Profile</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid={`moltmatch-card-${card.id}`}
      data-flipped="false"
      className="w-full h-full rounded-panel border border-line-subtle bg-surface-1 shadow-menu flex flex-col overflow-hidden select-none relative"
    >
      {/* Full-body 3D character still stage */}
      <div className={cn('relative flex-1 min-h-0 overflow-hidden bg-abyss', GLASS_CASE_FRAME_CLASS)}>
        <CharacterStill
          config={card.avatarConfig}
          px={512}
          shot="full"
          alt={`${card.displayName}'s character`}
          scene
          imgClassName="object-cover object-top"
          placeholder={
            <span className="flex h-full w-full items-center justify-center p-8">
              <LobsterAvatarSilhouette
                alt={`${card.displayName}'s silhouette`}
                frame="fullBody"
                className="w-full h-full max-w-[180px] max-h-[180px]"
              />
            </span>
          }
        />
        <GlassCase />

        {/* Soft bottom gradient for crisp ink contrast */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-abyss via-abyss/75 to-transparent"
        />

        {/* Top bar pills: species + inspect/flip */}
        <div className="absolute top-3 inset-x-3 z-20 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-abyss/75 border border-line-subtle text-2xs font-medium text-ink">
            <span>{card.shellLabel} {card.raceLabel}</span>
          </span>
          {interactive && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onInspect3D()
                }}
                aria-label={`Inspect ${card.displayName} in 3D`}
                title="Inspect live 3D character"
                className="w-9 h-9 rounded-full bg-abyss/75 border border-line-subtle flex items-center justify-center text-ink-body hover:text-cyan-glow hover:border-line-strong transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              >
                <Box className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleFlip()
                }}
                aria-label={`View ${card.displayName}'s details`}
                title="Flip card for stats and bio"
                className="w-9 h-9 rounded-full bg-abyss/75 border border-line-subtle flex items-center justify-center text-ink-body hover:text-ink hover:border-line-strong transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Dynamic drag stamps */}
        {likeAlpha > 0.04 && (
          <div
            aria-hidden="true"
            style={{ opacity: likeAlpha }}
            className="pointer-events-none absolute top-14 left-4 z-30 -rotate-12 px-3 py-1 rounded-control border-2 border-emerald-500 bg-abyss/80 text-emerald-400 font-grotesk text-xl font-semibold tracking-tight"
          >
            Clawlock
          </div>
        )}
        {passAlpha > 0.04 && (
          <div
            aria-hidden="true"
            style={{ opacity: passAlpha }}
            className="pointer-events-none absolute top-14 right-4 z-30 rotate-12 px-3 py-1 rounded-control border-2 border-crimson-aggro bg-abyss/80 text-crimson-text font-grotesk text-xl font-semibold tracking-tight"
          >
            Drift
          </div>
        )}
        {superAlpha > 0.04 && (
          <div
            aria-hidden="true"
            style={{ opacity: superAlpha }}
            className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-control border-2 border-cyan-glow bg-abyss/85 text-cyan-glow font-grotesk text-lg font-semibold tracking-tight inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            Shell bump
          </div>
        )}
      </div>

      {/* Bottom identity & honest signals */}
      <div className="shrink-0 bg-surface-1 border-t border-line-subtle px-4 py-3.5 space-y-2 text-left">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-grotesk text-xl font-semibold text-ink tracking-tight truncate">
                {card.displayName}
              </h2>
              {card.isPremium ? <PremiumBadge /> : null}
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Stage {card.stage} · {card.stageLabel}
            </p>
          </div>
          {card.moltmax.clearance && (
            <span className="shrink-0 px-2 py-0.5 text-2xs font-semibold rounded-chip bg-cyan-soft border border-cyan-glow/35 text-cyan-glow">
              {card.moltmax.clearance}
            </span>
          )}
        </div>

        {card.bio ? (
          <p className="text-xs text-ink-body line-clamp-2 leading-relaxed">{card.bio}</p>
        ) : card.traits.length > 0 ? (
          <p className="text-xs text-ink-body truncate">
            {card.traits.map((t) => t.label).join(' · ')}
          </p>
        ) : null}

        {card.sharedSignals.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 pt-0.5">
            {card.sharedSignals.slice(0, 2).map((signal) => (
              <li
                key={signal}
                className="px-2 py-0.5 text-2xs font-medium rounded-chip border border-line-subtle bg-surface-2 text-ink-body"
              >
                {signal}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
})

MoltmatchCard.displayName = 'MoltmatchCard'
