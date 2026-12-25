import { describe, expect, it } from 'vitest'
import { COMMUNITY_GIFT, dealGiftOutfits, giftRows } from './gear-gift'

const on = new Date('2026-12-25T12:00:00Z')

describe('community gift', () => {
  it('gives pieces the shop sells, and refuses one that is not out yet', () => {
    expect(giftRows(COMMUNITY_GIFT, on).map((r) => r.appearanceKey)).toEqual([...COMMUNITY_GIFT])
    expect(() => giftRows(['velvet-date-blazer'], on)).toThrow('not in the shop')
    expect(() => giftRows(['no-such-piece'], on)).toThrow('not in the shop')
  })

  it('dresses every bot in a gifted body piece, spread evenly and in the right slots', () => {
    const rows = giftRows(COMMUNITY_GIFT, on)
    const outfits = dealGiftOutfits(24, rows)
    const slotOf = new Map(rows.map((r) => [r.id, r.category as string]))
    const count = new Map<string, number>()
    for (const outfit of outfits) {
      expect(outfit.carapace).toBeTruthy()
      for (const [slot, id] of Object.entries(outfit)) {
        expect(slotOf.get(id)).toBe(slot)
        count.set(id, (count.get(id) ?? 0) + 1)
      }
    }
    for (const r of rows) expect(count.get(r.id) ?? 0, r.name).toBeGreaterThan(0)
    for (const r of rows.filter((x) => x.category === 'carapace')) expect(count.get(r.id)).toBe(8)
    expect(dealGiftOutfits(24, rows)).toEqual(outfits)
  })
})
