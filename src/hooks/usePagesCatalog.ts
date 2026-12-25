import { useMemo } from 'react'
import { PAGES_CATALOG, newsPagesFromPosts, type CommandCatalogItem } from '@/lib/command-catalog'
import type { BlogPostData } from '@/lib/blog-data'
import { useAppQuery } from '@/lib/query/account'
import { FRESH, contentKeys } from '@/lib/query/content'
import { getBlogPostsFn } from '@/lib/server/api'

/**
 * Everything page search can match: app pages, boards, scriptures and recent news titles.
 * News shares the dashboard's saved list and is read only once `searching` is true.
 */
export function usePagesCatalog(searching: boolean): CommandCatalogItem[] {
  const { data } = useAppQuery<BlogPostData[]>({
    queryKey: contentKeys.news,
    queryFn: async () => ((await getBlogPostsFn()) ?? []) as BlogPostData[],
    staleTime: FRESH.content,
    enabled: searching,
  })
  return useMemo(() => (data?.length ? [...PAGES_CATALOG, ...newsPagesFromPosts(data)] : PAGES_CATALOG), [data])
}
