import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MoltmatchPage } from './MoltmatchPage'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { authClient } from '@/lib/auth-client'
import {
  getMoltmatchDeckFn,
  resetMoltmatchPassesFn,
  sendPokeFn,
  swipeMoltmatchFn,
  undoMoltmatchSwipeFn,
} from '@/lib/server/api'
import type { MoltmatchCard, MoltmatchDeckResponse } from '@/lib/moltmatch'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, search, ...props }: any) => {
    const base = typeof to === 'string' ? to.replace('$profileId', params?.profileId ?? '') : '/member'
    const href = search?.tab ? `${base}?tab=${search.tab}` : base
    return (
      <a href={href} {...props}>
        {children}
      </a>
    )
  },
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(),
  },
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('jwt-token'),
}))

vi.mock('@/lib/server/api', () => ({
  getMoltmatchDeckFn: vi.fn(),
  swipeMoltmatchFn: vi.fn(),
  undoMoltmatchSwipeFn: vi.fn(),
  resetMoltmatchPassesFn: vi.fn(),
  sendPokeFn: vi.fn(),
}))

vi.mock('@/components/hud/avatar3d/CharacterStill', () => ({
  CharacterStill: ({ alt }: { alt: string }) => <div data-testid="character-still-mock">{alt}</div>,
}))

vi.mock('@/components/hud/LobsterAvatarPortrait', () => ({
  LobsterAvatarPortrait: ({ alt }: { alt?: string }) => <div data-testid="portrait-mock">{alt}</div>,
}))

vi.mock('@/components/hud/CharacterOverlay', () => ({
  CharacterOverlay: ({ isOpen, name }: { isOpen: boolean; name: string }) =>
    isOpen ? <div data-testid="character-overlay-mock">{name}</div> : null,
}))

vi.mock('@/lib/avatar3d-portrait-queue', () => ({
  requestStill3D: vi.fn().mockResolvedValue(null),
}))

const cardOne: MoltmatchCard = {
  id: 'member-1',
  larvaId: 'LARVA UNIT #101',
  handle: 'coral_crusher',
  displayName: 'coral_crusher',
  stage: 2,
  stageLabel: 'Soft-Shed',
  avatarConfig: { style: 'critters', seed: 'seed-1', race: 'crab', shellColor: 'coral' },
  bio: 'Closing tabs and gripping goals at 3,200 meters.',
  traits: [{ id: 'pincer_finisher', label: 'Pincer finisher' }],
  race: 'crab',
  raceLabel: 'Crab',
  shellId: 'coral',
  shellLabel: 'Coral',
  finishLabel: 'Glossy',
  gearCount: 3,
  gearIcons: [],
  moltmax: { score: 74, clearance: 'S2', shellHardness: 76, pincerTorque: 81, depth: 68 },
  memberSince: '2026-09-01T00:00:00.000Z',
  isPremium: false,
  sharedSignals: ['Same stage · Soft-Shed', 'Fellow crab'],
  bonds: [],
}

const cardTwo: MoltmatchCard = {
  ...cardOne,
  id: 'member-2',
  larvaId: 'LARVA UNIT #202',
  handle: 'deep_lobster',
  displayName: 'deep_lobster',
  race: 'lobster',
  raceLabel: 'Lobster',
  shellId: 'cobalt',
  shellLabel: 'Cobalt',
  bio: 'Pre-dawn locker and metric scribe.',
  sharedSignals: ['Nearby depth · Stage 3'],
}

const emptyDeck: MoltmatchDeckResponse = {
  cards: [],
  remainingPassesCount: 2,
  viewer: {
    id: 'viewer-1',
    displayName: 'viewer_self',
    stage: 2,
    avatarConfig: { style: 'critters', seed: 'viewer-seed' },
  },
}

function renderMoltmatch() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MoltmatchPage />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('MoltmatchPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'viewer-1', name: 'viewer_self' } },
      isPending: false,
    } as any)
    vi.mocked(getMoltmatchDeckFn).mockResolvedValue({
      cards: [cardOne, cardTwo],
      remainingPassesCount: 0,
      viewer: emptyDeck.viewer,
    })
    vi.mocked(swipeMoltmatchFn).mockResolvedValue({
      ok: true,
      direction: 'like',
      targetId: cardOne.id,
      matched: false,
      requestId: 'req-1',
      poked: false,
    })
    vi.mocked(undoMoltmatchSwipeFn).mockResolvedValue({
      ok: true,
      undone: true,
      cancelledRequest: true,
    })
    vi.mocked(resetMoltmatchPassesFn).mockResolvedValue({ ok: true, cleared: 2 })
    vi.mocked(sendPokeFn).mockResolvedValue({ turn: 'waiting', lastAction: 'bump', count: 1 })
  })

  it('loads the deck, flips a card to reveal shell readings, and handles pass + undo', async () => {
    renderMoltmatch()

    await waitFor(() => {
      expect(screen.getByText('coral_crusher')).toBeInTheDocument()
    })

    // Flip top card
    fireEvent.click(screen.getByRole('button', { name: /view coral_crusher's details/i }))
    expect(screen.getByText('Shell readings')).toBeInTheDocument()
    expect(screen.getByText('76')).toBeInTheDocument()

    // Drift (pass) top card -> promotes cardTwo
    fireEvent.click(screen.getByTestId('moltmatch-pass-btn'))
    await waitFor(() => {
      expect(swipeMoltmatchFn).toHaveBeenCalledWith({
        data: { targetId: 'member-1', direction: 'pass', token: 'jwt-token' },
      })
    })
    expect(screen.getByText('deep_lobster')).toBeInTheDocument()

    // Swim back (undo) -> brings cardOne back to the top
    fireEvent.click(screen.getByTestId('moltmatch-undo-btn'))
    await waitFor(() => {
      expect(undoMoltmatchSwipeFn).toHaveBeenCalledWith({
        data: { targetId: 'member-1', token: 'jwt-token' },
      })
    })
    expect(screen.getByTestId('moltmatch-card-member-1')).toBeInTheDocument()
  })

  it('opens the match celebration modal when a right swipe completes a mutual request and lets members bump shells', async () => {
    vi.mocked(swipeMoltmatchFn).mockResolvedValueOnce({
      ok: true,
      direction: 'like',
      targetId: cardOne.id,
      matched: true,
      requestId: 'req-match',
      poked: false,
      firstFriendGemUnlocked: true,
      matchCard: {
        id: cardOne.id,
        displayName: cardOne.displayName,
        handle: cardOne.handle,
        larvaId: cardOne.larvaId,
        stage: cardOne.stage,
        stageLabel: cardOne.stageLabel,
        avatarConfig: cardOne.avatarConfig,
        sharedSignals: cardOne.sharedSignals,
      },
    })

    renderMoltmatch()
    await waitFor(() => {
      expect(screen.getByText('coral_crusher')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('moltmatch-like-btn'))

    await waitFor(() => {
      expect(screen.getByTestId('moltmatch-match-modal')).toBeInTheDocument()
    })
    expect(screen.getByText('Synaptic match')).toBeInTheDocument()
    expect(screen.getByText(/First friend milestone/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /bump shells/i }))
    await waitFor(() => {
      expect(sendPokeFn).toHaveBeenCalledWith({
        data: { targetId: 'member-1', action: 'bump', token: 'jwt-token' },
      })
    })
    expect(screen.getByRole('button', { name: /shells bumped/i })).toBeDisabled()
  })

  it('renders warm empty state and lets members stir passed cards back into the trench', async () => {
    vi.mocked(getMoltmatchDeckFn)
      .mockResolvedValueOnce(emptyDeck)
      .mockResolvedValueOnce({
        cards: [cardOne],
        remainingPassesCount: 0,
        viewer: emptyDeck.viewer,
      })

    renderMoltmatch()

    await waitFor(() => {
      expect(screen.getByTestId('moltmatch-deck-empty')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /stir the trench again/i }))

    await waitFor(() => {
      expect(resetMoltmatchPassesFn).toHaveBeenCalledWith({
        data: { token: 'jwt-token' },
      })
    })
    await waitFor(() => {
      expect(screen.getByText('coral_crusher')).toBeInTheDocument()
    })
  })
})
