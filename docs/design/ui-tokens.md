# UI tokens

The shared colours, type, corners and sizes for the main site and the app. They live in
[`tailwind.config.js`](../../tailwind.config.js) and [`src/index.css`](../../src/index.css); this page
says when to use each. New UI uses these and the primitives in `src/components/ui/`, not raw hex.
The rules they follow (a Linear-style dark system with Moltology's colours) are locked in
[DESIGN.md](DESIGN.md).

## Colour

| Token | Use |
| --- | --- |
| `abyss` | Page ground, and text on solid cyan or crimson fills. |
| `surface-1` / `surface-2` / `surface-3` | Cards and panels / fields, menus and hovered controls / hovered menu rows and meter tracks. |
| `surface-crimson` | Ground for crimson cards and stat boxes. |
| `line-subtle` / `line` / `line-hover` / `line-strong` | Card edges and dividers / field and button borders / hovered field / hovered interactive card or button (cyan). |
| `ink` / `ink-body` / `ink-muted` | Headings and labels on controls / reading text / helper text, field labels, placeholders. |
| `cyan-glow`, `cyan-hover`, `cyan-soft` | The signal: main action fill, focus outline, links, live state / hover fill / tinted badge ground. Never decoration. |
| `crimson-aggro`, `crimson-hover`, `crimson-text`, `crimson-soft` | Sacred and destructive: fill / hover fill / red text on dark grounds / tinted ground. |
| `emerald-500`, `amber-500` | Done and warning, always with a word or ▲ ▼. |

The `line-*` and `*-soft` tokens already include alpha. Tailwind 4 opacity modifiers
apply to those colors too, so `/50` makes them more transparent.

Text selection defaults to `selection:bg-cyan-glow/30 selection:text-ink`: a muted
cyan wash with light text, so selected passages stay readable without a solid signal fill.

### Brand artwork

The Synaptic Path emblem uses `crimson-aggro` (`#ff453a`) in production. The
approved artwork also keeps reference-red, pure black/white and inherited-color
exports in [`content/brand/synaptic-path/`](../../content/brand/synaptic-path/README.md).
Use `BrandIcon` from `src/components/ui/BrandMark.tsx` for the inline emblem and
`HeaderBrand` for the navigation lockup: "Moltology" over "The Synaptic Path" as live
text, the tagline in tracked caps stretched to the title's width (`.brand-lockup` in
`src/index.css`; it is part of the mark, so it may sit under the 11px floor). The
outlined word SVGs live only in the downloadable kit. The emblem path inherits color;
do not apply filters to approximate a different brand color. For a page's one hero mark (page loader, not-found, sign-in, certificates, offline page,
link-preview cards) use `GlowEmblem` from `src/components/ui/GlowEmblem.tsx`: the emblem
in its own light, a soft red halo plus a drop shadow, colour unchanged. Never in lists or rows.
Use `BrandAwareImage`
for data-driven avatars and product images: existing emblem PNG/WebP/SVG URLs render
the current inline vector, while other images retain their source and fallbacks.
This keeps stored emblem URLs current without relying on image caches.
`npm run brand:build`
regenerates exports from these tokens; `npm run brand:check` detects stale colors,
icons or geometry and verifies the original-icon backups.

## Type

Space Grotesk (`font-grotesk`, and every `h1`/`h2` by default) for page and section titles and
the brand; Inter (`font-sans`, the default) for all UI and reading text. Weights are 400 for
reading, 500 (`font-medium`) for UI and 600 (`font-semibold`) for titles; no bold.

| Token | Size | Use |
| --- | --- | --- |
| `text-2xs` | 11px | Badges, eyebrows, tiny meta |
| `text-xs` | 12px | Meta, captions, small buttons |
| `text-ui` | 13px | Buttons, tabs, menu rows, dense lists |
| `text-sm` | 14px | Default UI text and list titles |
| `text-md` | 15px | Comfortable reading inside cards |
| `text-base` | 16px | Reading text, and every phone input (stops iOS zoom) |
| `text-lg` to `text-2xl` | 18 to 24px | Section and page titles, with `tracking-tight` |

Sizes are in rem, so they step up with the root size on larger screens. UI text is sentence
case. The one exception is `eyebrow`: a small uppercase, tracked section label in `ink-muted`
("What you will practice", "Module 2"). Do not add `uppercase` or positive tracking anywhere else.

## Corners

| Token | Size | Use |
| --- | --- | --- |
| `rounded-chip` | 2px | Badges, status squares. |
| `rounded-control` | 6px | Buttons, fields, menu rows, pagination. |
| `rounded-card` | 8px | Cards, menus, stat boxes. |
| `rounded-panel` | 12px | Large main-site panels and screenshot frames. |
| `rounded-full` | | Avatars, status dots and filter or view pills. |

## Depth

- Elevation comes from surface steps (`surface-1` → `surface-2` → `surface-3`) and 1px lines, not glow.
- No cut corners or corner brackets on anything.
- `.hud-sheen`: faint light from above on a surface, paired with a `bg-surface-*` colour.

## Sizes and states

- Controls are `min-h-8`, `min-h-10` or `min-h-12` (32, 40, 48px at the base font size).
- No text under 11px.
- Close buttons on menus, sheets, dialogs and full-screen overlays sit top right, on phone and desktop. A
  full-screen bar centres its title with a blank 44px slot on the left to balance the X.

## Spacing

One scale, tighter on phones. Use these exact class sets so pages stay in step:

| What | Classes | Phone / sm / lg |
| --- | --- | --- |
| Gap between a page's sections | `space-y-2 sm:space-y-4 lg:space-y-5` | 8 / 16 / 20px |
| Gap between cards in a grid | `gap-2 sm:gap-4 lg:gap-5` | 8 / 16 / 20px |
| Gap between stacked list cards (forum posts) | `space-y-1.5 sm:space-y-2` | 6 / 8px |
| Card padding | `p-3 sm:p-4` | 12 / 16px |
| Large card or panel padding | `p-3 sm:p-4 lg:p-5` | 12 / 16 / 20px |
| Hero padding (Dashboard today, Academy, profile header) | `p-4 sm:p-5 lg:p-6` | 16 / 20 / 24px |
| List rows inside a card | `py-2 sm:py-2.5` | 8 / 10px |

Phone page edges are 8px (HudLayout `px-2`, `--hud-band-x` 0.5rem) and the header band has 10px above and below its title row. The band's background runs edge to edge. Its title, tabs and buttons are inset by `--hud-band-inset`: on phones and small tablets that is page edge + card padding (20px phone, 32px sm) so they line up with the text inside cards; from md up it is the panel's content edge (15px), the same line as card borders and the Codex band.

Every standard page starts with the header band (see Page headings), then its sections.
Pages never wrap themselves in an extra outer card; the page panel is the frame.
- Standard app pages share a centered, fluid content area capped at 1,280px on desktop
  in `HudLayout`. The cap excludes sidebar navigation and page padding. Use pixels here
  because the root font size scales on desktop. Fullscreen Oracle pages use the full workspace.
  The desktop header's XP bar shares the same centered cap and horizontal page padding.
- Focus: `outline-2 outline-offset-2 outline-cyan-glow` on buttons and tabs; fields switch to a
  `cyan-glow` border with `shadow-field-focus` (`shadow-field-error` when invalid).
- Glow is for live states only (an active Oracle core, recording, streaming). Buttons and cards do not glow.

## Public header nav

The current page is a lit tile (`bg-surface-3 shadow-nav-current`: a faint light edge, cyan icon). A faint
lens slides to whatever is hovered or focused. No underline marks. Section sub-tabs
(the About subnav) use the same lit tile for the current section. On phones the same
tab list becomes a full-height sheet with a one-line hint per page and account actions
pinned to the bottom.

## Primitives

`HudButton` variants: `primary` (alias `cyan`, solid cyan), `crimson`, `secondary` (alias `dark`, a
faint `surface-2` fill with a `line-subtle` edge), `ghost`, `danger` (alias `sacred`). Inter 13px weight
500, sentence case, no glow. One `primary` per screen. There are two tab styles:

- Section tabs, below a header band's title: `BandSectionNav` (each section has a URL) or
  `HudTabs` (in-page state). Plain labels (Inter 13px weight 500, 20px apart, first label in line
  with the title) on the band's bottom edge. The current one is full ink with a 2px ink bar under
  it that slides between tabs with an ease-out, leading edge first (`useTabIndicator`). Never a
  short cyan mark. When the sections are separate routes, draw the band once in a layout route
  (`character.tsx`, `academy/_sections.tsx`, `admin.tsx`) with an `<Outlet />` under it, so
  switching tabs swaps only the content and the band never remounts. Tab pages then fall back to
  `HudSectionGhost` (content only), not `HudWorkspaceGhost`.
- In-page view tabs and filters: `pillTabClass()` from `src/components/ui/pillTab.ts`, round
  pills with the current one a lit `surface-3` pill.

## Guard

`npm run ui:check` (run in CI by `.github/workflows/hygiene.yml`) fails when a component adds an arbitrary
hex colour class (`bg-[#…]`, `text-[#…]`, `border-[#…]` …), a cut corner (`hud-cut`, `chamfer-corner`),
text under 11px, a one-off UI font size (`text-[13px]`), positive tracking, `uppercase`, `font-bold` or heavier,
a Tailwind grey (`text-slate-400`), an old `benthic-*`/`sacred-*` colour, a cyan or red glow
(`shadow-hud-*`, `shadow-[0_0_20px_rgba(0,195,255,…)]`) or a radius off the scale above (`rounded-lg`,
`rounded-[28px]` …). It scans `src/**/*.tsx` and `src/**/*.ts`. Social composites and rendered artwork
keep their recorded counts. Older hits are recorded per file in
`scripts/ui-token-baseline.json` and may only go down. After cleaning a file up, run
`npm run ui:check -- --update` to lock in the lower count.

## Horizontal scrolling

Use `HorizontalScroll` from `src/components/ui/HorizontalScroll.tsx` for sideways card,
filter and tab rows, keeping the layout's `overflow-x-auto` and responsive wrap/grid
classes. It preserves native touch and keyboard scrolling, hides the scrollbar, and
fades only edges with more content beyond them. Fades update on scroll, resize and
content changes, and disappear when the row fits. Use `as="nav"` or `as="ul"` to keep
the row's semantics; existing refs and scroll-to-selection behavior are supported.
Horizontal overflow utilities also hide scrollbars for tables and code blocks.

## Page headings

Use `HudTitlePanel` for shared HUD page headings. The heading treatment follows the
page's structure; a title alone does not need its own card.

- `treatment="compact"` (default): unboxed heading and actions above independent
  sections. Use for section headings inside a page and editor toolbars.
- `treatment="integrated"`: heading inside an existing workspace surface, separated
  from its controls/content by a divider. Use for Connections and Daily Alignment. The parent supplies padding and section spacing.
- `treatment="hero"`: substantial introduction with useful imagery, identity, or
  overview content. Premium uses this explicitly. Dashboard and member profiles
  retain their purpose-built identity compositions.

`treatment="band"` is the page header band: the title card runs edge to edge across
the top of the page panel (flush with the panel's top edge on desktop, flush under
the top bar on phones) with a `surface-2` fill and a `line-subtle` bottom divider, so it
stands apart from the `surface-1` panel. Use it as the first element of every standard page
(Academy, Certificates, Forum, Shop, Progress, Admin, Logic Atlas, Support, Settings, Search,
Profile; Character uses the same band chrome with its tabs in the lead row). On desktop the band's title row is `--hud-band-h` (4.5rem, twice
the 2.25rem row content `--hud-band-row`, padding `--hud-band-pad`) and the floating search pill is
centred on it, so the title, actions and pill share one centre line. The pill
and avatar medallion are solid, never see-through. Nothing in the title row may be
taller than 2.25rem (`HudButton size="sm"`, one-line `BandStat`).

The standard title-led band uses these rows:

1. The title and page actions share a row level with the desktop pill. Actions such as Forum's
   New post or a few `BandStat` figures sit on the right. `.hud-pill-clear`
   reserves space where the pill reaches into the panel.
2. Section tabs, when present, sit beneath the title on every screen size. Use `BandSectionNav`
   for sections with URLs and `HudTabs` for in-page state. Keep the area name as the title
   across sections. The tabs are the band's last row
   and sit on its bottom border (the band has no bottom padding then).
3. Optional description: one short line. `hideDescriptionOnPhone` drops it where the tabs
   and figures already say enough. On a band with section tabs it sits just under the band
   (in a layout route, the tab page renders it as the first line of its content, as Shop does).
4. Optional `toolbar`: in-page view tabs as lit pills (Shop's Gear / Skills / Earn gems / Credits).
   On a band with section tabs it also sits just under the band, with any `children`.
   Content such as cards, lists or forms always starts below the band.

Character leads with Customize, Shop and Progress and keeps its page heading available to
assistive technology. Its wallet, XP and stage sit beside the tabs or wrap below when space is
tight. Save and Discard sit on the character stage while there are unsaved changes.

Dashboard leads with stage, streak and alignment in the header band. Its next action sits
beside Alignment or below the readouts when space is tight.

Forum leads with the board filter and posting controls. A board uses its breadcrumb row
to show the current board, and a thread keeps the post title below the breadcrumbs.

Settings uses a shorter band with a compact heading and keeps controls in their sections.

The Academy catalog opens with an illustrated classroom hero and links to certificates from the Courses section.
The certificates index uses an Academy breadcrumb. Courses, lessons and tracks have their own titles
and breadcrumbs.

Your Profile leads with your portrait and name, with the section tabs below. The Overview
keeps the rest of your profile details with its character sheet.

Support leads with Contact support and links to the public changelog. Arcade opens with the
newest game, its Play action and the member's best score when available.

On phones section tabs scroll sideways when needed. Figures using `actionsBelowOnPhone`
sit above the tabs.
Pages that open with their own hero instead of a band (such as another member's profile)
add `hud-page-hero-top` on the page and `hud-band-hero` on the hero, so the hero is the band:
it starts at the panel's top edge and runs to its sides (on phones, to the screen edges).
Codex builds the same band by hand on desktop (title, stage and position, reader actions).

`actions` holds page-level commands or a short status summary. `toolbar` spans the
full width below the heading and actions, for navigation or filters. Both wrap on
small screens; do not force fixed header heights. Keep collection filters near
their results and editor save actions accessible while scrolling. Admin keeps its section tabs
and Tools menu in the band. Covenant Watch shows the pending-flags count on its tab and carries
Sessions and Health below the band. Atlas filters and Store settings stay on solid cards.

Use one page heading. Keep descriptions brief, omit redundant eyebrows, and avoid
repeating the page title as the first section heading. Oracle, lesson readers,
profile details, and forum topics use their content's own heading rather than an
additional generic title banner.

## Page panel

Every standard HUD page (everything except the full-screen Oracle) sits inside one
see-through page panel drawn by `HudLayout`, so pages never add their own outer frame.

- Desktop: the panel runs flush to the icon rail and the window edges, like a
  tool's workspace (Linear, Vercel): no outer gutter, border, corners, shadow or
  width cap. `main` carries a `surface-1/[0.45]` scrim and the panel adds
  `surface-1/[0.68]` with 24px side padding. Every page shares this one width, so
  the panel edges and pill never move between pages.
- Page content picks its own width inside the panel. Grids and lists fill it, and
  use `auto-fill`/`minmax` columns (or add a column at `2xl`) rather than a fixed
  count, so cards never balloon. Reading pages cap their own column: a forum
  post and its rail sit in one centred column (max 1240px), Codex caps its paper,
  lessons cap their text. Wide images under a band cap their height (the forum
  group photo stops at 540px tall) so the content below stays in view. It grows with its content (`flex-1 shrink-0`), so
  the frame reaches the bottom of long pages. The top-right pill floats over the
  panel's top-right corner (a zero-height sticky row) and is centred on the band's
  title row, so content starts right below it instead of under a reserved bar.
- Phone: the panel is full width with no inset or corners. Its `surface-1/[0.82]`
  tint sits in the background stack, matching the desktop panel's combined
  darkness (45% scrim under a 68% panel). No blur.
- Avoid `backdrop-filter` on `main` or the page column: it makes an element the
  containing block for `position: fixed` children, which would trap page sheets
  and dialogs inside it.
