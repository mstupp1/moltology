import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('./LobsterAvatarFullBody', () => ({
  LobsterAvatarFullBody: ({ alt, paused, config }: { alt: string; paused?: boolean; config: { seed: string } }) =>
    <div data-testid="full-body" data-paused={paused} data-seed={config.seed}>{alt}</div>,
}))
vi.mock('./LobsterAvatarPortrait', () => ({ LobsterAvatarPortrait: () => null }))
vi.mock('@/hooks/useAvatar3D', () => ({ useAvatar3D: () => true }))

import { CharacterOverlay } from './CharacterOverlay'
import { AvatarCreatorPreview } from './avatar/AvatarCreatorPreview'

const config = { seed: 'overlay-test' } as never

describe('CharacterOverlay', () => {
  it('shows the full character in a dialog and closes on Escape, the button or a tap outside', async () => {
    const onClose = vi.fn()
    render(<CharacterOverlay isOpen onClose={onClose} config={config} name="Horatio" />)
    await act(async () => new Promise((r) => setTimeout(r, 0)))
    expect(screen.getByRole('dialog', { name: "Horatio's character" })).toBeTruthy()
    expect(screen.getByTestId('full-body').textContent).toBe("Horatio's character")
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByTestId('character-overlay'))
    expect(onClose).toHaveBeenCalledTimes(3)
    // A tap on the character itself does not close it.
    fireEvent.click(screen.getByTestId('full-body'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('renders nothing while closed', () => {
    render(<CharacterOverlay isOpen={false} onClose={() => {}} config={config} name="Horatio" />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('expands the current draft, pausing and resuming the original view in place', async () => {
    render(<AvatarCreatorPreview config={config} expandable />)
    const preview = screen.getByTestId('full-body')
    const expand = screen.getByRole('button', { name: 'Expand view' })
    expand.focus()
    fireEvent.click(expand)
    const panel = await screen.findByRole('dialog', { name: 'Your character' })
    expect(within(panel).getByTestId('full-body')).toHaveAttribute('data-seed', 'overlay-test')
    expect(preview).toHaveAttribute('data-paused', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(preview).toHaveAttribute('data-paused', 'false')
    expect(expand).toHaveFocus()
  })
})
