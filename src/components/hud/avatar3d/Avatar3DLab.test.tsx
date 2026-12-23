import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Avatar3DLab } from './Avatar3DLab'

const stage = vi.hoisted(() => Object.fromEntries(['molt', 'clearMolt', 'setLook', 'setSpin', 'setActive', 'focus', 'resetView', 'resize', 'react', 'dispose'].map((name) => [name, vi.fn()])))
const createStage = vi.hoisted(() => vi.fn())
vi.mock('@/lib/avatar3d', () => ({ createStage }))

describe('Avatar3DLab', () => {
  beforeEach(() => {
    const Watcher = class { observe() {} disconnect() {} unobserve() {} }
    vi.stubGlobal('ResizeObserver', Watcher)
    vi.stubGlobal('IntersectionObserver', Watcher)
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    createStage.mockReturnValue(stage)
  })

  it('plays the molt on the live stage and puts the shell away', async () => {
    render(<Avatar3DLab />)
    await waitFor(() => expect(stage.setLook).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Molt' }))
    expect(stage.molt).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Put the shell away' }))
    expect(stage.clearMolt).toHaveBeenCalledOnce()
  })
})
