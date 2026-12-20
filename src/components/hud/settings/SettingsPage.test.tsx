import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { SettingsPage } from './SettingsPage'
import { claimMemberHandleFn, getUserProfileFn, updateEmailPreferencesFn } from '@/lib/server/api'
import { getQueryClient } from '@/lib/query/client'

vi.mock('@tanstack/react-router', () => ({ Link: ({to,children,...props}:any) => <a href={to} {...props}>{children}</a> }))

vi.mock('@/hooks/useAuthSession', () => ({
  useAuthSession: () => ({
    user: { id: 'user-1', email: 'operative@moltology.org', name: 'Operative' },
    userId: 'user-1',
    isPending: false,
  }),
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('mock-jwt'),
}))

vi.mock('@/lib/server/premium-api', () => ({
  getPremiumMembershipFn: vi.fn().mockResolvedValue({ hasPurchasedPremium: false, isPremium: false }),
  setPremiumAccessFn: vi.fn(),
}))

vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn().mockResolvedValue({
    emailOptIn: false,
    handle: 'operative',
    avatarConfig: null,
  }),
  updateEmailPreferencesFn: vi.fn().mockResolvedValue({}),
  claimMemberHandleFn: vi.fn().mockResolvedValue({ handle: 'operative' }),
  saveLobsterAvatarFn: vi.fn().mockResolvedValue({}),
  getOracleChatSettingsFn: vi.fn().mockResolvedValue({ personality: 'balanced', customInstructions: '', autoPick: true }),
  saveOracleChatSettingsFn: vi.fn(),
  setOracleSkillSettingsFn: vi.fn(),
}))

vi.mock('@/components/hud/HubSurfaceControls', () => ({
  HubSurfaceControls: () => <div data-testid="hub-surface-controls" />,
}))

vi.mock('@/components/hud/LobsterAvatarPortrait', () => ({
  LobsterAvatarPortrait: () => <div data-testid="lobster-avatar-portrait" />,
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    listAccounts: vi.fn().mockResolvedValue({
      data: [{ id: 'acc-email', providerId: 'credential' }],
      error: null,
    }),
    linkSocial: vi.fn(),
    unlinkAccount: vi.fn(),
  },
}))

vi.mock('@/lib/auth-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth-config')>()
  return {
    ...actual,
    isGoogleAuthEnabled: () => true,
  }
})

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    getQueryClient().clear()
    vi.mocked(getUserProfileFn).mockResolvedValue({
      emailOptIn: false,
      handle: 'operative',
      handleChangedAt: null,
      avatarConfig: null,
    } as never)
  })

  it('groups settings into titled cards without the old effects toggle', async () => {
    render(
      <ToastProvider>
        <SettingsPage />
      </ToastProvider>,
    )

    expect(await screen.findByRole('heading', { name: 'Account', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Notifications', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Help', level: 2 })).toBeInTheDocument()
    expect(screen.queryByTestId('premium-settings')).not.toBeInTheDocument()
    expect(screen.getByText('Email updates')).toBeInTheDocument()
    expect(screen.getByText('Sign-in methods')).toBeInTheDocument()
    expect(screen.getByTestId('hub-surface-controls')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replay' })).toBeInTheDocument()
    expect(screen.queryByText(/visual effects/i)).not.toBeInTheDocument()
    expect(screen.queryByText('Preferences')).not.toBeInTheDocument()
    expect(screen.queryByText('Command Surface')).not.toBeInTheDocument()
  })

  it('keeps an unconfirmed subscription off and asks the member to check email', async () => {
    vi.mocked(updateEmailPreferencesFn).mockResolvedValueOnce({ success: true, emailOptIn: false, confirmationPending: true })
    render(<ToastProvider><SettingsPage /></ToastProvider>)
    const toggle = await screen.findByRole('switch', { name: /toggle email updates/i })
    fireEvent.click(toggle)
    expect(await screen.findByText('Check your email to confirm your subscription.')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-checked', 'false')
  })

  it('restores the previous preference and reports a failed update', async () => {
    vi.mocked(updateEmailPreferencesFn).mockRejectedValueOnce(new Error('offline'))
    render(<ToastProvider><SettingsPage /></ToastProvider>)
    const toggle = await screen.findByRole('switch', { name: /toggle email updates/i })
    fireEvent.click(toggle)
    expect(await screen.findByText('Could not update email preferences. Please try again.')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-checked', 'false')
  })

  it('shows the simplified settings title without the avatar section', async () => {
    render(<ToastProvider><SettingsPage /></ToastProvider>)
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Plan & usage' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Avatar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open character studio' })).not.toBeInTheDocument()
    expect(screen.queryByText('Manage your account, email preferences, sign-in methods, and display options.')).not.toBeInTheDocument()
    expect(screen.queryByTestId('avatar-creator-panel')).not.toBeInTheDocument()
  })

  it('shows the 30-day policy when unlocked and locks immediately after a rename', async () => {
    const changedAt = new Date().toISOString()
    vi.mocked(claimMemberHandleFn).mockResolvedValueOnce({
      handle: 'new_shell',
      displayName: 'new_shell',
      larvaId: 'LARVA UNIT #1',
      handleChangedAt: changedAt,
    } as never)
    vi.mocked(getUserProfileFn)
      .mockResolvedValueOnce({
        emailOptIn: false,
        handle: 'operative',
        handleChangedAt: null,
        avatarConfig: null,
      } as never)
      .mockResolvedValue({
        emailOptIn: false,
        handle: 'new_shell',
        handleChangedAt: changedAt,
        avatarConfig: null,
      } as never)

    render(<ToastProvider><SettingsPage /></ToastProvider>)

    const input = await screen.findByLabelText(/Username/)
    expect(input).toBeEnabled()
    expect(screen.getByTestId('handle-cooldown-policy')).toHaveTextContent(
      'You can change your username once every 30 days.',
    )

    fireEvent.change(input, { target: { value: 'new_shell' } })
    const saveButton = screen.getByRole('button', { name: 'Save username' })
    expect(saveButton).toBeEnabled()
    fireEvent.click(saveButton)

    await waitFor(() => expect(screen.getByText('Username saved.')).toBeInTheDocument())
    expect(input).toBeDisabled()
    expect(saveButton).toBeDisabled()
    expect(screen.getByTestId('handle-cooldown-status')).toHaveTextContent(
      /You can change your username again on/,
    )
    expect(screen.queryByTestId('handle-cooldown-policy')).not.toBeInTheDocument()
  })

  it('disables the username field while within the 30-day cooldown', async () => {
    const recentChange = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
    vi.mocked(getUserProfileFn).mockResolvedValueOnce({
      emailOptIn: false,
      handle: 'operative',
      handleChangedAt: recentChange,
      avatarConfig: null,
    } as never)

    render(<ToastProvider><SettingsPage /></ToastProvider>)

    const input = await screen.findByLabelText(/Username/)
    expect(input).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save username' })).toBeDisabled()
    expect(screen.getByTestId('handle-cooldown-status')).toHaveTextContent(
      /You can change your username again on/,
    )
  })

  it('allows editing again once 30 days have passed', async () => {
    const oldChange = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString()
    vi.mocked(getUserProfileFn).mockResolvedValueOnce({
      emailOptIn: false,
      handle: 'operative',
      handleChangedAt: oldChange,
      avatarConfig: null,
    } as never)

    render(<ToastProvider><SettingsPage /></ToastProvider>)

    const input = await screen.findByLabelText(/Username/)
    expect(input).toBeEnabled()
    expect(screen.getByTestId('handle-cooldown-policy')).toHaveTextContent(
      'You can change your username once every 30 days.',
    )
    expect(screen.queryByTestId('handle-cooldown-status')).not.toBeInTheDocument()
  })
})
