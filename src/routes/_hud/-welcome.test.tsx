import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { HudLayout } from '@/components/hud/HudLayout'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { authClient } from '@/lib/auth-client'

let mockPathname = '/dashboard'

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: mockPathname }),
  useRouter: () => ({ preloadRoute: vi.fn() }),
  Outlet: () => null,
  createFileRoute: () => (config: any) => config,
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
    getSession: vi.fn(() => Promise.resolve({ data: null })),
  },
}))

vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn().mockResolvedValue({ handle: null, larvaId: 'LARVA UNIT #2468' }),
  getUserStatsFn: vi.fn().mockResolvedValue(null),
  claimMemberHandleFn: vi.fn(),
}))

describe('HUD Welcome Splash (Guest Demo & User First Visit)', () => {
  const renderHud = () =>
    render(
      <ToastProvider>
        <HudLayout />
      </ToastProvider>
    )

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    mockPathname = '/dashboard'
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('triggers welcome popup for guest demo mode on first visit', async () => {
    renderHud()
    await act(async () => {
      await vi.dynamicImportSettled()
    })

    expect(screen.getByText('Welcome to Moltology')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Welcome to Moltology' })).toBeInTheDocument()
  })

  it('sits outside the hub layout and makes it inert, so the phone bottom bar cannot cover or steal taps', async () => {
    renderHud()
    await act(async () => {
      await vi.dynamicImportSettled()
    })

    const flow = screen.getByTestId('onboarding-flow')
    const layout = screen.getByTestId('hud-main-layout')
    expect(layout.contains(flow)).toBe(false)
    expect(layout).toHaveAttribute('inert')
    const bar = screen.queryByTestId('mobile-tab-bar')
    if (bar) expect(layout.contains(bar)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    act(() => {
      vi.advanceTimersByTime(550)
    })
    expect(screen.getByTestId('hud-main-layout')).not.toHaveAttribute('inert')
  })

  it('dismisses welcome popup for guest demo mode and sets localStorage key', async () => {
    renderHud()
    await act(async () => {
      await vi.dynamicImportSettled()
    })

    expect(screen.getByText('Welcome to Moltology')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /close/i }))

    act(() => {
      vi.advanceTimersByTime(550)
    })

    expect(localStorage.getItem('moltology:welcomed:guest')).toBe('1')
  })

  it('does not show welcome popup if guest demo user was already welcomed', () => {
    localStorage.setItem('moltology:welcomed:guest', '1')

    renderHud()

    expect(screen.queryByText('Welcome to Moltology')).not.toBeInTheDocument()
  })

  it('does not flash the guest welcome while the session is unresolved', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null } as any)
    renderHud()
    expect(screen.queryByText('Welcome to Moltology')).not.toBeInTheDocument()
  })

  it('does not show the guest welcome popup on a shared forum link', () => {
    mockPathname = '/forum/rules-announcements/welcome-to-community-core-directives'

    renderHud()

    expect(screen.queryByText('Welcome to Moltology')).not.toBeInTheDocument()
    expect(localStorage.getItem('moltology:welcomed:guest')).toBeNull()
  })

  it('still shows the guest welcome popup after a forum visit once they open the dashboard', async () => {
    mockPathname = '/forum'
    const forumVisit = renderHud()
    expect(screen.queryByText('Welcome to Moltology')).not.toBeInTheDocument()
    forumVisit.unmount()

    mockPathname = '/dashboard'
    renderHud()
    await act(async () => {
      await vi.dynamicImportSettled()
    })
    expect(screen.getByText('Welcome to Moltology')).toBeInTheDocument()
  })

  it('still opens the guest welcome from the manual relaunch on a forum page', async () => {
    mockPathname = '/forum/general-discussion/some-topic'
    renderHud()
    expect(screen.queryByText('Welcome to Moltology')).not.toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('launch-welcome-splash'))
      await vi.dynamicImportSettled()
    })

    expect(screen.getByText('Welcome to Moltology')).toBeInTheDocument()
  })

  it('triggers welcome popup with user name for logged-in user on first visit', async () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'user-789', name: 'Commander Crustacean' } },
    } as any)

    renderHud()
    await act(async () => {
      await vi.dynamicImportSettled()
    })

    expect(screen.getByText('Welcome to Moltology, Commander')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /close/i }))

    act(() => {
      vi.advanceTimersByTime(550)
    })

    expect(localStorage.getItem('moltology:welcomed:user-789')).toBe('1')
  })

  it('still shows the member welcome popup on a first visit to a forum link', async () => {
    mockPathname = '/forum/rules-announcements/welcome-to-community-core-directives'
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'user-789', name: 'Commander Crustacean' } },
    } as any)

    renderHud()
    await act(async () => {
      await vi.dynamicImportSettled()
    })

    expect(screen.getByText('Welcome to Moltology, Commander')).toBeInTheDocument()
  })

  it('isolates the water layer and places bubbles underneath scanlines and vignette overlays', () => {
    localStorage.setItem('moltology:welcomed:guest', '1')
    const { container } = renderHud()

    const bubbles = container.querySelector('[data-testid="underwater-bubbles"]')
    expect(bubbles).not.toBeNull()
    expect(bubbles).not.toHaveClass('z-[1]')
    expect(bubbles?.parentElement).toHaveClass('isolate')

    const vignette = container.querySelector('.bg-benthic-vignette')
    const scanlines = container.querySelector('.crt-scanlines')
    expect(vignette).not.toBeNull()
    expect(scanlines).not.toBeNull()
    expect(bubbles!.compareDocumentPosition(vignette!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bubbles!.compareDocumentPosition(scanlines!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const backdropRoot = bubbles!.parentElement!.parentElement!
    for (const child of Array.from(backdropRoot.children)) {
      expect(child).not.toHaveClass('z-[2]')
    }
  })
})
