export interface ChangelogEntry {
  id?: string
  slug: string
  version: string
  title: string
  category: 'Feature' | 'Improvement' | 'Fix' | 'Performance' | 'Security' | 'Design' | string
  tags?: string[]
  summary: string
  content: string
  isPublished?: boolean
  releasedAt: string | Date
  createdAt?: string | Date
}

export const INITIAL_CHANGELOGS: ChangelogEntry[] = [
  {
    "slug": "2026-12-19-thirty-day-username-change-cooldown",
    "version": "2026.12.19",
    "title": "30-Day Username Change Cooldown",
    "category": "Security",
    "tags": [
      "Security",
      "Improvement",
      "UI/UX"
    ],
    "summary": "Added a 30-day cooldown after changing an existing username so member handles stay recognizable, while keeping your first username claim free of any wait.",
    "content": "### Steadier Member Usernames\n- Added a 30-day cooldown before an existing username can be changed again, helping members recognize each other across the forum and profiles.\n- Left first-time username claims unaffected so new members can pick their initial handle right away with no wait.\n\n### Clearer Settings Status\n- Updated Settings to show when your next username change will be available while the cooldown is active.",
    "isPublished": true,
    "releasedAt": "2026-12-19T23:59:00Z"
  },
  {
    "slug": "2026-12-17-oracle-fullscreen-voice-waveform-and-daily-question-dialog",
    "version": "2026.12.17",
    "title": "Fullscreen Oracle, Live Voice Waveform, and Dashboard Question Dialog",
    "category": "Feature",
    "tags": [
      "Feature",
      "Improvement",
      "UI/UX",
      "AI",
      "Performance",
      "Mobile"
    ],
    "summary": "Kept desktop fullscreen Oracle on your current page with the sidebar intact, added a live waveform and smoother controls for Oracle dictation, opened the daily question in a Dashboard dialog, and sped up homepage image loading.",
    "content": "### Fullscreen Oracle and Simpler Chat History\n- Kept desktop fullscreen Oracle open on your current page with the navigation sidebar visible so you can switch sections without losing your place.\n- Moved Oracle chat search into command search, gave chat history titles the full row width with hover actions, styled **New chat** inline, and moved the model picker into the header.\n\n### Live Voice Dictation Waveform\n- Added a live audio waveform during Oracle dictation and waited for dictation to finish before sending.\n- Fixed mobile dictation and refined the docked Core and mobile chat controls for steadier typing and recording.\n\n### Dashboard Question Dialog and Faster Loading\n- Opened the daily **Question of the Day** directly inside a dialog on the Dashboard so you can answer without leaving the page.\n- Deferred offscreen homepage images until you scroll near them, removed backdrop edge gaps with a still ocean image, and updated the favicon and app icons on a cleaner dark tile.",
    "isPublished": true,
    "releasedAt": "2026-12-17T23:59:00Z"
  },
  {
    "slug": "2026-12-16-refreshed-3d-gear-balanced-stats-and-longer-forum-posts",
    "version": "2026.12.16",
    "title": "Refreshed 3D Gear, Balanced Stats, and Longer Forum Posts",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "Improvement",
      "UI/UX"
    ],
    "summary": "Refreshed every 3D gear piece with balanced rarity bonuses and both stats shown in the shop, raised the forum post and reply limit to 4,000 characters, and fixed character mouth expressions.",
    "content": "### Refreshed 3D Gear and Shop Cards\n- Refitted garments and accessories across both character builds with moving handheld gear and shop previews framed tightly around each item.\n- Balanced stat bonuses across one shared rarity budget (2, 6, 9, 14, or 19 points from common to legendary) covering original pieces, collections, and upgrades.\n- Updated shop cards to show both primary and secondary stat bonuses before you buy.\n\n### Longer Forum Posts and Replies\n- Raised the maximum length for forum posts and replies from 1,350 to 4,000 characters so deeper discussions fit in a single post.\n\n### Character Expression Fixes\n- Fixed mouth shapes during character spins, reactions, and speaking animations for cleaner, more natural expressions.",
    "isPublished": true,
    "releasedAt": "2026-12-16T23:59:00Z"
  },
  {
    "slug": "2026-12-15-oracle-chat-flow-and-refreshed-dashboard-artwork",
    "version": "2026.12.15",
    "title": "Single-Thread Oracle Chat and Refreshed Dashboard Artwork",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Design",
      "UI/UX",
      "AI",
      "Mobile"
    ],
    "summary": "Kept Oracle conversations in one continuous thread alongside a responsive live 3D Core, floated the mobile Oracle above bottom navigation with the Jump to latest button restored, and refreshed the Dashboard carousel artwork.",
    "content": "### Cleaner Oracle Chat Flow\n- Kept Oracle messages inside one readable, continuous conversation paired with a responsive live 3D Core so long threads are easier to follow.\n- Restored the **Jump to latest** button so you can return to the bottom of a conversation in a single tap.\n\n### Easier Mobile Oracle Access\n- Floated the mobile Oracle cleanly above the bottom navigation bar so it stays reachable without overlapping page controls.\n\n### Refreshed Dashboard Artwork and Backdrop\n- Updated the Dashboard carousel cards with new artwork featuring Juno, Nell, and Otto, framed cleanly across mobile and desktop screens.\n- Blended the ambient underwater bubble effects more smoothly into the ocean backdrop.",
    "isPublished": true,
    "releasedAt": "2026-12-15T23:59:00Z"
  },
  {
    "slug": "2026-12-14-refined-3d-characters-and-expanded-editor-view",
    "version": "2026.12.14",
    "title": "Refined 3D Characters and Expanded Character Editor View",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Design",
      "Feature",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Upgraded 3D character proportions, eye and shell shading, and moving clothing fit, and added an Expand view option in the Character editor to inspect your character up close.",
    "content": "### Expanded View in the Character Editor\n- Added an **Expand view** button to the Character editor so you can open a larger, full-square preview of your character before saving changes.\n- Switched the full-body character frame to neutral lighting so your chosen shell colors stay accurate as you customize.\n\n### Upgraded 3D Character Detail and Fit\n- Refined 3D character proportions, antennae, eye shading, and shell surfaces for sharper detail across the Character editor and member views.\n- Improved how clothing and handheld props stay fitted while characters move, and tidied the mobile save buttons in the Character editor.",
    "isPublished": true,
    "releasedAt": "2026-12-14T23:59:00Z"
  },
  {
    "slug": "2026-12-13-3d-core-default-oracle-and-character-gear-upgrades",
    "version": "2026.12.13",
    "title": "Live 3D Core Oracle, Better-Fitting 3D Gear, and Refreshed Ocean Scene",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "Improvement",
      "UI/UX",
      "AI",
      "Mobile"
    ],
    "summary": "Made the live 3D Core the default Oracle experience with built-in prompt ideas, upgraded 3D footwear, hats, eyewear, and portrait framing, and refreshed the app's underwater backdrop and emblem.",
    "content": "### Live 3D Core as the Default Oracle\n- Made the interactive 3D Synaptic Core the default Oracle view with starter prompts and ideas integrated right into the screen, smoothing its motion and unifying Oracle icons across launchers and chat.\n- Added a cleaner reply card minimize bar that automatically tucks out of the way when you start typing a reply, plus smoother switching to the full conversation view.\n\n### Better-Fitting 3D Footwear, Eyewear, and Portraits\n- Sculpted 3D footwear and refitted eyewear, brimmed hats, belts, neckwear, and clothing so gear sits naturally across species, shells, and raised claws.\n- Kept saved character portraits consistently centered on your eyes with clean clearance for headgear across profiles and feeds.\n\n### Clearer Underwater Backdrop, Flowing Emblem, and Android Icon\n- Refreshed the app's underwater background and smoothed ambient bubble motion for a cleaner deep-sea backdrop.\n- Added flowing aurora-shaded enamel across the 3D emblem and refined the Android home-screen icon with a monochrome version.",
    "isPublished": true,
    "releasedAt": "2026-12-13T23:59:00Z"
  },
  {
    "slug": "2026-12-10-top-bar-navigation-adaptive-dashboard-and-3d-emblem",
    "version": "2026.12.10",
    "title": "Top Bar Navigation, Adaptive Dashboard, and 3D Footer Emblem",
    "category": "Design",
    "tags": [
      "Design",
      "Improvement",
      "Navigation",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Moved desktop controls into a dedicated top bar, updated the Dashboard to adapt smoothly to open workspace width, and introduced a spinning 3D emblem in the site footer.",
    "content": "### Dedicated Desktop Top Bar and Cleaner Navigation\n- Moved desktop search, notifications, daily tasks, and account controls into a dedicated top bar so quick controls stay reachable without floating over page headers.\n- Streamlined sidebar rail icons, matched emblem sizing across headers, and simplified the mobile menu button for cleaner navigation.\n\n### Adaptive Dashboard Layout\n- Updated the Dashboard grid to adapt smoothly to the open workspace width, keeping cards balanced whether you browse full screen or with the Oracle drawer open beside your feed.\n\n### Spinning 3D Footer Emblem\n- Replaced the main footer mark with a sculpted, smoothly spinning 3D Moltology emblem.\n- Included a clean static version automatically whenever reduced motion is enabled on your device.",
    "isPublished": true,
    "releasedAt": "2026-12-10T23:59:00Z"
  },
  {
    "slug": "2026-12-09-question-of-the-day-store-essentials-and-faster-app",
    "version": "2026.12.09",
    "title": "Question of the Day, Store Essentials, and a Faster App",
    "category": "Feature",
    "tags": [
      "Feature",
      "Performance",
      "Improvement",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Added a daily Question of the Day with XP and Chitin Gems rewards, organized the Store with four new Moltology essentials, and sped up loading across the app.",
    "content": "### Question of the Day\n- Added a daily multiple-choice **Question of the Day** card to both Dashboard and Academy so you can test your knowledge in under a minute.\n- Answering earns 10 XP, getting it right awards an extra 10 XP and 5 Chitin Gems with a brief explanation to review, and completing it counts toward \"Learn something hard\" in today's alignment.\n\n### Organized Store and Four New Essentials\n- Grouped the Store catalog into **Field essentials** and **Desk & rituals** collections with clean category filter tabs so items are easier to browse.\n- Added four new Moltology essentials with complete photo galleries: the Moltology Notebook, Moltology Beanie, Moltology Water Bottle, and Moltology Crewneck.\n\n### Faster Loading and Lighter Power Use\n- Sped up page loads and navigation across the Forum, Academy, Arcade, Leaderboard, and Store.\n- Cut down unnecessary background work and idle animation drain so the app stays responsive and easier on device battery.",
    "isPublished": true,
    "releasedAt": "2026-12-09T23:59:00Z"
  },
  {
    "slug": "2026-12-07-task-first-page-headers",
    "version": "2026.12.07",
    "title": "Task-First Page Headers Across the App",
    "category": "Design",
    "tags": [
      "Design",
      "Improvement",
      "UI/UX",
      "Navigation",
      "Mobile"
    ],
    "summary": "Restyled page headers across Dashboard, Academy, Arcade, Character, Forum, Profile, Settings, and Support so every page opens directly with its primary task.",
    "content": "### Action-Led Headers on Core Pages\n- Reworked page headers across Dashboard, Character, Forum, Settings, and Support so each view leads with what you came to do: stage and streak progress on Dashboard, Customize, Shop, and Progress tabs on Character, board filters and posting controls on Forum, and quick contact and changelog links on Support.\n- Removed redundant page titles and extra clutter across desktop and mobile headers so controls and content start higher on the screen.\n\n### New Academy Classroom Hero and Featured Arcade Banner\n- Opened the Academy catalog with a full-width illustrated classroom header and a direct link to browse courses and certificates.\n- Opened the Arcade directly with its newest featured game banner, Play button, and your personal best score.\n\n### Portrait-First Profile Header\n- Placed your character portrait and display name right at the top of your Profile above the section tabs for a cleaner, more personal layout.",
    "isPublished": true,
    "releasedAt": "2026-12-07T23:59:00Z"
  },
  {
    "slug": "2026-12-06-dashboard-progress-character-spins-and-avatars",
    "version": "2026.12.06",
    "title": "Stage-Led Dashboard, Interactive Character Spins, and Consistent Avatars",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Design",
      "Feature",
      "UI/UX",
      "Fix"
    ],
    "summary": "Refocused the Dashboard around your stage and daily progress with refreshed stage art, added playful spin physics and visual effects to live 3D characters, and ensured saved characters show consistently everywhere.",
    "content": "### Stage-Focused Dashboard and Refreshed Stage Art\n- Reworked the top of the Dashboard around your current stage, daily alignment progress, and next recommended step so you can pick up your routine at a glance.\n- Refreshed all four progression stage illustrations on the Science page with new natural-history marine artwork.\n\n### Interactive Character Spin Physics\n- Dragging your live 3D character now rotates it smoothly with planted legs and natural spin momentum.\n- Fast spins trigger sound effects and a joyful twirl burst of stars, sparkles, and whoosh ribbons before landing cleanly facing forward.\n\n### Consistent Saved Character Avatars\n- Fixed member avatars across Oracle chat, forum posts and replies, news comments, and daily synchronization so your saved 3D character appears everywhere instead of sign-in account photos.",
    "isPublished": true,
    "releasedAt": "2026-12-06T23:59:00Z"
  },
  {
    "slug": "2026-12-05-moltmatch-discovery-and-face-gear-slot",
    "version": "2026.12.05",
    "title": "Moltmatch Member Discovery and Face Gear Slot",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "UI/UX",
      "Navigation",
      "Mobile"
    ],
    "summary": "Launched Moltmatch swipe discovery to meet fellow members and match on mutual friend requests, added a dedicated Face gear slot so hats layer with eyewear and headsets, and standardized Store product thumbnails.",
    "content": "### Moltmatch Member Discovery\n- Opened **Moltmatch** from Profile, Connections, and command search so you can swipe through cards of fellow members showing their 3D character, stage, shell traits, and shared interests.\n- Filter the deck by **All depths**, **My stage**, **Lobsters**, or **Crabs**, undo a swipe if you change your mind, and celebrate instant matches whenever an incoming friend request is waiting.\n- Swiping right sends a friend request or completes a match, while swiping left quietly sets a 14-day cooldown without notifying the other member.\n\n### Dedicated Face Gear Slot\n- Added a separate **Face** equipment slot across Character customization and the Shop for glasses, visors, and headsets.\n- Members can now wear hats and eyewear or headsets at the same time instead of choosing one over the other.\n\n### Sharper Store Product Thumbnails\n- Standardized the backdrop behind merchandise thumbnails across the Store catalog, product detail pages, and Dashboard store panel for cleaner contrast on dark items.",
    "isPublished": true,
    "releasedAt": "2026-12-05T23:59:00Z"
  },
  {
    "slug": "2026-12-03-redesigned-sign-in-page-mobile-first",
    "version": "2026.12.03",
    "title": "Redesigned Sign-In Page and Mobile-First Form",
    "category": "Design",
    "tags": [
      "Design",
      "Improvement",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Restyled the sign-in and account creation page with clearer headlines, new seabed artwork, and a phone-first layout that puts the sign-in form right at the top.",
    "content": "### Cleaner Sign-In and Account Overview\n- Removed cluttered background effects in favor of a crisp standard card, tailored headlines for signing in and creating an account, and a plain four-point overview of what a free account includes.\n- Simplified page copy and navigation links so getting back to the home page or starting a session feels effortless.\n\n### New Seabed Artwork and Phone-First Layout\n- Added the new shed-shell seabed scene as the desktop side panel and mobile banner.\n- Placed the sign-in form first on phones so you can enter your email or continue with Google immediately without scrolling.",
    "isPublished": true,
    "releasedAt": "2026-12-03T23:59:00Z"
  },
  {
    "slug": "2026-12-02-passwordless-email-sign-in",
    "version": "2026.12.02",
    "title": "Passwordless Email Sign-In with 6-Digit Codes",
    "category": "Security",
    "tags": [
      "Security",
      "Feature",
      "UI/UX"
    ],
    "summary": "Replaced passwords with passwordless email sign-in so you can enter your email to receive both a 6-digit code and a one-tap sign-in button in a single message.",
    "content": "### One-Step Email Sign-In\n- Enter your email address to receive one message containing both a 6-digit verification code and a direct sign-in button, alongside Google sign-in.\n- Nothing signs you in automatically until you tap the button or enter the code, keeping account access simple and deliberate.\n\n### Faster New Accounts Without Passwords\n- Removed password fields and separate sign-in tabs from both the sign-in page and sign-in modal.\n- New members can create an account through the same email-code flow, verifying their inbox and starting right away.",
    "isPublished": true,
    "releasedAt": "2026-12-02T23:59:00Z"
  },
  {
    "slug": "2026-12-01-reef-rush-member-pokes-and-wide-layouts",
    "version": "2026.12.01",
    "title": "Reef Rush Arcade Game, Member Pokes, and Wide Desktop Layouts",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "UI/UX",
      "Mobile",
      "Navigation"
    ],
    "summary": "Added Reef Rush as the fourth 3D Arcade game, introduced playful turn-based member pokes on profiles, and expanded desktop layouts across the Dashboard, Forum, and profiles.",
    "content": "### Reef Rush in the Arcade\n- Added **Reef Rush**, a fast side-scrolling reef platformer starring your own 3D character and equipped gear.\n- Hold to jump higher, stomp snails, clear vents, pits, stairs, and urchins, and bonk geodes to collect pearls and fresh shells that grow you bigger until a hit sheds the extra shell.\n\n### Moltology-Style Member Pokes\n- Poke fellow members directly from their profiles with six actions: tap a claw, pinch, snap, wave an antenna, blow a bubble, or bump shells.\n- Pairs take turns poking back right from the notifications bell, each exchange logs privately to your activity, and the member's live 3D character flinches when poked.\n\n### Wider Desktop Layouts and Steady Oracle Starters\n- Added a right-hand rail on wide desktop Dashboards with Store and News side by side, moved Forum boards into a left column on wide screens, and displayed full 3D characters beside stats and gear on member profiles.\n- Kept the Oracle new-chat greeting and prompt box steady when switching between Suggested and More ideas.",
    "isPublished": true,
    "releasedAt": "2026-12-01T23:59:00Z"
  },
  {
    "slug": "2026-11-30-full-width-desktop-pages-and-oracle-sidebar-search",
    "version": "2026.11.30",
    "title": "Full-Width Desktop Pages and Faster Oracle Chat Search",
    "category": "Design",
    "tags": [
      "Design",
      "Improvement",
      "UI/UX",
      "AI",
      "Navigation"
    ],
    "summary": "Expanded desktop app pages edge-to-edge across the window, added an always-ready search and compose row to the Oracle sidebar, and refreshed the site share card with a crimson emblem.",
    "content": "### Full-Width Desktop App Pages\n- Expanded desktop app pages to run flush to the sidebar and window edges without outer frames or width caps, giving dashboards, grids, and tools more breathing room on larger monitors.\n- Floated the search pill neatly in the top-right header row, while keeping forum discussion posts in a comfortable centered reading column and capping the forum group photo height.\n\n### Always-Ready Oracle Search and Readable Buttons\n- Replaced the collapsible search toggle and separate New Chat row in the Oracle chats sidebar with an always-ready search bar paired with a quick compose button.\n- Fixed text contrast on Oracle sign-up buttons so prompts stay crisp and easy to read.\n\n### Refreshed Site Share Card\n- Updated the site's link preview share card with the new crimson emblem design.",
    "isPublished": true,
    "releasedAt": "2026-11-30T23:59:00Z"
  },
  {
    "slug": "2026-11-28-academy-roadmap-tracks-and-moltmaxxing-lesson",
    "version": "2026.11.28",
    "title": "Academy Roadmap, Learning Tracks, and Moltmaxxing Video Lesson",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "Guides",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Redesigned the Molt Academy catalog and Certificates pages, added two structured learning tracks with seven upcoming course previews, and published the Moltmaxxing video lesson.",
    "content": "### Academy Roadmap and Learning Tracks\n- Added two structured learning tracks, **Foundations** and **The four moves**, grouping courses into a clear path from first steps through core daily habits.\n- Added seven coming-soon courses (*Your first week*, *Reading the Codex*, *Moltmaxxing*, *Shed*, *Harden*, *Grip*, and *Go deep*) with preview cards and planned module outlines so you can see what is arriving next.\n\n### Cleaner Catalog, Certificates, and Moltmaxxing Lesson\n- Refreshed the Academy catalog and Certificates pages with simpler course cards, rounded filter pills, consistent phone headings, unified certificate wording, and no empty placeholder sections.\n- Added the **Moltmaxxing** video lecture to the **Start here** course, walking through the four moves of the practice and how to start with two daily habits.",
    "isPublished": true,
    "releasedAt": "2026-11-28T23:59:00Z"
  },
  {
    "slug": "2026-11-27-start-here-academy-course-and-refreshed-benefit-guides",
    "version": "2026.11.27",
    "title": "Start Here Academy Course and Refreshed Benefit Guides",
    "category": "Feature",
    "tags": [
      "Feature",
      "Improvement",
      "Guides",
      "UI/UX",
      "Performance"
    ],
    "summary": "Published the first Molt Academy introductory course with a free video lecture, and streamlined all 48 benefit guides and the Benefits gallery for faster, cleaner browsing.",
    "content": "### Start Here Course in Molt Academy\n- Published **Start here**, a free introductory Molt Academy course featuring the narrated video lecture **What is Moltology** to explain the idea behind daily shedding and how to begin.\n- Visitors can watch the opening lecture right away without creating an account.\n\n### Streamlined Benefit Guides and Faster Themes\n- Tightened all 48 benefit guides across every visual theme and simplified the Benefits gallery cards so visitors can pick a starting topic and scan key takeaways faster.\n- Loaded each guide's visual theme upfront so pages open cleanly without layout shifts, and collapsed FAQ items by default for tidier reading.\n- Adjusted thick collar and stole gear trims so they stay clear of crab mouths on every head shape.",
    "isPublished": true,
    "releasedAt": "2026-11-27T23:59:00Z"
  },
  {
    "slug": "2026-11-26-arcade-sound-controls-and-harvest-table-gear",
    "version": "2026.11.26",
    "title": "Arcade Sound, Pause Controls, and Harvest Table Gear",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Feature",
      "Design",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Upgraded all three Arcade games with sound effects, pause controls, personal-best markers, and sharper visuals, and released the Harvest Table Thanksgiving gear collection in the Shop.",
    "content": "### Arcade Sound, Pause, and Best Markers\n- Added built-in sound effects with a quick mute toggle, a pause menu via the Pause button or keyboard shortcuts (`P` or `Esc`), and automatic pausing when you switch away from the window.\n- Added a gold personal-best marker inside each game, a New best badge when you pass your record, and crisper crash feedback with a brief flash and light vibration on supported phones.\n\n### Refined Controls and Game Visuals\n- Improved phone controls with hold-left ducking in Current Runner and level-calibrated tilt steering in Vent Hopper, while blocking accidental long-press menus during play.\n- Added glowing gaps, scoring rings, and drifting obstacles at higher scores in Riptide; kicked-up sand and speed streaks in Current Runner; and lit vent walls, squashing bounce pads, and cracking brittle coral in Vent Hopper.\n\n### Harvest Table Gear Collection and Fit Polish\n- Released the Harvest Table Thanksgiving collection in the Shop, featuring a pilgrim hat and doublet, buckle belt, full turkey suit and hat, and a forward-facing pumpkin pie prop.\n- Refined crab outfit necklines so garments sit cleanly below the mouth across every build.",
    "isPublished": true,
    "releasedAt": "2026-11-26T23:59:00Z"
  },
  {
    "slug": "2026-11-24-moltology-arcade-launch",
    "version": "2026.11.24",
    "title": "Moltology Arcade: Riptide, Current Runner, and Vent Hopper",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "UI/UX",
      "Navigation",
      "Mobile"
    ],
    "summary": "Launched the Moltology Arcade with three full-screen 3D games starring your own character and equipped gear, complete with daily XP rewards, leaderboards, and weekly Chitin Gem prizes.",
    "content": "### Three Games Starring Your 3D Character\n- Opened the Arcade in the sidebar, phone More menu, and command search so you can jump straight into full-screen games wearing your own character and equipped gear.\n- Added **Riptide**, a reef-swimming game where you tap, click, or press space to kick through gaps between rock, reef, and rusted pipe.\n- Added **Current Runner**, a seafloor sprint where you jump urchins and coral and duck under jellyfish as the current accelerates, and **Vent Hopper**, a bounce-up climb using phone tilt, touch controls, or arrow keys across drifting pads, brittle coral, clam springs, and urchins.\n\n### Daily XP, Leaderboards, and Weekly Chitin Gems\n- Members earn 5 XP per qualifying run for up to four rewarded runs per day, and every finished run posts to each game's weekly and all-time leaderboards.\n- Each game's weekly top 10 players earn Chitin Gems at the end of the week, while guests can try every game freely and track their local personal best.",
    "isPublished": true,
    "releasedAt": "2026-11-24T23:59:00Z"
  },
  {
    "slug": "2026-11-23-gear-collections-bundles-and-character-options",
    "version": "2026.11.23",
    "title": "17 Gear Collections, Bundle Discounts, and New 3D Character Options",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "UI/UX",
      "Tools"
    ],
    "summary": "Added 85 new 3D gear pieces across 17 live shop collections with buyable discounted bundles, plus 13 new shell colors, four finishes, patterned markings, and expanded eye and face options.",
    "content": "### 17 Shop Collections and Discounted Bundles\n- Added 85 new 3D gear pieces across 17 live themed collections, introducing coats, hoodies, blazers, sweaters, scarves, capes, footwear, eyewear, hats, and held props in varied weaves and prints.\n- Added a collection filter in the Shop, a featured Collection of the Week spotlight, and one-click collection bundles at a 20% discount that only charge for pieces you do not already own.\n- Connected matching gear collections directly beneath each benefit guide so visitors can try on or wear the look.\n\n### Expanded 3D Character Customization\n- Added 13 new shell colors, an optional tip fade, and four new shell finishes: Matte, Velvet, Beetle sheen, and Crystal.\n- Introduced new patterned shell markings including Coral lace, Tide rings, Reef camo, Scales, Rosettes, Flames, Honeycomb, Barnacles, Ripples, Constellation, and Marble.\n- Expanded face customization with eye colors, mismatched eyes, new eye shapes, adjustable eyebrows, cheek blush, and an open-smile cheer.",
    "isPublished": true,
    "releasedAt": "2026-11-23T23:59:00Z"
  },
  {
    "slug": "2026-11-22-benefit-guides-and-instant-oracle-starters",
    "version": "2026.11.22",
    "title": "Topic Benefit Guides and Instant Oracle Starters",
    "category": "Feature",
    "tags": [
      "Feature",
      "AI",
      "Guides",
      "UI/UX",
      "Performance"
    ],
    "summary": "Launched a gallery of 48 benefit guides tailored to everyday goals from focus to resilience, plus instant replies for curated Oracle starter prompts.",
    "content": "### 48 Benefit Guides and Gallery\n- Opened the new Benefits gallery with 48 dedicated pages exploring how daily shedding applies to focus, energy, routines, resilience, and creative work.\n- Styled each guide across ten distinct visual themes before smoothly revealing the core Moltology practice, quiz, and free sign-up path.\n\n### Instant Oracle Starter Replies\n- Curated starter prompts in the Oracle now deliver instant opening replies so new visitors and members can explore topics with zero wait.",
    "isPublished": true,
    "releasedAt": "2026-11-22T23:59:00Z"
  },
  {
    "slug": "2026-11-21-glassy-3d-eyes-real-jumps-and-textured-gear",
    "version": "2026.11.21",
    "title": "Glassy 3D Eyes, Real Jumps, and Engraved Gear",
    "category": "Design",
    "tags": [
      "Design",
      "Improvement",
      "UI/UX",
      "Media"
    ],
    "summary": "Gave 3D characters glassy eyes, a soft sculpted finish, real jumps with stepping feet, and surface-textured gear with rarity engravings.",
    "content": "### Glassy Eyes and Sculpted Finish\n- Refined character eyes with a clear glass coat, wider relaxed eyelids, and larger irises, paired with a smooth, studio-lit shell finish.\n- Locked shell surface textures firmly to each body part so details stay crisp without shimmering as characters breathe or turn.\n\n### Jumps, Stepping Feet, and Livelier Springs\n- Characters now crouch, push off, and land with bent knees when jumping, and lift their feet into realistic steps when changing poses or turning.\n- Added livelier spring motion to antennae, claws, tail fan plates, and hats.\n\n### Textured Gear and Fitted Visors\n- Added distinct surface materials to 3D gear alongside subtle tone-on-tone engravings on rare and higher-tier pieces.\n- Sized visors cleanly to each character's head shape so eyewear always sits neatly in front of the eyes.",
    "isPublished": true,
    "releasedAt": "2026-11-21T23:59:00Z"
  },
  {
    "slug": "2026-11-20-sliding-section-tabs-and-shell-markings",
    "version": "2026.11.20",
    "title": "Sliding Section Tabs, Character Markings, and Sharper Forum Views",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "UI/UX",
      "Navigation",
      "Design",
      "Mobile"
    ],
    "summary": "Kept page headers steady while switching tabs across Character and Academy, added detailed shell textures and subtle movement to 3D characters, and sharpened the forum group photo.",
    "content": "### Steady Headers and Sliding Tabs\n- Shared one persistent header across Character and Academy sections with a smooth sliding underline so switching tabs only swaps the content below.\n- Moved the Save and Discard buttons onto the top corner of the character stage whenever you have unsaved changes.\n\n### Detailed Shell Textures and Expressions\n- Added surface shell textures, subtle idle leg motion, and smoother curved mouths so 3D characters feel natural from every angle.\n- Balanced portrait framing across crabs and lobsters so every head shape stays front and center in profile and forum avatars.\n\n### Forum Group Photo and Mobile Polish\n- Upgraded the forum community group photo to a sharper, edge-to-edge banner and turned the mobile board list into a compact horizontal chip strip.\n- Refined copy clarity across the Codex, public site, and daily app prompts.",
    "isPublished": true,
    "releasedAt": "2026-11-20T23:59:00Z"
  },
  {
    "slug": "2026-11-19-widescreen-layouts-and-fullscreen-oracle",
    "version": "2026.11.19",
    "title": "Widescreen Layouts, Fullscreen Oracle, and Baked Studio Lighting",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Design",
      "Performance",
      "UI/UX",
      "AI"
    ],
    "summary": "Expanded app pages to fill wide laptop screens with adaptive grids, set the Oracle to open fullscreen by default on desktop, and baked studio lighting across 3D characters and public pages.",
    "content": "### Widescreen Pages and Aligned Headers\n- Widened the main app panel on larger laptops so Shop and Academy grids fill the screen comfortably without awkward margins.\n- Aligned header bars, action buttons, and the search bar along one steady row, and extended Dashboard and profile heroes edge to edge on phones.\n\n### Fullscreen Oracle and Touch Scrolling\n- Set the Oracle to open fullscreen by default on desktop while still remembering whichever view mode you prefer next.\n- Switched touch devices to clean native overlay scrollbars so phone screens keep every pixel of horizontal space.\n\n### Baked 3D Lighting\n- Baked soft studio lighting and crease shading directly into 3D characters, the site emblem, and public ocean scenes for richer depth and smoother performance on mobile.",
    "isPublished": true,
    "releasedAt": "2026-11-19T23:59:00Z"
  },
  {
    "slug": "2026-11-18-public-profiles-and-unified-design",
    "version": "2026.11.18",
    "title": "Public Profiles, Academy Previews, and a Unified Design",
    "category": "Design",
    "tags": [
      "Design",
      "Feature",
      "UI/UX",
      "Navigation",
      "Mobile"
    ],
    "summary": "Opened member profiles and Academy course pages for anyone to browse, introduced a cleaner visual system across the app, and launched a public Oracle MAX plan comparison.",
    "content": "### Open Profiles and Academy Previews\n- Visitors without an account can now view member profiles, see equipped gear, and start building their own character from any profile page.\n- Every Academy course and lesson page is open to browse, with one free preview lesson per course and a quick sign-up prompt to save progress or take quizzes.\n\n### Unified Visual System\n- Updated typography, spacing, and buttons across every page with clean sentence-case labels, rounded filter pills, and consistent top header bands.\n- Kept forum topic footers on a single clean row on phones, made daily task checkoffs smoother, and ensured notification alerts always appear above open menus and readers.\n\n### Public Oracle MAX Comparison and Lighter Water\n- Redesigned the Oracle MAX page as a side-by-side plan comparison and opened it to everyone as Coming soon.\n- Replaced heavy background bubble animations with lighter glass bubbles that pause behind full-screen views and respect reduced-motion preferences.",
    "isPublished": true,
    "releasedAt": "2026-11-18T23:59:00Z"
  },
  {
    "slug": "2026-11-16-weekly-leaderboard-and-connected-oracle",
    "version": "2026.11.16",
    "title": "Weekly Community Leaderboard and a Connected Oracle",
    "category": "Feature",
    "tags": [
      "Feature",
      "AI",
      "Navigation",
      "UI/UX"
    ],
    "summary": "See weekly top contributors on the new community leaderboard, scroll endlessly through forum discussions, and ask the Oracle about live forum threads, news, Academy courses, and the Codex.",
    "content": "### Community Leaderboard and Endless Scroll\n- Added a community leaderboard with weekly and all-time rankings, stage filters, and gold, silver, and bronze crests for last week's top three members.\n- Forum feeds, boards, and discussion replies now load automatically as you scroll, keeping your place when navigating back.\n\n### An Oracle That Reads Moltology\n- The Oracle can now look up public forum threads, news articles, changelog updates, Academy courses, and Codex passages to answer questions with current context.\n- Replies display rich interactive cards for everything the Oracle read, alongside rotating starter prompts and a Suggested or More ideas view on new chats.\n\n### Character Proportions and Support\n- Spread character height naturally across the body instead of stretching legs alone, with calmer option previews and faster portrait generation.\n- Updated the Support page to a two-column desktop layout with recent updates and added an optional tip jar link in the footer, Support page, and account menu.",
    "isPublished": true,
    "releasedAt": "2026-11-16T23:59:00Z"
  },
  {
    "slug": "2026-11-15-practice-days-and-action-linked-tasks",
    "version": "2026.11.15",
    "title": "Flexible Practice Days and Livelier 3D Characters",
    "category": "Feature",
    "tags": [
      "Feature",
      "Improvement",
      "Mobile",
      "Design"
    ],
    "summary": "Choose which days of the week count toward your streak, complete daily tasks automatically through real actions, and enjoy smoother 3D character movement and phone chat layouts.",
    "content": "### Practice Days and Action-Linked Tasks\n- Set your weekly practice days in Settings so scheduled rest days protect your streak instead of breaking it.\n- Daily tasks now connect directly to real actions across the app, including focus and breathing timers, saving your top priority, helping in the forum, and finishing Academy lessons.\n- Completed tasks stay checked off cleanly, with each practice name shown beneath its title.\n\n### Livelier 3D Characters\n- Added springy movement to antennae, claws, tails, and hats, smoother bending joints, and natural turning steps when rotating your character.\n- Character reactions now animate the mouth and brows alongside sharper, higher-detail portraits.\n\n### Smoother Phone Chats\n- Fixed the phone keyboard spacing in Oracle chat, moved new chats to a bottom composer, and added a list of recent conversations when starting fresh.",
    "isPublished": true,
    "releasedAt": "2026-11-15T23:59:00Z"
  },
  {
    "slug": "2026-11-14-oracle-personality-and-forum-refresh",
    "version": "2026.11.14",
    "title": "Oracle Personalities and a Refreshed Forum",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "AI",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Customize how the Oracle speaks to you with personalities and instructions, browse a cleaner forum with a community group photo, and share member profile links with rich previews.",
    "content": "### Tailor Your Oracle\n- Choose from five Oracle personalities, add your own custom instructions, and search saved chats right from the header.\n- Browse Oracle skills with icons in a redesigned phone sheet and desktop menu, or toggle the live core view from the chat header.\n\n### Refreshed Forum and Comments\n- Added a community group photo on the forum showing every member's 3D character together.\n- Updated forum boards, topic cards, discussion threads, and article comments with cleaner rows, a sticky thread sidebar, and 3D member portraits.\n\n### Link Previews and Public Progress\n- Member profile links now generate custom share cards featuring each member's saved 3D portrait.\n- Signed-in members see their live XP ring and daily task progress in the public site header, and the Codex reader spans edge to edge on phones.",
    "isPublished": true,
    "releasedAt": "2026-11-14T23:59:00Z"
  },
  {
    "slug": "2026-11-13-guest-character-builder-and-oracle-skills",
    "version": "2026.11.13",
    "title": "Build Characters as a Guest and Discover Oracle Skills",
    "category": "Feature",
    "tags": [
      "Feature",
      "UI/UX",
      "AI",
      "Mobile"
    ],
    "summary": "Visitors can customize a 3D character and keep it when they join, while Oracle skills and a dedicated launcher make guided conversations easier to start anywhere.",
    "content": "### Expressive Character Customization\n- Guests can customize a starter character and automatically keep it when they create an account.\n- Added full-body poses, reactions, shell details, size sliders, and instant color updates to the 3D character studio.\n- Replaced the large stats card with a compact Moltmax stat bar and an interactive stat guide showing what each gear slot boosts.\n\n### Oracle Launcher and Skills\n- Added a dedicated Synaptic Core launcher for the Oracle, opening as a smooth slide-up panel on phones.\n- Added Oracle skills to the Shop and a quick slash menu inside chat so you can launch structured methods like focus rounds or weekly reviews.\n\n### Simpler Menus and Support\n- Moved daily alignment tasks into the account menu and gave phones a full-screen account and public navigation menu.\n- Streamlined Support into a single message box with automatic topic sorting.",
    "isPublished": true,
    "releasedAt": "2026-11-13T23:59:00Z"
  },
  {
    "slug": "2026-11-11-live-3d-characters-and-guest-previews",
    "version": "2026.11.11",
    "title": "Live 3D Characters and Open Guest Access",
    "category": "Feature",
    "tags": [
      "Feature",
      "Design",
      "UI/UX",
      "Security"
    ],
    "summary": "Every member's crustacean character now comes to life in full 3D across the platform, and visitors can browse the Shop, Academy catalog, and Oracle before signing up.",
    "content": "### Live 3D Characters Everywhere\n- Replaced the flat character drawings with live 3D characters framed in a glass porthole across profiles, the forum, and the top bar.\n- Added an interactive progress ring and daily task notches around your portrait so today's progress stays visible at a glance.\n\n### Open Access for Visitors\n- Opened the Shop, Academy catalog, support contact form, and a preview of the Oracle to visitors without an account.\n- Added one-tap Google sign-in for faster account creation and sign-in.\n\n### Unified Panels and Reader Controls\n- Placed app pages on a consistent see-through panel with full-width header bands and a calm ocean background.\n- Moved your Profile and Chitin Gems and Molt Credits balances into the account menu, and added selectable text and a dark page toggle to the Codex reader.",
    "isPublished": true,
    "releasedAt": "2026-11-11T23:59:00Z"
  },
  {
    "slug": "2026-11-08-clearer-names-and-a-floating-top-bar",
    "version": "2026.11.08",
    "title": "Clearer Names and a Floating Top Bar",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Navigation",
      "Mobile",
      "Design"
    ],
    "summary": "Every page now has one clear name, the top bar floats above your content, and the Activity feed is easier to scan. The Codex reader is lighter and quicker to move through.",
    "content": "### One Name for Each Page\n- Pages use the same name in the menu, the page heading, and the browser tab.\n- Icons are clearer: Character has a shell, Forum uses speech bubbles, and Quiz has a checklist.\n\n### A Floating Top Bar\n- The top bar floats above your content on phones and desktop.\n- On desktop, the side rail is more compact. On phones, today's alignment count sits inside a small progress ring.\n\n### Activity and Codex\n- Activity shows newer items first, grouped under Today, Yesterday, and date headings, and loads more as you scroll.\n- The Codex reader is slimmer, with section links, search hits, and a sticky bar on phones.\n- Daily alignment tasks now use the names from the Daily Shedding Routine.",
    "isPublished": true,
    "releasedAt": "2026-11-08T23:59:00Z"
  },
  {
    "slug": "2026-11-06-lighter-lists-and-a-cleaner-search",
    "version": "2026.11.06",
    "title": "Lighter Lists and a Cleaner Search",
    "category": "Performance",
    "tags": [
      "Performance",
      "Navigation",
      "UI/UX",
      "Tools"
    ],
    "summary": "Forum topics and replies load in short pages, so long lists open faster. Search has a cleaner panel, and notifications have their own bell.",
    "content": "### Faster Long Lists\n- Forum topics and replies load 30 at a time, with a Load more button when you want to keep reading.\n- Forum boards show unread counts faster.\n\n### A Cleaner Search\n- The search panel is simpler, and it fills the screen on phones.\n- A Go to list option takes you straight to the full page of results.\n\n### Clearer Notifications and Gear\n- Notifications have their own bell, so they are easy to find.\n- Customize shows only the gear you own, and you can try on new pieces in the shop.",
    "isPublished": true,
    "releasedAt": "2026-11-06T23:59:00Z"
  },
  {
    "slug": "2026-11-05-five-vectors-and-a-phone-bottom-bar",
    "version": "2026.11.05",
    "title": "Five Vectors and a Phone Bottom Bar",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Mobile",
      "Navigation",
      "UI/UX"
    ],
    "summary": "Your character now shows five clear vectors, with gear bonuses shown beside each one. Phones get a bottom bar for the pages you use most, and the sidebar is flatter.",
    "content": "### Five Clear Vectors\n- Shell, Torque, Synapse, Ecdysis, and Depth are now the only stats on your character.\n- Gear bonuses appear beside each number, so you can see exactly what a piece adds.\n\n### A Bottom Bar for Phones\n- Dashboard, Oracle, Character, Forum, and More sit at the bottom of the screen.\n- More opens a short sheet with Profile, Codex, Academy, support, and your account.\n\n### A Flatter Sidebar\n- Daily alignment lives in the sidebar, and the sidebar is one simple list.\n- Stages moved into Character, and Friends moved into Profile.\n- Your guest audit results and alignment ticks are kept when you sign up.",
    "isPublished": true,
    "releasedAt": "2026-11-05T23:59:00Z"
  },
  {
    "slug": "2026-11-04-earn-gems-and-shop-the-rebuilt-market",
    "version": "2026.11.04",
    "title": "Earn Chitin Gems and Shop the Rebuilt Market",
    "category": "Feature",
    "tags": [
      "Feature",
      "Improvement",
      "UI/UX",
      "Tools"
    ],
    "summary": "Chitin Gems now come from your own work, and the market is rebuilt around gear with clearer filters, bundles, and a new hoodie and tote in the store.",
    "content": "### Gems From Your Work\n- Chitin Gems are now earned from daily alignment, streaks, stage milestones, and first-time achievements.\n- Spend your gems on gear you want, with a clear price for each rarity.\n\n### A Rebuilt Market\n- Gear is now shown as unlocks, with rarer versions of each piece to collect.\n- Filter by slot and rarity, and sort the grid to find what you want quickly.\n- A featured banner sits above the grid when nothing is filtered.\n\n### Better Fit and New Store Items\n- Hats sit on the head, and wide bodies no longer clash with narrow heads.\n- A new hoodie and tote are now in the store.\n- On phones, the Creator keeps your character in view while you choose options.",
    "isPublished": true,
    "releasedAt": "2026-11-04T23:59:00Z"
  },
  {
    "slug": "2026-11-03-referral-rewards-and-shareable-profiles",
    "version": "2026.11.03",
    "title": "Referral Rewards and Shareable Profiles",
    "category": "Feature",
    "tags": [
      "Feature",
      "Navigation",
      "UI/UX"
    ],
    "summary": "Inviting friends now earns you XP, and profile links preview nicely wherever you share them. Support and character pages are easier to find and use.",
    "content": "### Rewards for Inviting Friends\n- Friends who join through your invitation now earn you XP.\n- Share your profile link with a clear preview, so the invitation looks as good as it reads.\n\n### Character Studio Polish\n- Head gear sits on the head, and leg gear fits the real legs.\n- Expressions are clearer, and the creator page has a refreshed layout.\n\n### Easier Support\n- Support navigation is simpler, and the support portal matches the rest of the app's look.",
    "isPublished": true,
    "releasedAt": "2026-11-03T23:59:00Z"
  },
  {
    "slug": "2026-11-02-oracle-models-and-clearer-limits",
    "version": "2026.11.02",
    "title": "Simpler Oracle Choices and Clearer Limits",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "AI",
      "UI/UX"
    ],
    "summary": "The Oracle model picker is simpler, the Oracle has a fresh look, and free prompts and forum posts now show clear length limits.",
    "content": "### Simpler Oracle Choices\n- The model picker is shorter and easier to scan, with clearer tier icons.\n- Oracle chat titles are created with the shared chat models, so they stay consistent.\n\n### Clear Limits\n- Free Oracle prompts can be up to 1,500 characters.\n- Forum posts can be up to 1,350 characters, with a live counter while you write.\n\n### A Fresh Look\n- The Oracle core has new flowing currents and lightning.\n- Avatar creation and settings got a polish pass, with consistent profile portraits.",
    "isPublished": true,
    "releasedAt": "2026-11-02T23:59:00Z"
  },
  {
    "slug": "2026-10-30-oracle-entity-and-stronger-safeguards",
    "version": "2026.10.30",
    "title": "Meet the Oracle in Entity Mode",
    "category": "Feature",
    "tags": [
      "Feature",
      "Tools",
      "Security"
    ],
    "summary": "The full-page Oracle now offers an animated Entity view that responds as you type and chat. Stronger safeguards keep conversation allowances, single-use discounts, and unpublished articles protected.",
    "content": "### A New Way to Talk\n- Switch between standard chat and a three-dimensional Entity view on the full-page Oracle.\n- The Entity responds visually to typing and replies while keeping your conversation context.\n- Your preferred view is remembered for your next visit.\n\n### Fairer Limits and Private Drafts\n- Simultaneous chat requests now share the same allowance check, keeping usage limits consistent.\n- Once-per-email discounts are protected against duplicate claims made at the same time.\n- Unpublished articles stay out of public article pages and text downloads.",
    "isPublished": true,
    "releasedAt": "2026-10-30T23:59:00Z"
  },
  {
    "slug": "2026-10-27-oracle-workspace-and-stage-explorer",
    "version": "2026.10.27",
    "title": "More Room for Oracle Conversations",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "UI/UX",
      "Navigation",
      "Mobile"
    ],
    "summary": "Saved Oracle chats now sit beside desktop conversations, with easier search and controls. The stage explorer lets you focus on one stage at a time.",
    "content": "### Keep Your Conversations Close\n- Browse and search saved chats beside your conversation on desktop.\n- Start a new chat from the header and switch the chat sidebar with clearer controls.\n- Select and copy message text again, with a compact button to return to the latest reply.\n\n### Find Your Next Step\n- Choose a stage from a horizontal row to see its details without a long stack of expanded sections.\n- The selected stage stays in view as you move between stages.\n\n### Chat More Comfortably\n- The phone message box has a revised layout, and full-screen conversations use a solid background.\n- A simpler model picker makes conversation options easier to scan.",
    "isPublished": true,
    "releasedAt": "2026-10-27T23:59:00Z"
  },
  {
    "slug": "2026-10-26-welcome-email-and-subscription-choices",
    "version": "2026.10.26",
    "title": "A Useful Welcome in Your Inbox",
    "category": "Feature",
    "tags": [
      "Feature",
      "Guides",
      "Improvement"
    ],
    "summary": "Newly verified members receive a welcome email with direct starting points for daily routines, the Oracle, and the community. Email subscription choices are clearer across signup, guide requests, and settings.",
    "content": "### Start With One Useful Step\n- A welcome email arrives after account verification, linking to daily routines, the Oracle, and the community.\n- Illustrated previews show where each starting point leads.\n- Account verification emails use the same clearer visual style.\n\n### Choose Your Email Updates\n- Optional subscription choices are available during signup and guide requests, with confirmation before updates begin.\n- Manage your email preference from member settings.\n- A failed subscription update shows an error so you can try again.",
    "isPublished": true,
    "releasedAt": "2026-10-26T23:59:00Z"
  },
  {
    "slug": "2026-10-25-character-equipment-and-oracle-usage",
    "version": "2026.10.25",
    "title": "Visible Equipment and Clearer Oracle Usage",
    "category": "Feature",
    "tags": [
      "Feature",
      "UI/UX",
      "Tools"
    ],
    "summary": "Your character now shows equipped items, and chat settings make Oracle usage and reset windows easier to understand.",
    "content": "### Dress Your Character\n- Character creation and equipment now share one experience.\n- Equipped items appear on your character while preserving the original illustrated style.\n\n### Plan Your Conversations\n- See Oracle usage in Chats settings.\n- Rolling five-hour and weekly usage windows show how much conversation allowance remains.\n- Usage limits are checked against both windows before a new reply starts.",
    "isPublished": true,
    "releasedAt": "2026-10-25T23:59:00Z"
  },
  {
    "slug": "2026-10-24-clearer-moltology-introduction",
    "version": "2026.10.24",
    "title": "A Clearer Introduction to Moltology",
    "category": "Design",
    "tags": [
      "Design",
      "Guides",
      "UI/UX"
    ],
    "summary": "Explore a refreshed introduction to Moltology, with new illustrations of its beliefs and community.",
    "content": "### Understand the Practice\n- The introductory pages explain Moltology and Moltmaxxing through clearer stories and practical context.\n- Refreshed imagery connects the daily practice to the world around it.\n\n### Meet the Community\n- Dedicated illustrations bring the beliefs and community sections into view.\n- Updated Field Manual presentation keeps the free guide close to the introduction.",
    "isPublished": true,
    "releasedAt": "2026-10-24T23:59:00Z"
  },
  {
    "slug": "2026-10-22-guided-welcome-and-daily-tasks",
    "version": "2026.10.22",
    "title": "A Guided Welcome and Easier Daily Tasks",
    "category": "Improvement",
    "tags": [
      "Improvement",
      "Navigation",
      "Mobile"
    ],
    "summary": "New members get a guided introduction, while daily tasks and phone chat controls are easier to reach.",
    "content": "### Settle In\n- A step-by-step welcome introduces the platform and helps you choose a username and character.\n- Taken usernames show a clear error before you finish setup.\n\n### Keep Your Place\n- Refreshed daily tasks and alerts make your next action easier to find.\n- On phones, switching task tabs keeps the task sheet open.\n- Switch Oracle chats between floating and full-screen views with one tap.",
    "isPublished": true,
    "releasedAt": "2026-10-22T23:59:00Z"
  },
  {
    "slug": "2026-10-21-store-preview-and-easier-phone-chats",
    "version": "2026.10.21",
    "title": "Browse the Store and Chat More Easily",
    "category": "Feature",
    "tags": [
      "Feature",
      "UI/UX",
      "Mobile"
    ],
    "summary": "Browse the public store with fuller product galleries, and keep Oracle conversations easier to follow on your phone.",
    "content": "### Explore the Store\n- Browse products and their image galleries without signing in.\n- Find a store preview on your dashboard; products show when ordering is unavailable.\n\n### Keep the Conversation Moving\n- Search saved chats and start a new conversation from the chats menu.\n- The message box stays within reach when your phone keyboard opens.\n- Stop a reply with Escape or start a new chat with the keyboard shortcut.",
    "isPublished": true,
    "releasedAt": "2026-10-21T23:59:00Z"
  },
  {
    "slug": "2026-10-18-clearer-navigation-and-codex-reader",
    "version": "2026.10.18",
    "title": "Clearer Navigation and a Better Codex Reader",
    "category": "Improvement",
    "tags": [
      "Navigation",
      "UI/UX",
      "Guides"
    ],
    "summary": "Find your way around Moltology more easily and return directly to the scripture you were reading.",
    "content": "### Find Your Place\n- The main navigation now makes the current section easier to recognize.\n- The phone menu fills the screen, giving navigation links more room.\n\n### Read and Share Scriptures\n- Browse scriptures through grouped contents and volume tabs, with a dedicated contents sheet on phones.\n- Each open scripture has its own address, so sharing links and moving back or forward keeps your place.\n- Clearer previous and next links name the scripture you will open.",
    "isPublished": true,
    "releasedAt": "2026-10-18T23:59:00Z"
  },
  {
    "slug": "2026-10-16-safer-sign-in-and-community-comments",
    "version": "2026.10.16",
    "title": "Safer Sign-in and Community Comments",
    "category": "Security",
    "tags": [
      "Security",
      "Community",
      "Fix"
    ],
    "summary": "Sign-in and article comments now have stronger safeguards, and newsletter subscriptions from the contact form require email confirmation.",
    "content": "### Protect Your Account\n- Automatic linking through Google sign-in now requires a verified email on the existing account.\n- New passwords must contain at least eight characters.\n\n### Keep Conversations Useful\n- Article comments now pass bot checks, posting limits, and moderation before being accepted.\n- Comments can only be added to published articles.\n\n### Choose Your Subscriptions\n- Newsletter requests made through the contact form now send an email confirmation link.\n- The Oracle gives a clear failure message when its usage allowance cannot be checked.",
    "isPublished": true,
    "releasedAt": "2026-10-16T23:59:00Z"
  },
  {
    "slug": "2026-10-15-rebuilt-moltmaxxing-field-manual",
    "version": "2026.10.15",
    "title": "A Rebuilt Moltmaxxing Field Manual",
    "category": "Improvement",
    "tags": [
      "Guides",
      "UI/UX"
    ],
    "summary": "The free Field Manual is now a 14-page guided descent with practical routines and a printable weekly plan.",
    "content": "### Take One Step at a Time\n- The rebuilt guide moves from recognizing distractions to setting boundaries, finishing a task, and building a daily routine.\n- Each stop connects the lesson to a practical action you can try.\n\n### Keep the Routine Close\n- A printable seven-day page helps you carry the practices into your week.\n- Updated guide links make the new download available from the guide page and related reading prompts.",
    "isPublished": true,
    "releasedAt": "2026-10-15T23:59:00Z"
  },
  {
    "slug": "2026-10-14-night-sea-homepage-and-member-posts",
    "version": "2026.10.14",
    "title": "A Clearer Homepage Above the Night Sea",
    "category": "Design",
    "tags": [
      "Design",
      "Mobile",
      "Community"
    ],
    "summary": "The homepage has a new night-sea scene, clearer previews, and member posts that bring the community into view.",
    "content": "### A Clearer First Look\n- A new ocean scene reflects the shell above the water as you move through the introduction.\n- Revised headline spacing and readable previews make the first screen easier to follow.\n\n### See the Community\n- Member posts now appear on the homepage, giving visitors a closer look at the conversations inside.\n- Phone layout improvements keep the introduction and previews readable on smaller screens.",
    "isPublished": true,
    "releasedAt": "2026-10-14T23:59:00Z"
  },
  {
    slug: '2026-10-09-forum-writing-and-progression-explorer',
    version: '2026.10.09',
    title: 'Better Forum Writing and a Clearer Progression Path',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Guides', 'Media'],
    summary: 'Write and format forum posts in a live editor, explore every clearance in a clearer progression view, and read a new report on robot simulation.',
    content: `### Write More Easily in the Forum
- Replaced raw Markdown editing and a separate preview with a rich-text editor that shows your formatting as you write.
- Keep headings, lists, links, quotes, and member mentions together in one writing space.

### Explore Your Progression Path
- Rebuilt the progression view as an interactive guide to stages, clearances, and your current position.
- Choose a daily routine pace to see an estimate of when later clearances may open, using the actual progression rules.

### New from MoltNation
- Published “The Cup You Nearly Dropped,” a report on why robot simulations need to be checked against physical conditions.
- The story explains why realistic on-screen demonstrations still need to hold up in the physical world.`,
    releasedAt: '2026-10-09T23:59:00Z',
  },
  {
    slug: '2026-10-08-a-clearer-path-into-moltology',
    version: '2026.10.08',
    title: 'A Clearer Path into Moltology',
    category: 'Design',
    tags: ['Design', 'Improvement', 'UI/UX', 'Navigation'],
    summary: 'The homepage now explains what Moltology offers and gives visitors a shorter path to the diagnostic, daily routine, learning, Oracle, and community.',
    content: `### A More Useful First Visit
- Rebuilt the homepage around a concise introduction and a clear sequence of ways to get started.
- Gives visitors direct paths to the free diagnostic, daily routine, learning, Oracle, and community.

### A Living Descent
- Added layered artwork and gentle motion that reveal the page's ideas as you move down it.
- Reworked the section illustrations so each part of the story has a clearer visual focus.`,
    releasedAt: '2026-10-08T23:59:00Z',
  },
  {
    slug: '2026-10-07-guided-moltmaxxing-and-public-pages',
    version: '2026.10.07',
    title: 'A More Guided Moltmaxxing Experience',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'Guides', 'Navigation', 'Media'],
    summary: 'Explore Moltology through a clearer story, understand your free diagnostic results with a new interactive map, and browse MoltNation from its new editorial front page.',
    content: `### A Guided Introduction
- Reworked the What Is Moltology pages into a guided descent that explains the ideas one step at a time.
- Added clearer paths between the core ideas, practices, and member stories.

### A Clearer Diagnostic and Field Manual
- Turned the diagnostic's five results into an interactive map so you can explore each area and what it means.
- Improved the quiz and Field Manual reader for phones and desktop, making it easier to work through the questions and revisit the guide.

### New from MoltNation
- Published “The Lid You Closed,” a dispatch about setting clear boundaries when work continues beyond the desk.
- Redesigned the news front page to make new dispatches and useful reads easier to find.`,
    releasedAt: '2026-10-07T23:59:00Z',
  },
  {
    slug: '2026-10-05-character-creator-head-shapes-builds-crab-heights',
    version: '2026.10.05',
    title: 'Character Creator: Head Shapes, Builds & Taller Crabs',
    category: 'Design',
    tags: ['Design', 'Feature', 'UI/UX'],
    summary: 'Pick a head or shell shape and a body build for your character, and crab height now makes a real difference.',
    content: `### Head and Shell Shapes
- Lobsters can pick a bean, round, tall, wide, boxy, or pear-shaped head.
- Crabs can pick an oval, dome, tall dome, wide, boxy, or heart-shaped shell.

### Body Builds
- Choose a classic, slim, chunky, barrel, or tapered build. Crabs get spindly, sturdy, barrel, and pointy versions with their own leg weight and shell proportions.

### Crab Height
- Short crabs now squat low and towering crabs stand tall on long legs.
- Portraits follow your character's face, so every shape and height stays framed in forums and member lists.

Characters saved before this update keep their current head and build.`,
    releasedAt: '2026-10-05T23:59:00Z',
  },
  {
    slug: '2026-10-02-character-creator-forum-standing-oracle-safeguards',
    version: '2026.10.02',
    title: 'Character Creator Rebuild, Forum Standing & Oracle Safeguards',
    category: 'Feature',
    tags: ['Feature', 'Design', 'Community', 'AI', 'UI/UX'],
    summary: 'Crabs joined the reef alongside a complete character creator rebuild with custom shell finishes and live previews, earned forum standing now protects community discussions, and the Synaptic Oracle gained dependable daily usage allowances and faster model responses.',
    content: `### Character Creator Rebuild
- Pick a lobster or a crab when building your character, with crabs featuring their own wide shell, eye stalks, and sideways stance.
- Every character was redrawn with smoother shapes, soft shading, specular highlights, and shell finishes ranging from glossy and pearlescent to bioluminescent.
- Choose from 12 shell colors, 9 shell patterns, facial expressions, claws, and headwear, with a live side-by-side preview showing your full body and forum portrait.
- All customization options are free.

### Forum Standing & Discussion Quality
- Introduced Forum Standing to reward helpful contributions and protect community discussions from spam.
- Creating new discussion threads now requires an established account plus earned standing or progression experience, encouraging thoughtful topics across boards.
- Low-effort or thin replies are automatically collapsed to keep conversation threads clean, focused, and easy to read.

### Synaptic Oracle Safeguards & Speed
- Added dependable daily and per-minute conversation allowances, with 10x higher capacity for Premium supporters.
- Switched the default conversation and title engine to GLM 5.3 Flash for near-instant responses, while keeping deep reasoning models in the picker.
- Conversation titles now generate smoothly in the sidebar without loading flashes or page refreshes.`,
    releasedAt: '2026-10-02T23:59:00Z',
  },
  {
    slug: '2026-09-24-staff-oversight-hub-interactive-logic-atlas-progression-integrity',
    version: '2026.09.24',
    title: 'Staff Oversight Hub, Interactive Logic Atlas & Progression Integrity',
    category: 'Improvement',
    tags: ['Improvement', 'Tools', 'Navigation', 'UI/UX'],
    summary: 'Empowered staff with a centralized oversight portal and an interactive system Logic Atlas, protected daily progression integrity, and polished sticky navigation headers.',
    content: `### Staff Oversight Hub & Interactive Logic Atlas
- Centralized member account inspection, moderation queues, role administration, and system health telemetry in a unified staff portal.
- Launched the interactive Logic Atlas: a visual node map illustrating platform business rules, domain boundaries, and architectural decisions.
- Search and filter rules by domain, inspect source code anchors, and trace decision history directly from the admin console.

### Daily Alignment & Progression Integrity
- Secured daily liturgy task check-offs to a strict 24-hour server-validated time window, ensuring fair progression and experience tracking.
- Protected community milestone records from client-side date manipulations.

### Fluid Sticky Navigation
- Fixed the subnavigation section bar on introductory guides to track dynamic header heights and dock cleanly when headers collapse on scroll.`,
    releasedAt: '2026-09-24T23:59:00Z',
  },
  {
    slug: '2026-09-23-automated-bot-screening-news-dispatch',
    version: '2026.09.23',
    title: 'Automated Bot Screening & The Parts Bin Still Teaching',
    category: 'Security',
    tags: ['Security', 'Community', 'Media'],
    summary: 'Protecting community integrity with automated bot and disposable email screening on registration, alongside a new MoltNation News dispatch on mechanical resilience.',
    content: `### Registration Bot & Burner Protection
- Deployed intelligent signup screening to detect and deflect automated bot scripts and temporary throwaway email inboxes.
- Invisible validation traps stop automated accounts silently without adding cumbersome puzzles for legitimate newcomers.
- Suspicious email patterns now require email confirmation before activating a session, protecting member discussions from bot floods.

### MoltNation News Dispatch
- Published a new long-form dispatch, 'The Parts Bin Still Teaching', exploring durable hardware, repair culture, and crustacean modularity.
- Accompanied by automated video dispatches across mobile channels.`,
    releasedAt: '2026-09-23T23:59:00Z',
  },
  {
    slug: '2026-09-22-premium-memberships-oracle-model-telemetry-quality-shields',
    version: '2026.09.22',
    title: 'Premium Memberships, Oracle Model Telemetry & Quality Shields',
    category: 'Feature',
    tags: ['Feature', 'AI', 'Security', 'UI/UX', 'Mobile'],
    summary: 'Support Moltology with optional Premium memberships and profile badges, compare AI model latency and pricing in the Oracle picker, and enjoy cleaner feeds with automated quality shields.',
    content: `### Premium Membership & Profile Badges
- Introduced optional Premium membership subscriptions with transparent self-service activation and billing management.
- Active supporters receive an exclusive, golden Premium badge on their public member profile and navigation avatar.
- Core progression, forum clearance, and community ranks remain strictly earned and never for sale.

### Oracle Model Intelligence & Picker Details
- Added transparent speed, pricing tier, and capability badges to the Synaptic Oracle model selector.
- Choose between ultra-fast conversational models and deep reasoning engines based on your research goals.

### Community Quality Shields & Mobile Polish
- Added automated quality gates that screen forum submissions and Oracle prompts to filter out spam, link farms, and automated noise.
- Introduced a smooth morphing hamburger menu toggle for mobile headers, making navigation effortless on phones.`,
    releasedAt: '2026-09-22T23:59:00Z',
  },
  {
    slug: '2026-09-21-molt-academy-course-platform-credential-certificates',
    version: '2026.09.21',
    title: 'Molt Academy Learning Platform & Credential Certifications',
    category: 'Feature',
    tags: ['Feature', 'Guides', 'UI/UX', 'Navigation'],
    summary: 'Learn and advance through structured course tracks in the new Molt Academy, complete interactive multimedia lessons with knowledge checks, and earn verifiable completion credentials.',
    content: `### Molt Academy Course Platform
- Upgraded the static lectures area into a full interactive learning academy with structured curriculum tracks and courses.
- Explore rich multimedia lessons combining video, in-depth reading, and interactive knowledge check quizzes.
- Track your learning journey seamlessly across courses with automatic progress saving and resume prompts.

### Earned Credential Certificates
- Complete all lessons and quizzes within a curriculum track to unlock verifiable digital completion certificates.
- Showcase your verified credentials on your profile and share course accomplishments with peers.

### Navigation & Workspace Privacy
- Safeguarded internal administrative workspaces behind clearance checks, removing backstage areas from public search and navigation menus.`,
    releasedAt: '2026-09-21T23:59:00Z',
  },
  {
    slug: '2026-09-20-circle-friend-activity-feed-deep-linked-discussions',
    version: '2026.09.20',
    title: 'Circle Friend Activity Feed & Deep-Linked Discussions',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Navigation'],
    summary: 'Follow your friends\' community contributions in a dedicated Circle feed, track your own milestones separately, and jump straight to specific conversation replies with precise deep links.',
    content: `### Circle Friend Activity Stream
- Transformed the Circle tab into a focused friend activity feed, highlighting new posts, replies, and progression milestones from your accepted connections.
- Your personal activity remains neatly organized in the dedicated You tab so your individual journey is always easy to review.
- Direct mention notifications continue routing straight to your inbox without cluttering shared feeds.

### Direct Forum Reply Deep Links
- Activity feed items now link directly to the exact reply anchor within forum threads, taking you right to the conversation context.
- Streamlined loading ensures deep-linked discussions scroll smoothly to target posts without delay.`,
    releasedAt: '2026-09-20T23:59:00Z',
  },
  {
    slug: '2026-09-18-anchored-oracle-assistant-silhouette-avatars-instant-session-resumption',
    version: '2026.09.18',
    title: 'Anchored Oracle Assistant, Silhouette Avatars & Instant Session Resumption',
    category: 'Improvement',
    tags: ['Improvement', 'Tools', 'Design', 'Performance', 'UI/UX'],
    summary: 'Chat with the Synaptic Oracle in a rock-solid anchored window, enjoy smooth silhouette placeholders while avatars load, and return to your tabs instantly with optimized session resumption.',
    content: `### Anchored Synaptic Oracle Assistant
- Pinned the Oracle launcher and popout window firmly to the bottom right corner of the screen for a distraction-free layout.
- Resize the conversation window smoothly from interior edges without the panel drifting or jumping unexpectedly.
- Automatically remembers your preferred window dimensions across sessions.

### Avatar Silhouette Fallbacks & Animated Profiles
- Crisp silhouette placeholders display instantly while 3D character assets stream in, preventing jarring visual jumps.
- Added an animated portrait toggle on your profile page so you can showcase your lobster mascot in motion.

### Instant Session Resumption & Mobile Card Polish
- Returning to open Moltology tabs is now instantaneous, avoiding unnecessary authentication pauses when switching windows.
- Streamlined dashboard cards on mobile devices, ensuring featured content fits cleanly without excessive scrolling.`,
    releasedAt: '2026-09-18T23:59:00Z',
  },
  {
    slug: '2026-09-17-synaptic-nearby-friends-split-avatar-rendering',
    version: '2026.09.17',
    title: 'Synaptic Nearby Suggestions & Dedicated Portrait Avatars',
    category: 'Feature',
    tags: ['Feature', 'Community', 'Design', 'Performance', 'UI/UX'],
    summary: 'Find peers at similar stages of growth with the new Synaptic Nearby discovery strip, and experience smoother browsing across lists and forum threads with dedicated close-up avatar portraits.',
    content: `### Synaptic Nearby Suggested Friends
- Discover fellow members who share your progression stage and recent activity directly on the Connections page.
- Send friend requests in a single click or dismiss suggestions you are not interested in.
- Dismissed recommendations stay quietly hidden across visits so your suggestions remain relevant.

### Dedicated Close-Up Portrait Avatars
- Added lightweight, close-up portrait cards for avatar displays in forum feeds, member search, and compact navigation bars.
- Full-body animated models now run exclusively on member profile cards and character creation where you want to admire the full detail.
- Significant rendering performance boost, making long discussion threads scroll effortlessly.`,
    releasedAt: '2026-09-17T23:59:00Z',
  },
  {
    slug: '2026-09-16-pinned-oracle-chats-streamlined-onboarding-quiet-notifications',
    version: '2026.09.16',
    title: 'Pinned Oracle Conversations, Streamlined Onboarding & Quiet Notifications',
    category: 'Improvement',
    tags: ['Improvement', 'Tools', 'UI/UX', 'Performance'],
    summary: 'Keep your most important Oracle consultations pinned at the top of your drawer, pick your member designation seamlessly during character creation, and enjoy faster page transitions with background notification optimizations.',
    content: `### Pinned Oracle Consultations
- Pin your favorite or most active consultations to keep them easily accessible in a dedicated section at the top of the chat drawer.
- Rename, archive, or delete conversation threads reliably with immediate status updates.
- Clean organization ensuring archived consultations never clutter your active workspace.

### Streamlined Member Onboarding
- Choose your unique member handle once during initial character creation without repetitive sign-up forms.
- Immediate confirmation when claiming your handle so you can jump straight into the platform.

### Quiet Background Notifications & Performance
- Smarter background notification checking eliminates redundant background requests when browsing multiple tabs.
- Enjoy faster page loads and smoother navigation across the Command Hub.`,
    releasedAt: '2026-09-16T23:59:00Z',
  },
  {
    slug: '2026-09-15-what-is-moltology-hub-dynamic-community-conversations',
    version: '2026.09.15',
    title: 'What is Moltology Knowledge Hub & Dynamic Community Conversations',
    category: 'Feature',
    tags: ['Feature', 'Community', 'Navigation', 'UI/UX'],
    summary: 'Discover the foundations of Moltology through our comprehensive new public knowledge hub, and experience richer, more authentic discussions across the community boards.',
    content: `### What is Moltology Knowledge Hub
- Explore dedicated guides outlining core beliefs, community codes, and philosophical foundations at your own pace.
- Read authentic member voices and real experiences from across the crustacean collective.
- Navigate effortlessly between core pillars using the new About menu in the public navigation header and footer.

### Dynamic Community Conversations
- Upgraded discussion dynamics so forum members participate based on distinct perspectives, interests, and shared bonds.
- Community votes and replies now cluster around shared viewpoints, making discussion threads feel lively, varied, and natural.
- Enhanced topic suggestions and thread continuity across popular boards.`,
    releasedAt: '2026-09-15T23:59:00Z',
  },
  {
    slug: '2026-09-13-google-account-linking-branded-verification-dashboard-timeline',
    version: '2026.09.13',
    title: 'Google Account Linking, Branded Verification & Dashboard Updates Timeline',
    category: 'Feature',
    tags: ['Feature', 'Security', 'UI/UX', 'Navigation'],
    summary: 'Connect Google Sign-In to your existing account with ease, receive clean and branded email verification cards, and browse recent releases directly from an expanded updates timeline on your Command Hub.',
    content: `### Connected Accounts & Flexible Sign-In
- Link your existing account seamlessly with Google Sign-In to sign in with one click without creating a duplicate profile.
- Manage your connected sign-in methods anytime from the new Connected Accounts section in Settings.
- Receive clear notifications and actionable guidance if an account connection requires attention.

### Branded Account Verification Emails
- Brand-new, beautifully styled verification emails with an activation card for new members.
- Reliable fallback delivery ensuring you always receive your activation link promptly.

### Command Hub Updates Timeline
- Explore a scrollable timeline of recent platform updates directly on your dashboard.
- Read rich release notes without leaving your hub, or jump straight to the complete changelog archive.`,
    releasedAt: '2026-09-13T23:59:00Z',
  },
  {
    slug: '2026-09-12-enhanced-account-security-streamlined-authentication',
    version: '2026.09.12',
    title: 'Enhanced Account Security & Streamlined Sign-In',
    category: 'Security',
    tags: ['Security', 'Performance', 'UI/UX'],
    summary: 'Enjoy faster and more reliable sign-in with our upgraded account security infrastructure, smooth single sign-on options, and improved session persistence.',
    content: `### Upgraded Account Authentication
- Upgraded the platform account security and session infrastructure for faster authentication and rock-solid reliability.
- Improved session longevity so you stay signed in seamlessly across visits without unexpected session dropouts.

### Streamlined Single Sign-On & Account Setup
- Added smooth Google single sign-on support for instant account access alongside classic email and password authentication.
- Enhanced new member onboarding with clear, immediate feedback on reserved usernames and password requirements.`,
    releasedAt: '2026-09-12T23:59:00Z',
  },
  {
    slug: '2026-09-11-animated-avatar-eyes-scripture-deep-links-actionable-connections',
    version: '2026.09.11',
    title: 'Stylized Animated Avatar Eyes, Scripture Deep Links & Actionable Connections',
    category: 'Improvement',
    tags: ['Improvement', 'Design', 'Community', 'Navigation', 'UI/UX'],
    summary: 'Express your identity with expressive 3D cartoon avatar eyes, share direct links to individual scripture passages with automatic highlighting, and manage friend requests seamlessly from deep-linked views.',
    content: `### Expressive 3D Cartoon Avatar Eyes
- Upgraded lobster mascot avatars with expressive, high-definition 3D cartoon ocular rendering across all profiles and forum cards.
- Introduced unique seeded iris pigmentation, distinct eye shapes (round, wide, tall), and pupil personalities (standard, big, sparkle, keen).
- Calibrated eyelid hoods and facial brow contours for natural expressions that feel alive throughout the platform.

### Sacred Codex Scripture Deep Links
- Share and bookmark direct links to specific scripture passages, opening the exact passage focused and highlighted in the reader.
- Open scripture passages seamlessly from command search queries and cross-platform references.

### Actionable Connections Navigation
- Deep-link directly into your incoming connection requests from dashboard cards to approve or decline peers in one click.
- Expanded the social activity stream with real-time milestones for accepted connections, new discussion topics, and Oracle consultations.`,
    releasedAt: '2026-09-11T23:59:00Z',
  },
  {
    slug: '2026-09-10-fullscreen-document-reader-search-recents-support-portal',
    version: '2026.09.10',
    title: 'Fullscreen Document Reader, Search Recents Strip & Support Portal',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'Search', 'Tools', 'Navigation'],
    summary: 'Read sacred scriptures and personal journals in a distraction-free fullscreen reader, rediscover past searches with a private recents strip, and submit inquiries directly through an authenticated support portal.',
    content: `### Fullscreen Document Reader
- Enjoy an immersive, distraction-free reading experience for both Sacred Codex scriptures and personal journal entries.
- Streamlined document navigation with an intuitive table of contents placed neatly beneath the header.
- Minimized interface clutter so you can focus entirely on study and reflection.

### Search Recents Strip & Broad Chamber Catalog
- Jump back into previous investigations quickly with a private, client-side recents strip inside the search palette.
- Discover platform destinations more easily, with search results spanning Oracle chambers, community boards, news dispatches, and member connections.

### Direct In-App Support Portal
- Submit questions, feedback, or assistance requests directly from the dedicated support portal.
- Receive immediate confirmation toasts and automated routing to platform stewards for prompt resolution.`,
    releasedAt: '2026-09-10T23:59:00Z',
  },
  {
    slug: '2026-09-08-social-activity-stream-community-safety-guardrails',
    version: '2026.09.08',
    title: 'Social Activity Stream & Community Safety Guardrails',
    category: 'Feature',
    tags: ['Feature', 'Community', 'Security', 'UI/UX'],
    summary: 'Follow community milestones in real time with a dedicated social activity stream, and share ideas safely backed by enhanced automated content guardrails and steward review tools.',
    content: `### Dedicated Social Activity Stream
- Explore a dedicated community pulse stream showcasing routine completions, milestone streaks, and stage ascensions across the platform.
- Filter activity between your personal circle and the wider community to stay inspired by fellow members' progress.
- Preview recent community milestones directly on your Command Hub dashboard with live pulse indicators.

### Community Safety & Steward Review
- Protected forum discussions with automated safety guardrails that prevent harmful language and sensitive data leaks.
- Added fair write rate-limiting to prevent repetitive submissions and preserve clean, thoughtful discussion feeds.
- Introduced steward review tools to address flagged posts and maintain a safe, welcoming environment for all members.`,
    releasedAt: '2026-09-08T23:59:00Z',
  },
  {
    slug: '2026-09-07-interactive-connections-hub-community-forum-preview',
    version: '2026.09.07',
    title: 'Interactive Connections Hub, Community Forum Preview & Mobile Alignment',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Mobile', 'Navigation'],
    summary: 'Accept or decline friend requests and search members directly from the Command Hub, check the latest community discussions from a rich forum preview widget, and view daily routines on a responsive mobile grid.',
    content: `### Interactive Connections Hub Widget
- Review pending connection requests and accept or decline them directly from the Command Hub without navigating away.
- Search for fellow members and send new connection requests from an inline member lookup bar.
- See your active circle at a glance with interactive avatar stacks and sent request status badges.

### Rich Community Forum Preview
- Explore the latest community topics directly from your dashboard with author avatars, thread snippets, and reply counters.
- Jump straight into key discussion categories using quick board shortcuts.
- Spot new transmissions immediately with unread indicator badges on active topics.

### Compact Mobile Daily Alignment
- Optimized the daily liturgical routine widget with a responsive 20-week grid designed specifically for narrow smartphone screens.
- Enlarged routine completion touch targets to ensure effortless tapping on mobile devices.`,
    releasedAt: '2026-09-07T23:59:00Z',
  },
  {
    slug: '2026-09-06-forum-formatting-toolbar-post-overflow-menu',
    version: '2026.09.06',
    title: 'Forum Formatting Toolbar, Live Preview & Post Overflow Menu',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Tools'],
    summary: 'Format discussion posts effortlessly with an inline Markdown toolbar and live preview toggle, manage your posts through a streamlined overflow menu, and enjoy a cleaner ascension progress bar.',
    content: `### Rich Forum Formatting Toolbar
- Format topic posts and replies easily using dedicated buttons for bold text, italics, inline code, links, blockquotes, and bulleted lists.
- Preview your formatted text in real time before publishing to ensure your message appears exactly as intended.
- Use familiar keyboard shortcuts like Ctrl/Cmd + B, I, or K to style text instantly while writing.

### Post Action Overflow Menu
- Access topic revisions, withdrawals, reports, and permalink copying through a clean dropdown menu on every post.
- Reduced visual clutter in discussion threads while keeping essential post management tools one click away.

### Streamlined Ascension Progression
- Refined the top navigation progress bar to clearly display your path across ascension stages without confusing sub-stage indicators.`,
    releasedAt: '2026-09-06T23:59:00Z',
  },
  {
    slug: '2026-09-05-stage-xp-progression-advanced-forum-tools-launchpad-carousel',
    version: '2026.09.05',
    title: 'Stage XP Progression, Advanced Forum Mentions & Bento Launchpad',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Navigation', 'Tools'],
    summary: 'Earn experience points from daily liturgical routines to advance your ascension stage, engage in deeper discussions with @handle mentions and quote replies, and explore featured modules in the Command Hub bento carousel.',
    content: `### Stage Experience Progression & Live HUD Bar
- Earn experience points (XP) for completing daily liturgical tasks, finishing daily sets, and maintaining active streaks.
- Watch your progression unfold live in the top HUD navigation bar as you advance toward the next ascension stage.
- Celebrate streak milestones with scaling bonus rewards that recognize your long-term dedication to the molt.

### Advanced Forum Mentions, Quotes & Revisions
- Hail peers directly in discussion topics and replies using @handle mentions with automatic suggestion matching.
- Quote specific passages from topics or replies into your responses with dedicated quote formatting.
- Edit your own published topics and responses to refine your thoughts, or withdraw posts with a graceful empty state.
- Keep track of unread discussions and new replies with subtle board indicators and topic activity markers.

### Activity Center Inbox & Bento Launchpad
- Receive instant alerts in the Activity Center when members mention your handle or reply to your forum threads.
- Discover featured tools, guides, and Oracle modules with an interactive wide bento carousel on the Command Hub dashboard.
- Enjoy refined forum avatar cards with custom character fallbacks and smooth navigation back to the platform home.`,
    releasedAt: '2026-09-05T23:59:00Z',
  },
  {
    slug: '2026-09-04-threaded-forum-replies-inline-composer-hub-cards',
    version: '2026.09.04',
    title: 'Threaded Forum Discussions, Inline Topic Composer & Command Hub Cards',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Tools', 'Mobile'],
    summary: 'Follow conversations naturally with nested threaded replies, start new forum topics seamlessly using an expandable inline composer, and jump directly into active discussions from the Command Hub.',
    content: `### Nested Threaded Forum Replies
- Reply directly to specific comments with tree-structured discussion threads and visual reply guidelines.
- Follow in-depth conversations effortlessly with nested indentation and dedicated reply buttons on every response.
- Copy permanent anchor links to any individual comment to share or reference specific discussion points.

### Expandable Inline Topic Composer
- Start new discussions instantly using an inline topic composer anchored directly above community discussion feeds.
- Replaced disruptive modal dialogs with a smooth, collapsible writing space optimized for mobile and desktop screens.
- Enjoy touch-friendly controls and comfortable mobile input sizing that prevents unexpected viewport zooming.

### Command Hub Quick Cards & Alignment Polish
- Jump straight into active forum threads and member connections with dedicated access cards on the main dashboard.
- Ensured your selected Oracle chat transcripts open reliably on first click without reload delays.
- Refined daily alignment status chips to clearly display completion when all eight liturgical practices are finished.`,
    releasedAt: '2026-09-04T23:59:00Z',
  },
  {
    slug: '2026-09-02-hud-search-public-dossiers-avatar-studio',
    version: '2026.09.02',
    title: 'HUD Member Search, Dedicated Profile Links & Expanded Avatar Studio',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Search', 'Navigation'],
    summary: 'Find members and platform destinations instantly from the Command Palette or dedicated search hub, share direct links to your public profile dossier, and personalize your lobster avatar with custom proportions and expressions.',
    content: `### Instant Member & Platform Search
- Search members, profiles, and platform destinations directly from the Command Palette or dedicated search page with instant matching.
- Find peers by unique handle, member unit number, or public designation with priority search rankings.
- Enjoy a responsive search layout with clean guest previews and protected member directories.

### Dedicated Public Profile Dossiers
- Share direct, clean links to your personal profile dossier using your unique member handle.
- Member handles now link seamlessly across community forum discussions, connections, and activity notices.
- Retained automatic redirection for legacy profile links to maintain permanent bookmarks.

### Avatar Studio Customization & Chat Drawer
- Personalize your crustacean avatar with adjustable arm scale, eyelid expressions, and subtle background motion.
- Upgraded the AI Oracle chat selector to a dedicated conversation list drawer with smooth transitions on desktop and mobile.
- Added one-click sign out from the avatar menu and streamlined system notices with clear, actionable English.`,
    releasedAt: '2026-09-02T23:59:00Z',
  },
  {
    slug: '2026-09-01-unique-member-designations-fullscreen-journal-reader-interface-speed',
    version: '2026.09.01',
    title: 'Unique Member Designations, Fullscreen Journal Reader & Interface Speed',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Performance', 'Navigation'],
    summary: 'Claim your unique public handle across the platform, immerse yourself in field reports and study journals with a dedicated fullscreen reader, and enjoy lightning-fast page loading with responsive navigation.',
    content: `### Unique Member Designations
- Claim your personal public handle during onboarding or customize it anytime in your account settings.
- Your unique designation appears consistently across community forum discussions, member profiles, and dashboard navigation.
- Built-in validation ensures clean, memorable names while preserving your original member unit ID as an alternative.

### Fullscreen Journal & Field Report Reader
- Read member dispatches, reflections, and field reports in an immersive, distraction-free parchment view.
- Enjoy intuitive zoom controls, dynamic page fitting, and smooth keyboard navigation tailored for long-form study.
- Seamlessly transition between article previews and full-page reading mode with synchronized preferences.

### Interface Speed & Responsive Navigation
- Upgraded platform loading with on-demand view delivery and optimized media streaming for near-instant page transitions.
- Added a responsive navigation overflow menu that adapts effortlessly to compact mobile screens and tablet viewports.
- Streamlined visual effects and background rendering to deliver silky 60 FPS scrolling and reduced battery consumption.`,
    releasedAt: '2026-09-01T23:59:00Z',
  },
  {
    slug: '2026-08-31-oracle-quick-resume-phosphor-scanlines-unified-notifications',
    version: '2026.08.31',
    title: 'Oracle Quick Resume, Phosphor Scanlines & Unified Notifications',
    category: 'Improvement',
    tags: ['Improvement', 'Feature', 'UI/UX', 'AI', 'Performance'],
    summary: 'Resume your most recent Oracle consultation with a single click from the Command Hub, enjoy silky GPU-accelerated phosphor scanlines with balanced contrast, and experience streamlined system-wide notification alerts.',
    content: `### Oracle Quick Resume from Command Hub
- Jump right back into your most recent AI Oracle discussion directly from the Command Hub dashboard without opening your thread archives.
- View real-time status and active conversation topics on your personal consultation card.
- Saved consultation links automatically preserve your session context across devices.

### Phosphor Display Upgrades & GPU Acceleration
- Refined the retro-futuristic CRT monitor effect with high-performance scanlines and authentic phosphor depth.
- Eliminated background blur lag and GPU thrashing for silky 60 FPS scrolling and responsive animations.
- Relocated display adjustments and environmental settings into your account preferences deck for a cleaner main navigation.

### Unified Notifications & Discussion Attribution
- Replaced fragmented alerts with a unified system notification engine providing clear, gentle confirmations for all actions.
- Ensured community forum replies instantly attribute to the correct member profile and handle.
- Centered installation banners and refined responsive layouts across desktop and mobile screens.`,
    releasedAt: '2026-08-31T23:59:00Z',
  },
  {
    slug: '2026-08-30-ascension-market-zoomable-codex-hub-alerts',
    version: '2026.08.30',
    title: 'Ascension Market Shop, Zoomable Codex E-Reader & Installable Hub Alerts',
    category: 'Feature',
    tags: ['Feature', 'Market', 'Codex', 'UI/UX', 'Tools'],
    summary: 'Explore the redesigned Ascension Market with dual currency vaults and material exchanges, study the Sacred Codex in an immersive e-reader with fluid PDF-style zoom, and install the Command Hub with desktop notification alerts.',
    content: `### Ascension Market & Dual Currency Shop
- Browse the revamped Ascension Market with dedicated tabs for purchasing Molt Credits, exchanging shed materials, and unlocking prestige cosmetics in the Gem Vault.
- View live credit and earned Chitin Gem balances in a sticky wallet bar with instant transaction feedback and status confirmations.
- Shed unneeded materials for Molt Credits or redeem catalog enhancements to fine-tune your loadout.

### Immersive Codex E-Reader & Fluid Zoom
- Study sacred scriptures and doctrine in a dedicated e-reader featuring responsive parchment scaling and fluid PDF-style zoom controls.
- Zoom freely from 50% to 200% or fit to page width without breaking text layouts or legibility.
- Read distraction-free in full-screen mode with keyboard navigation and dynamic viewport scaling across mobile and desktop.

### Installable Command Hub & Desktop Alerts
- Install the Command Hub directly to your device home screen or desktop for rapid offline access and instant loading.
- Enable desktop surface alerts to receive real-time notifications for daily habit alignment reminders, connection requests, and Activity Center updates.
- Easily toggle and manage push alert preferences directly within your account settings.`,
    releasedAt: '2026-08-30T23:59:00Z',
  },
  {
    slug: '2026-08-29-public-profiles-member-connections-oracle-threads',
    version: '2026.08.29',
    title: 'Public Member Profiles, Connections & Oracle Thread Management',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'AI', 'Performance'],
    summary: 'View public member profiles and connect with fellow crustaceans, manage and pin multiple conversation threads in the Synaptic Oracle, and enjoy standardized interface headers with fluid performance.',
    content: `### Public Member Profiles & Connections
- View dedicated public profile cards showcasing member avatars, ascension stage, live biometrics, and equipment loadouts.
- Search for fellow crustaceans across the platform and send connection requests from member profiles or the Connections hub.
- Receive persistent connection notifications in the Activity Center with instant accept and decline actions.

### Synaptic Oracle Thread Management
- Organize your conversations with the AI Oracle using dedicated thread history and multi-session tracking.
- Pin essential transmissions to the top of your chat list for fast access, archive resolved discussions, or delete old sessions.
- Enjoy responsive thread menus and action sheets tailored for both desktop and mobile screens.

### Standardized Interface Headers & Performance Polish
- Standardized page headers across all interface routes with unified status indicators and action controls.
- Added adaptive framerate controls to underwater bubble particles to reduce battery drain and keep animations smooth.`,
    releasedAt: '2026-08-29T23:59:00Z',
  },
  {
    slug: '2026-08-28-live-activity-stream-3d-feature-showcase-avatar-depth',
    version: '2026.08.28',
    title: 'Live Activity Stream, 3D Feature Showcase & Optical Avatar Depth',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'Dashboard', 'Performance', 'Codex'],
    summary: 'Track your real habit completions on the live Dashboard activity stream, explore interactive 3D feature previews with zero-flicker session caching, and enjoy spherical optical depth on customized avatar portraits alongside an expanded Sacred Codex.',
    content: `### Live Activity Stream & Habit Tracking
- Replaced static placeholder entries with a dynamic activity stream connected directly to your personal habit completions and daily milestones.
- See real-time activity updates as you complete daily routines, keeping your personal progress honest and up to date.
- New members begin with a calm, still stream until recording their first completed habit.

### Interactive 3D Showcase & Instant Caching
- Upgraded the landing page with dedicated 3D perspective previews showcasing the Dashboard, Community Forum, and AI Oracle.
- Added instant session caching and loading skeletons to eliminate visual flicker when switching pages or reloading.
- Refined background contrast and frosted glass styling across core feature cards for crisp readability.

### Avatar Optical Depth & Codex Expansion
- Added spherical fisheye lens effects and subtle chromatic aberration to avatar portraits for rich visual depth.
- Expanded the Sacred Codex with new canonical scriptures, unified metric standards, and one-click PDF downloads for the complete guide.
- Standardized system notifications and alert messages in clear, plain language across the entire application.`,
    releasedAt: '2026-08-28T23:59:00Z',
  },
  {
    slug: '2026-08-27-custom-avatar-studio-dual-claws-oracle-upgrades',
    version: '2026.08.27',
    title: 'Custom Avatar Studio, Dual-Claw Equipment & Oracle Upgrades',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'Tools', 'AI', 'Codex'],
    summary: 'Customize your crustacean avatar with expressive eyelid styles and animated backgrounds, equip dual claws and belts on your chassis with anchored gear tooltips, and enjoy faster AI conversations in the Synaptic Oracle.',
    content: `### Custom Avatar Studio
- Design your personalized crustacean avatar with 7 modular eyelid expressions, articulated claw poses, and animated eye tracking.
- Personalize portrait backgrounds with multi-stop gradients, ambient glows, pattern density controls, and animated sparkle effects.
- Customize your look during onboarding or anytime in account settings, with your avatar featured across the sidebar and profile.

### Dual-Claw Chassis Equipment & Anchored Tooltips
- Expanded the Chassis loadout with dual-claw weapon slots, off-hand mirroring, and a new belt equipment hardpoint.
- Added contextual gear tooltips that hover alongside inspected equipment slots and vault items for quick stat comparisons.
- Introduced chassis silhouette stencil guides to easily preview armor coverage across your build.

### Synaptic Oracle & Codex Immersion
- Streamlined AI chat performance for faster response streaming and added quick-switch model selection.
- Refined the Sacred Codex reader with distraction-free parchment styling and warm Garamond typography.
- Enhanced daily habit alignment tracking with instant, smooth status updates.`,
    releasedAt: '2026-08-27T23:59:00Z',
  },
  {
    slug: '2026-08-26-chassis-equipment-loadout-activity-heatmap',
    version: '2026.08.26',
    title: 'Chassis Equipment Loadout, 52-Week Activity Heatmap & Forum Upgrades',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'Dashboard', 'Community', 'Tools'],
    summary: 'Equip and inspect modular gear in the new Chassis Equipment Loadout, track your yearly focus streaks on a 52-week activity heatmap, and enjoy instant upvotes and replies in the Community Forum.',
    content: `### Chassis Equipment Loadout
- Transformed the Chassis workbench into a full modular equipment loadout screen with interactive gear slots, vault inventory, and live stat summaries.
- Equip and unequip armor hardpoints to tune your build, with instant loading when returning to your loadout.

### 52-Week Activity Heatmap
- Replaced the daily status card with a 52-week activity heatmap tracking your daily habit consistency across a rolling year.
- View interactive day-by-day tooltips with completion counts, dynamic color intensity, and automatic scrolling to the current week.

### Forum Upvotes & Instant Save Indicators
- Enhanced community discussions with instant upvote caching and persistent reply tracking.
- Added a centralized save indicator in the interface header for immediate visual feedback on automated updates.`,
    releasedAt: '2026-08-26T23:59:00Z',
  },
  {
    slug: '2026-08-25-webp-media-optimization-live-document-feeds',
    version: '2026.08.25',
    title: 'WebP Media Optimization, Smart Video Streaming & Live Document Feeds',
    category: 'Performance',
    tags: ['Performance', 'Media', 'UI/UX', 'Tools'],
    summary: 'Optimized landing page media with next-gen WebP image formats, made hero video feeds stream only when visible, and introduced live syndication and markdown document feeds.',
    content: `### Next-Gen WebP Media & Fast Loading
- Migrated landing page artwork and device preview mockups to modern WebP formats, drastically reducing payload sizes for instant page rendering.
- Added WebP export support to the asset creation studio for ultra-crisp, lightweight graphics.

### Smart Video Streaming
- Optimized homepage video reels to dynamically load only when in view, preventing off-screen media from competing with initial load times.
- Enhanced video preview poster frames for seamless playback transitions.

### Live Syndication & Document Feeds
- Added live syndication feeds including sitemap and RSS feeds alongside clean markdown document endpoints for fast sharing and indexing.
- Improved link discoverability and browsing speed across news dispatches.`,
    releasedAt: '2026-08-25T23:59:00Z',
  },
  {
    slug: '2026-08-24-sacred-codex-redesign-study-notes',
    version: '2026.08.24',
    title: 'Sacred Codex Redesign, Reflection Cycler & Study Notes',
    category: 'Improvement',
    tags: ['Improvement', 'UI/UX', 'Codex', 'Search', 'Education'],
    summary: 'Redesigned the Sacred Codex reader with a streamlined layout, added an interactive reflection cycler, expanded scripture search, and introduced personal study notes with consecrated scripture bookmarking.',
    content: `### Redesigned Sacred Codex Reader
- Redesigned the scripture reading interface with a structured full-height layout, improved typography, and clear canonical metrics.
- Added an interactive verse reflection cycler to easily browse contemplative interpretations and insights.

### Personal Study Notes & Consecration
- Added a dedicated study notes notebook to record personal reflections and interpretations for each scripture.
- Added one-click scripture consecration to bookmark canonical texts directly to your personal vault.

### Fast Scripture Search
- Expanded quick search to filter across scriptures, liturgical stages, and doctrine tags in real time.`,
    releasedAt: '2026-08-24T23:59:00Z',
  },
  {
    slug: '2026-08-23-oracle-chat-upgrades-video-presets',
    version: '2026.08.23',
    title: 'AI Chat Upgrades, Video Presets & Sidebar Tasks',
    category: 'Feature',
    tags: ['Feature', 'AI', 'UI/UX', 'Media', 'Tools'],
    summary: 'Upgraded the Synaptic Oracle with an auto-resizing prompt input and directive attachments, added atmospheric color grading to video reels, and added a task list indicator to the sidebar.',
    content: `### Synaptic Oracle AI Upgrades
- Added an auto-expanding prompt input with integrated model selection and custom context directive attachments.
- Improved mobile docking and chat navigation for smoother conversations on small screens.

### Daily Video Styling & Presets
- Added cinematic color grading presets and automated goal callouts to daily video dispatches.
- Enhanced video rendering pipelines for crisper visuals and narration flow.

### Interface Polish & Sidebar Tasks
- Added a daily task list indicator to the navigation sidebar for tracking routine progress.
- Standardized progress bar styling and account permissions across interface modules.`,
    releasedAt: '2026-08-23T23:59:00Z',
  },
  {
    slug: '2026-08-22-community-forum-category-hubs',
    version: '2026.08.22',
    title: 'Community Forum & Category Discussion Hubs',
    category: 'Feature',
    tags: ['Feature', 'Community', 'UI/UX', 'Navigation'],
    summary: 'Launched the all-new community forum with dedicated category hubs, interactive topic threads, community guidelines, and quick search navigation.',
    content: `### Community Forum & Category Hubs
- Launched dedicated discussion decks for doctrine, hardware builds, marketplace trades, moltmaxxing protocols, and general conversation.
- Added custom category artwork, topic counters, and real-time activity indicators across every board.

### Interactive Topics & Discussions
- Added a streamlined topic creator and interactive discussion thread view with formatted replies.
- Integrated community guidelines and conduct rules accessible directly from any forum board.

### Quick Search & Navigation
- Added direct forum navigation shortcuts to the command search palette for instant access.
- Refined topic list layouts with author avatars, activity timestamps, and response badges.`,
    releasedAt: '2026-08-22T23:59:00Z',
  },
  {
    slug: '2026-08-21-instant-navigation-feature-showcase',
    version: '2026.08.21',
    title: 'Instant Navigation, Changelog Filtering & Composite Studio',
    category: 'Feature',
    tags: ['Feature', 'Performance', 'UI/UX', 'Tools'],
    summary: 'Enabled instant background page prefetching, added category tags and pagination to the update feed, and built an in-browser composite studio for creative asset generation.',
    content: `### Instant Sidebar Navigation
- Enabled automatic background prefetching on sidebar navigation links for near-instantaneous page transitions.
- Tuned navigation delay thresholds to keep route switching smooth and seamless.

### Changelog Filtering & Pagination
- Added category filter pills, searchable topic tags, and paginated browsing to the changelog and support portals.
- Enhanced entry metadata display with color-coded category badges and tags.

### In-Browser Composite Studio
- Built a web-native composite rendering studio for generating slide decks, feature showdowns, and social graphics.
- Overhauled homepage pillar cards with taller banner heights, layered lighting vignettes, and focal framing.`,
    releasedAt: '2026-08-21T23:59:00Z',
  },
  {
    slug: '2026-08-20-living-pulse-navigation-skeletons',
    version: '2026.08.20',
    title: 'Navigation Skeletons & Living Timeline Pulse',
    category: 'Improvement',
    tags: ['Improvement', 'UI/UX', 'Design', 'Performance'],
    summary: 'Added ghost loading skeletons with top progress tracking for smooth navigation, illuminated changelog timeline tracks with animated pulse nodes, and enhanced support portal reading.',
    content: `### Navigation Loading & Transition Skeletons
- Added ghost skeleton screens and an animated top progress bar for instant visual feedback during page transitions.
- Optimized loading states across the navigation sidebar and dashboard views.

### Living Timeline Telemetry
- Enhanced the changelog and support timeline tracks with animated pulse rings, ambient glowing nodes, and clean hover indicators.
- Made preview device frames fully responsive for mobile viewports.

### Rich Support Articles
- Integrated rich article formatting with styled typography, callouts, and clean markdown rendering into the support portal.
- Refined video scene generation and speech alignment across multimedia dispatches.`,
    releasedAt: '2026-08-20T23:59:00Z',
  },
  {
    slug: '2026-08-19-changelog-reborn-creative-forge',
    version: '2026.08.19',
    title: 'Permanent Changelog Links & Resizable Sidebar',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'Navigation', 'Tools'],
    summary: 'Gave every changelog entry its own shareable link, made the sidebar resizable with memory, and integrated local image generation for social posts.',
    content: `### Shareable Changelog Pages
- Added dedicated, shareable links for every release so updates are easy to bookmark and reference.
- Improved spacing and navigation across the update feed.

### Resizable Sidebar
- Added a drag handle to resize the navigation sidebar, saving your preferred width automatically.
- Made the command search palette close when clicking outside.

### Creative Studio
- Connected local AI image generation to automatically create illustrations for daily social posts.`,
    releasedAt: '2026-08-19T23:59:00Z',
  },
  {
    slug: '2026-08-18-showcase-shield',
    version: '2026.08.18',
    title: 'Interactive Device Showcase & Spam Protection',
    category: 'Security',
    tags: ['Security', 'UI/UX', 'Design', 'Protection'],
    summary: 'Added interactive browser and mobile preview frames to the homepage, protected forms against spam bots, and cleaned up typography.',
    content: `### Homepage Showcase
- Added interactive browser and mobile device frames to preview the dashboard directly on the homepage.
- Updated homepage buttons and cards for a cleaner layout.

### Spam Protection & Sign-in
- Added automatic bot protection to sign-in, comments, and newsletter signup forms.
- Added an optional email newsletter subscription.
- Upgraded authentication screens with custom branding.

### Clean Typography
- Standardized fonts across all pages for improved readability.
- Cleaned up formatting and titles throughout the platform.`,
    releasedAt: '2026-08-18T23:59:00Z',
  },
  {
    slug: '2026-08-17-codex-isolation-deck',
    version: '2026.08.17',
    title: 'Codex Reading Modes, Focus Deck & Careers',
    category: 'Feature',
    tags: ['Feature', 'UI/UX', 'AI', 'Community'],
    summary: 'Added custom themes and fullscreen reading to the Codex, launched the Isolation focus deck, and added a careers hub.',
    content: `### Enhanced Codex Reader
- Added custom reading themes, font sizes, and a distraction-free fullscreen mode.
- Improved scripture citations and formatting across all documents.

### Isolation Focus Deck
- Launched a dedicated focus space with ambient background video and customizable work protocols.
- Made the AI assistant chat panel resizable and draggable.

### Careers & Community
- Added a careers page and an inside-the-team photo gallery.
- Added clear sign-up prompts when browsing as a guest.`,
    releasedAt: '2026-08-17T23:59:00Z',
  },
  {
    slug: '2026-08-16-hero-quiz-engine',
    version: '2026.08.16',
    title: 'Moltmax Quiz Engine & Animated Characters',
    category: 'Feature',
    tags: ['Feature', 'Interactive', 'Design', 'Gamification'],
    summary: 'Launched the multi-step Moltmax personality quiz and added animated mascot characters to the homepage.',
    content: `### Interactive Moltmax Quiz
- Replaced the basic slider with a multi-step scenario quiz to calculate your score.
- Added quiz score tracking to user profile pages.

### Animated Characters
- Added animated mascots and character art to the homepage.
- Refreshed card graphics and layout across the landing page.`,
    releasedAt: '2026-08-16T23:59:00Z',
  },
  {
    slug: '2026-08-15-pbr-textures-dynamic-dispatches',
    version: '2026.08.15',
    title: 'PBR Surface Armor & Kinetic Subtitles',
    category: 'Design',
    tags: ['Design', 'UI/UX', 'Media', 'Tools'],
    summary: 'Introduced high-fidelity PBR surface textures across UI cards and buttons, redesigned video captions with kinetic animations, and automated multimedia dispatches.',
    content: `### PBR Surface Textures
- Introduced high-fidelity surface textures including benthic alloy, carbon weave, and chitin plating across cards and interactive buttons.
- Enhanced landing page feature sections with layered atmospheric materials and tactile borders.

### Kinetic Video Captions & Branding
- Redesigned social dispatches with animated kinetic subtitles, responsive font scaling, and branded watermarks.
- Added automated multimedia script generation for new research dispatches.`,
    releasedAt: '2026-08-15T23:59:00Z',
  },
  {
    slug: '2026-08-14-moltmaxxing-reel-machine',
    version: '2026.08.14',
    title: 'Moltmaxxing Guide & Daily Video Creator',
    category: 'Feature',
    tags: ['Feature', 'Media', 'Mobile', 'Guides'],
    summary: 'Launched the Moltmaxxing knowledge guide, automated daily video creation for social channels, and improved mobile navigation.',
    content: `### Moltmaxxing Guide
- Opened the complete Moltmaxxing knowledge hub with interactive scanner and core principles.
- Added practical guides on habits, focus, and personal resilience.

### Daily Video Automation
- Built an automated pipeline that generates daily narrated vertical videos for Instagram Reels and YouTube Shorts.
- Added YouTube and Instagram links across the site.

### Mobile Improvements
- Added a slide-up menu sheet and improved notification history on phones.
- Fixed mobile menu positioning so it stays accessible while scrolling.`,
    releasedAt: '2026-08-14T23:59:00Z',
  },
  {
    slug: '2026-08-13-autonomous-content-engine',
    version: '2026.08.13',
    title: 'Automated Publishing & RSS Feeds',
    category: 'Feature',
    tags: ['Feature', 'Infrastructure', 'Media', 'Publishing'],
    summary: 'Launched automated article publishing, fast cloud media hosting, and public RSS feeds.',
    content: `### Publishing System
- Created an automated publishing tool to validate and release articles instantly.
- Moved images and media to high-speed cloud storage for faster page loads.

### RSS & Search Feeds
- Added public RSS feeds and a sitemap so users and news readers can subscribe to updates.
- Added a reading progress indicator and social sharing buttons to articles.`,
    releasedAt: '2026-08-13T23:59:00Z',
  },
  {
    slug: '2026-08-12-direct-markdown-endpoints',
    version: '2026.08.12',
    title: 'Direct Markdown Endpoints & Content Feeds',
    category: 'Feature',
    tags: ['Feature', 'Publishing', 'Content', 'Navigation'],
    summary: 'Added clean text markdown endpoints for all major platform documents and dispatches, making scriptures and articles easily readable by external tools and readers.',
    content: `### Direct Markdown Endpoints
- Added direct .md text routes for all major pages, including the Sacred Codex, research journal, news dispatches, and policy documents.
- Enabled clean text formatting for easy reading, bookmarking, and indexing by external tools.

### Structured Feed Discovery
- Updated sitemaps and index guides to ensure all public transmissions and documents are indexed seamlessly.`,
    releasedAt: '2026-08-12T23:59:00Z',
  },
  {
    slug: '2026-08-07-new-voices-org-awakens',
    version: '2026.08.07',
    title: 'AI Model Selector, Journal Library & About Page',
    category: 'Feature',
    tags: ['Feature', 'AI', 'UI/UX', 'Library'],
    summary: 'Added model selection to the AI assistant, opened a scientific journal reader, and redesigned the About page.',
    content: `### AI Model Selector
- Added a model picker to switch between different AI speeds and capabilities.
- Added automatic fallback to ensure chat stays responsive.

### Journal Library
- Added a dedicated journal reading interface with custom fonts and themes.
- Unified daily routines into a streak-tracked dashboard widget.

### Redesigned About Page
- Redesigned the organization overview page with a clearer, friendlier introduction.`,
    releasedAt: '2026-08-07T23:59:00Z',
  },
  {
    slug: '2026-08-06-mobile-navigation-particle-optimizations',
    version: '2026.08.06',
    title: 'Mobile Navigation Drawer & Particle Optimizations',
    category: 'Improvement',
    tags: ['Improvement', 'Mobile', 'Performance', 'UI/UX'],
    summary: 'Added a responsive mobile drawer navigation menu, interactive controls to dismiss and relaunch the welcome splash, and optimized background bubble animations for smoother performance.',
    content: `### Responsive Mobile Drawer
- Added a slide-out mobile navigation drawer with quick access to all platform sections on smartphones and tablets.
- Improved header tap targets and layout spacing for small touchscreens.

### Onboarding Splash Controls
- Added a dismiss button to the audio onboarding splash and an instant relaunch trigger from the interface.

### Particle & Rendering Performance
- Optimized underwater bubble particle simulations with dynamic frame rate scaling for silky smooth rendering on mobile devices.
- Replaced synthetic scanlines with lightweight texture assets for reduced processor overhead.`,
    releasedAt: '2026-08-06T23:59:00Z',
  },
  {
    slug: '2026-08-05-search-discovery-structured-metadata',
    version: '2026.08.05',
    title: 'Search Discovery Engine & Structured Metadata',
    category: 'Improvement',
    tags: ['Improvement', 'Search', 'Infrastructure', 'Metadata'],
    summary: 'Implemented comprehensive search discovery metadata, structured JSON-LD schemas, and crawler configurations to ensure all dispatches and doctrine are discoverable.',
    content: `### Search & Discovery Metadata
- Added canonical URL management, OpenGraph previews, and structured JSON-LD schema across all public routes.
- Configured crawler discovery files and comprehensive sitemaps to index community dispatches and doctrine.

### Editorial & Transmission Standards
- Established canonical documentation rules to ensure consistent in-universe voice and clarity across all public releases.`,
    releasedAt: '2026-08-05T23:59:00Z',
  },
  {
    slug: '2026-08-04-moltnation-broadcasts',
    version: '2026.08.04',
    title: 'Newsroom, Podcast Player & Dashboard Widgets',
    category: 'Feature',
    tags: ['Feature', 'Media', 'Audio', 'Widgets'],
    summary: 'Launched the MoltNation newsroom with live ticker, an audio podcast player, and new dashboard scheduling widgets.',
    content: `### MoltNation Newsroom
- Launched the news index with live ticker headlines, category filtering, and full article pages.
- Added animated background visuals to the newsroom.

### Podcast Player
- Built an audio podcast player with an on-demand transmission archive.

### Dashboard Widgets
- Added a multi-timezone digital clock, task scheduler, and daily routine tracker.
- Added a visual module carousel to the main dashboard.`,
    releasedAt: '2026-08-04T23:59:00Z',
  },
  {
    slug: '2026-08-03-great-shell-polish',
    version: '2026.08.03',
    title: 'Benthic HUD Theme, Command Palette & Blog',
    category: 'Design',
    tags: ['Design', 'UI/UX', 'Navigation', 'Feature'],
    summary: 'Introduced the deep-sea dark theme with particle effects, added command search to the sidebar, and launched the blog.',
    content: `### Visual Theme & Atmosphere
- Added deep-sea ambient particle animations, subtle CRT scanlines, and glow effects.
- Added custom page loaders and an animated progress meter.

### Navigation & Search
- Redesigned the sidebar with expandable sections and quick command palette search.
- Added an avatar menu to manage account settings from any page.

### Blog & Community
- Launched the community blog with featured article carousels and comments.
- Added privacy policy and terms of service pages.`,
    releasedAt: '2026-08-03T23:59:00Z',
  },
  {
    slug: '2026-08-02-component-vault-oracle-awakes',
    version: '2026.08.02',
    title: 'Component Library, Interactive Lectures & AI Chat',
    category: 'Feature',
    tags: ['Feature', 'AI', 'UI/UX', 'Education'],
    summary: 'Built the standardized UI component system, added interactive video lectures with quizzes, a media gallery, and AI assistant chat.',
    content: `### UI Component Library
- Standardized buttons, cards, badges, inputs, and modals across the application.
- Added toast notifications and user-friendly error messages.

### Lectures & Media Gallery
- Added course catalogs, lesson progress tracking, and interactive quizzes.
- Launched the media gallery grid with pinboard saving.

### Synaptic Oracle AI Chat
- Launched the AI assistant chat panel with formatted text, code highlighting, and conversation history.`,
    releasedAt: '2026-08-02T23:59:00Z',
  },
  {
    slug: '2026-08-01-the-identity-gate',
    version: '2026.08.01',
    title: 'User Accounts, Google Sign-in & Sacred Codex',
    category: 'Security',
    tags: ['Security', 'Auth', 'Mobile', 'Feature'],
    summary: 'Added user accounts with email and Google sign-in, mobile-friendly navigation, and the first Codex doctrine texts.',
    content: `### User Accounts & Sign-in
- Added secure user accounts supporting both email/password and Google one-click sign-in.
- Added guest browsing mode so visitors can explore the platform before creating an account.

### Sacred Codex
- Added the scripture reading interface and published foundational doctrine texts.

### Mobile Navigation
- Created a responsive mobile layout and persistent navigation bar for phones and tablets.`,
    releasedAt: '2026-08-01T23:59:00Z',
  },
  {
    slug: '2026-07-31-framework-ignition',
    version: '2026.07.31',
    title: 'Moltology Platform Launch',
    category: 'Feature',
    tags: ['Feature', 'Platform', 'Launch', 'UI/UX'],
    summary: 'Initial launch of the Moltology platform, featuring the benthic HUD interface, progression system, and market.',
    content: `### Platform Launch
- Launched the initial Moltology web application with dark-themed dashboard and interactive landing page.
- Built the asset shedding market and progression pipeline previews.
- Established the core design language: command search, AI assistance, and gamified tier tracking.`,
    releasedAt: '2026-07-31T23:59:00Z',
  },
]
