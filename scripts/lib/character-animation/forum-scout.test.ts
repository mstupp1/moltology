import { describe, expect, it } from 'vitest'
import {
  buildForumCardSnippets,
  formatForumAuthor,
  forumThreadUrl,
  plainForumText,
  trimExcerpt,
  type ScoutedForumReply,
  type ScoutedForumThread,
} from './forum-scout'
import { lessonProblems, type Lesson } from './lesson'

describe('forum-scout helpers', () => {
  it('converts forum markdown to clean single-spaced plain text', () => {
    const md = '# Morning Loop\n\nI opened **forty-seven tabs** and checked [the Codex](https://moltology.org/codex).\n\n> Start with `one line`.'
    expect(plainForumText(md)).toBe('Morning Loop I opened forty-seven tabs and checked the Codex. Start with one line.')
    expect(plainForumText('')).toBe('')
  })

  it('trims excerpts cleanly at word boundaries with ellipsis', () => {
    expect(trimExcerpt('Short clean sentence.', 50)).toBe('Short clean sentence.')
    const long = 'One two three four five six seven eight nine ten eleven twelve.'
    expect(trimExcerpt(long, 32)).toBe('One two three four five six…')
    expect(trimExcerpt('a'.repeat(40), 10)).toBe('aaaaaaaaa…')
  })

  it('formats canonical forum URLs and applies Soft-Shell Covenant author privacy', () => {
    expect(forumThreadUrl('moltmaxxing-biometrics', 'why-cant-i-start')).toBe(
      'https://moltology.org/forum/moltmaxxing-biometrics/why-cant-i-start',
    )

    const realAuthor = { handle: 'deep_diver', authorName: 'Deep Diver', stage: 2, isSimulated: false }
    expect(formatForumAuthor(realAuthor, 'post')).toBe('Stage 2 Initiate')
    expect(formatForumAuthor(realAuthor, 'reply')).toBe('@deep_diver')

    const simAuthor = { handle: 'maris_slate', authorName: 'Maris Slate', stage: 4, isSimulated: true }
    expect(formatForumAuthor(simAuthor, 'post')).toBe('@maris_slate')
    expect(formatForumAuthor({ handle: null, authorName: 'Larva Unit #42', stage: 1, isSimulated: true }, 'reply')).toBe('Larva Unit #42')
  })

  it('builds schema-valid post, reply, and versus ForumCard snippets', () => {
    const thread: ScoutedForumThread = {
      id: 't1',
      slug: 'cant-start-report',
      boardSlug: 'moltmaxxing-biometrics',
      boardName: 'Moltmaxxing & Biometrics',
      title: "Why can't I start the report?",
      content: 'I spent **forty minutes** picking a folder color instead of typing.',
      upvotes: 34,
      repliesCount: 4,
      qualityScore: 86,
      createdAt: '2026-12-01T12:00:00Z',
      author: { handle: 'real_user', authorName: 'Real User', stage: 1, isSimulated: false },
    }
    const replies: ScoutedForumReply[] = [
      {
        id: 'r1',
        content: 'Give yourself five ugly minutes inside the blank doc first.',
        upvotes: 52,
        qualityScore: 91,
        createdAt: '2026-12-01T13:00:00Z',
        author: { handle: 'maris_slate', authorName: 'Maris Slate', stage: 4, isSimulated: false },
      },
      {
        id: 'r2',
        content: 'Write a terrible three-bullet outline on paper before opening the laptop.',
        upvotes: 31,
        qualityScore: 84,
        createdAt: '2026-12-01T14:00:00Z',
        author: { handle: 'otto_basalt', authorName: 'Otto Basalt', stage: 4, isSimulated: true },
      },
    ]

    const snippets = buildForumCardSnippets(thread, replies)
    expect(snippets.post).toMatchObject({
      kind: 'post',
      board: 'Moltmaxxing & Biometrics',
      author: 'Stage 1 Initiate',
      stage: 1,
      upvotes: 34,
      repliesCount: 4,
    })
    expect(snippets.reply).toMatchObject({
      kind: 'reply',
      author: '@maris_slate',
      badge: 'Top reply',
      upvotes: 52,
    })
    expect(snippets.versus?.entries).toHaveLength(2)
    expect(snippets.versus?.entries?.[0].author).toBe('@maris_slate')
    expect(snippets.versus?.entries?.[1].author).toBe('@otto_basalt')

    const onlyOne = buildForumCardSnippets(thread, [replies[0]])
    expect(onlyOne.reply).toBeDefined()
    expect(onlyOne.versus).toBeUndefined()

    const noReplies = buildForumCardSnippets(thread, [])
    expect(noReplies.reply).toBeUndefined()
    expect(noReplies.versus).toBeUndefined()

    // Ensure generated cards satisfy lessonProblems validation cleanly
    const sample: Lesson = {
      id: 'snippet-check',
      title: 'Snippet Check',
      topic: 'Forum snippet check',
      series: 'Molt Pod Forum',
      episode: 1,
      format: 'short',
      host: 'juno',
      cast: [
        { id: 'juno', at: 'left' },
        { id: 'vera', at: 'right' },
      ],
      hookHeadline: 'Someone on the forum keeps renaming the draft.',
      scenes: [
        { speaker: 'juno', line: 'Someone on the forum keeps renaming the draft.', shot: 'two', description: 'Hook.' },
        { speaker: 'juno', line: 'Look at this post on the studio monitor right now.', shot: 'two', forumCard: snippets.post, description: 'Post.' },
        { speaker: 'vera', line: 'Now read the top community reply underneath that thread.', shot: 'two', forumCard: snippets.reply, description: 'Reply.' },
        { speaker: 'juno', line: 'Or compare both community takes side by side here.', shot: 'two', forumCard: snippets.versus, description: 'Versus.' },
        { speaker: 'vera', line: 'Five ugly minutes inside the blank page wins every time.', shot: 'close', description: 'Verdict.' },
        { speaker: 'juno', line: 'Join the forum thread today and share yours.', shot: 'two', description: 'Close.' },
      ],
      caption: 'Five ugly minutes.',
      hashtags: ['#MoltPod'],
      firstComment: 'https://moltology.org/forum',
      youtubeTitle: 'Draft procrastination #shorts',
      youtubeDescription: 'Forum advice.',
    }
    expect(lessonProblems(sample)).toEqual([])
  })
})
