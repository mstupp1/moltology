import { describe, it, expect } from 'vitest'
import { INITIAL_FORUM_CATEGORIES } from './forum-seed-data'
import { isAdminOnlyPath } from './admin-access'
import { isHiddenPagePath } from './hidden-pages'
import {
  COMMAND_CATALOG,
  PAGES_CATALOG,
  boardPagesFromCategories,
  buildPagesCatalog,
  catalogNavigateArgs,
  filterCommandCatalog,
  findCatalogCommand,
  newsPagesFromPosts,
  parseSearchTab,
  scripturePagesFromCanon,
  searchPageLocation,
} from './command-catalog'

describe('command catalog', () => {
  it('names support in plain English', () => {
    const supportNav = COMMAND_CATALOG.find((cmd) => cmd.id === 'nav-support')
    expect(supportNav?.to).toBe('/support')
    expect(supportNav?.label).toBe('Support')
    expect(supportNav?.label).not.toMatch(/benthic|neural|telemetry|dispatch|transmit/i)
  })

  it('labels pages by name, matching the sidebar', () => {
    const forumNav = COMMAND_CATALOG.find((cmd) => cmd.id === 'nav-forum')
    expect(forumNav?.to).toBe('/forum')
    expect(forumNav?.label).toBe('Forum')
    expect(COMMAND_CATALOG.map((cmd) => cmd.label).join(' ')).not.toMatch(/^Open |chamber|protocol \(|neural/i)
  })

  it('still finds pages by their old names', () => {
    expect(filterCommandCatalog('command hub').map((cmd) => cmd.id)).toContain('nav-hub')
    expect(filterCommandCatalog('chassis').map((cmd) => cmd.id)).toContain('nav-chassis')
    expect(filterCommandCatalog('activity stream').map((cmd) => cmd.id)).toContain('nav-friends')
    expect(filterCommandCatalog('market').map((cmd) => cmd.id)).toContain('nav-market')
    expect(filterCommandCatalog('science').map((cmd) => cmd.id)).toContain('nav-pipeline')
    expect(filterCommandCatalog('community').map((cmd) => cmd.id)).toContain('nav-forum')
  })

  it('lists the live app pages members search for, in sidebar order', () => {
    expect(COMMAND_CATALOG.map((cmd) => cmd.id)).toEqual([
      'nav-home',
      'nav-hub',
      'nav-oracle',
      'nav-chassis',
      'nav-market',
      'nav-codex',
      'nav-isolation-protocols',
      'nav-lectures',
      'nav-pipeline',
      'nav-forum',
      'nav-arcade',
      'nav-friends',
      'nav-moltmatch',
      'nav-premium',
      'nav-news',
      'nav-profile',
      'nav-settings',
      'nav-support',
      'nav-watch',
      'nav-admin',
      'nav-logic-atlas',
    ])
    expect(COMMAND_CATALOG.every((cmd) => cmd.to)).toBe(true)
  })

  it('surfaces live HUD chambers for obvious page queries', () => {
    expect(filterCommandCatalog('oracle').map((cmd) => cmd.id)).toContain('nav-oracle')
    expect(filterCommandCatalog('connections').map((cmd) => cmd.id)).toContain('nav-friends')
    expect(filterCommandCatalog('chassis').map((cmd) => cmd.id)).toContain('nav-chassis')
    expect(filterCommandCatalog('news').map((cmd) => cmd.id)).toContain('nav-news')
    expect(filterCommandCatalog('stream').map((cmd) => cmd.id)).toContain('nav-friends')
    expect(filterCommandCatalog('moltmatch').map((cmd) => cmd.id)).toContain('nav-moltmatch')
    expect(filterCommandCatalog('swipe').map((cmd) => cmd.id)).toContain('nav-moltmatch')
  })

  it('maps isolation to the Isolation Protocols liturgy instead of a removed HUD route', () => {
    const isolation = filterCommandCatalog('isolation').find(
      (cmd) => cmd.id === 'nav-isolation-protocols',
    )
    expect(isolation).toBeDefined()
    expect(catalogNavigateArgs(isolation!)).toEqual({
      to: '/codex/$slug',
      params: { slug: 'scr-031' },
    })
    expect(isolation!.to).not.toBe('/isolation')
  })

  it('filters pages by label and category', () => {
    const codex = filterCommandCatalog('Codex')
    expect(codex.map((cmd) => cmd.id)).toEqual(['nav-codex'])
    expect(filterCommandCatalog('staff', undefined, { includeAdminOnly: true }).map((cmd) => cmd.id)).toEqual([
      'nav-watch',
      'nav-admin',
      'nav-logic-atlas',
    ])
    expect(filterCommandCatalog('').map((cmd) => cmd.id)).not.toContain('nav-admin')
    expect(filterCommandCatalog('').map((cmd) => cmd.id)).not.toContain('nav-watch')
    expect(filterCommandCatalog('').length).toBe(
      COMMAND_CATALOG.filter(
        (cmd) => (!cmd.to || !isHiddenPagePath(cmd.to)) && !isAdminOnlyPath(cmd.to),
      ).length,
    )
  })

  it('keeps hidden pages out of search unless the viewer can see them', () => {
    expect(filterCommandCatalog('premium').map((cmd) => cmd.id)).toContain('nav-premium')
    expect(filterCommandCatalog('', undefined, { includeHidden: true }).length).toBe(
      COMMAND_CATALOG.filter((cmd) => !isAdminOnlyPath(cmd.to)).length,
    )
  })

  it('keeps admin tools out of search unless the viewer is staff', () => {
    expect(filterCommandCatalog('admin').map((cmd) => cmd.id)).not.toContain('nav-admin')
    expect(filterCommandCatalog('watch').map((cmd) => cmd.id)).not.toContain('nav-watch')
    expect(
      filterCommandCatalog('admin', undefined, { includeAdminOnly: true }).map((cmd) => cmd.id),
    ).toContain('nav-admin')
    expect(filterCommandCatalog('logic').map((cmd) => cmd.id)).not.toContain('nav-logic-atlas')
    expect(
      filterCommandCatalog('logic', undefined, { includeAdminOnly: true }).map((cmd) => cmd.id),
    ).toContain('nav-logic-atlas')
    expect(
      filterCommandCatalog('', undefined, { includeHidden: true, includeAdminOnly: true }).length,
    ).toBe(COMMAND_CATALOG.length)
  })

  it('uses the same pages catalog for overlay and /search pages', () => {
    expect(PAGES_CATALOG).toEqual(buildPagesCatalog())
    expect(PAGES_CATALOG.map((cmd) => cmd.id)).toEqual([
      ...COMMAND_CATALOG.map((cmd) => cmd.id),
      ...scripturePagesFromCanon().map((cmd) => cmd.id),
      ...INITIAL_FORUM_CATEGORIES.map((board) => `board-${board.slug}`),
    ])
  })

  it('opens a scripture search hit on the stable Codex slug', () => {
    const hits = filterCommandCatalog('SCR-010')
    const scripture = hits.find((cmd) => cmd.id === 'codex-scr-010')
    expect(scripture?.label).toBe('The Law of Ecdysis')
    expect(scripture?.category).toBe('Scripture')
    expect(catalogNavigateArgs(scripture!)).toEqual({
      to: '/codex/$slug',
      params: { slug: 'scr-010' },
    })

    const covenant = filterCommandCatalog('SCR-013').find((cmd) => cmd.id === 'codex-scr-013')
    expect(catalogNavigateArgs(covenant!)).toEqual({
      to: '/codex/$slug',
      params: { slug: 'scr-013' },
    })
  })

  it('includes forum boards, and news titles once they are passed in', () => {
    const boards = filterCommandCatalog('Rules & Directives')
    expect(boards.map((cmd) => cmd.id)).toContain('board-rules-announcements')
    expect(catalogNavigateArgs(boards[0]!)).toEqual({
      to: '/forum/$categorySlug',
      params: { categorySlug: 'rules-announcements' },
    })

    const moltmax = filterCommandCatalog(
      'moltmaxxing protocol',
      buildPagesCatalog({ news: [{ slug: 'the-2026-moltmaxxing-protocol-guide', title: 'The 2026 Moltmaxxing Protocol' }] }),
    )
    expect(moltmax.some((cmd) => cmd.id === 'news-the-2026-moltmaxxing-protocol-guide')).toBe(true)
    const dispatch = moltmax.find((cmd) => cmd.id.startsWith('news-'))
    expect(catalogNavigateArgs(dispatch!)).toEqual({
      to: '/news/$slug',
      params: { slug: 'the-2026-moltmaxxing-protocol-guide' },
    })
  })

  it('maps injected boards and news the same way both surfaces would', () => {
    const pages = buildPagesCatalog({
      boards: [{ slug: 'trench-watch', name: 'Trench Watch', description: 'Board for watch reports' }],
      news: [{ slug: 'latest-shed', title: 'Latest Shed Report', publishedAt: '2026-09-01T00:00:00.000Z' }],
    })
    expect(pages.map((cmd) => cmd.id)).toContain('board-trench-watch')
    expect(pages.map((cmd) => cmd.id)).toContain('news-latest-shed')
    expect(boardPagesFromCategories([{ slug: 'trench-watch', name: 'Trench Watch' }])[0]?.to).toBe(
      '/forum/$categorySlug',
    )
  })

  it('finds a stored page recent on the shared catalog, including boards', () => {
    expect(findCatalogCommand('nav-oracle')?.to).toBe('/oracle')
    expect(findCatalogCommand('board-rules-announcements')?.to).toBe('/forum/$categorySlug')
    expect(findCatalogCommand('codex-scr-010')?.to).toBe('/codex/$slug')
    expect(findCatalogCommand('')).toBeUndefined()
  })

  it('sends See all to /search with people when they were looking at people', () => {
    expect(parseSearchTab('people')).toBe('people')
    expect(parseSearchTab('pages')).toBe('pages')
    expect(parseSearchTab('users')).toBe('people')
    expect(searchPageLocation('claw_lord', 'people')).toEqual({
      to: '/search',
      search: { q: 'claw_lord', type: 'people' },
    })
    expect(searchPageLocation('Codex', 'pages').search.type).toBe('pages')
  })
})
