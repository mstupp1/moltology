/**
 * Transparent product cutouts for the shared merchandise thumbnail frame.
 * Keep future cutout backgrounds transparent so the store can supply its standard slate.
 * The main product gallery and cart keep the catalog photos.
 */
export const MERCH_CUTOUTS: Record<string, { src: string; alt: string }> = {
  'moltology-hoodie': {
    src: 'images/merch/dashboard/2026-11-04/moltology-hoodie-v1.png',
    alt: 'Black Moltology pullover hoodie with a small red left chest emblem',
  },
  'moltology-tote': {
    src: 'images/merch/dashboard/2026-11-04/moltology-tote-v1.png',
    alt: 'Black Moltology tote with a red emblem and white wordmark',
  },
  'moltology-hat': {
    src: 'images/merch/dashboard/2026-10-22/moltology-hat-v1.png',
    alt: 'Black Moltology dad hat with red embroidered emblem',
  },
  'moltology-desk-mat': {
    src: 'images/merch/dashboard/2026-10-22/moltology-desk-mat-v1.png',
    alt: 'Dark Moltology desk mat with depth contours',
  },
  'moltology-mug': {
    src: 'images/merch/dashboard/2026-10-21/moltology-mug-v2.png',
    alt: 'White Moltology mug with red emblem',
  },
  'moltology-tee': {
    src: 'images/merch/dashboard/2026-10-21/moltology-tee-v2.png',
    alt: 'Black Moltology tee, front',
  },
  'nightly-molt-notebook': {
    src: 'images/merch/dashboard/2026-12-08/moltology-notebook-v2.png',
    alt: 'Black Moltology Notebook with the red emblem and white wordmark',
  },
  'moltology-beanie': {
    src: 'images/merch/dashboard/2026-12-08/moltology-beanie-v1-black.png',
    alt: 'Black knit beanie with a red embroidered Moltology emblem on the cuff',
  },
  'moltology-water-bottle': {
    src: 'images/merch/dashboard/2026-12-08/moltology-water-bottle-v1-black.png',
    alt: 'Black stainless steel water bottle with a silver screw cap and red Moltology emblem',
  },
  'moltology-crewneck': {
    src: 'images/merch/dashboard/2026-12-08/moltology-crewneck-v1-heather-grey.png',
    alt: 'Heather gray crewneck with a small red Moltology emblem on the left chest',
  },
}

// Existing DB rows may retain their earlier URLs until the catalog slug update runs.
MERCH_CUTOUTS['moltology-mug-v2'] = MERCH_CUTOUTS['moltology-mug']
MERCH_CUTOUTS['moltology-tee-v2'] = MERCH_CUTOUTS['moltology-tee']
