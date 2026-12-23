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

  it('shows any stage, and molts from it into the next', async () => {
    stage.molt.mockClear()
    render(<Avatar3DLab />)
    await waitFor(() => expect(stage.setLook).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: '3. Exoshell Born' }))
    expect(stage.setLook.mock.lastCall![0].stage).toBe(3)
    fireEvent.click(screen.getByRole('button', { name: 'Molt into Full Carcinization' }))
    expect(stage.molt.mock.lastCall![1].into.stage).toBe(4)
    fireEvent.click(screen.getByRole('button', { name: '4. Full Carcinization' }))
    expect(screen.getByRole('button', { name: 'Molt' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Original' }))
    expect(stage.setLook.mock.lastCall![0].stage).toBeUndefined()
  })
})
