import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestStill3D = vi.hoisted(() => vi.fn())
vi.mock('@/lib/avatar3d-portrait-queue', () => ({ requestStill3D, readyStill3D: () => null }))

import { gearIconUrl } from '@/lib/avatar-still'
import { resetBrokenGearIconsForTests } from '@/lib/avatar3d-gear-icon'
import { set3DSupportForTests } from '@/lib/avatar3d-support'
import { GearIcon } from './GearIcon'

describe('GearIcon', () => {
  beforeEach(() => {
    resetBrokenGearIconsForTests()
    set3DSupportForTests(true)
    requestStill3D.mockReset()
    requestStill3D.mockResolvedValue('data:image/webp;base64,3D')
  })

  it('renders the pre-rendered CDN WebP directly without invoking browser 3D', () => {
    render(<GearIcon appearanceKey="creator-crown" alt="Crown" eager />)
    const img = screen.getByRole('img', { name: 'Crown' })
    expect(img).toHaveAttribute('src', gearIconUrl('creator-crown'))
    expect(img).toHaveAttribute('loading', 'eager')
    expect(img).toHaveAttribute('fetchpriority', 'high')
    expect(requestStill3D).not.toHaveBeenCalled()
  })

  it('falls back to lazy loading when eager is false', () => {
    render(<GearIcon appearanceKey="creator-crown" alt="Crown" />)
    const img = screen.getByRole('img', { name: 'Crown' })
    expect(img).toHaveAttribute('loading', 'lazy')
  })

  it('falls back to 3D rendering when the static icon fails to load, and remembers the broken URL', () => {
    const { rerender } = render(<GearIcon appearanceKey="creator-crown" alt="Crown" />)
    const img = screen.getByRole('img', { name: 'Crown' })
    fireEvent.error(img)
    expect(requestStill3D).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('character-still-loading')).toBeInTheDocument()

    // A subsequent mount skips the broken static URL and uses 3D immediately.
    rerender(<GearIcon key="second" appearanceKey="creator-crown" alt="Crown" />)
    expect(screen.queryByRole('img', { name: 'Crown' })).toBeNull()
  })

  it('renders fallback for unknown appearance keys', () => {
    render(<GearIcon appearanceKey="nonexistent-gear" fallback={<span data-testid="missing" />} />)
    expect(screen.getByTestId('missing')).toBeInTheDocument()
  })
})
