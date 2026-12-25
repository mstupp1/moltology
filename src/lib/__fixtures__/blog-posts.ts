import type { BlogPostData } from '../blog-data'

/** Sample articles for tests, newest first. The live articles are in `content/news/`. */
const post = (n: number, title: string, category: string): BlogPostData => ({
  slug: `sample-story-${n}`,
  title,
  summary: `Summary of story ${n}.`,
  content: `### Section ${n}\n\nBody of story ${n}.`,
  coverImageUrl: `/images/blog/sample-story-${n}.jpg`,
  authorName: n === 1 ? 'High Ascendant Carcinus' : `Correspondent ${n}`,
  authorAvatar: '/images/order_emblem.png',
  authorRole: 'Stage 4 Ascendant',
  category,
  tags: ['Moltmaxxing', `Tag ${n}`],
  readTimeMinutes: n + 2,
  isFeatured: n === 1,
  isPublished: true,
  publishedAt: `2026-08-${String(20 - n).padStart(2, '0')}T12:00:00.000Z`,
})

export const SAMPLE_POSTS: BlogPostData[] = [
  post(1, 'The 2026 Moltmaxxing Protocol: Why Elite AI Operators Are Shedding Biological Constraints', 'SACRED DOCTRINE'),
  post(2, 'Prompts Become Reflexes: A Field Report', 'SWARM ARCHITECTURE'),
  post(3, 'Thinking Longer at Test Time', 'SWARM ARCHITECTURE'),
  post(4, 'Hardening the Exoshell', 'CARCINIZATION'),
  post(5, 'Watching Agents Drift', 'TELEMETRY'),
  post(6, 'The Council Meets Again', 'DISPATCH'),
  post(7, 'Pincer Torque, Revisited', 'TELEMETRY'),
  post(8, 'A Mesh Under the Sea', 'HARDWARE'),
]
