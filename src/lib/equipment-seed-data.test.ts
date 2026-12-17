import { describe, it, expect } from 'vitest'
import {
  ALL_EQUIPMENT_CATALOG,
  BASE_EQUIPMENT_CATALOG,
  INITIAL_EQUIPMENT_CATALOG,
  CREATOR_EQUIPMENT_CATALOG, LATER_EQUIPMENT_CATALOG,
  STARTER_EQUIPMENT_CATALOG_IDS,
  VARIANT_EQUIPMENT_CATALOG,
} from './equipment-seed-data'
import {
  CHASSIS_VISUAL_TYPES,
  EQUIPMENT_CATEGORIES,
  SLOT_DEFAULT_VISUAL,
  chassisTypeImageUrl,
} from './chassis-loadout'

describe('equipment catalog seed', () => {
  it('keeps the original stash intact and offers multiple base pieces for each slot', () => {
    expect(INITIAL_EQUIPMENT_CATALOG).toHaveLength(24)
    // The original visor became the first face item when the head and
    // face slots split. The creator and collections supply the others.
    expect(INITIAL_EQUIPMENT_CATALOG.filter(item => item.category === 'face').map(item => item.slug)).toEqual(['soft-shell-visor'])
    for (const slot of EQUIPMENT_CATEGORIES) {
      const originals = INITIAL_EQUIPMENT_CATALOG.filter(item => item.category === slot)
      if (slot !== 'face') expect(originals.length, slot).toBeGreaterThanOrEqual(2)
      const count = BASE_EQUIPMENT_CATALOG.filter(item => item.category === slot && !item.retired).length
      expect(count, `${slot} count`).toBeGreaterThanOrEqual(2)
    }
  })

  it('mixes rarities and seats two to four legendaries with unique powers', () => {
    const rarities = new Set(INITIAL_EQUIPMENT_CATALOG.map((item) => item.rarity))
    expect(rarities.has('common')).toBe(true)
    expect(rarities.has('legendary')).toBe(true)
    const legendaries = INITIAL_EQUIPMENT_CATALOG.filter((item) => item.rarity === 'legendary')
    expect(legendaries.length).toBeGreaterThanOrEqual(2)
    expect(legendaries.length).toBeLessThanOrEqual(4)
    for (const item of legendaries) {
      expect(item.uniquePower?.name).toBeTruthy()
      expect(item.uniquePower?.description).toBeTruthy()
    }
  })

  it('points imageUrl at the visual type file, not a per-item asset', () => {
    const urls = new Set(INITIAL_EQUIPMENT_CATALOG.map((item) => item.imageUrl))
    expect(urls.size).toBeLessThanOrEqual(CHASSIS_VISUAL_TYPES.length)
    for (const item of INITIAL_EQUIPMENT_CATALOG) {
      expect(item.imageUrl).toBe(chassisTypeImageUrl(item.visualType))
      expect(item.imageUrl).toMatch(/^\/images\/chassis\/[a-z]+\.webp$/)
      // The legacy art maps both head and face to helm.
      if (item.visualType === 'hammer') expect(item.category).toBe('claws')
      else expect(item.visualType).toBe(SLOT_DEFAULT_VISUAL[item.category])
    }
  })

  it('grants common gear and creator pieces without legendary starter grants', () => {
    expect(STARTER_EQUIPMENT_CATALOG_IDS).toHaveLength(19)
    for (const id of STARTER_EQUIPMENT_CATALOG_IDS) expect(ALL_EQUIPMENT_CATALOG.find(c=>c.id===id)?.rarity).toBe('common')
  })

  it('does not ship Diablo names in the catalog', () => {
    const blob = JSON.stringify(INITIAL_EQUIPMENT_CATALOG).toLowerCase()
    expect(blob).not.toMatch(/diablo|blizzard|barber|andariel|shako|harlequin|tyrael|inarius/)
  })
})

it('seeds original equipment, converted creator items, later pieces, then their rarer variants', () => {
  expect(ALL_EQUIPMENT_CATALOG).toEqual([...INITIAL_EQUIPMENT_CATALOG,...CREATOR_EQUIPMENT_CATALOG,...LATER_EQUIPMENT_CATALOG,...VARIANT_EQUIPMENT_CATALOG])
  expect(ALL_EQUIPMENT_CATALOG.every((item) => !item.kind || item.kind === 'gear')).toBe(true)
})
