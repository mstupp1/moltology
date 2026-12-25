import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { authClient } from '@/lib/auth-client'
import { getAIThreadsFn, getBlogPostsFn } from '@/lib/server/api'
import { getPublicChangelogs } from '@/lib/changelogs'
import { OPEN_ALIGNMENT_PANEL_EVENT } from '@/lib/alignment-panel'
import { DashboardTodayStrip } from './DashboardTodayStrip'
import { DASHBOARD_PROMOS, DashboardPromoBanner } from './DashboardPromoBanner'
import { DashboardNewsPanel } from './DashboardNewsPanel'
import { DashboardChangelogPanel, formatReleaseDay } from './DashboardChangelogPanel'
import { DashboardEmptyRow } from './DashboardPanel'

const mockNavigate = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/dashboard' }),
  Link: ({ children, to, params, ...props }: any) => {
    const href = String(to ?? '').replace('$slug', params?.slug ?? '')
    return (
      <a href={href} {...props}>
        {children}
      </a>
    )
  },
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: { useSession: vi.fn() },
}))

vi.mock('@/components/hud/OracleContext', () => ({
  useSafeOracle: vi.fn(() => undefined),
}))

vi.mock('@/components/AuthModal', () => ({
  AuthModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="auth-modal" /> : null),
}))

vi.mock('@/lib/ai/oracle-auth-client', () => ({
  oracleAuthData: vi.fn().mockResolvedValue({ userId: 'u1' }),
}))

vi.mock('@/lib/server/api', () => ({
  getAIThreadsFn: vi.fn().mockResolvedValue([]),
  getBlogPostsFn: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/lib/changelogs', () => ({
  getPublicChangelogs: vi.fn().mockResolvedValue([]),
}))

describe('DashboardTodayStrip', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('asks a guest to join and opens sign-up', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
    render(<DashboardTodayStrip />)

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.queryByTestId('dashboard-today')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('dashboard-next-step'))
    expect(screen.getByTestId('auth-modal')).toBeInTheDocument()
  })

  it('shows a member’s stage and opens the avatar menu tasks as the next step', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'u1', name: 'Myles Example' } },
      isPending: false,
    } as any)

    render(<DashboardTodayStrip />)
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByText('Larval Initiate')).toBeInTheDocument()
    expect(screen.getByText('Stage 1 of 4')).toBeInTheDocument()
    expect(screen.getByText('Streak')).toBeInTheDocument()
    expect(screen.getByText('0/8')).toBeInTheDocument()

    const listener = vi.fn()
    window.addEventListener(OPEN_ALIGNMENT_PANEL_EVENT, listener)
    fireEvent.click(screen.getByTestId('dashboard-next-step'))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(mockNavigate).not.toHaveBeenCalled()
    window.removeEventListener(OPEN_ALIGNMENT_PANEL_EVENT, listener)
    await waitFor(() => expect(getAIThreadsFn).toHaveBeenCalled())
  })
})

describe('DashboardPromoBanner', () => {
  it('moves only when the member asks, and wraps around', () => {
    vi.useFakeTimers()
    render(<DashboardPromoBanner />)
    expect(screen.getByText(DASHBOARD_PROMOS[0].title)).toBeInTheDocument()

    vi.advanceTimersByTime(30000)
    expect(screen.getByText(DASHBOARD_PROMOS[0].title)).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Next feature'))
    expect(screen.getByText(DASHBOARD_PROMOS[1].title)).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Previous feature'))
    fireEvent.click(screen.getByLabelText('Previous feature'))
    expect(screen.getByText(DASHBOARD_PROMOS[DASHBOARD_PROMOS.length - 1].title)).toBeInTheDocument()
    expect(screen.getByTestId('dashboard-promo-position')).toHaveTextContent(`${DASHBOARD_PROMOS.length} / ${DASHBOARD_PROMOS.length}`)
    vi.useRealTimers()
  })

  it('only promotes real pages and never Chitin Gems', () => {
    for (const promo of DASHBOARD_PROMOS) {
      expect(promo.to.startsWith('/')).toBe(true)
      expect(`${promo.title} ${promo.description}`).not.toMatch(/chitin gem|% off|bundle/i)
    }
  })
})

describe('Dashboard news and changelog', () => {
  it('links news rows to their article pages and the header to all news', async () => {
    vi.mocked(getBlogPostsFn).mockResolvedValue([
      { slug: 'first-dispatch', title: 'First dispatch: a subtitle', category: 'Doctrine', readTimeMinutes: 4, coverImageUrl: '' },
    ] as any)
    render(<DashboardNewsPanel />)
    await waitFor(() => expect(screen.getByText('First dispatch')).toBeInTheDocument())
    expect(screen.getByText('First dispatch').closest('a')).toHaveAttribute('href', '/news/first-dispatch')
    fireEvent.click(screen.getByRole('button', { name: /all news/i }))
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/news' })
  })

  it('shows saved news on a revisit without reading it again', async () => {
    vi.mocked(getBlogPostsFn).mockResolvedValue([
      { slug: 'kept-dispatch', title: 'Kept dispatch', category: 'Doctrine', readTimeMinutes: 4, coverImageUrl: '' },
    ] as any)
    const first = render(<DashboardNewsPanel />)
    await waitFor(() => expect(screen.getByText('Kept dispatch')).toBeInTheDocument())
    first.unmount()
    vi.mocked(getBlogPostsFn).mockClear()

    render(<DashboardNewsPanel />)
    expect(screen.getByText('Kept dispatch')).toBeInTheDocument()
    expect(getBlogPostsFn).not.toHaveBeenCalled()
  })

  it('holds the space while releases load, then lists them as links', async () => {
    vi.mocked(getPublicChangelogs).mockResolvedValue([
      { slug: '2026-12-19-steadier-names', version: '2026.12.19', title: 'Steadier names', category: 'Feature', summary: 'Names stay put.', content: '', releasedAt: '2026-12-19T23:59:00Z' },
    ])
    render(<DashboardChangelogPanel />)
    expect(screen.getAllByLabelText('Loading a release')).toHaveLength(5)
    expect((await screen.findByRole('link')).getAttribute('href')).toBe('/changelog/2026-12-19-steadier-names')
    expect(screen.queryByLabelText('Loading a release')).not.toBeInTheDocument()
    expect(getPublicChangelogs).toHaveBeenCalledWith(5)
  })

  it('formats release days in a fixed time zone', () => {
    expect(formatReleaseDay('2026-10-09T23:30:00Z')).toBe('Oct 9')
    expect(formatReleaseDay('not a date')).toBe('')
  })
})

describe('DashboardEmptyRow', () => {
  it('keeps the title and body as separate text', () => {
    render(<DashboardEmptyRow title="The boards are quiet" body="Open Community to start one." />)
    expect(screen.getByText('The boards are quiet')).toBeInTheDocument()
    expect(screen.getByText('Open Community to start one.')).toBeInTheDocument()
  })
})
