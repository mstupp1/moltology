import { describe, it, expect } from 'vitest'
import { CANONICAL_ALIGNMENT_TASKS } from './alignment-tasks'
import {
  ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED,
  ACTIVITY_EVENT_KIND_DAY_ALIGNED,
  ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED,
  ACTIVITY_EVENT_KIND_FORUM_TOPIC_OPENED,
  ACTIVITY_EVENT_KIND_ORACLE_MILESTONE,
  ACTIVITY_EVENT_KIND_ROUTINE_COMPLETED,
  ACTIVITY_EVENT_KIND_STAGE_REACHED,
  ACTIVITY_EVENT_KIND_STREAK_MILESTONE,
  ACTIVITY_STREAM_EMPTY_COPY,
  ACTIVITY_STREAM_GUEST_LOCK_MESSAGE,
  ACTIVITY_STREAM_SELF_EMPTY_COPY,
  ACTIVITY_STREAM_SUBTITLE,
  activityEventStats,
  alignmentActivityHref,
  buildConnectionAcceptedCopy,
  buildDayAlignedCopy,
  buildForumReplyPostedCopy,
  buildForumTopicOpenedCopy,
  buildOracleMilestoneCopy,
  buildRoutineCompletedCopy,
  buildStageReachedCopy,
  buildStreakMilestoneCopy,
  connectionAcceptedSourceKey,
  decodeActivityCursor,
  emptyCopyForFeed,
  encodeActivityCursor,
  formatActivityAge,
  forumReplyPostedSourceKey,
  forumTopicHref,
  isActivityInboxOnlyKind,
  isOracleConsultationMilestone,
  kindsForActivityFilter,
  parseActivityEventHref,
  routineActivitySourceKey,
  toActivityEventView,
  groupActivityByDay,
  type ActivityEventView,
} from './activity-events'

describe('activity event copy and mapping', () => {
  it('builds an idempotent source key from liturgy identity and date', () => {
    expect(routineActivitySourceKey('silent-synchronization', '2026-08-27')).toBe(
      'routine:silent-synchronization:2026-08-27'
    )
  })

  it('describes a sealed liturgy without inventing credits, fathoms, or torque', () => {
    const task = CANONICAL_ALIGNMENT_TASKS.find((t) => t.key === 'silent-synchronization')
    expect(task).toBeDefined()
    const copy = buildRoutineCompletedCopy(task!)
    expect(copy.kind).toBe(ACTIVITY_EVENT_KIND_ROUTINE_COMPLETED)
    expect(copy.title).toBe('Sit in silence sealed')
    expect(copy.detail).toBe('The Early morning liturgy is complete.')
    expect(copy.valueBadge).toBe('Early morning')
    const blob = `${copy.title} ${copy.detail} ${copy.valueBadge}`
    expect(blob).not.toMatch(/luxury sedan/i)
    expect(blob).not.toMatch(/\+450/)
    expect(blob).not.toMatch(/3,?400/)
    expect(blob).not.toMatch(/MC\b/)
    expect(blob).not.toMatch(/fathom/i)
    expect(blob).not.toMatch(/torque/i)
    expect(blob).not.toContain('//')
  })

  it('describes alignment, streak, and stage pulses with data-rich badges', () => {
    const aligned = buildDayAlignedCopy(8, 8)
    expect(aligned.kind).toBe(ACTIVITY_EVENT_KIND_DAY_ALIGNED)
    expect(aligned.title).toBe('Daily alignment complete')
    expect(aligned.valueBadge).toBe('8/8')

    const streak = buildStreakMilestoneCopy(7)
    expect(streak.kind).toBe(ACTIVITY_EVENT_KIND_STREAK_MILESTONE)
    expect(streak.title).toBe('7-day streak')
    expect(streak.valueBadge).toBe('7d')

    const stage = buildStageReachedCopy(2)
    expect(stage.kind).toBe(ACTIVITY_EVENT_KIND_STAGE_REACHED)
    expect(stage.title).toMatch(/Soft-Shed/)
    expect(stage.valueBadge).toBe('Stage 2')
    expect(`${aligned.title} ${streak.title} ${stage.title}`).not.toContain('//')
  })

  it('keeps empty-state copy in-world, warm, and free of help-desk phrasing', () => {
    expect(ACTIVITY_STREAM_EMPTY_COPY.title).toBe('The circle is quiet')
    expect(ACTIVITY_STREAM_EMPTY_COPY.body).toMatch(/connection/)
    expect(ACTIVITY_STREAM_EMPTY_COPY.body).toMatch(/You/)
    expect(ACTIVITY_STREAM_EMPTY_COPY.body).not.toMatch(/no activity yet/i)
    expect(ACTIVITY_STREAM_SELF_EMPTY_COPY.body).toMatch(/liturgy/)
    expect(ACTIVITY_STREAM_SUBTITLE).not.toContain('//')
    expect(`${ACTIVITY_STREAM_EMPTY_COPY.title} ${ACTIVITY_STREAM_EMPTY_COPY.body}`).not.toContain('//')
    expect(emptyCopyForFeed('self', 'all').title).toBe(ACTIVITY_STREAM_SELF_EMPTY_COPY.title)
    expect(emptyCopyForFeed('circle', 'streaks').title).toMatch(/slice/i)
  })

  it('maps filter slices onto registered kinds', () => {
    expect(kindsForActivityFilter('all')).toBeNull()
    expect(kindsForActivityFilter('highlights')).toEqual([
      ACTIVITY_EVENT_KIND_DAY_ALIGNED,
      ACTIVITY_EVENT_KIND_STREAK_MILESTONE,
      ACTIVITY_EVENT_KIND_STAGE_REACHED,
      ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED,
      ACTIVITY_EVENT_KIND_FORUM_TOPIC_OPENED,
      ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED,
      ACTIVITY_EVENT_KIND_ORACLE_MILESTONE,
    ])
    expect(kindsForActivityFilter('liturgies')).toEqual([
      ACTIVITY_EVENT_KIND_ROUTINE_COMPLETED,
      ACTIVITY_EVENT_KIND_DAY_ALIGNED,
    ])
    expect(kindsForActivityFilter('streaks')).toEqual([ACTIVITY_EVENT_KIND_STREAK_MILESTONE])
    expect(kindsForActivityFilter('stages')).toEqual([ACTIVITY_EVENT_KIND_STAGE_REACHED])
    expect(kindsForActivityFilter('community')).toEqual([
      ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED,
      ACTIVITY_EVENT_KIND_FORUM_TOPIC_OPENED,
      ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED,
      ACTIVITY_EVENT_KIND_ORACLE_MILESTONE,
      'poke_sent',
      'poke_received',
    ])
    expect(isActivityInboxOnlyKind('forum_mention')).toBe(true)
    expect(isActivityInboxOnlyKind('forum_reply')).toBe(true)
    expect(isActivityInboxOnlyKind(ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED)).toBe(false)
  })

  it('describes connection, community, and oracle pulses without inventing veteran proof', () => {
    const bond = buildConnectionAcceptedCopy('shell_sib')
    expect(bond.kind).toBe(ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED)
    expect(bond.title).toBe('Circle widened')
    expect(bond.detail).toBe('Connected with shell_sib.')
    expect(connectionAcceptedSourceKey('b', 'a')).toBe('connection:a:b')

    const topic = buildForumTopicOpenedCopy('Hold the quiet', 'General Discussion')
    expect(topic.kind).toBe(ACTIVITY_EVENT_KIND_FORUM_TOPIC_OPENED)
    expect(topic.title).toBe('Hold the quiet')
    expect(topic.detail).toBe('Opened a thread on General Discussion.')
    expect(forumTopicHref('general-discussion', 'hold-the-quiet')).toBe(
      '/forum/general-discussion/hold-the-quiet'
    )

    const reply = buildForumReplyPostedCopy('Hold the quiet', 'General Discussion')
    expect(reply.kind).toBe(ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED)
    expect(reply.title).toBe('Hold the quiet')
    expect(reply.detail).toBe('Replied on General Discussion.')
    expect(forumReplyPostedSourceKey('post-1')).toBe('forum_reply_posted:post-1')
    expect(forumTopicHref('general-discussion', 'hold-the-quiet', 'post-1')).toBe(
      '/forum/general-discussion/hold-the-quiet#post-post-1'
    )
    expect(alignmentActivityHref()).toBe('/alignment')

    const first = buildOracleMilestoneCopy(1)
    expect(first.title).toBe('First consultation')
    expect(buildOracleMilestoneCopy(10).title).toBe('10 consultations held')
    expect(isOracleConsultationMilestone(1)).toBe(true)
    expect(isOracleConsultationMilestone(3)).toBe(false)

    const blob = `${bond.title} ${topic.detail} ${first.detail}`
    expect(blob).not.toContain('//')
    expect(blob).not.toMatch(/luxury sedan/i)
    expect(ACTIVITY_STREAM_GUEST_LOCK_MESSAGE).not.toContain('//')
    expect(ACTIVITY_STREAM_SUBTITLE).toMatch(/Oracle/)
  })

  it('parses stream hrefs for dashboard, forum, oracle, and member dossiers', () => {
    expect(parseActivityEventHref('/dashboard')).toEqual({ kind: 'dashboard' })
    expect(parseActivityEventHref('/alignment')).toEqual({ kind: 'alignment' })
    expect(parseActivityEventHref('/dashboard#daily-routine-hub')).toEqual({ kind: 'alignment' })
    expect(parseActivityEventHref('/oracle')).toEqual({ kind: 'oracle' })
    expect(parseActivityEventHref('/forum/general-discussion/hold-the-quiet')).toEqual({
      kind: 'forum-topic',
      categorySlug: 'general-discussion',
      topicSlug: 'hold-the-quiet',
    })
    expect(parseActivityEventHref('/forum/general-discussion/hold-the-quiet#post-1')).toEqual({
      kind: 'forum-topic',
      categorySlug: 'general-discussion',
      topicSlug: 'hold-the-quiet',
      hash: 'post-1',
    })
    expect(parseActivityEventHref('/member/shell_sib')).toEqual({
      kind: 'member',
      profileId: 'shell_sib',
    })
    expect(parseActivityEventHref('/connections')).toEqual({ kind: 'connections' })
    expect(parseActivityEventHref('https://moltology.org/oracle')).toEqual({ kind: 'none' })
  })

  it('encodes and decodes a stable feed cursor', () => {
    const encoded = encodeActivityCursor('2026-08-27T17:46:00.000Z', 'evt-1')
    expect(decodeActivityCursor(encoded)).toEqual({
      createdAt: '2026-08-27T17:46:00.000Z',
      id: 'evt-1',
    })
    expect(decodeActivityCursor('nope')).toBeNull()
    expect(decodeActivityCursor('not-a-date|evt-1')).toBeNull()
  })

  it('formats relative ages from a frozen now', () => {
    const now = new Date('2026-08-27T18:00:00.000Z')
    expect(formatActivityAge(new Date('2026-08-27T17:59:40.000Z'), now)).toBe('just now')
    expect(formatActivityAge(new Date('2026-08-27T17:59:00.000Z'), now)).toBe('1 minute ago')
    expect(formatActivityAge(new Date('2026-08-27T17:14:00.000Z'), now)).toBe('46 minutes ago')
    expect(formatActivityAge(new Date('2026-08-27T17:00:00.000Z'), now)).toBe('1 hour ago')
    expect(formatActivityAge(new Date('2026-08-27T12:00:00.000Z'), now)).toBe('6 hours ago')
    expect(formatActivityAge(new Date('2026-08-26T18:00:00.000Z'), now)).toBe('yesterday')
    expect(formatActivityAge(new Date('2026-08-24T18:00:00.000Z'), now)).toBe('3 days ago')
  })

  it('maps a stored row into a dashboard view without canned veteran proof', () => {
    const now = new Date('2026-08-27T18:00:00.000Z')
    const view = toActivityEventView(
      {
        id: 'evt-1',
        userId: 'user-1',
        kind: ACTIVITY_EVENT_KIND_ROUTINE_COMPLETED,
        title: 'Sit in silence sealed',
        detail: 'The 05:30 liturgy is complete.',
        valueBadge: '05:30',
        createdAt: new Date('2026-08-27T17:46:00.000Z'),
        actorHandle: 'claw_lord',
        actorLarvaId: 'LARVA UNIT #1',
        actorStage: 1,
      },
      now,
      'user-1'
    )
    expect(view.category).toBe('ROUTINES')
    expect(view.categoryLabel).toBe('Liturgy')
    expect(view.occurredLabel).toBe('14 minutes ago')
    expect(view.occurredAt).toBe('2026-08-27T17:46:00.000Z')
    expect(view.actor.displayName).toBe('claw_lord')
    expect(view.isOwn).toBe(true)
    expect(activityEventStats(view).some((stat) => stat.value === '05:30')).toBe(true)
  })

  it('maps connection and oracle rows into honest stats', () => {
    const now = new Date('2026-08-27T18:00:00.000Z')
    const connection = toActivityEventView(
      {
        id: 'evt-bond',
        userId: 'user-1',
        kind: ACTIVITY_EVENT_KIND_CONNECTION_ACCEPTED,
        title: 'Circle widened',
        detail: 'Connected with shell_sib.',
        valueBadge: 'Bond',
        href: '/member/shell_sib',
        metadata: { peerName: 'shell_sib' },
        createdAt: new Date('2026-08-27T17:46:00.000Z'),
        actorHandle: 'claw_lord',
        actorLarvaId: 'LARVA UNIT #1',
        actorStage: 1,
      },
      now,
      'user-1'
    )
    expect(connection.categoryLabel).toBe('Circle')
    expect(connection.highlight).toBe(true)
    expect(activityEventStats(connection).some((stat) => stat.value === 'shell_sib')).toBe(true)

    const oracle = toActivityEventView(
      {
        id: 'evt-oracle',
        userId: 'user-1',
        kind: ACTIVITY_EVENT_KIND_ORACLE_MILESTONE,
        title: 'First consultation',
        detail: 'Opened a channel with the Synaptic Oracle.',
        valueBadge: '1',
        href: '/oracle',
        metadata: { consultationCount: 1 },
        createdAt: new Date('2026-08-27T17:46:00.000Z'),
        actorHandle: 'claw_lord',
        actorLarvaId: 'LARVA UNIT #1',
        actorStage: 1,
      },
      now,
      'user-1'
    )
    expect(oracle.category).toBe('ORACLE')
    expect(activityEventStats(oracle).some((stat) => stat.label === 'Held')).toBe(true)
  })

  it('surfaces a hail on a forum reply without turning the stream into an inbox', () => {
    const now = new Date('2026-08-27T18:00:00.000Z')
    const reply = toActivityEventView(
      {
        id: 'evt-reply',
        userId: 'friend-1',
        kind: ACTIVITY_EVENT_KIND_FORUM_REPLY_POSTED,
        title: 'Hold the quiet',
        detail: 'Replied on General Discussion.',
        valueBadge: 'Reply',
        href: '/forum/general-discussion/hold-the-quiet#post-post-1',
        metadata: {
          categoryName: 'General Discussion',
          mentionedHandles: ['shell_sib'],
        },
        createdAt: new Date('2026-08-27T17:46:00.000Z'),
        actorHandle: 'claw_lord',
        actorLarvaId: 'LARVA UNIT #1',
        actorStage: 2,
      },
      now,
      'user-1'
    )
    expect(reply.categoryLabel).toBe('Community')
    expect(reply.isOwn).toBe(false)
    expect(activityEventStats(reply).some((stat) => stat.label === 'Board')).toBe(true)
    expect(activityEventStats(reply).some((stat) => stat.value === 'shell_sib')).toBe(true)
  })
})

describe('groupActivityByDay', () => {
  const now = new Date(2026, 10, 9, 9, 40)
  const at = (d: Date) => ({ id: d.toISOString(), occurredAt: d.toISOString() }) as unknown as ActivityEventView

  it('labels today and yesterday and dates older days, in feed order', () => {
    const events = [
      at(new Date(2026, 10, 9, 8, 0)),
      at(new Date(2026, 10, 9, 1, 0)),
      at(new Date(2026, 10, 8, 22, 0)),
      at(new Date(2026, 10, 3, 12, 0)),
      at(new Date(2025, 11, 30, 12, 0)),
    ]
    const groups = groupActivityByDay(events, now)
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Yesterday', 'Tue, Nov 3', 'Tue, Dec 30, 2025'])
    expect(groups[0].events).toHaveLength(2)
  })

  it('keeps one group per day across appended pages', () => {
    const events = [at(new Date(2026, 10, 8, 22, 0)), at(new Date(2026, 10, 8, 7, 0))]
    expect(groupActivityByDay(events, now)).toHaveLength(1)
  })
})
