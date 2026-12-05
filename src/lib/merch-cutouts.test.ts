import { describe, expect, it } from 'vitest'
import { MERCH_CUTOUTS } from './merch-cutouts'

describe('store cutout backdrops', () => {
  it.each(['hoodie', 'tote', 'hat', 'desk-mat', 'tee', 'tee-v2'])(
    'puts the dark %s on a lighter slate backdrop',
    (product) => {
      expect(MERCH_CUTOUTS[`moltology-${product}`].background).toBe('bg-surface-product')
    },
  )

  it.each(['mug', 'mug-v2'])('keeps the white %s on a dark backdrop', (product) => {
    expect(MERCH_CUTOUTS[`moltology-${product}`].background).toBe('bg-surface-3')
  })
})
