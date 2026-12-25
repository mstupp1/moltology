import { describe, expect, it } from 'vitest'
import { keptSettings, replaceProblem } from './replace-reel-video'

const now = Date.parse('2026-12-25T16:00:00Z')
const post = {
  id: 'p', status: 'scheduled', scheduledFor: '2026-12-25T17:00:00.000Z', content: 'Hi',
  mediaItems: [{ type: 'video' as const, url: 'https://media.zernio.com/a.mp4' }],
  platforms: [{ platform: 'youtube', status: 'pending', platformPostId: null, platformPostUrl: null, accountId: 'y', customContent: 'Copy', platformOptions: { title: 'T', visibility: 'public' } }],
}

describe('replacing a scheduled reel', () => {
  it('only touches posts that are still waiting, with time to spare', () => {
    expect(replaceProblem(post, now)).toBeNull()
    expect(replaceProblem({ ...post, status: 'published' }, now)).toContain('published')
    expect(replaceProblem(post, Date.parse('2026-12-25T16:55:00Z'))).toContain('too soon')
    expect(replaceProblem({ ...post, scheduledFor: null }, now)).toContain('too soon')
  })

  it('notices any change except the video and platform cover thumbnailUrl', () => {
    const kept = keptSettings(post)
    expect(keptSettings({ ...post, mediaItems: [], scheduledFor: '2026-12-25T17:00:00Z', platforms: [{ ...post.platforms[0], platformOptions: { visibility: 'public', title: 'T', thumbnailUrl: 'https://media.zernio.com/new-cover.jpg' } }] })).toBe(kept)
    expect(keptSettings({ ...post, scheduledFor: '2026-12-25T18:00:00Z' })).not.toBe(kept)
    expect(keptSettings({ ...post, platforms: [{ ...post.platforms[0], customContent: 'Other' }] })).not.toBe(kept)
    expect(keptSettings({ ...post, platforms: [{ ...post.platforms[0], platformOptions: { title: 'T', visibility: 'private' } }] })).not.toBe(kept)
  })
})
