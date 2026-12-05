import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MERCH_CUTOUTS } from '@/lib/merch-cutouts'
import { MerchImage, MerchThumbnailFrame } from './MerchImage'

describe('standard merchandise thumbnail backdrop', () => {
  it.each([
    ['white mug', MERCH_CUTOUTS['moltology-mug'].src],
    ['black tee', MERCH_CUTOUTS['moltology-tee'].src],
    ['new product without a custom cutout', '/catalog-photo.webp'],
  ])('uses the same slate for a %s', (alt, src) => {
    render(
      <MerchThumbnailFrame className="aspect-[4/3]">
        <MerchImage src={src} alt={alt} />
      </MerchThumbnailFrame>,
    )
    expect(screen.getByRole('img', { name: alt }).parentElement).toHaveClass(
      'bg-surface-product',
      'aspect-[4/3]',
    )
  })
})
