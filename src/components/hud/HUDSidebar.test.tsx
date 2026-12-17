import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react'
import { HUDSidebar, computeNavItemHidden } from './HUDSidebar'
import { OracleProvider, useSafeOracle } from './OracleContext'
import { authClient } from '@/lib/auth-client'

const mockNavigate = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/dashboard' }),
  useRouter: () => ({ preloadRoute: vi.fn() }),
  Link: ({ children, to: _to, params: _params, hash: _hash, ...rest }: any) => <a {...rest}>{children}</a>,
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
    getSession: vi.fn().mockResolvedValue({ data: null }),
    signOut: vi.fn(),
  },
}))

const mockGetUserProfileFn = vi.fn().mockResolvedValue(null)
const mockCountPendingFn = vi.fn().mockResolvedValue({ incoming: 0 })
const mockGetWalletBalancesFn = vi.fn().mockResolvedValue({ gems: 100, credits: 0, creditsLive: false })

vi.mock('../../lib/server/api', () => ({
  getUserProfileFn: (...args: unknown[]) => mockGetUserProfileFn(...args),
  countPendingFriendRequestsFn: (...args: unknown[]) => mockCountPendingFn(...args),
  getWalletBalancesFn: (...args: unknown[]) => mockGetWalletBalancesFn(...args),
}))

const mockGetPremiumMembershipFn = vi.fn()

vi.mock('@/lib/server/premium-api', () => ({
  getPremiumMembershipFn: (...args: unknown[]) => mockGetPremiumMembershipFn(...args),
}))

vi.mock('../../lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('test-token'),
}))

describe('HUDSidebar Component Navigation & Animations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUserProfileFn.mockResolvedValue(null)
    mockGetPremiumMembershipFn.mockResolvedValue({ hasPurchasedPremium: false, isPremium: false })
    localStorage.clear()
    document.body.style.overflow = ''
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is always the compact rail on desktop, with no collapse controls', () => {
    const { container } = render(<HUDSidebar />)
    const aside = screen.getByRole('complementary')
    expect(aside).toHaveClass('md:w-[68px]')
    expect(container.querySelector('nav')?.parentElement).toHaveClass('w-full')
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'b', metaKey: true })
    expect(aside).toHaveClass('md:w-[68px]')
  })

  it('cancels mobile close callbacks on reopen and releases scroll lock at the desktop breakpoint', () => {
    vi.useFakeTimers()
    render(<HUDSidebar />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    act(() => vi.advanceTimersByTime(50))
    const dialog = screen.getByRole('dialog', { name: 'More pages' })
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(dialog).toHaveAttribute('inert')
    expect(dialog).toHaveClass('translate-y-4')
    act(() => vi.advanceTimersByTime(100))
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    act(() => vi.advanceTimersByTime(250))
    expect(screen.getByRole('dialog', { name: 'More pages' })).toBe(dialog)
    expect(dialog).not.toHaveAttribute('inert')
    const previousWidth = window.innerWidth
    window.innerWidth = 1024
    fireEvent.resize(window)
    expect(dialog).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
    window.innerWidth = previousWidth
    vi.useRealTimers()
  })

  it('renders one flat list of pages without section headings', () => {
    render(<HUDSidebar />)
    const sidebar = within(screen.getByRole('complementary'))

    expect(sidebar.queryByText('MAIN')).not.toBeInTheDocument()
    expect(sidebar.queryByText('LEARN')).not.toBeInTheDocument()
    expect(sidebar.queryByText('COMMUNITY')).not.toBeInTheDocument()

    expect(sidebar.getAllByText('Dashboard').length).toBeGreaterThan(0)
    // The Oracle is reached from the synaptic core launcher, not a rail item.
    expect(sidebar.queryByText('Oracle')).not.toBeInTheDocument()
    expect(sidebar.getByRole('button', { name: /^CHARACTER$/i })).toBeInTheDocument()
    // Profile opens from the account menu, so the rail leaves it out.
    expect(sidebar.queryByRole('button', { name: /^PROFILE$/i })).not.toBeInTheDocument()
    expect(sidebar.getByRole('button', { name: /^ACADEMY$/i })).toBeInTheDocument()
    expect(sidebar.getByRole('button', { name: /^FORUM$/i })).toBeInTheDocument()
    // Friends lives on the profile and Stages on Character, so neither has a sidebar row.
    expect(sidebar.queryByRole('button', { name: /^FRIENDS$/i })).not.toBeInTheDocument()
    expect(sidebar.queryByRole('button', { name: /^STAGES$/i })).not.toBeInTheDocument()
    // Daily alignment sits in the sidebar footer, above Help & support.
    expect(sidebar.getAllByRole('button', { name: 'Daily alignment tasks schedule' }).length).toBeGreaterThan(0)
    expect(sidebar.queryByRole('button', { name: /^MARKET$/i })).not.toBeInTheDocument()
  })

  it.each([['Codex', '/codex'], ['Forum', '/forum'], ['Character', '/character']])('navigates to %s on nav item click', (label, route) => {
    render(<HUDSidebar />)

    fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: label }))
    expect(mockNavigate).toHaveBeenCalledWith({ to: route })
  })

  it('sends the emblem to the Moltology home page', () => {
    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: 'Moltology home' }))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/' })

    mockNavigate.mockClear()
    const brandLogos = screen.getAllByRole('img', { name: 'Order Emblem' })
    fireEvent.click(brandLogos[0])
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/' })
  })

  it('keeps visible labels in the narrower desktop rail', () => {
    render(<HUDSidebar />)

    // Collapse the sidebar via Cmd+B
    fireEvent.keyDown(window, { key: 'b', metaKey: true })
    const aside = screen.getByRole('complementary')
    expect(aside).toHaveClass('md:w-[68px]')

    expect(within(aside).getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(within(aside).getByRole('button', { name: 'Dashboard' }).querySelector('.hud-rail-label')).toHaveTextContent('Dashboard')
    // Keep labels visible as the rail narrows.
    expect(screen.getAllByText('Codex').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Academy').length).toBeGreaterThan(0)
    expect(screen.queryByText('JOURNAL')).not.toBeInTheDocument()
    expect(screen.getAllByText('Character').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Forum').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Support').length).toBeGreaterThan(0)
  })

  it('shows the phone bottom bar with the main pages and More, and keeps search and tasks up top', () => {
    render(<HUDSidebar />)

    const bar = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(bar.getAllByRole('button').map((b) => b.textContent)).toEqual(['Dashboard', 'Character', 'Forum', 'More'])
    fireEvent.click(bar.getByRole('button', { name: 'Forum' }))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/forum' })
    const core = screen.getByTestId('mobile-oracle-core')
    expect(screen.getByRole('navigation', { name: 'Main' })).not.toContainElement(core)
    expect(within(core).getByTestId('oracle-core-glyph')).toBeInTheDocument()
    fireEvent.click(core)
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/oracle' })

    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    expect(screen.getAllByLabelText('Daily alignment tasks schedule').length).toBeGreaterThan(0)
    // The old stage progress bar and hamburger are gone.
    expect(screen.queryByLabelText('Stage 1 Badge')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Open menu/i })).not.toBeInTheDocument()
  })

  it('opens More as a sheet above the bottom bar with Codex and Academy', async () => {
    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: 'More' }))

    const dialog = screen.getByRole('dialog', { name: 'More pages' })
    // A short sheet resting on the bottom bar, not a full-screen panel.
    expect(dialog).toHaveClass('fixed', 'inset-x-0', 'rounded-t-card', 'w-screen')
    expect(dialog).not.toHaveClass('top-14')
    expect(document.body.style.overflow).toBe('hidden')
    expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute('aria-expanded', 'true')
    const sheet = within(dialog)
    expect(sheet.getAllByRole('button').slice(0, 2).map((b) => b.textContent)).toEqual(['Codex', 'Academy'])
    expect(sheet.queryByRole('button', { name: /^PROFILE$/ })).not.toBeInTheDocument()
    expect(sheet.queryByRole('button', { name: /^ORACLE$/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'More pages' })).not.toBeInTheDocument()
      expect(document.body.style.overflow).toBe('')
    })
  })

  it('closes More when the dimmed page behind it is tapped', async () => {
    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('dialog', { name: 'More pages' })).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('more-backdrop'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'More pages' })).not.toBeInTheDocument()
    })
  })

  it('closes More when Escape key is pressed', async () => {
    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('dialog', { name: 'More pages' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'More pages' })).not.toBeInTheDocument()
    })
  })

  it('navigates and closes More when a page inside it is clicked', async () => {
    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    const dialog = screen.getByRole('dialog', { name: 'More pages' })
    fireEvent.click(within(dialog).getByRole('button', { name: /^CODEX$/i }))

    expect(mockNavigate).toHaveBeenCalledWith({ to: '/codex' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'More pages' })).not.toBeInTheDocument()
    })
  })

  it('keeps the Oracle header and docked orb undimmed above the mobile More backdrop', () => {
    const prevWidth = window.innerWidth
    window.innerWidth = 390
    try {
      render(
        <OracleProvider>
          <HUDSidebar />
        </OracleProvider>,
      )

      fireEvent.click(screen.getByTestId('mobile-oracle-core'))
      fireEvent.click(screen.getByRole('button', { name: 'More' }))

      const backdrop = screen.getByTestId('more-backdrop')
      expect(backdrop).toHaveClass('oracle-more-backdrop')
      expect(backdrop.className).toContain('top-[calc(env(safe-area-inset-top,0px)+4.25rem)]')
    } finally {
      window.innerWidth = prevWidth
    }
  })

  it('closes desktop fullscreen Oracle when clicking a rail navigation item', () => {
    const prevWidth = window.innerWidth
    window.innerWidth = 1280
    let currentMode: string | undefined
    function ModeProbe() {
      const oracle = useSafeOracle()
      currentMode = oracle?.mode
      return (
        <button type="button" onClick={() => oracle?.setMode('fullscreen')}>
          Open fullscreen
        </button>
      )
    }

    try {
      render(
        <OracleProvider>
          <HUDSidebar />
          <ModeProbe />
        </OracleProvider>,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Open fullscreen' }))
      expect(currentMode).toBe('fullscreen')

      const sidebar = within(screen.getByRole('complementary'))
      fireEvent.click(sidebar.getByRole('button', { name: 'Dashboard' }))
      expect(currentMode).toBe('closed')
      expect(mockNavigate).toHaveBeenCalledWith({ to: '/dashboard' })
    } finally {
      window.innerWidth = prevWidth
    }
  })

  it('renders sign up button for guest users and opens auth modal on click', async () => {
    render(<HUDSidebar />)

    const signUpBtn = screen.getByRole('button', { name: /SIGN UP/i })
    expect(signUpBtn).toBeInTheDocument()

    fireEvent.click(signUpBtn)
    expect(await screen.findByRole('heading', { name: /CREATE ACCOUNT/i })).toBeInTheDocument()
  })

  it('keeps Support in the rail and puts Sign up in the top controls for guests', async () => {
    render(<HUDSidebar />)

    const supportBtn = screen.getByRole('button', { name: /^SUPPORT$/i })
    fireEvent.click(supportBtn)
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/support' })

    const controls = within(screen.getByTestId('top-controls'))
    fireEvent.click(controls.getByRole('button', { name: 'Sign up' }))
    expect(await screen.findByRole('heading', { name: /CREATE ACCOUNT/i })).toBeInTheDocument()
  })

  it('opens the account menu from the top controls with Profile, balances, Settings and Sign out', async () => {
    mockGetWalletBalancesFn.mockResolvedValueOnce({ gems: 1250, credits: 0, creditsLive: false })
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'test-user-1',
          name: 'Operative Alpha',
          email: 'alpha@moltology.io',
          role: 'admin',
        },
      } as any,
    } as any)

    render(<HUDSidebar />)

    const controls = within(screen.getByTestId('top-controls'))
    expect(controls.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    fireEvent.click(controls.getByRole('button', { name: /User account menu/i }))
    const profile = await screen.findByTestId('account-hub-profile')
    expect(profile).toHaveTextContent('View profile')
    expect(screen.getByRole('button', { name: /^SETTINGS$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /SIGN OUT/i })).toBeInTheDocument()
    // Gems and credits sit in a slim row that opens the shop; credits read "soon" until they open.
    const wallet = screen.getByTestId('account-hub-wallet')
    await waitFor(() => expect(wallet).toHaveTextContent('1,250'))
    expect(wallet).toHaveTextContent('credits soon')
    expect(wallet).toHaveAccessibleName('Shop. 1,250 Chitin Gems, Molt Credits coming soon')
    expect(screen.queryByText('MOLTOLOGY HOME')).not.toBeInTheDocument()
    // The same panel carries today's tasks and the member's sub-stage
    expect(screen.getByText('Sit in silence')).toBeInTheDocument()
    expect(screen.getByTestId('account-hub-level')).toHaveTextContent('L-1 · Molt Curious')
  })

  it('opens Profile from the account menu, on Requests when friend requests are waiting', async () => {
    mockCountPendingFn.mockResolvedValueOnce({ incoming: 2 })
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'test-user-1', name: 'Operative Alpha', email: 'alpha@moltology.io' } } as any,
    } as any)

    render(<HUDSidebar />)

    await waitFor(() => expect(mockCountPendingFn).toHaveBeenCalled())
    fireEvent.click(within(screen.getByTestId('top-controls')).getByRole('button', { name: /User account menu/i }))
    const profile = await screen.findByRole('button', { name: 'View profile, 2 friend requests waiting' })
    expect(screen.getByTestId('account-hub-requests')).toHaveTextContent('2 requests')
    fireEvent.click(profile)
    expect(mockNavigate).toHaveBeenCalledWith({ href: '/profile?tab=requests' })
    // The badge no longer rides on More.
    expect(screen.queryByTestId('more-badge')).not.toBeInTheDocument()
  })

  it('opens Profile from the account menu', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'test-user-1', name: 'Operative Alpha', email: 'alpha@moltology.io' } } as any,
    } as any)

    render(<HUDSidebar />)

    fireEvent.click(within(screen.getByTestId('top-controls')).getByRole('button', { name: /User account menu/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'View profile' }))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/profile' })
  })

  it('renders avatar skeleton placeholder while session is pending', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: null,
      isPending: true,
    } as any)

    render(<HUDSidebar />)

    expect(screen.getByTestId('top-controls-auth-skeleton')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /SIGN UP/i })).not.toBeInTheDocument()
  })

  it('holds the account pill for the first-paint empty session shape', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null } as any)

    render(<HUDSidebar />)

    expect(screen.getByTestId('top-controls-auth-skeleton')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /SIGN UP/i })).not.toBeInTheDocument()
  })

  it('initializes immediately in collapsed state when saved in localStorage', () => {
    localStorage.setItem('moltology_hud_sidebar_collapsed', 'true')

    const { container } = render(<HUDSidebar />)

    const aside = container.querySelector('aside')
    expect(aside?.className).toContain('md:w-[68px]')
    expect(aside?.className).not.toContain('md:w-56')
  })

  it('shows a claimed designation in the account menu instead of the larva unit', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          name: 'Operative Alpha',
          email: 'alpha@moltology.io',
        },
      } as any,
    } as any)
    mockGetUserProfileFn.mockResolvedValue({
      handle: 'claw_lord',
      larvaId: 'LARVA UNIT #2468',
      role: 'user',
    })

    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: /User account menu/i }))
    await waitFor(() => {
      expect(screen.getAllByText('claw_lord').length).toBeGreaterThan(0)
    })
    expect(screen.queryByText(/LARVA UNIT/)).not.toBeInTheDocument()
  })

  it('hides admin tools from members but shows the coming-soon Oracle MAX entry', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'member-1',
          name: 'Member',
          email: 'member@example.com',
          role: 'user',
        },
      } as any,
      isPending: false,
    } as any)
    mockGetUserProfileFn.mockResolvedValue({ role: 'user', handle: null, larvaId: null })

    render(<HUDSidebar />)

    await waitFor(() => {
      expect(mockGetUserProfileFn).toHaveBeenCalled()
    })
    expect(screen.getByRole('button', { name: /Go Oracle MAX/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^ADMIN$/i })).not.toBeInTheDocument()
  })

  it('shows admin nav and Go Oracle MAX for opted-in admins', async () => {
    mockGetUserProfileFn.mockResolvedValue({ role: 'admin', experiments: ['premium'] })
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin',
          email: 'ops@example.com',
          role: 'admin',
        },
      } as any,
      isPending: false,
    } as any)

    render(<HUDSidebar />)

    const adminItem = screen.getByRole('button', { name: /^ADMIN$/i })
    expect(adminItem).toBeInTheDocument()
    expect(adminItem).not.toHaveAttribute('data-hidden', 'true')

    const premiumBadge = await screen.findByRole('button', { name: /Go Oracle MAX/i })
    expect(premiumBadge).toBeInTheDocument()
    expect(premiumBadge).not.toHaveAttribute('data-hidden', 'true')

    // Admin item should be positioned above Support in the rail footer
    const supportItem = screen.getByRole('button', { name: /^SUPPORT$/i })
    expect(adminItem.compareDocumentPosition(supportItem)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('shows admin nav item and Go Oracle MAX badge when admin clearance lives only on the profile', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'profile-admin',
          name: 'Profile Admin',
          email: 'profile-admin@example.com',
          role: 'user',
        },
      } as any,
      isPending: false,
    } as any)
    mockGetUserProfileFn.mockResolvedValue({ role: 'admin', experiments: ['premium'], handle: null, larvaId: null })

    render(<HUDSidebar />)

    expect(await screen.findByRole('button', { name: /^ADMIN$/i })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /Go Oracle MAX/i })).toBeInTheDocument()
  })

  it('stacks admin, Go Oracle MAX and support in the rail footer', async () => {
    mockGetUserProfileFn.mockResolvedValue({ role: 'admin', experiments: ['premium'] })
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin',
          email: 'ops@example.com',
          role: 'admin',
        },
      } as any,
      isPending: false,
    } as any)

    render(<HUDSidebar />)

    const goPremium = await screen.findByRole('button', { name: /Go Oracle MAX/i })
    const admin = screen.getByRole('button', { name: /^ADMIN$/i })
    const support = screen.getByRole('button', { name: /^SUPPORT$/i })
    expect(admin.compareDocumentPosition(goPremium)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(goPremium.compareDocumentPosition(support)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

    fireEvent.click(goPremium)
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/max' })
  })

  it('hides Go Oracle MAX for current Oracle MAX members', async () => {
    mockGetUserProfileFn.mockResolvedValue({ role: 'admin', experiments: ['premium'], hasPurchasedPremium: true, isPremium: true })
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'admin-1', name: 'Admin', email: 'ops@example.com', role: 'admin' } } as any,
      isPending: false,
    } as any)

    render(<HUDSidebar />)

    await screen.findByRole('button', { name: /^ADMIN$/i })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Go Oracle MAX/i })).not.toBeInTheDocument()
    })
    expect(mockGetPremiumMembershipFn).not.toHaveBeenCalled()
  })

  it('shows the larva unit in the account menu when no designation is claimed', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          name: 'Operative Alpha',
          email: 'alpha@moltology.io',
        },
      } as any,
    } as any)
    mockGetUserProfileFn.mockResolvedValue({
      handle: null,
      larvaId: 'LARVA UNIT #2468',
      role: 'user',
    })

    render(<HUDSidebar />)

    fireEvent.click(screen.getByRole('button', { name: /User account menu/i }))
    await waitFor(() => {
      expect(screen.getAllByText('LARVA UNIT #2468').length).toBeGreaterThan(0)
    })
    expect(screen.queryByText('claw_lord')).not.toBeInTheDocument()
  })

  describe('computeNavItemHidden', () => {
    it('returns true for items on a hidden page path', () => {
      expect(computeNavItemHidden({ path: '/store' }, { role: 'admin' })).toBe(true)
    })

    it('returns true for tabs gated by an admin-only feature flag when viewed by admin', () => {
      expect(computeNavItemHidden({ path: '/demo', featureFlag: 'premium' }, { role: 'admin', experiments: ['premium'] })).toBe(true)
    })

    it('returns false for tabs gated by an admin-only feature flag when viewed by regular member', () => {
      expect(computeNavItemHidden({ path: '/demo', featureFlag: 'premium' }, { role: 'user' })).toBe(false)
    })

    it('returns false for standard public tabs', () => {
      expect(computeNavItemHidden({ path: '/dashboard' }, { role: 'admin' })).toBe(false)
      expect(computeNavItemHidden({ path: '/dashboard' }, { role: 'user' })).toBe(false)
    })
  })
})
