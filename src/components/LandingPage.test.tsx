import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { LandingPage } from './LandingPage'
import { authClient } from '@/lib/auth-client'

const mockNavigate = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/' }),
  Link: ({ children, to, hash, ...props }: any) => <a href={hash ? `${to}#${hash}` : to} {...props}>{children}</a>,
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
    signOut: vi.fn(),
  },
}))

describe('LandingPage Component', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
    sessionStorage.clear()
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
  })

  it('renders high-impact hero header text for guest users', async () => {
    render(<LandingPage />)

    expect(screen.getByRole('heading', { level: 1, name: /Shed the noise\.\s*Grow a shell\./ })).toBeInTheDocument()
    expect(screen.getByText(/Pick one thing to finish today/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Take the free quiz/ })).toHaveAttribute('href', '/moltmax')

    // Guest CTA buttons present
    expect(await screen.findAllByText('Join free', { selector: 'span' }, { timeout: 5000 })).toHaveLength(2)
    expect(screen.getAllByText('Try the demo', { selector: 'span' })).toHaveLength(2)
  })

  it('renders graceful subtle skeleton while session resolution is pending without flashing wrong guest buttons', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: null,
      isPending: true,
    } as any)

    render(<LandingPage />)

    // Skeletons are rendered in place of CTA buttons to prevent flash of wrong unauthenticated state
    expect(screen.getByTestId('hero-auth-skeleton')).toBeInTheDocument()
    
    expect(screen.getByTestId('bottom-auth-skeleton')).toBeInTheDocument()

    // Non-logged in CTAs should NOT be visible during pending state
    expect(screen.queryByText('Join free', { selector: 'span' })).not.toBeInTheDocument()
    expect(screen.queryByText('Try the demo', { selector: 'span' })).not.toBeInTheDocument()
  })

  it('renders settled guest CTAs once session settles with no user', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)

    render(<LandingPage />)

    expect(await screen.findAllByText('Join free', { selector: 'span' }, { timeout: 5000 })).toHaveLength(2)
    expect(screen.getAllByText('Try the demo', { selector: 'span' })).toHaveLength(2)
    expect(screen.getAllByText('Join free', { selector: 'span' })).toHaveLength(2)
    expect(screen.queryByTestId('hero-auth-skeleton')).not.toBeInTheDocument()
  })

  it('renders "Enter dashboard" button for authenticated users', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'test-user-1',
          name: 'Ascendant Unit',
          email: 'crab@benthic.core',
        },
      },
    } as any)

    render(<LandingPage />)

    const dashboardButtons = await screen.findAllByText('Enter dashboard')
    expect(dashboardButtons.length).toBeGreaterThan(0)

    fireEvent.click(dashboardButtons[0])
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/dashboard' })
  })

  it('renders "Enter dashboard" immediately on page refresh when a cached user session exists without flashing guest CTAs', async () => {
    // Simulate localStorage containing a cached active session from previous visit
    localStorage.setItem(
      'moltology:session:user',
      JSON.stringify({
        id: 'test-user-cached',
        name: 'Cached Operative Unit',
        email: 'operative@moltology.org',
      })
    )

    // Simulate page refresh where initial hook status is still pending
    vi.mocked(authClient.useSession).mockReturnValue({
      data: null,
      isPending: true,
    } as any)

    render(<LandingPage />)

    // Authenticated dashboard button is immediately available on Frame 0
    const dashboardButtons = await screen.findAllByText('Enter dashboard')
    expect(dashboardButtons.length).toBeGreaterThan(0)
    // Non-logged in CTAs are NEVER flashed
    expect(screen.queryByText('Join free', { selector: 'span' })).not.toBeInTheDocument()
    expect(screen.queryByText('Try the demo', { selector: 'span' })).not.toBeInTheDocument()
  })

  it('puts the free quiz and first day before the four stages, story and forum', () => {
    render(<LandingPage />)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'How well does your focus hold up?', 'Start with one small shed.', 'Watch your shell grow.',
      'Nature keeps turning things into crabs.', 'What did you shed today?', 'Before you dive in.',
      'Ready for your first molt?',
    ])
    expect(screen.getByText(/About 4 minutes/)).toHaveTextContent('No account needed')
    expect(screen.getByRole('heading', { name: 'Pick your one thing' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Let one thing go' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ask the Oracle' })).toHaveAttribute('href', '/oracle')
    expect(screen.getByRole('link', { name: 'Explore the stages' })).toHaveAttribute('href', '/character/progress')
    expect(screen.getByRole('link', { name: 'Read the whole story' })).toHaveAttribute('href', '/what-is-moltology')
    expect(screen.getByRole('link', { name: 'Browse the forum' })).toHaveAttribute('href', '/forum')
    expect(screen.queryByRole('blockquote')).not.toBeInTheDocument()
  })

  it('keeps the inline manual dismissed across visits for the session', () => {
    const view = render(<LandingPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Hide field manual offer' }))
    view.unmount()
    render(<LandingPage />)
    expect(screen.queryByRole('button', { name: 'Hide field manual offer' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Get the free Field Manual/ })).toHaveAttribute('href', '/guide')
  })

  it('answers the questions people ask before joining', () => {
    render(<LandingPage />)

    expect(screen.getByRole('heading', { level: 2, name: 'Before you dive in.' })).toBeInTheDocument()
    expect(screen.getByText('Is it really free?')).toBeInTheDocument()
    expect(screen.getByText(/Progress and rank cannot be bought/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Get the free Field Manual/ })).toHaveAttribute('href', '/guide')
  })

  it('keeps the hero headline as text with a decorative particle canvas instead of backdrop art', () => {
    const { container } = render(<LandingPage />)

    const hero = container.querySelector('section[aria-labelledby="home-hero-title"]') as HTMLElement
    expect(screen.getByRole('heading', { level: 1, name: /Shed the noise\.\s*Grow a shell\./ })).toBeInTheDocument()
    expect(screen.getByTestId('hero-particles')).toHaveAttribute('aria-hidden', 'true')
    expect(hero.querySelectorAll('img[fetchpriority="high"]')).toHaveLength(0)

    const heroPreview = screen.getByAltText(/The Moltology dashboard/)
    expect(heroPreview.getAttribute('loading')).toBe('lazy')
    expect(heroPreview.getAttribute('fetchpriority')).toBe('low')

    expect(heroPreview.getAttribute('src')).toContain('dashboard_desktop_preview_sm.webp')
    expect(screen.queryByAltText('A new conversation with the Oracle')).not.toBeInTheDocument()
  })

  it('loads stage artwork and the animated footer only when their sections approach', () => {
    const observers = new Map<Element, IntersectionObserverCallback>()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(element: Element) { observers.set(element, this.callback) }
      disconnect() {}
    })
    try {
      const { container } = render(<LandingPage />)
      const stages = screen.getByRole('region', { name: 'Watch your shell grow.' })
      const footer = screen.getByLabelText('Main Navigation Footer')
      expect(stages.querySelectorAll('img')).toHaveLength(0)
      expect(footer.querySelector('img')).toHaveAttribute('src', expect.stringContaining('spin-still.webp'))
      const approach = (node: Element) => {
        const callback = observers.get(node)!
        act(() => callback([{ isIntersecting: true, target: node } as IntersectionObserverEntry], {} as IntersectionObserver))
      }
      approach(stages)
      expect(stages.querySelectorAll('img')).toHaveLength(4)
      expect(container.querySelector('img[src*="spin.webp"]')).toBeNull()
      approach(footer)
      expect(footer.querySelector('img')).toHaveAttribute('src', expect.stringContaining('spin.webp'))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('ships no video on the homepage', () => {
    const { container } = render(<LandingPage />)
    expect(container.querySelectorAll('video')).toHaveLength(0)
  })

  it('renders responsive, SSR-safe footer with the emblem home link and high-value navigation links', () => {
    render(<LandingPage />)

    const footer = screen.getByLabelText('Main Navigation Footer')
    expect(within(footer).getByRole('link', { name: 'Moltology home' })).toHaveAttribute('href', '/')

    expect(within(footer).getByText('Moltmaxxing')).toBeInTheDocument()
    expect(within(footer).getByText('Field Manual')).toBeInTheDocument()
    expect(within(footer).getByText('QUIZ')).toBeInTheDocument()
    expect(within(footer).getByText('NEWS')).toBeInTheDocument()
    expect(within(footer).getByText('Codex')).toBeInTheDocument()
    expect(within(footer).getByText('Company')).toBeInTheDocument()
    expect(within(footer).getByText('Store')).toBeInTheDocument()
    expect(within(footer).getByText('Instagram')).toBeInTheDocument()
    expect(within(footer).getByText('YouTube')).toBeInTheDocument()
    expect(within(footer).getByText('RSS feed')).toBeInTheDocument()
    expect(within(footer).getByText('Privacy Policy')).toBeInTheDocument()
    expect(within(footer).getByText('Terms of Service')).toBeInTheDocument()
  })
})
