import { getPublicChangelogsFn } from '@/lib/server/api'

export interface ChangelogEntry {
  id?: string
  slug: string
  version: string
  title: string
  category: 'Feature' | 'Improvement' | 'Fix' | 'Performance' | 'Security' | 'Design' | string
  tags?: string[]
  summary: string
  /** Empty in listings; a single release carries the full text. */
  content: string
  isPublished?: boolean
  releasedAt: string | Date
  createdAt?: string | Date
  /** Other recent releases, set on a single release. */
  related?: ChangelogEntry[]
}

/** Published releases, newest first, without bodies. Pass a limit when only the latest few show. */
export async function getPublicChangelogs(limit?: number): Promise<ChangelogEntry[]> {
  try {
    const res = await getPublicChangelogsFn({ data: { limit } })
    return Array.isArray(res) ? (res as ChangelogEntry[]) : []
  } catch (err) {
    console.error('[getPublicChangelogs] Error fetching changelogs from DB:', err)
    return []
  }
}
