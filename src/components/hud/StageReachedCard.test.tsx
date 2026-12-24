import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOBSTER_AVATAR_STYLE, type LobsterAvatarConfig } from '@/lib/lobster-avatar'
import { StageReachedCard } from './StageReachedCard'

const live = vi.hoisted(() => ({
  support: true as boolean | null,
  stage: Object.fromEntries(['molt', 'unlockSound', 'setLook', 'setSpin', 'setActive', 'focus', 'resetView', 'resize', 'react', 'dispose'].map((name) => [name, vi.fn()])),
}))
vi.mock('@/lib/avatar3d', () => ({ createStage: () => live.stage }))
vi.mock('@/hooks/useAvatar3D', () => ({ useAvatar3D: () => live.support }))

const config = { style: LOBSTER_AVATAR_STYLE, seed: 'member-1' } as LobsterAvatarConfig
const onClose = vi.fn()
const onSeeProgress = vi.fn()
const card = (saved: LobsterAvatarConfig | null | undefined = config) => (
  <StageReachedCard stageNum={2} config={saved} portrait={<i data-testid="portrait" />} onClose={onClose} onSeeProgress={onSeeProgress} />
)
const named = () => screen.getByTestId('stage-reached-name').getAttribute('data-shown')
const plays = () => live.stage.molt.mock.calls as [undefined, { silent: boolean; into: { stage: number }; onDone: () => void }][]
const finish = () => act(() => plays().at(-1)![1].onDone())
const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }))

describe('StageReachedCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    live.support = true
    const Watcher = class { observe() {} disconnect() {} unobserve() {} }
    vi.stubGlobal('ResizeObserver', Watcher)
    vi.stubGlobal('IntersectionObserver', Watcher)
    motion(false)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('molts silently, then names the stage and offers to watch again with sound', async () => {
    render(card())
    await waitFor(() => expect(plays()).toHaveLength(1))
    expect(plays()[0][1].silent).toBe(true)
    // The old look steps in; the stage being celebrated climbs out, whatever the saved copy says.
    expect(live.stage.setLook.mock.calls[0][0].stage).toBe(1)
    expect(plays()[0][1].into.stage).toBe(2)
    expect(live.stage.unlockSound).not.toHaveBeenCalled()
    expect(named()).toBe('false')
    const again = screen.getByText('Watch again').closest('button')!
    expect(again).toHaveClass('invisible')

    finish()
    expect(named()).toBe('true')
    expect(again).not.toHaveClass('invisible')

    fireEvent.click(again)
    fireEvent.click(again)
    expect(live.stage.unlockSound).toHaveBeenCalledOnce()
    await waitFor(() => expect(plays()).toHaveLength(2))
    expect(plays()[1][1].silent).toBe(false)
    // Mid-replay the name stays and another press does nothing.
    expect(named()).toBe('true')
    expect(again).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(again)
    expect(live.stage.unlockSound).toHaveBeenCalledOnce()
    finish()
    expect(again).not.toHaveAttribute('aria-disabled')
  })

  it('can be left while the molt is playing', async () => {
    const view = render(card())
    await waitFor(() => expect(plays()).toHaveLength(1))
    const progress = screen.getByRole('button', { name: 'See your progress' })
    expect(progress).toHaveFocus()
    fireEvent.click(progress)
    expect(onSeeProgress).toHaveBeenCalledOnce()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    view.unmount()
    expect(live.stage.dispose).toHaveBeenCalled()
  })

  it.each([['no 3D', false, config], ['no character', true, null]] as const)('shows the portrait and the name at once with %s', (_, support, saved) => {
    live.support = support
    render(card(saved))
    expect(screen.getByTestId('portrait')).toBeInTheDocument()
    expect(named()).toBe('true')
    expect(screen.queryByText('Watch again')).not.toBeInTheDocument()
  })

  it('waits for the character to load before deciding', async () => {
    const view = render(card(undefined))
    expect(screen.queryByTestId('portrait')).not.toBeInTheDocument()
    expect(screen.getByTestId('stage-reached')).toHaveAttribute('data-state', 'loading')
    view.rerender(card())
    await waitFor(() => expect(plays()).toHaveLength(1))
  })

  it('has nothing to watch again when motion is reduced', async () => {
    motion(true)
    render(card())
    await waitFor(() => expect(plays()).toHaveLength(1))
    finish()
    expect(named()).toBe('true')
    expect(screen.queryByText('Watch again')).not.toBeInTheDocument()
  })
})
