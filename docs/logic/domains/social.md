---
id: social
title: Identity & social
order: 9
color: '#9fe8ff'
summary: Members claim one unique handle, and feeds only show real activity from the member and their friends. Empty stays honest.
rules:
  - id: social.handle-rules
    title: Handle format
    kind: limit
    statement: A handle is 3 to 20 letters, numbers, or underscores. It is unique regardless of case. Reserved words and obvious impersonation are rejected, not rewritten.
    anchors:
      - file: src/lib/member-handle.ts
        symbol: HANDLE_MIN_LENGTH
      - file: src/lib/member-handle.ts
        symbol: HANDLE_MAX_LENGTH
      - file: src/lib/member-handle.ts
        symbol: parseMemberHandle
      - file: src/db/schema.ts
        symbol: profiles.handle
    tests: [src/lib/member-handle.test.ts]
  - id: social.handle-at-character-create
    title: Handle is claimed once, at character create
    kind: flow
    statement: Signup asks only for email and password. The handle is claimed in the character-create step, and Settings is the later way to claim or change it. There is no extra popup.
    dependsOn: [social.handle-rules]
    anchors:
      - file: src/lib/member-handle.ts
        symbol: parseMemberHandle
  - id: social.handle-change-cooldown
    title: 30-day handle change cooldown
    kind: limit
    statement: Claiming a first handle does not start a cooldown. Once a member has a handle, changing it records the timestamp and locks further changes for 30 days.
    dependsOn: [social.handle-rules, social.handle-at-character-create]
    anchors:
      - file: src/lib/member-handle.ts
        symbol: HANDLE_CHANGE_COOLDOWN_DAYS
      - file: src/lib/member-handle.ts
        symbol: getHandleChangeCooldown
      - file: src/db/schema.ts
        symbol: profiles.handleChangedAt
    tests: [src/lib/member-handle.test.ts, src/lib/server/member-handle.test.ts]
  - id: social.public-name
    title: Public name fallback
    kind: invariant
    statement: Everywhere a member is named, show the claimed handle, or else their unique larva unit. The auth display name is never used as a public name.
    dependsOn: [social.handle-rules]
    anchors:
      - file: src/lib/member-handle.ts
        symbol: resolveMemberPublicName
    tests: [src/lib/member-handle.test.ts]
  - id: social.honest-feeds
    title: Feeds show only real activity
    kind: invariant
    statement: Activity feeds come from real rows in activity_events. There is no canned or seeded proof, and failures and guests get an empty stream.
    anchors:
      - file: src/lib/activity-events.ts
        symbol: ACTIVITY_EVENT_KINDS
      - file: src/lib/server/activity-log.ts
        symbol: listActivityFeed
    tests: [src/lib/activity-events.test.ts, src/lib/server/activity-events.test.ts]
  - id: social.circle-scope
    title: Circle means accepted friends
    kind: permission
    statement: The Circle feed shows only accepted friends' pulses marked for friends or public. The You feed shows the member's own pulses. Both load newest first in pages of 20, at most 50 at a time.
    dependsOn: [social.honest-feeds]
    anchors:
      - file: src/lib/server/activity-log.ts
        symbol: listActivityFeed
  - id: social.suggestions
    title: Synaptic nearby suggestions
    kind: threshold
    statement: Connections suggests up to 5 members. It excludes self, friends, pending requests, and dismissed members, and prefers the same stage, then an adjacent stage, then recent activity.
    anchors:
      - file: src/lib/connections.ts
        symbol: SYNAPTIC_NEARBY_LIMIT
      - file: src/lib/connections.ts
        symbol: compareSynapticNearby
    tests: [src/lib/connections.test.ts]
  - id: social.remote-inbox-off
    title: Inbox reads without a timer
    kind: limit
    statement: The notification inbox reads the server on page load, when the bell opens, and when the tab regains focus, no more than once every 6 minutes. There is no polling timer. The panel shows the latest 30 notifications with an exact unread count. One flag turns every read off on both client and server.
    dependsOn: [data.neon-compute-budget]
    anchors:
      - file: src/lib/notifications-refresh.ts
        symbol: NOTIFICATIONS_REMOTE_INBOX_ENABLED
      - file: src/lib/notifications-refresh.ts
        symbol: NOTIFICATIONS_MIN_INTERVAL_MS
    tests: [src/lib/notifications-refresh.test.ts]
  - id: social.referrals
    title: Signup referral attribution
    kind: flow
    statement: An invitation link remembers its inviter for 30 days in a private same-site cookie. Only new account creation can assign a referrer; attribution cannot be replaced. Existing members return to the inviter's profile. Friendship always requires a separate request and acceptance.
    anchors:
      - file: src/lib/server/referrals.ts
        symbol: captureSignupReferral
      - file: src/lib/server/referrals.ts
        symbol: handleInvitation
    tests: [src/lib/server/referrals.integration.test.ts, src/lib/auth-welcome.test.ts]
  - id: social.moltmatch
    title: Moltmatch discovery deck and swipe passes
    kind: flow
    statement: Moltmatch deals up to 18 members per batch, blending incoming friend requests with stage-close and wildcard members. Swiping right sends a friend request or completes an instant match when an incoming request exists; swiping left hides the member for 14 days without notifying them.
    dependsOn: [social.suggestions]
    anchors:
      - file: src/lib/moltmatch.ts
        symbol: MOLTMATCH_DECK_LIMIT
      - file: src/lib/moltmatch.ts
        symbol: MOLTMATCH_PASS_COOLDOWN_DAYS
      - file: src/lib/moltmatch.ts
        symbol: blendMoltmatchDeck
      - file: src/lib/simulation-social.ts
        symbol: MAX_SIM_PENDING_REQUESTS_PER_REAL_MEMBER
    tests: [src/lib/moltmatch.test.ts, src/lib/simulation-social.test.ts]
---

Social surfaces follow one rule. Show real people and real activity, or show nothing. A quiet new account sees an honest, empty stream instead of fake veterans.
