import React from 'react'
import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const session = vi.hoisted(() => ({ current: { user: null as null | { id: string }, isPending: false } }))
const navigate = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useAuthSession', () => ({ useAuthSession: () => session.current }))
vi.mock('../hooks/useAuthSession', () => ({ useAuthSession: () => session.current }))
vi.mock('@tanstack/react-router', () => ({ useRouter: () => ({ navigate }) }))
vi.mock('@/components/TurnstileWidget', () => ({ TurnstileWidget: () => null }))
vi.mock('../lib/server/api', () => ({ getUserProfileFn: vi.fn(async () => ({})) }))

import { AuthModal } from './AuthModal'

describe('AuthModal', () => {
  beforeEach(() => {
    navigate.mockClear()
    window.history.replaceState(null, '', '/benefits/libido')
  })

  it('shows the sign-up form to guests', () => {
    session.current = { user: null, isPending: false }
    render(<AuthModal isOpen onClose={vi.fn()} initialMode="signup" />)
    expect(document.body.querySelector('input[type="email"]')).not.toBeNull()
  })

  it('never draws for a signed-in member and sends them to the dashboard instead', async () => {
    session.current = { user: { id: 'u1' }, isPending: false }
    const onClose = vi.fn()
    const { container } = render(<AuthModal isOpen onClose={onClose} initialMode="signup" />)
    expect(container.ownerDocument.body.querySelector('.fixed.inset-0')).toBeNull()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(navigate).toHaveBeenCalledWith({ to: '/dashboard' })
  })

  it('waits for a pending session instead of flashing', () => {
    session.current = { user: null, isPending: true }
    render(<AuthModal isOpen onClose={vi.fn()} initialMode="signup" />)
    expect(document.body.querySelector('.fixed.inset-0')).toBeNull()
  })
})
