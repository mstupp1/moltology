import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PremiumBanner, PremiumDashboardBanner } from './PremiumDashboardBanner'
import { useHiddenPageAccess } from '@/hooks/useHiddenPageAccess'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useAccountProfile } from '@/hooks/useAccountProfile'

vi.mock('@/hooks/useHiddenPageAccess', () => ({
  useHiddenPageAccess: vi.fn(),
}))

vi.mock('@/hooks/useAuthSession', () => ({
  useAuthSession: vi.fn(),
}))

vi.mock('@/hooks/useAccountProfile', () => ({
  useAccountProfile: vi.fn(),
}))

describe('Oracle MAX dashboard banner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuthSession).mockReturnValue({
      userId: 'admin-1',
      user: { id: 'admin-1', email: 'ops@example.com', role: 'admin' },
      isPending: false,
    } as never)
  })

  it('names the free and lapsed states without offering current premium', () => {
    const { rerender } = render(<PremiumBanner hasPurchasedPremium={false} />)
    expect(screen.getByTestId('premium-dashboard-banner')).toHaveTextContent(/monthly membership/i)
    rerender(<PremiumBanner hasPurchasedPremium={true} />)
    expect(screen.getByTestId('premium-dashboard-banner')).toHaveTextContent(/not active/i)
    expect(screen.getByRole('link', { name: 'View Oracle MAX' })).toHaveAttribute('href', '/max')
  })

  it('shows the banner for free and lapsed admins and hides it for current premium', () => {
    vi.mocked(useHiddenPageAccess).mockReturnValue({ canView: true, pending: false })

    vi.mocked(useAccountProfile).mockReturnValue({
      profile: { hasPurchasedPremium: false, isPremium: false } as any,
      isLoading: false,
      refetch: vi.fn(),
    })
    const free = render(<PremiumDashboardBanner />)
    expect(screen.getByTestId('premium-dashboard-banner')).toHaveTextContent(/monthly membership/i)
    free.unmount()

    vi.mocked(useAccountProfile).mockReturnValue({
      profile: { hasPurchasedPremium: true, isPremium: false } as any,
      isLoading: false,
      refetch: vi.fn(),
    })
    const lapsed = render(<PremiumDashboardBanner />)
    expect(screen.getByTestId('premium-dashboard-banner')).toHaveTextContent(/not active/i)
    lapsed.unmount()

    vi.mocked(useAccountProfile).mockReturnValue({
      profile: { hasPurchasedPremium: true, isPremium: true } as any,
      isLoading: false,
      refetch: vi.fn(),
    })
    render(<PremiumDashboardBanner />)
    expect(screen.queryByTestId('premium-dashboard-banner')).not.toBeInTheDocument()
  })

  it('hides the soft-launch banner from members', () => {
    vi.mocked(useHiddenPageAccess).mockReturnValue({ canView: false, pending: false })
    vi.mocked(useAuthSession).mockReturnValue({
      userId: 'member-1',
      user: { id: 'member-1', email: 'member@example.com', role: 'user' },
      isPending: false,
    } as never)
    vi.mocked(useAccountProfile).mockReturnValue({
      profile: { hasPurchasedPremium: false, isPremium: false } as any,
      isLoading: false,
      refetch: vi.fn(),
    })
    render(<PremiumDashboardBanner />)
    expect(useAccountProfile).toHaveBeenCalledWith(null)
    expect(screen.queryByTestId('premium-dashboard-banner')).not.toBeInTheDocument()
  })
})
