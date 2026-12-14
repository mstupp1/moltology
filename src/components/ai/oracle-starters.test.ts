import { describe, it, expect } from 'vitest'
import { DEFAULT_PROMPT_SHORTCUTS, pickLatestChat, pickRecentChats } from './oracle-starters'

describe('oracle-starters', () => {
  it('suggests earning Chitin Gems, not Molt Credits', () => {
    const prompts = DEFAULT_PROMPT_SHORTCUTS.map((s) => s.prompt).join(' ')
    expect(prompts).not.toMatch(/earn Molt Credits/i)
    expect(prompts).toMatch(/Chitin Gems/)
  })

  describe('pickRecentChats / pickLatestChat', () => {
    const threads = [
      { id: 'old', title: 'Old', updatedAt: '2026-11-01T00:00:00Z' },
      { id: 'new', title: 'New', updatedAt: '2026-11-14T00:00:00Z' },
      { id: 'pin', title: 'Pinned', updatedAt: '2026-10-01T00:00:00Z', pinnedAt: '2026-11-02T00:00:00Z' },
      { id: 'arch', title: 'Archived', updatedAt: '2026-11-15T00:00:00Z', archivedAt: '2026-11-15T00:00:00Z' },
      { id: 'mid', title: 'Mid', updatedAt: '2026-11-10T00:00:00Z' },
    ]

    it('puts pinned chats first, skips archived ones and caps at three', () => {
      expect(pickRecentChats(threads).map((t) => t.id)).toEqual(['pin', 'new', 'mid'])
    })

    it('picks the most recently active chat for Continue', () => {
      expect(pickLatestChat(threads)?.id).toBe('new')
      expect(pickLatestChat([])).toBeNull()
    })
  })
})
