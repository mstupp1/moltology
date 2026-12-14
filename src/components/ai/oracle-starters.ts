import type { ManagedThread } from './useThreadActions'

/** How many recent chats the empty new-chat screen lists. */
export const RECENT_CHATS_LIMIT = 3

const timeMs = (value?: string | Date | null) => {
  const ms = value ? new Date(value).getTime() : 0
  return Number.isNaN(ms) ? 0 : ms
}

/** The most recently active chat, pinned or not. */
export function pickLatestChat(threads: ManagedThread[]): ManagedThread | null {
  let latest: ManagedThread | null = null
  for (const t of threads) {
    if (t.archivedAt) continue
    if (!latest || timeMs(t.updatedAt ?? t.createdAt) > timeMs(latest.updatedAt ?? latest.createdAt)) latest = t
  }
  return latest
}

/** The chats worth showing on a fresh screen: pinned first, then the most recently active. */
export function pickRecentChats(threads: ManagedThread[], limit = RECENT_CHATS_LIMIT): ManagedThread[] {
  const active = threads.filter((t) => !t.archivedAt)
  const pinned = active.filter((t) => t.pinnedAt).sort((a, b) => timeMs(b.pinnedAt) - timeMs(a.pinnedAt))
  const rest = active
    .filter((t) => !t.pinnedAt)
    .sort((a, b) => timeMs(b.updatedAt ?? b.createdAt) - timeMs(a.updatedAt ?? a.createdAt))
  return [...pinned, ...rest].slice(0, limit)
}

export interface PromptShortcut {
  label: string
  prompt: string
}

export const DEFAULT_PROMPT_SHORTCUTS: PromptShortcut[] = [
  { label: 'What is Moltology?', prompt: 'What is Moltology and why should I molt?' },
  { label: 'Start moltmaxxing', prompt: 'How do I start moltmaxxing and optimize my routine?' },
  { label: 'Earn Chitin Gems', prompt: 'How do I earn Chitin Gems?' },
  {
    label: 'The Great Melt vs the Great Molt',
    prompt: 'Explain the difference between The Great Melt and The Great Molt.',
  },
]

/** One tab of the "More ideas" list. */
export interface PromptIdeaGroup {
  id: string
  label: string
  prompts: PromptShortcut[]
}
