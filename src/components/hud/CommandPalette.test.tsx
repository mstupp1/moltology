import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CommandPalette } from './CommandPalette'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { authClient } from '@/lib/auth-client'
import { searchMembersFn } from '@/lib/server/api'
import { SEARCH_RECENTS_STORAGE_PREFIX } from '@/lib/search-recents'

const mockNavigate = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  Link: ({ children, to, params }: any) => (
    <a href={typeof to === 'string' ? to : '/member'} data-profile={params?.profileId}>
      {children}
    </a>
  ),
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(),
  },
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('mock-jwt'),
}))

vi.mock('@/lib/server/api', () => ({
  searchMembersFn: vi.fn(),
  getUserProfileFn: vi.fn().mockResolvedValue(null),
  getBlogPostsFn: vi.fn(async () => [{ slug: 'fresh-story', title: 'A fresh news story', publishedAt: '2026-12-21T14:00:00Z' }]),
}))

vi.mock('@/components/hud/LobsterAvatarPortrait', () => ({
  LobsterAvatarPortrait: () => <div data-testid="avatar" />,
}))

function signedInSession() {
  vi.mocked(authClient.useSession).mockReturnValue({
    data: { user: { id: 'user-1', name: 'Operative' } },
    isPending: false,
  } as any)
}

function guestSession() {
  vi.mocked(authClient.useSession).mockReturnValue({
    data: null,
    isPending: false,
  } as any)
}

const clawLord = {
  id: 'member-claw',
  larvaId: 'LARVA UNIT #9',
  handle: 'claw_lord',
  displayName: 'claw_lord',
  stage: 2,
  stageLabel: 'Soft-Shed',
  avatarConfig: null,
}

describe('CommandPalette Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    guestSession()
    vi.mocked(searchMembersFn).mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is initially closed', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('does not open on Meta+K or Ctrl+K shortcut', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('opens on custom open-command-palette event', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    expect(screen.getByTestId('command-palette-overlay')).toBeInTheDocument()
  })

  it('closes on Escape key press', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    expect(screen.getByTestId('command-palette-overlay')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('closes when clicking outside (on the overlay backdrop)', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    const overlay = screen.getByTestId('command-palette-overlay')
    expect(overlay).toBeInTheDocument()

    fireEvent.click(overlay)
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('does NOT close when clicking inside the modal content', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    const modal = screen.getByTestId('command-palette-modal')
    expect(modal).toBeInTheDocument()

    fireEvent.click(modal)
    expect(screen.getByTestId('command-palette-overlay')).toBeInTheDocument()

    const input = screen.getByPlaceholderText(/Search pages and members/i)
    fireEvent.click(input)
    expect(screen.getByTestId('command-palette-overlay')).toBeInTheDocument()
  })

  it('closes when clicking the close (X) button', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    const closeBtn = screen.getByRole('button', { name: 'Close search' })
    fireEvent.click(closeBtn)

    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('filters commands when typing in the search input', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    const input = screen.getByPlaceholderText(/Search pages and members/i)

    fireEvent.change(input, { target: { value: 'Codex' } })
    expect(screen.getByText('Codex')).toBeInTheDocument()
    expect(screen.queryByText('Oracle MAX')).not.toBeInTheDocument()
  })

  it('lists Oracle MAX for members and restricts staff pages to admins', () => {
    const view = render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    const input = screen.getByPlaceholderText(/Search pages and members/i)
    fireEvent.change(input, { target: { value: 'premium' } })
    expect(screen.getByText('Oracle MAX')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'logic' } })
    expect(screen.queryByText('Logic Atlas')).not.toBeInTheDocument()

    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'admin-1', email: 'ops@example.com', role: 'admin' } },
      isPending: false,
    } as any)
    view.rerender(<ToastProvider><CommandPalette /></ToastProvider>)
    expect(screen.getByText('Logic Atlas')).toBeInTheDocument()
  })

  it('surfaces the shared chamber index for oracle, connections, and live news', async () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    const input = screen.getByPlaceholderText(/Search pages and members/i)

    fireEvent.change(input, { target: { value: 'oracle' } })
    expect(screen.getByText('Oracle')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'connections' } })
    expect(screen.getByText('Friends')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'news' } })
    expect(screen.getAllByText('News').length).toBeGreaterThan(0)
    expect(await screen.findByText('A fresh news story')).toBeInTheDocument()
  })

  it('executes command action and navigates on click', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    const codexOption = screen.getByText('Codex')
    fireEvent.click(codexOption)

    expect(mockNavigate).toHaveBeenCalledWith({ to: '/codex' })
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('opens a Codex scripture hit from the overlay on the stable slug path', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)

    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'SCR-010' },
    })
    fireEvent.click(screen.getByText('The Law of Ecdysis'))

    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/codex/$slug',
      params: { slug: 'scr-010' },
    })
  })

  it('lets guests jump pages without leaking people rows', async () => {
    vi.mocked(searchMembersFn).mockResolvedValue([clawLord])
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    const input = screen.getByPlaceholderText(/Search pages and members/i)
    fireEvent.change(input, { target: { value: 'Codex' } })

    expect(screen.getByText('Sign in to search members. You can still search pages.')).toBeInTheDocument()
    expect(screen.queryByText('claw_lord')).not.toBeInTheDocument()
    expect(searchMembersFn).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('Codex'))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/codex' })
  })

  it('shows signed-in people first and Enter opens that member dossier', async () => {
    signedInSession()
    vi.mocked(searchMembersFn).mockResolvedValue([clawLord])

    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    const input = screen.getByPlaceholderText(/Search pages and members/i)
    fireEvent.change(input, { target: { value: 'claw' } })

    await waitFor(() => {
      expect(screen.getByText('claw_lord')).toBeInTheDocument()
    })
    expect(searchMembersFn).toHaveBeenCalled()

    const modal = screen.getByTestId('command-palette-modal')
    fireEvent.keyDown(modal, { key: 'Enter' })

    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/member/$profileId',
      params: { profileId: 'claw_lord' },
    })
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()
  })

  it('sends See all to /search with people when people were in view', async () => {
    signedInSession()
    vi.mocked(searchMembersFn).mockResolvedValue([clawLord])

    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'claw' },
    })
    await waitFor(() => {
      expect(screen.getByText('claw_lord')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('command-palette-see-all'))
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/search',
      search: { q: 'claw', type: 'people' },
    })
  })

  it('sends Enter on a no-match query to /search pages', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'zzzz-no-chamber' },
    })
    fireEvent.keyDown(screen.getByTestId('command-palette-modal'), { key: 'Enter' })
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/search',
      search: { q: 'zzzz-no-chamber', type: 'pages' },
    })
  })

  it('moves the highlight across people and pages with arrow keys', async () => {
    signedInSession()
    vi.mocked(searchMembersFn).mockResolvedValue([clawLord])

    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'cod' },
    })
    await waitFor(() => {
      expect(screen.getByText('claw_lord')).toBeInTheDocument()
    })
    expect(screen.getByText('Codex')).toBeInTheDocument()

    const modal = screen.getByTestId('command-palette-modal')
    fireEvent.keyDown(modal, { key: 'ArrowDown' })
    fireEvent.keyDown(modal, { key: 'Enter' })

    expect(mockNavigate).toHaveBeenCalledWith({ to: '/codex' })
  })

  it('keeps a signed-in Recents trail for opened pages, people, and queries', async () => {
    signedInSession()
    vi.mocked(searchMembersFn).mockResolvedValue([clawLord])

    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.click(screen.getByText('Codex'))
    expect(screen.queryByTestId('command-palette-overlay')).not.toBeInTheDocument()

    fireEvent(window, new CustomEvent('open-command-palette'))
    expect(screen.getByTestId('command-palette-recents')).toBeInTheDocument()
    expect(screen.getByText('Recents')).toBeInTheDocument()
    expect(screen.getByTestId('command-palette-recent-page-nav-codex')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'claw' },
    })
    await waitFor(() => {
      expect(screen.getByText('claw_lord')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('command-palette-person-member-claw'))

    fireEvent(window, new CustomEvent('open-command-palette'))
    expect(screen.getByTestId('command-palette-recent-person-member-claw')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('command-palette-recent-page-nav-codex'))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/codex' })
  })

  it('restores a recent query in the overlay and sheds the trail on demand', async () => {
    signedInSession()
    vi.mocked(searchMembersFn).mockResolvedValue([clawLord])

    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'claw' },
    })
    await waitFor(() => {
      expect(screen.getByText('claw_lord')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('command-palette-see-all'))

    fireEvent(window, new CustomEvent('open-command-palette'))
    const queryChip = screen.getByTestId('command-palette-recent-query-claw')
    expect(queryChip).toBeInTheDocument()
    fireEvent.click(queryChip)
    expect(screen.getByPlaceholderText(/Search pages and members/i)).toHaveValue('claw')
    expect(screen.queryByTestId('command-palette-recents')).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: '' },
    })
    expect(screen.getByTestId('command-palette-recents')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('command-palette-recents-clear'))
    expect(screen.queryByTestId('command-palette-recents')).not.toBeInTheDocument()
    expect(screen.queryByText('Clear')).not.toBeInTheDocument()
  })

  it('keeps guests empty-honest: no Recents strip and no stored trail', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.click(screen.getByText('Codex'))

    fireEvent(window, new CustomEvent('open-command-palette'))
    expect(screen.queryByTestId('command-palette-recents')).not.toBeInTheDocument()
    expect(screen.queryByText('Recents')).not.toBeInTheDocument()
    expect(screen.queryByText('Clear')).not.toBeInTheDocument()
    expect(localStorage.getItem(`${SEARCH_RECENTS_STORAGE_PREFIX}user-1`)).toBeNull()
    expect(
      Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).every(
        (key) => !key?.startsWith(SEARCH_RECENTS_STORAGE_PREFIX),
      ),
    ).toBe(true)
  })

  it('does not show another member trail on this overlay', () => {
    localStorage.setItem(
      `${SEARCH_RECENTS_STORAGE_PREFIX}someone-else`,
      JSON.stringify([
        { kind: 'query', query: 'secret-shell', type: 'people', openedAt: Date.now() },
      ]),
    )
    signedInSession()
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    expect(screen.queryByText('secret-shell')).not.toBeInTheDocument()
    expect(screen.queryByTestId('command-palette-recents')).not.toBeInTheDocument()
  })

  it('opens on a short Go to list in sidebar order with no keyboard hint text', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))

    expect(screen.getByText('Go to')).toBeInTheDocument()
    const labels = Array.from(
      screen.getByTestId('command-palette-pages').querySelectorAll('button'),
    ).map((button) => button.textContent)
    expect(labels).toEqual([
      'Dashboard',
      'Oracle',
      'Character',
      'Profile',
      'Codex',
      'Academy',
      'Forum',
    ])
    expect(screen.queryByText('Home page')).not.toBeInTheDocument()
    expect(screen.queryByText(/move/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Esc/)).not.toBeInTheDocument()
  })

  it('only labels rows that are not plain pages', () => {
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'SCR-010' },
    })
    expect(screen.getByText('Scripture')).toBeInTheDocument()
    expect(screen.queryByText('Page')).not.toBeInTheDocument()
  })

  it('hides the People heading when no member matches and offers a full search', async () => {
    signedInSession()
    vi.mocked(searchMembersFn).mockResolvedValue([])
    render(<ToastProvider><CommandPalette /></ToastProvider>)
    fireEvent(window, new CustomEvent('open-command-palette'))
    fireEvent.change(screen.getByPlaceholderText(/Search pages and members/i), {
      target: { value: 'zzzz-nobody' },
    })
    await waitFor(() => expect(searchMembersFn).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('Search everything')).toBeInTheDocument())
    expect(screen.queryByTestId('command-palette-people')).not.toBeInTheDocument()
    expect(screen.queryByText('People')).not.toBeInTheDocument()
  })
})
