import React from 'react'
import { BrandAwareImage } from '@/components/ui/BrandMark'
import { getAssetUrl } from '@/lib/assets'

/** Product photo from a bucket key, a site path, or a Printful URL. */
export function MerchImage({
  src,
  alt = '',
  className,
  loading = 'lazy',
  fetchPriority,
}: {
  src: string | null | undefined
  alt?: string
  className?: string
  loading?: 'lazy' | 'eager'
  fetchPriority?: 'high' | 'low' | 'auto'
}) {
  if (!src) return <div className={`bg-surface-2 ${className ?? ''}`} aria-hidden="true" />
  return <BrandAwareImage src={getAssetUrl(src)} alt={alt} className={className} loading={loading} fetchPriority={fetchPriority} decoding="async" />
}

/** Standard slate backdrop for all merchandise thumbnails, regardless of product color. */
export function MerchThumbnailFrame({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <div className={`overflow-hidden bg-surface-product ${className ?? ''}`}>{children}</div>
}
