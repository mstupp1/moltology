import { describe, expect, it } from 'vitest'
import { AVATAR_RACES } from '../avatar/traits'
import { GEAR_PIECE_BY_KEY } from '../gear/catalog'
import { buildCharacter } from './character'
import { gearClips } from './gear-clip'
import { withLoftDetail } from './loft'
import { baselineLook } from './look'

/**
 * One piece per builder that wraps the trunk. `npm run gear:clip` checks the whole catalog on every
 * build and pose; this keeps the fits from slipping back.
 */
const FITS: [string, number][] = [
  ['royal-breastplate', 0.05],
  ['volt-puffer', 0.06],
  ['navy-suit-jacket', 0.06],
  ['ink-scholar-robe', 0.02],
  ['santa-suit', 0.02],
  ['navy-velvet-cape', 0.02],
  ['berry-scarf', 0.02],
  ['kente-stole', 0.02],
  ['badge-lanyard', 0.02],
  ['lifting-belt', 0.2],
]

describe('gear fit', () => {
  it.each(FITS)('%s keeps the body inside it', (key, most) => {
    const { slot, rarity } = GEAR_PIECE_BY_KEY.get(key)!
    for (const race of AVATAR_RACES) {
      const character = withLoftDetail(0.7, () => buildCharacter({ ...baselineLook(race), pose: 'strut', equipment: { [slot]: { visualKey: key, rarity } } }))
      for (let f = 0; f < 30; f++) character.update(1 / 30, f / 30, true)
      const clip = gearClips(character).get(key)!
      character.dispose()
      expect(clip.share, `${race} ${clip.part}`).toBeLessThan(most)
    }
  })
})
