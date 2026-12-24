import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import PipelineView from '@/components/hud/PipelineView'
import { DEFAULT_STAGE_CHARACTER } from '@/components/hud/pipeline/useProgressCharacter'
import { GUEST_CHARACTER_CONFIG_KEY, GUEST_CHARACTER_GEAR_KEY } from '@/lib/guest-character-key'
import { calculateProgression } from '@/lib/progression'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (opts: any) => ({ options: opts }),
  Link: ({ children, to, params, hash, ...props }: any) => (
    <a href={`${to.replace('$slug', params?.slug ?? '')}${hash ? `#${hash}` : ''}`} {...props}>
      {children}
    </a>
  ),
}))

const alignment = { progression: calculateProgression(600) }
vi.mock('@/hooks/useDailyAlignment', () => ({
  useDailyAlignment: () => alignment,
}))

const sessionState: { userId: string | null; isGuest: boolean; isPending: boolean } = {
  userId: 'member-1',
  isGuest: false,
  isPending: false,
}
vi.mock('@/hooks/useAuthSession', () => ({
  useAuthSession: () => sessionState,
}))

const profileState: { profile: { avatarConfig?: Record<string, unknown> | null } | null | undefined; isLoading: boolean; refetch: () => Promise<void> } = {
  profile: {
    avatarConfig: {
      style: 'critters',
      seed: 'member-seed',
      race: 'crab',
      shellColor: 'cobalt',
      equipment: { head: { visualKey: 'creator-crown', rarity: 'rare' } },
    },
  },
  isLoading: false,
  refetch: async () => undefined,
}
vi.mock('@/hooks/useAccountProfile', () => ({
  useAccountProfile: () => profileState,
}))

const renderedStills: Array<{ config: Record<string, unknown> | null | undefined; shot: string | undefined; px: number }> = []
vi.mock('@/components/hud/avatar3d/CharacterStill', () => ({
  CharacterStill: ({ config, shot, px }: { config: Record<string, unknown> | null | undefined; shot?: string; px: number }) => {
    renderedStills.push({ config, shot, px })
    return <span data-testid="character-still-mock" data-shot={shot} data-px={px} data-stage={String(config?.stage ?? '')} data-seed={String(config?.seed ?? '')} />
  },
}))

describe('Moltology science pipeline', () => {
  beforeEach(() => {
    alignment.progression = calculateProgression(600)
    sessionState.userId = 'member-1'
    sessionState.isGuest = false
    sessionState.isPending = false
    profileState.isLoading = false
    profileState.profile = {
      avatarConfig: {
        style: 'critters',
        seed: 'member-seed',
        race: 'crab',
        shellColor: 'cobalt',
        equipment: { head: { visualKey: 'creator-crown', rarity: 'rare' } },
      },
    }
    renderedStills.length = 0
    window.localStorage.clear()
  })

  it('lights the member’s own clearance', () => {
    render(<PipelineView />)

    // The title, tabs, XP and stage are in the shared Character band (character.tsx).
    expect(screen.queryByRole('heading', { name: 'Character' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Go to mine' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Four stages, twelve clearances/)).not.toBeInTheDocument()

    const current = document.getElementById('clearance-L-2')!
    expect(current).toHaveAttribute('aria-current', 'step')
    expect(within(current).getByText('You are here')).toBeInTheDocument()
    expect(within(current).getByText('600 XP to L-3')).toBeInTheDocument()
    expect(within(current).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '14')
    expect(within(document.getElementById('clearance-L-1')!).getByText('Cleared')).toBeInTheDocument()
  })

  it('shows only the selected stage with its three clearances, rite and readings', () => {
    render(<PipelineView />)

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'THE LARVAL INITIATE',
      'About the readings',
    ])
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: /Stage 3/ }))
    expect(document.getElementById('stage-1')).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3)

    const row = document.getElementById('clearance-E-2')!
    expect(within(row).getByText('The Working Standard')).toBeInTheDocument()
    expect(within(row).getByText(/Opens at 18,000 XP/)).toBeInTheDocument()
    expect(within(row).getByText('Shell hardness')).toBeInTheDocument()

    const stage3 = document.getElementById('stage-3')!
    expect(within(stage3).getByRole('link', { name: /Read the scripture/ })).toHaveAttribute('href', expect.stringMatching(/^\/codex\/scr-\d+$/))
  })

  it('exclusively expands each selected stage and keeps the member’s stage marked', () => {
    render(<PipelineView />)

    const nav = screen.getByRole('navigation', { name: 'Stages' })
    const cards = within(nav).getAllByRole('button')
    expect(cards).toHaveLength(4)
    expect(cards[0]).toHaveAttribute('aria-current', 'step')
    expect(cards[0]).toHaveAttribute('aria-expanded', 'true')
    const stills = within(nav).getAllByTestId('character-still-mock')
    expect(stills).toHaveLength(4)
    expect(stills.map((el) => el.getAttribute('data-shot'))).toEqual(['stage', 'stage', 'stage', 'stage'])
    expect(stills.map((el) => el.getAttribute('data-px'))).toEqual(['512', '512', '512', '512'])
    expect(stills.map((el) => el.getAttribute('data-stage'))).toEqual(['1', '2', '3', '4'])
    expect(stills.map((el) => el.getAttribute('data-seed'))).toEqual([
      'member-seed', 'member-seed', 'member-seed', 'member-seed',
    ])
    expect(renderedStills.slice(0, 4).map((s) => s.config?.race)).toEqual(['crab', 'crab', 'crab', 'crab'])
    expect(renderedStills.slice(0, 4).map((s) => s.config?.shellColor)).toEqual(['cobalt', 'cobalt', 'cobalt', 'cobalt'])
    expect(renderedStills.slice(0, 4).every((s) => (s.config?.equipment as { head?: { visualKey?: string } } | undefined)?.head?.visualKey === 'creator-crown')).toBe(true)

    for (const index of [1, 3, 2, 0]) {
      fireEvent.click(cards[index])
      expect(within(nav).getAllByRole('button', { expanded: true })).toEqual([cards[index]])
      expect(document.querySelectorAll('#pipeline-stage-details > section')).toHaveLength(1)
      expect(document.getElementById(`stage-${index + 1}`)).toBeInTheDocument()
      expect(cards[index]).toHaveAttribute('aria-controls', 'pipeline-stage-details')
      expect(cards[0]).toHaveAttribute('aria-current', 'step')
      expect(within(nav).getByText(/Yours/)).toBeInTheDocument()
      fireEvent.click(cards[index])
      expect(cards[index]).toHaveAttribute('aria-expanded', 'true')
    }
  })

  it('follows loaded progression until the member chooses a stage', () => {
    alignment.progression = calculateProgression(0)
    const { rerender } = render(<PipelineView />)
    alignment.progression = calculateProgression(18000)
    rerender(<PipelineView />)
    expect(screen.getByRole('button', { name: /Stage 3/ })).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByRole('button', { name: /Stage 2/ }))
    alignment.progression = calculateProgression(120000)
    rerender(<PipelineView />)
    expect(screen.getByRole('button', { name: /Stage 2/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /Stage 4/ })).toHaveAttribute('aria-current', 'step')
    expect(document.getElementById('stage-4')).not.toBeInTheDocument()
  })

  it('opens the current stage again when the page is reopened', () => {
    const { unmount } = render(<PipelineView />)
    fireEvent.click(screen.getByRole('button', { name: /Stage 3/ }))
    unmount()
    render(<PipelineView />)
    expect(screen.getByRole('button', { name: /Stage 1/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('says so at the last clearance', () => {
    alignment.progression = calculateProgression(120000)
    render(<PipelineView />)

    expect(screen.getByText('This is the last clearance.')).toBeInTheDocument()
    expect(document.getElementById('clearance-C-3')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: /Stage 4/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('shows loading placeholders while a signed-in member profile is still unknown', () => {
    profileState.profile = undefined
    profileState.isLoading = true
    render(<PipelineView />)

    expect(screen.queryAllByTestId('character-still-mock')).toHaveLength(0)
    expect(screen.getAllByTestId('stage-character-loading')).toHaveLength(4)
  })

  it('uses the stable fallback character for a guest with no draft', () => {
    sessionState.userId = null
    sessionState.isGuest = true
    profileState.profile = null
    render(<PipelineView />)

    const stills = screen.getAllByTestId('character-still-mock')
    expect(stills).toHaveLength(4)
    expect(stills.map((el) => el.getAttribute('data-stage'))).toEqual(['1', '2', '3', '4'])
    expect(stills.every((el) => el.getAttribute('data-seed') === DEFAULT_STAGE_CHARACTER.seed)).toBe(true)
  })

  it('uses a guest draft from localStorage when one exists', () => {
    sessionState.userId = null
    sessionState.isGuest = true
    profileState.profile = null
    window.localStorage.setItem(
      GUEST_CHARACTER_CONFIG_KEY,
      JSON.stringify({ style: 'critters', seed: 'guest-draft-seed', race: 'crab', shellColor: 'jade' }),
    )
    window.localStorage.setItem(GUEST_CHARACTER_GEAR_KEY, JSON.stringify([]))
    render(<PipelineView />)

    const stills = screen.getAllByTestId('character-still-mock')
    expect(stills).toHaveLength(4)
    expect(stills.every((el) => el.getAttribute('data-seed') === 'guest-draft-seed')).toBe(true)
    expect(renderedStills.slice(0, 4).every((s) => s.config?.race === 'crab' && s.config?.shellColor === 'jade')).toBe(true)
  })
})
