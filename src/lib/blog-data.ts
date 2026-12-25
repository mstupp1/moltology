export interface BlogPostData {
  id?: string
  slug: string
  title: string
  summary: string
  /** Empty in listings; a single article carries the full text. */
  content: string
  coverImageUrl: string
  authorName: string
  authorAvatar: string
  authorRole?: string
  category: string
  tags: string[]
  readTimeMinutes: number
  isFeatured?: boolean
  isPublished: boolean
  publishedAt: string
  /** Other recent articles, set on a single article. */
  related?: BlogPostData[]
}

export interface FormattedNewsTitle {
  headline: string
  subtitle?: string
}

/**
 * Splits a long news/blog title at the first colon (:) into a primary headline and an explanatory subtitle.
 * If no colon exists, returns the full title as the headline.
 */
export function formatNewsTitle(fullTitle: string): FormattedNewsTitle {
  if (!fullTitle) return { headline: '' }
  const colonIndex = fullTitle.indexOf(':')
  if (colonIndex === -1) {
    return { headline: fullTitle }
  }
  const headline = fullTitle.slice(0, colonIndex).trim()
  const subtitle = fullTitle.slice(colonIndex + 1).trim()
  return {
    headline,
    ...(subtitle ? { subtitle } : {}),
  }
}
