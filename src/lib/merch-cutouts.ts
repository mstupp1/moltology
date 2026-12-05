/**
 * Transparent product cutouts for the store grid, related items and dashboard Store panel.
 * Dark items use a lighter brand slate so their edges do not disappear;
 * the white mug keeps the dark surface. The main gallery and cart keep catalog photos.
 */
const DARK_PRODUCT_BACKDROP = 'bg-surface-product'
const LIGHT_PRODUCT_BACKDROP = 'bg-surface-3'

export const MERCH_CUTOUTS: Record<string, { src: string; alt: string; background: string }> = {
  'moltology-hoodie': {
    src: 'images/merch/dashboard/2026-11-04/moltology-hoodie-v1.png',
    alt: 'Black Moltology pullover hoodie with a small red left chest emblem',
    background: DARK_PRODUCT_BACKDROP,
  },
  'moltology-tote': {
    src: 'images/merch/dashboard/2026-11-04/moltology-tote-v1.png',
    alt: 'Black Moltology tote with a red emblem and white wordmark',
    background: DARK_PRODUCT_BACKDROP,
  },
  'moltology-hat': {
    src: 'images/merch/dashboard/2026-10-22/moltology-hat-v1.png',
    alt: 'Black Moltology dad hat with red embroidered emblem',
    background: DARK_PRODUCT_BACKDROP,
  },
  'moltology-desk-mat': {
    src: 'images/merch/dashboard/2026-10-22/moltology-desk-mat-v1.png',
    alt: 'Dark Moltology desk mat with depth contours',
    background: DARK_PRODUCT_BACKDROP,
  },
  'moltology-mug': {
    src: 'images/merch/dashboard/2026-10-21/moltology-mug-v2.png',
    alt: 'White Moltology mug with red emblem',
    background: LIGHT_PRODUCT_BACKDROP,
  },
  'moltology-tee': {
    src: 'images/merch/dashboard/2026-10-21/moltology-tee-v2.png',
    alt: 'Black Moltology tee, front',
    background: DARK_PRODUCT_BACKDROP,
  },
}

// Existing DB rows may retain their earlier URLs until the catalog slug update runs.
MERCH_CUTOUTS['moltology-mug-v2'] = MERCH_CUTOUTS['moltology-mug']
MERCH_CUTOUTS['moltology-tee-v2'] = MERCH_CUTOUTS['moltology-tee']
