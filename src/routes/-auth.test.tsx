import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import AuthView from '@/components/auth/AuthView'
import { authClient } from '@/lib/auth-client'
import { Route } from './auth'
import { beginOAuthSignIn } from '@/lib/auth-session'

const mockNavigate = vi.fn()
let mockSearch: { mode?: 'login' | 'signup'; redirect?: string; error?: string; email?: string } = { mode: 'login' }

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (config: any) => ({
    ...config,
    options: config,
    useSearch: () => mockSearch,
  }),
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/auth' }),
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

function AuthRoute() {
  return <AuthView search={mockSearch} />
}

let emailVerificationEnabledForTest = false
vi.mock('@/lib/auth-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth-config')>()
  return {
    ...actual,
    isGoogleAuthEnabled: () => true,
    isEmailVerificationEnabled: () => emailVerificationEnabledForTest,
  }
})

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
    signIn: {
      social: vi.fn(),
      email: vi.fn(),
      emailOtp: vi.fn(),
    },
    emailOtp: {
      sendVerificationOtp: vi.fn(),
    },
    sendVerificationEmail: vi.fn(),
    signUp: {
      email: vi.fn(),
    },
    signOut: vi.fn(),
  },
}))

vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn().mockResolvedValue({ id: 'user-1' }),
  updateEmailPreferencesFn: vi.fn().mockResolvedValue({ success: true, emailOptIn: true }),
}))

describe('Auth Split Landing Page Component (/auth)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    emailVerificationEnabledForTest = false
    mockSearch = { mode: 'login' }
    localStorage.clear()
    window.history.replaceState(null, '', '/auth')
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
  })

  it('renders shared HeaderBrand and prominent value propositions on left side', () => {
    render(<AuthRoute />)

    // Verify shared HeaderBrand text
    const brandElements = screen.getAllByText('Moltology')
    expect(brandElements.length).toBeGreaterThan(0)

    // Clicking HeaderBrand navigates to home
    fireEvent.click(brandElements[0])
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/' })

    // Verify Headline & Value Props
    expect(screen.getByRole('heading', { name: /Your spot on the seabed is saved/i })).toBeInTheDocument()
    expect(screen.getByText(/Eight small practices a day/i)).toBeInTheDocument()
    expect(screen.getByText(/An Oracle to think out loud with/i)).toBeInTheDocument()
    expect(screen.getByText(/A crab that grows with you/i)).toBeInTheDocument()
    expect(screen.getByText(/A forum that stays kind/i)).toBeInTheDocument()
    expect(screen.getByText(/Pick up where you left off\./i)).toBeInTheDocument()

    // Verify Auth Card on right
    expect(screen.getByRole('heading', { name: /Welcome Back/i })).toBeInTheDocument()
    expect(screen.getByText('Continue with Google')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('name@example.com')).toBeInTheDocument()
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Continue with email$/i })).toBeInTheDocument()

    // Verify Back to home button on right
    const backBtn = screen.getByText('Back to home')
    fireEvent.click(backBtn)
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/' })
  })

  it('has no sign up / sign in tabs: the sign-up intent only changes the title and opt-in', () => {
    mockSearch = { mode: 'signup' }
    render(<AuthRoute />)

    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Create account/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Shed the forty-seven open tabs/i })).toBeInTheDocument()
    expect(screen.getByText(/Free to join\. No card needed\./i)).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).toBeInTheDocument()
  })

  it('triggers Google OAuth flow with callback destination', async () => {
    mockSearch = { mode: 'login', redirect: '/character' }
    vi.mocked(authClient.signIn.social).mockResolvedValue({} as any)

    render(<AuthRoute />)

    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i })
    fireEvent.click(googleBtn)

    expect(authClient.signIn.social).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: expect.stringContaining('/character'),
      errorCallbackURL: expect.stringMatching(/\/auth$/),
    })
  })

  it('shows a mapped banner immediately even if the Google latch is still set', () => {
    beginOAuthSignIn('/dashboard')
    mockSearch = { mode: 'login', error: 'account_not_linked' }
    render(<AuthRoute />)

    expect(screen.queryByTestId('auth-session-skeleton')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/An account with this email already exists/i)
    expect(screen.getByRole('alert')).toHaveTextContent(/connect Google in Settings/i)
  })

  it('sends a code, then signs in with it and navigates', async () => {
    mockSearch = { mode: 'login', redirect: '/character' }
    vi.mocked(authClient.emailOtp.sendVerificationOtp).mockResolvedValue({ data: { success: true } } as any)
    vi.mocked(authClient.signIn.emailOtp).mockResolvedValue({ data: { user: { id: 'user-123' } } } as any)

    render(<AuthRoute />)

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'pilot@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /^Continue with email$/i }))

    await waitFor(() => {
      expect(authClient.emailOtp.sendVerificationOtp).toHaveBeenCalledWith(expect.objectContaining({
        email: 'pilot@example.com',
        type: 'sign-in',
        confirm_website: '',
      }))
    })
    expect(await screen.findByRole('heading', { name: /Check your email/i })).toBeInTheDocument()

    // Typing (or autofilling) the sixth digit signs in without another tap.
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '123 456' } })

    await waitFor(() => {
      expect(authClient.signIn.emailOtp).toHaveBeenCalledWith(expect.objectContaining({
        email: 'pilot@example.com',
        otp: '123456',
        name: 'Initiate',
        emailOptIn: false,
      }))
      expect(mockNavigate).toHaveBeenCalledWith({ to: '/character' })
    })
    expect(authClient.signIn.email).not.toHaveBeenCalled()
    expect(authClient.signUp.email).not.toHaveBeenCalled()
  })

  it('shows plain copy when the code is wrong', async () => {
    vi.mocked(authClient.emailOtp.sendVerificationOtp).mockResolvedValue({ data: { success: true } } as any)
    vi.mocked(authClient.signIn.emailOtp).mockResolvedValue({
      error: { code: 'INVALID_OTP', message: 'Invalid OTP' },
    } as any)

    render(<AuthRoute />)

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'wrong@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /^Continue with email$/i }))
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '000000' } })

    expect(await screen.findByRole('alert')).toHaveTextContent(/That code didn’t work/i)
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('shows an error and stays on the email step when the code cannot be sent', async () => {
    vi.mocked(authClient.emailOtp.sendVerificationOtp).mockResolvedValue({
      error: { message: 'Could not send the code. Please try again.' },
    } as any)

    render(<AuthRoute />)

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'down@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /^Continue with email$/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not send the code/i)
    expect(screen.getByPlaceholderText('name@example.com')).toBeInTheDocument()
  })

  it('opens from the email button with the code filled in and waits for a tap', async () => {
    mockSearch = { mode: 'login', email: 'link@example.com' }
    window.history.replaceState(null, '', '/auth?email=link%40example.com#code=654321')
    vi.mocked(authClient.signIn.emailOtp).mockResolvedValue({ data: { user: { id: 'user-link' } } } as any)

    render(<AuthRoute />)

    expect(await screen.findByText(/continue as link@example.com/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Code')).toHaveValue('654321')
    // The code is dropped from the address bar once read.
    expect(window.location.hash).toBe('')
    expect(authClient.signIn.emailOtp).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }))
    await waitFor(() => {
      expect(authClient.signIn.emailOtp).toHaveBeenCalledWith(expect.objectContaining({
        email: 'link@example.com',
        otp: '654321',
      }))
      expect(mockNavigate).toHaveBeenCalledWith({ to: '/dashboard' })
    })
  })

  it('automatically redirects authenticated users to dashboard', () => {
    mockSearch = { mode: 'login', redirect: '/custom-chassis' }
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'existing-user-1',
          name: 'Logged Unit',
        },
      },
    } as any)

    render(<AuthRoute />)

    expect(mockNavigate).toHaveBeenCalledWith({ to: '/custom-chassis' })
  })

  it('sends the news opt-in with the sign-up code sign-in', async () => {
    const { updateEmailPreferencesFn } = await import('@/lib/server/api')
    mockSearch = { mode: 'signup' }
    vi.mocked(authClient.emailOtp.sendVerificationOtp).mockResolvedValue({ data: { success: true } } as any)
    vi.mocked(authClient.signIn.emailOtp).mockResolvedValue({ data: { user: { id: 'user-789' } } } as any)

    render(<AuthRoute />)

    const checkbox = screen.getByRole('checkbox')
    expect(checkbox).not.toBeChecked()
    expect(screen.getByText(/Send me Moltology news and product updates/i)).toBeInTheDocument()
    fireEvent.click(checkbox)

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'sub@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /^Continue with email$/i }))
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '111222' } })

    await waitFor(() => {
      expect(authClient.signIn.emailOtp).toHaveBeenCalledWith(expect.objectContaining({ emailOptIn: true }))
      expect(updateEmailPreferencesFn).not.toHaveBeenCalled()
    })
  })

  it('marks the gateway noindex and does not emit a public canonical', async () => {
    const headFn = Route.options.head
    if (typeof headFn !== 'function') {
      throw new Error('auth route is missing a head function')
    }
    const head = await headFn({} as never)
    expect(head.meta).toEqual(
      expect.arrayContaining([{ name: 'robots', content: 'noindex, nofollow' }]),
    )
    expect(head.links ?? []).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ rel: 'canonical' })]),
    )
    expect(head.meta?.some((entry) => entry && 'property' in entry && entry.property === 'og:url')).toBe(false)
  })

  it('holds the sign-up form while the session is unresolved', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: true } as any)
    render(<AuthRoute />)

    expect(screen.getByTestId('auth-session-skeleton')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('name@example.com')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Create Account/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Welcome Back/i })).not.toBeInTheDocument()
  })

  it('holds the sign-up form for the first-paint empty session shape', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null } as any)
    render(<AuthRoute />)

    expect(screen.getByTestId('auth-session-skeleton')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('name@example.com')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Welcome Back/i })).not.toBeInTheDocument()
  })

})
