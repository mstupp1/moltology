import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OracleCoreGlyph } from './OracleCoreGlyph'

describe('OracleCoreGlyph dim', () => {
  it('is lit by default', () => {
    render(<OracleCoreGlyph size={46} />)
    const glyph = screen.getByTestId('oracle-core-glyph')
    expect(glyph).not.toHaveAttribute('data-dimmed')
  })

  it('dims while open and stays full-sized without draining', () => {
    const { rerender } = render(<OracleCoreGlyph size={46} dimmed />)
    const glyph = screen.getByTestId('oracle-core-glyph')
    expect(glyph).toHaveAttribute('data-dimmed', 'true')
    expect(glyph).not.toHaveAttribute('data-drain')

    rerender(<OracleCoreGlyph size={46} />)
    expect(glyph).not.toHaveAttribute('data-dimmed')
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
})
