import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OracleCoreGlyph } from './OracleCoreGlyph'

describe('OracleCoreGlyph drain and dim', () => {
  it('is lit by default', () => {
    render(<OracleCoreGlyph size={46} />)
    const glyph = screen.getByTestId('oracle-core-glyph')
    expect(glyph).not.toHaveAttribute('data-drain')
    expect(glyph).not.toHaveAttribute('data-dimmed')
  })

  it('dims while open, drains in core view, and refills back to dimmed', () => {
    const { rerender } = render(<OracleCoreGlyph size={46} dimmed />)
    const glyph = screen.getByTestId('oracle-core-glyph')
    expect(glyph).toHaveAttribute('data-dimmed', 'true')

    rerender(<OracleCoreGlyph size={46} dimmed drained />)
    expect(glyph).toHaveAttribute('data-drain', 'drained')
    expect(glyph).not.toHaveAttribute('data-dimmed')

    rerender(<OracleCoreGlyph size={46} dimmed />)
    expect(glyph).not.toHaveAttribute('data-drain')
    expect(glyph).toHaveAttribute('data-dimmed', 'true')
  })

  it('shares the full-size artwork during loading and WebGL fallback', () => {
    const { rerender } = render(<OracleCoreGlyph size={240} fullSize quiet />)
    const glyph = screen.getByTestId('oracle-core-glyph')
    expect(glyph).toHaveAttribute('data-full-size', 'true')
    expect(glyph).toHaveAttribute('data-quiet', 'true')
    rerender(<OracleCoreGlyph size={240} fullSize />)
    expect(glyph).toHaveAttribute('data-full-size', 'true')
    expect(glyph).not.toHaveAttribute('data-quiet')
    expect(glyph.querySelector('canvas')).toBeNull()
  })

  it('starts drained without a refill when mounted in core view', () => {
    render(<OracleCoreGlyph size={46} drained />)
    expect(screen.getByTestId('oracle-core-glyph')).toHaveAttribute('data-drain', 'drained')
  })
})
