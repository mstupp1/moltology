import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { SUPPORT_PAGE_COPY } from '@/lib/support-tickets'
import SupportPortalView from './SupportPortalView'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

vi.mock('./SupportTicketForm', () => ({
  default: () => <div data-testid="support-ticket-form-stub" />,
}))

const LORE = /neural|telemetry|benthic|steward|carapace|chassis|\bpressure\b|critical breach|transmit|dispatch/i

describe('SupportPortalView chrome', () => {
  it('leads with the contact form and links to the changelog', () => {
    render(<SupportPortalView changelogs={[]} />)

    expect(screen.getByRole('heading', { level: 1, name: SUPPORT_PAGE_COPY.contactTitle })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: SUPPORT_PAGE_COPY.changelogLink })).toHaveAttribute('href', '/changelog')
    expect(within(screen.getByRole('region', { name: SUPPORT_PAGE_COPY.contactTitle })).getByTestId('support-ticket-form-stub')).toBeInTheDocument()
    expect(screen.queryByText(LORE)).not.toBeInTheDocument()
  })

  it('keeps the tip jar beside the form', () => {
    render(<SupportPortalView changelogs={[]} />)

    const tipLink = within(screen.getByRole('region', { name: 'Tip jar' })).getByRole('link', { name: /buy us a coffee/i })
    expect(tipLink).toHaveAttribute('href', 'https://buymeacoffee.com/moltology')
    expect(tipLink).toHaveAttribute('target', '_blank')
  })

  it('lists the three latest updates beside the form', () => {
    const entry = (n: number) => ({
      version: `1.0.${n}`, title: `Update ${n}`, summary: 's', content: 'c', category: 'Feature',
      tags: [], releasedAt: `2026-11-0${n}T12:00:00Z`, slug: `u-${n}`,
    })
    render(<SupportPortalView changelogs={[entry(1), entry(4), entry(2), entry(3)]} />)

    expect(screen.getByText('Update 4')).toBeInTheDocument()
    expect(screen.getByText('Update 2')).toBeInTheDocument()
    expect(screen.queryByText('Update 1')).not.toBeInTheDocument()
  })
})
