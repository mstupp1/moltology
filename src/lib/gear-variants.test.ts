import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getEquipmentVisual } from './avatar/equipment'
import { BASE_EQUIPMENT_CATALOG, VARIANT_EQUIPMENT_CATALOG } from './equipment-seed-data'
import { GEAR_PRICES, RARITY_ORDER, parseVariantKey, variantKey } from './gear-variants'
import { SLOT_VECTOR } from './vectors'
import { GEAR_PIECES } from './gear/pieces'

describe('gear variants', () => {
  it('gives every laddered base piece each rarity above its own', () => {
    const laddered = new Set(GEAR_PIECES.filter((p) => p.ladder !== false).map((p) => p.key))
    for (const base of BASE_EQUIPMENT_CATALOG.filter((b) => laddered.has(b.slug))) {
      const tiers = VARIANT_EQUIPMENT_CATALOG.filter(
        (v) => parseVariantKey(v.appearanceKey!).baseKey === (base.appearanceKey ?? base.slug),
      ).map((v) => v.rarity)
      expect(tiers).toEqual(RARITY_ORDER.slice(RARITY_ORDER.indexOf(base.rarity) + 1))
    }
  })

  it('has unique ids and a drawing for every variant', () => {
    const ids = new Set([...BASE_EQUIPMENT_CATALOG, ...VARIANT_EQUIPMENT_CATALOG].map((c) => c.id))
    expect(ids.size).toBe(BASE_EQUIPMENT_CATALOG.length + VARIANT_EQUIPMENT_CATALOG.length)
    for (const v of VARIANT_EQUIPMENT_CATALOG) {
      const visual = getEquipmentVisual(v.appearanceKey!)
      expect(visual?.category).toBe(v.category)
    }
  })

  it('makes rarer versions stronger and gives epic and legendary an ability', () => {
    for (const v of VARIANT_EQUIPMENT_CATALOG) {
      const base = BASE_EQUIPMENT_CATALOG.find(
        (b) => (b.appearanceKey ?? b.slug) === parseVariantKey(v.appearanceKey!).baseKey,
      )!
      expect(v.primaryStat).toBeGreaterThan(base.primaryStat)
      if (v.rarity === 'epic' || v.rarity === 'legendary') expect(v.uniquePower).not.toBeNull()
    }
  })

  it('gives every piece the same total at its price, without counting its primary vector twice', () => {
    const totals = { common: 2, uncommon: 6, rare: 9, epic: 14, legendary: 19 }
    for (const row of [...BASE_EQUIPMENT_CATALOG, ...VARIANT_EQUIPMENT_CATALOG]) {
      expect(row.affixes.length, row.slug).toBeLessThanOrEqual(1)
      expect(row.affixes[0]?.stat, row.slug).not.toBe(SLOT_VECTOR[row.category])
      expect(row.primaryStat + (row.affixes[0]?.value ?? 0), row.slug).toBe(totals[row.rarity])
    }
  })

  it('never loses a bonus on the next upgrade', () => {
    const variants = new Map(VARIANT_EQUIPMENT_CATALOG.map((row) => [row.slug, row]))
    for (const base of BASE_EQUIPMENT_CATALOG) {
      let previous = base
      for (const rarity of RARITY_ORDER.slice(RARITY_ORDER.indexOf(base.rarity) + 1)) {
        const next = variants.get(variantKey(base.slug, rarity))
        if (!next) continue
        expect(next.primaryStat, next.slug).toBeGreaterThan(previous.primaryStat)
        for (const affix of previous.affixes) {
          expect(next.affixes[0]?.stat, next.slug).toBe(affix.stat)
          expect(next.affixes[0]?.value, next.slug).toBeGreaterThanOrEqual(affix.value)
        }
        previous = next
      }
    }
  })

  it('prices climb with rarity', () => {
    const prices = RARITY_ORDER.map((r) => GEAR_PRICES[r])
    expect([...prices].sort((a, b) => a - b)).toEqual(prices)
  })

  it('round-trips variant keys and leaves plain keys alone', () => {
    expect(parseVariantKey(variantKey('creator-crown', 'epic'))).toEqual({ baseKey: 'creator-crown', rarity: 'epic' })
    expect(parseVariantKey('creator-crown')).toEqual({ baseKey: 'creator-crown', rarity: null })
  })

  it('ships every variant in the catalog migration', () => {
    const sql = readFileSync('drizzle/0058_gear_unlocks_and_variants.sql', 'utf8')
    for (const v of VARIANT_EQUIPMENT_CATALOG) {
      expect(sql).toContain(`'${v.id}'::uuid,'${v.slug}'`)
    }
  })
})
