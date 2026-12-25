---
id: data
title: Data, storage & cost
order: 10
color: '#c9d36a'
summary: The app runs inside Neon Free and Vercel Hobby limits. Retention windows, polling rules, and the asset budget keep it there.
rules:
  - id: data.member-share-previews
    title: Public member profiles and link previews
    kind: permission
    statement: Anyone can open a member profile without signing in. It shows name, stage, avatar, join date, Moltmax rating, bio, traits, bonds, and equipped gear, never auth names, email, settings, or unequipped inventory. Friend requests and member search still require sign-in. Link previews show only the name and portrait, with generic metadata for missing members.
    anchors:
      - file: src/lib/server/member-share-data.ts
        symbol: getMemberShareIdentity
      - file: src/lib/server/db-services.ts
        symbol: getPublicProfileHandler
      - file: src/lib/server/db-services.ts
        symbol: getMemberLoadoutHandler
    tests: [src/lib/server/member-share-data.test.ts, src/routes/_hud/member/-share.test.ts, src/lib/server/member-dossier.test.ts, src/components/hud/member/MemberProfilePage.test.tsx]
  - id: data.neon-compute-budget
    title: Let Neon compute sleep
    kind: invariant
    statement: Neon Free suspends after about 5 idle minutes and has a 100 CU-hour monthly budget. No client may poll the database more often than every 6 minutes, and background keepalives are not allowed.
    anchors:
      - file: src/lib/notifications-refresh.ts
        symbol: NOTIFICATIONS_MIN_INTERVAL_MS
      - file: docs/neon-storage-retention.md
        symbol: Current constraints
  - id: data.storage-headroom
    title: Storage headroom alerts
    kind: threshold
    statement: The Neon Free branch cap is 512 MB. The retention report warns at 40% used and is critical at 70%.
    anchors:
      - file: src/lib/data-retention.ts
        symbol: NEON_FREE_BRANCH_LIMIT_BYTES
      - file: src/lib/data-retention.ts
        symbol: STORAGE_WARN_RATIO
      - file: src/lib/data-retention.ts
        symbol: STORAGE_CRITICAL_RATIO
    tests: [src/lib/data-retention.test.ts]
  - id: data.retention-windows
    title: Lean retention windows
    kind: threshold
    statement: By default, activity events and read notifications keep 14 days, unread notifications 90, Moltmatch swipes 30, per-task completions 45 (daily counts 400), and Oracle messages 90 days before summarize and archive. The lenient profile relaxes all of them.
    dependsOn: [data.storage-headroom]
    anchors:
      - file: src/lib/data-retention.ts
        symbol: LEAN_WINDOWS
      - file: src/lib/data-retention.ts
        symbol: LENIENT_WINDOWS
    tests: [src/lib/data-retention.test.ts]
  - id: data.retention-dry-run
    title: Retention is report-only
    kind: gate
    status: soft-launch
    statement: Retention runs as a weekly dry-run report that refuses to apply. Nothing is deleted automatically yet.
    dependsOn: [data.retention-windows]
    flag:
      level: watch
      note: The windows are defined but no job enforces them. Storage grows until the apply phase ships.
    anchors:
      - file: src/lib/data-retention.ts
        symbol: buildTablePolicies
      - file: scripts/db-retention-report.ts
        symbol: main
  - id: data.canonical-content
    title: Canonical content is kept
    kind: invariant
    statement: Forum, blog, changelog, and catalog rows are canonical and never expire, and so are the Gem and Credit ledgers, because balances are their full sums. The simulator is throttled instead to control growth.
    dependsOn: [data.retention-windows]
    anchors:
      - file: src/lib/data-retention.ts
        symbol: buildTablePolicies
  - id: data.public-article-privacy
    title: Only published articles are public
    kind: permission
    statement: Public article and Markdown lookups return an article only when it is explicitly published. Articles and releases built in from content/ answer first, and the database answers for anything published since the last deploy. Missing and unpublished articles return no content.
    anchors:
      - file: src/lib/server/editorial-archive.ts
        symbol: archivedNewsPost
      - file: src/lib/server/db-services.ts
        symbol: getBlogPostBySlugHandler
      - file: src/routes/news/$slug.tsx
        symbol: Route
      - file: src/routes/news/{$slug}[.]md.ts
        symbol: Route
    tests: [src/lib/server/blog-post-privacy.test.ts, src/lib/server/editorial-archive.test.ts]
  - id: data.migrations-via-ci
    title: Production migrations run in CI
    kind: flow
    statement: Schema changes are generated with Drizzle and applied on the dev branch. Production is migrated only by the migrate workflow on merge to main, never by hand.
    anchors:
      - file: .github/workflows/migrate.yml
        symbol: npm run db:migrate
  - id: data.asset-budget
    title: Asset budget
    kind: limit
    statement: No tracked file may exceed 1 MB unless allowlisted, and public/ only holds essential brand assets. Heavy media goes to the S3 bucket.
    anchors:
      - file: scripts/check-asset-budget.ts
        symbol: MAX_FILE_MB
      - file: AGENTS.md
        symbol: Assets and media
  - id: data.avatar-look-server
    title: Painted avatar state retired
    kind: invariant
    status: deprecated
    statement: Painted loadouts and cached portrait keys are ignored when reading saved avatar configs. Saving an avatar stores body, face, and scene traits. Equipment appearance is maintained in a separate server-owned snapshot.
    anchors:
      - file: src/lib/lobster-avatar.ts
        symbol: parseLobsterAvatarConfig
      - file: src/lib/avatar/config-schema.ts
        symbol: avatarConfigShape
    tests: [src/lib/lobster-avatar.test.ts]
  - id: data.avatar-portraits
    title: Every character picture is the 3D character
    kind: invariant
    statement: Full-body characters render live in 3D, and portraits, creator option cards and gear icons are stills of the same 3D character, drawn in the browser. There is no 2D drawing; while a picture loads a loader shows, and a browser without 3D shows a plain silhouette. Nothing is drawn on the server.
    dependsOn: [data.avatar-look-server]
    anchors:
      - file: src/lib/avatar3d-portrait-queue.ts
        symbol: requestStill3D
    tests: [src/components/hud/LobsterAvatarPortrait.test.tsx, src/components/hud/LobsterAvatarFullBody.test.tsx]
  - id: data.saved-portraits
    title: Portraits are stored once per look
    kind: flow
    statement: After a member saves, their browser uploads a 256 by 256 WebP portrait of at most 120 KB. The server names it by a hash of the saved look plus worn gear and stores it once in the public bucket. Other browsers show the stored image only while the hash still matches the member's look, and draw the character themselves otherwise.
    dependsOn: [data.avatar-portraits, access.write-auth]
    anchors:
      - file: src/lib/server/avatar-still.ts
        symbol: saveAvatarStillHandler
      - file: src/lib/avatar-still.ts
        symbol: avatarStillHash
      - file: src/lib/avatar-still.ts
        symbol: storedStillUrl
    tests: [src/lib/avatar-still.test.ts]
  - id: data.community-photo
    title: Group photo retakes at most daily
    kind: flow
    statement: The forum group photo shows up to 48 members with a saved character. When the cast or a look changes and the stored photo is at least a day old, a signed-in visitor's browser draws a new photo and uploads it. The server stores it only when it is still due, matches the current cast exactly, and is a 1800 by 720 WebP of at most 1.5 MB.
    dependsOn: [data.saved-portraits, access.write-auth]
    anchors:
      - file: src/lib/community-photo.ts
        symbol: photoDue
      - file: src/lib/community-photo.ts
        symbol: RETAKE_AFTER_MS
      - file: src/lib/server/community-photo.ts
        symbol: saveCommunityPhotoHandler
    tests: [src/lib/community-photo.test.ts]
  - id: data.character-atomic-save
    title: Character saves are atomic and versioned
    kind: invariant
    statement: Character saves validate the verified member, every owned placement, slot compatibility, and vault capacity. Members can only place pieces they own, which means the starter set, their unlocks, and pieces already placed. A locked database function commits body configuration, equipment, appearance snapshot, and revision together; stale revisions fail without partial changes.
    dependsOn: [access.write-auth]
    anchors:
      - file: src/lib/server/db-services.ts
        symbol: saveCharacterHandler
      - file: src/lib/character-appearance.ts
        symbol: validateCharacterPlacements
    tests: [src/lib/character-appearance.test.ts, src/lib/server/character.integration.test.ts]
  - id: data.character-public-appearance
    title: Public portraits share equipped visuals
    kind: invariant
    statement: Public member and author payloads include complete body traits and compact equipped visual keys. They do not expose inventory instances or vault contents. Saved characters take precedence over account photos.
    dependsOn: [data.character-atomic-save]
    anchors:
      - file: src/lib/server/db-services.ts
        symbol: publicAvatarConfig
      - file: src/components/UserAvatar.tsx
        symbol: UserAvatar
      - file: src/components/forum/ForumAvatar.tsx
        symbol: ForumAvatar
    tests: [src/components/UserAvatar.test.tsx, src/components/forum/ForumAvatar.test.tsx]

---

Most cost decisions trace back to two limits: Neon Free compute hours and Vercel Hobby Active CPU. Anything that polls, keeps compute awake, or grows storage without bound has to justify itself here.
