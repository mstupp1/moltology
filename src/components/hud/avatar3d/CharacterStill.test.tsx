import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestStill3D = vi.hoisted(() => vi.fn())
const readyStill3D = vi.hoisted(() => vi.fn())
const forgetStoredStill = vi.hoisted(() => vi.fn())
vi.mock('@/lib/avatar3d-portrait-queue', () => ({ requestStill3D, readyStill3D, forgetStoredStill }))

import { set3DSupportForTests } from '@/lib/avatar3d-support'
import { CharacterStill } from './CharacterStill'

const config = { style: 'critters' as const, seed: 'stored-test', race: 'crab' as const }

describe('CharacterStill', () => {
  beforeEach(() => {
    set3DSupportForTests(true)
    requestStill3D.mockReset()
    readyStill3D.mockReset()
    forgetStoredStill.mockReset()
    requestStill3D.mockResolvedValue('data:image/webp;base64,3D')
  })

  it('renders stored CDN portraits at full opacity immediately without a pulse loader', () => {
    readyStill3D.mockReturnValue('/media/avatars/v31/abc123.webp')
    render(<CharacterStill config={config} px={128} alt="Member" eager />)
    const img = screen.getByTestId('character-still')
    expect(img).toHaveAttribute('src', '/media/avatars/v31/abc123.webp')
    expect(img).toHaveAttribute('loading', 'eager')
    expect(img).toHaveAttribute('fetchpriority', 'high')
    expect(img.className).toContain('opacity-100')
    expect(screen.queryByTestId('character-still-loading')).toBeNull()
  })

  it('forgets a broken stored portrait and retries through 3D rendering', () => {
    readyStill3D.mockReturnValueOnce('/media/avatars/v31/broken.webp').mockReturnValue(null)
    render(<CharacterStill config={config} px={128} alt="Member" />)
    const img = screen.getByTestId('character-still')
    fireEvent.error(img)
    expect(forgetStoredStill).toHaveBeenCalledWith('/media/avatars/v31/broken.webp')
  })
})
