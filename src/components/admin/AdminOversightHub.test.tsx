import React from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AdminAccessGuard } from './AdminAccessGuard'
import { AdminOversightHub } from './AdminOversightHub'
import { AdminShell } from './AdminShell'

const access = { canView: false, pending: false }
const session = { userId: 'staff-1' as string | null, isPending: false }

vi.mock('@tanstack/react-router', () => ({
  Link: React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: { tab?: string }
    activeOptions?: unknown
  }>(({ to, search, activeOptions: _activeOptions, ...props }, ref) => (
    <a ref={ref} href={search?.tab ? `${to}?tab=${search.tab}` : to} {...props} />
  )),
}))

vi.mock('@/hooks/useHiddenPageAccess', () => ({
  useHiddenPageAccess: () => access,
}))

vi.mock('@/hooks/useAuthSession', () => ({
  useAuthSession: () => session,
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('token'),
}))

vi.mock('@/components/ui/ToastProvider', () => ({
  useOptionalToast: () => ({
    toast: { success: vi.fn(), error: vi.fn() },
  }),
}))

vi.mock('@/components/forum/CovenantWatchPage', () => ({
  CovenantWatchPage: () => <div data-testid="covenant-watch">Watch ledger</div>,
}))

vi.mock('@/lib/server/api', () => ({
  getAdminTelemetryFn: vi.fn().mockResolvedValue({
    pendingFlags: 2,
    activeSessions: 5,
    healthy: true,
  }),
  searchAdminMembersFn: vi.fn().mockResolvedValue({ members: [] }),
  setAdminMemberRoleFn: vi.fn(),
  listAdminPurchasesFn: vi.fn().mockResolvedValue([]),
  getMyExperimentsFn: vi.fn().mockResolvedValue([
    { id: 'molt-credits', title: 'Molt Credits', description: 'Try Molt Credits.', on: false },
  ]),
  setExperimentFn: vi.fn().mockResolvedValue([
    { id: 'molt-credits', title: 'Molt Credits', description: 'Try Molt Credits.', on: true },
  ]),
}))

vi.mock('@/components/admin/AdminShopOrders', () => ({
  AdminShopOrders: () => <div data-testid="admin-shop">Store orders</div>,
}))

vi.mock('@/components/admin/AdminStore', () => ({
  AdminStore: () => <div data-testid="admin-store-settings">Store settings</div>,
}))

describe('Admin access and oversight hub', () => {
  beforeEach(() => {
    access.canView = false
    access.pending = false
    session.userId = 'staff-1'
    session.isPending = false
  })

  it('shows an unavailable notice for non-admins and the hub for staff', async () => {
    const { rerender } = render(
      <AdminAccessGuard>
        <AdminShell current="watch">
          <AdminOversightHub />
        </AdminShell>
      </AdminAccessGuard>,
    )
    expect(screen.getByTestId('admin-unavailable')).toHaveTextContent('This page is not available')
    expect(screen.queryByTestId('admin-oversight-hub')).not.toBeInTheDocument()

    access.canView = true
    rerender(
      <AdminAccessGuard>
        <AdminShell current="watch">
          <AdminOversightHub />
        </AdminShell>
      </AdminAccessGuard>,
    )
    expect(screen.getByTestId('admin-oversight-hub')).toBeInTheDocument()
    expect(screen.getByTestId('covenant-watch')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Covenant Watch.*2 pending flags/i })).toBeInTheDocument()
      expect(within(screen.getByRole('group', { name: 'System status' })).getByText('5')).toBeInTheDocument()
      expect(within(screen.getByRole('group', { name: 'System status' })).getByText('Healthy')).toBeInTheDocument()
    })

    fireEvent.keyDown(screen.getByRole('button', { name: 'Tools' }), { key: 'Enter' })
    const tools = await screen.findByTestId('admin-sectors')
    expect(tools).toHaveAttribute('role', 'menu')
    expect(screen.getByTestId('band-section-watch')).toHaveAttribute('aria-current', 'page')
    expect(within(tools).getByRole('menuitem', { name: 'Composite Studio' })).toHaveAttribute('href', '/render/composite')
    expect(within(tools).getByRole('menuitem', { name: 'Oracle MAX' })).toHaveAttribute('href', '/max')
    expect(screen.getByRole('link', { name: /Logic Atlas/i })).toHaveAttribute('href', '/admin?tab=logic')
    expect(screen.queryByRole('link', { name: /Store settings/i })).not.toBeInTheDocument()
    expect(within(tools).getByRole('menuitem', { name: 'Storefront' })).toHaveAttribute('href', '/store')
  })

  it('switches an experiment on for the signed-in admin', async () => {
    access.canView = true
    const api = await import('@/lib/server/api')
    render(<AdminOversightHub tab="experiments" />)
    const toggle = await screen.findByRole('switch', { name: 'Molt Credits' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
    expect(api.setExperimentFn).toHaveBeenCalledWith({
      data: { userId: 'staff-1', token: 'token', id: 'molt-credits', on: true },
    })
  })

  it('opens the Store tab with orders, Oracle MAX members and store settings', async () => {
    access.canView = true
    render(
      <AdminShell current="store">
        <AdminOversightHub tab="store" />
      </AdminShell>,
    )
    expect(screen.getByTestId('band-section-store')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('band-section-store')).toHaveAttribute('href', '/admin?tab=store')
    expect(screen.getByTestId('admin-shop')).toBeInTheDocument()
    expect(screen.getByTestId('admin-store-settings')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'System status' })).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /Covenant Watch.*2 pending flags/i })).toBeInTheDocument()
    expect(await screen.findByTestId('admin-purchases-empty')).toHaveTextContent('No Oracle MAX purchases')
  })
})
