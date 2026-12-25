/**
 * Gear icons: the item worn on a dark, plain mannequin, with the camera in close on the slot it
 * fills, so members can see at a glance what the piece is and where it goes.
 */
import { getEquipmentVisual } from './avatar/equipment'
import { gearIconUrl } from './avatar-still'
import type { StillShot } from './avatar3d/portraits'
import { LOBSTER_AVATAR_STYLE, type LobsterAvatarConfig } from './lobster-avatar'

export interface GearStill {
  config: LobsterAvatarConfig
  shot: StillShot
}

const cache = new Map<string, GearStill | null>()
const brokenUrls = new Set<string>()

/** Whether a static gear icon URL already failed to load in this tab. */
export function isBrokenGearIcon(url: string): boolean {
  return brokenUrls.has(url)
}

/** Stop attempting a static gear icon URL that failed to load, falling back to 3D. */
export function markBrokenGearIcon(url: string): void {
  brokenUrls.add(url)
}

export function resetBrokenGearIconsForTests(): void {
  brokenUrls.clear()
}

/** CDN URL for the pre-rendered static WebP icon of a gear item, or null if unknown. */
export function gearStaticUrl(key: string | null | undefined): string | null {
  if (!key) return null
  const visual = getEquipmentVisual(key)
  return visual ? gearIconUrl(visual.key) : null
}

export function gearStill(key: string | null | undefined): GearStill | null {
  if (!key) return null
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const visual = getEquipmentVisual(key)
  const slot = visual ? (visual.category === 'claws' ? 'claws-1' : visual.category) : null
  const out: GearStill | null =
    visual && slot
      ? {
          config: {
            style: LOBSTER_AVATAR_STYLE,
            seed: 'gear-icon',
            race: 'lobster',
            shellColor: 'obsidian',
            shellFinish: 'satin',
            marking: 'none',
            pose: 'rest',
            headShape: 'bean',
            build: 'classic',
            height: 'regular',
            eyelidStyle: 'chill',
            eyeColor: 'sapphire',
            mouth: 'smile',
            antennae: 'whip',
            transparentBackground: true,
            equipment: { [slot]: { visualKey: key } },
          } as LobsterAvatarConfig,
          shot: `gear:${slot}`,
        }
      : null
  cache.set(key, out)
  return out
}
