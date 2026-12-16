import 'dotenv/config'
import fs from 'node:fs'
import { QuotaBudget, YoutubeClient } from './lib/youtube-research'

async function scout() {
  const apiKey = process.env.YOUTUBE_API_KEY || process.env.GEMINI_API_KEY
  if (!apiKey) throw Error('Set YOUTUBE_API_KEY or GEMINI_API_KEY for YouTube research.')
  const query = process.argv.slice(2).join(' ').trim() || 'dance challenge #shorts'
  const now = new Date()
  const since = new Date(now.getTime() - 7 * 86400000)
  const client = new YoutubeClient({ apiKey, budget: new QuotaBudget(101) })
  const videos = await client.recentShortVideos(query, since)
  const leads = videos
    .map(({ id, title, channelTitle, publishedAt, views, durationSeconds }) => ({
      title,
      channelTitle,
      publishedAt,
      durationSeconds,
      views,
      viewsPerDay: Math.round(views / Math.max(1, (now.getTime() - Date.parse(publishedAt)) / 86400000)),
      url: 'https://www.youtube.com/watch?v=' + id,
    }))
    .sort((a, b) => b.viewsPerDay - a.viewsPerDay)
  fs.mkdirSync('tmp/claw-club', { recursive: true })
  const file = 'tmp/claw-club/' + now.toISOString().replaceAll(':', '-') + '.json'
  fs.writeFileSync(file, JSON.stringify({ query, since, checked: now, leads }, null, 2))
  console.log(`${file} · ${leads.length} short videos · estimated views/day, minimum age divisor one day`)
  for (const lead of leads.slice(0, 12)) console.log(lead.viewsPerDay, lead.channelTitle, lead.title, lead.url)
}
scout().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
