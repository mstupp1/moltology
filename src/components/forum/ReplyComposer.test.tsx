import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { ReplyComposer } from './ReplyComposer'
import { authClient } from '@/lib/auth-client'
import { getUserProfileFn } from '@/lib/server/api'
import { set3DSupportForTests } from '@/lib/avatar3d-support'

const requestStill3D = vi.hoisted(() => vi.fn(() => new Promise<string | null>(() => {})))
vi.mock('@/lib/avatar3d-portrait-queue', () => ({ requestStill3D, readyStill3D: () => null }))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(),
  },
}))

vi.mock('@/components/forum/ForumShell', () => ({
  useForumAuth: () => ({
    isAuthenticated: true,
    isPending: false,
    userId: 'usr-google',
    openAuth: vi.fn(),
  }),
}))

vi.mock('@/components/forum/ForumEditor')

vi.mock('@/lib/server/api', () => ({
  getUserProfileFn: vi.fn(),
  createForumPostFn: vi.fn(),
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('mock-jwt'),
}))

describe('ReplyComposer avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    set3DSupportForTests(true)
    vi.mocked(authClient.useSession).mockReturnValue({
      data: {
        user: {
          id: 'usr-google',
          name: 'Google OAuth User',
          email: 'oauth@example.com',
          image: 'https://lh3.googleusercontent.com/a/oauth-photo.jpg',
        },
      },
      isPending: false,
    } as any)
  })

  it('holds pending pulse while profile loads, then renders saved 3D character without Google OAuth photo', async () => {
    let resolveProfile!: (value: unknown) => void
    vi.mocked(getUserProfileFn).mockImplementation(
      () => new Promise((resolve) => { resolveProfile = resolve }) as any,
    )

    const { container } = render(
      <ReplyComposer topicId="topic-1" onPosted={vi.fn()} collapsible />,
    )

    const openBtn = await screen.findByTestId('forum-reply-open')
    expect(screen.getByTestId('forum-avatar-pending')).toBeInTheDocument()
    expect(container.querySelector('img[src*="googleusercontent"]')).toBeNull()
    expect(requestStill3D).not.toHaveBeenCalled()

    resolveProfile({
      id: 'usr-google',
      handle: 'reef_walker',
      larvaId: null,
      avatarConfig: { style: 'critters', seed: 'reef-seed', race: 'lobster', shellColor: 'cobalt' },
    })

    await waitFor(() => {
      expect(screen.queryByTestId('forum-avatar-pending')).toBeNull()
      expect(openBtn.querySelector('[data-renderer="3d"]')).not.toBeNull()
    })
    expect(container.querySelector('img[src*="googleusercontent"]')).toBeNull()
    expect(requestStill3D).toHaveBeenCalledWith(
      expect.objectContaining({ seed: 'reef-seed', race: 'lobster', shellColor: 'cobalt' }),
      128,
      'portrait',
      expect.any(AbortSignal),
    )
  })

  it('renders a 3D character still and never Google OAuth photo even when profile has no saved avatarConfig', async () => {
    vi.mocked(getUserProfileFn).mockResolvedValue({
      id: 'usr-google',
      handle: 'fresh_molt',
      larvaId: null,
      avatarConfig: null,
    } as any)

    const { container } = render(
      <ReplyComposer topicId="topic-1" onPosted={vi.fn()} collapsible />,
    )

    const openBtn = await screen.findByTestId('forum-reply-open')
    await waitFor(() => {
      expect(screen.queryByTestId('forum-avatar-pending')).toBeNull()
      expect(openBtn.querySelector('[data-renderer="3d"]')).not.toBeNull()
    })
    expect(container.querySelector('img[src*="googleusercontent"]')).toBeNull()
    expect(requestStill3D).toHaveBeenCalledWith(
      expect.objectContaining({ seed: 'fresh_molt' }),
      128,
      'portrait',
      expect.any(AbortSignal),
    )
  })
})
