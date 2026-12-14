import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { AIChatPanel } from './AIChatPanel'
import * as viewport from '@/hooks/useChatViewport'
import { useOracleUsage } from '@/hooks/useOracleUsage'
import { buildOracleUsageSnapshot } from '@/lib/ai/usage-limits'
import { authClient } from '@/lib/auth-client'

// Starter chips rotate daily; pin the old fixed set so these tests stay about the panel.
vi.mock('@/lib/oracle-starter-prompts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/oracle-starter-prompts')>()
  const fixed = ['what-is-moltology', 'start-moltmaxxing', 'melt-vs-molt', 'top-posts-today']
  return {
    ...actual,
    pickStarterChips: () => fixed.map((id) => actual.STARTER_PROMPTS.find((p) => p.id === id)!),
  }
})


vi.mock('@/hooks/useOracleUsage', () => ({
  useOracleUsage: vi.fn(() => ({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })),
}))

// Mock scrollIntoView for test environment
window.HTMLElement.prototype.scrollIntoView = vi.fn()

// Mock router Link used by skill badges in both Core and Conversation views
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    Link: ({ children, to, ...props }: any) => (
      <a href={String(to)} {...props}>
        {children}
      </a>
    ),
  }
})

// Mock authClient
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(() => ({ data: null, isPending: false })),
  },
}))

vi.mock('@/lib/jwt', () => ({
  getAuthJWTToken: vi.fn().mockResolvedValue('mock-jwt'),
}))

vi.mock('@/lib/ai/stream-oracle-chat-client', () => ({
  streamOracleChat: vi.fn().mockImplementation(async ({ userId, onChunk, onThreadId }) => {
    if (!userId) {
      const text =
        "You're browsing as a guest. Create a free account to unlock full answers."
      onChunk?.(text)
      return { text, threadId: null, isGuest: true }
    }
    const text = 'The Synaptic Oracle analyzes your telemetry: Stage 3 Exoshell requires complete chitin hardening.'
    onChunk?.(text)
    const threadId = 'thread-123'
    onThreadId?.(threadId)
    return { text, threadId }
  }),
}))

// Mock server API functions used by component
vi.mock('@/lib/server/api', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    getAIMessagesFn: vi.fn().mockResolvedValue([]),
    getAIThreadsFn: vi.fn().mockResolvedValue([]),
    getUserProfileFn: vi.fn().mockResolvedValue({ role: 'user' }),
    getOracleChatSettingsFn: vi.fn().mockResolvedValue({ personality: 'balanced', customInstructions: '', autoPick: true }),
    saveOracleChatSettingsFn: vi.fn(),
    getOracleCardsFn: vi.fn().mockResolvedValue({ forum: [], news: [], changelog: [], academy: [], codex: [] }),
  }
})

describe('AIChatPanel Guest Mode Gating', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
  })

  it('keeps the draft editable and prevents sending when usage is blocked', async () => {
    const now = new Date()
    const snapshot = buildOracleUsageSnapshot(Array.from({ length: 15 }, () => now), false, now)
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot, unavailable: false, blocked: true, refresh: vi.fn() })
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    render(<AIChatPanel userId="member" />)
    const message = screen.getByRole('textbox', { name: 'Message' })
    fireEvent.change(message, { target: { value: 'Keep my draft' } })
    fireEvent.keyDown(message, { key: 'Enter' })
    expect(message).toHaveValue('Keep my draft')
    expect(message).toBeEnabled()
    expect(streamOracleChat).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Usage' }))
    expect(screen.getByText('0 of 15 remaining · Past 5 hours')).toBeInTheDocument()
  })

  it.each([
    { phone: false, threadId: null }, { phone: true, threadId: null },
    { phone: false, threadId: 'existing' }, { phone: true, threadId: 'existing' },
  ])('toggles usage beside Settings in Chats: %j', async ({ phone, threadId }) => {
    const phoneSpy = vi.spyOn(viewport, 'useIsPhone').mockReturnValue(phone)
    const snapshot = buildOracleUsageSnapshot([], false)
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot, unavailable: false, blocked: false, refresh: vi.fn() })
    try {
      render(<AIChatPanel userId="member" threadId={threadId} />)
      expect(await screen.findByRole('textbox', { name: 'Message' })).toBeInTheDocument()
      expect(screen.queryByRole('meter')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
      const usageButton = screen.getByRole('button', { name: 'Usage' })
      expect(usageButton).toHaveAttribute('aria-expanded', 'false')
      const settingsButton = screen.getByRole('button', { name: 'Oracle settings' })
      expect(settingsButton).toHaveAttribute('aria-haspopup', 'dialog')
      expect(settingsButton.compareDocumentPosition(usageButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      fireEvent.click(usageButton)
      expect(usageButton).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('region', { name: 'Usage' })).toHaveAttribute('aria-label', 'Usage')
      expect(screen.getAllByRole('meter')).toHaveLength(2)
      expect(screen.getByText('15 of 15 remaining · Past 5 hours')).toBeInTheDocument()
      fireEvent.click(usageButton)
      expect(usageButton).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('meter')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Oracle settings' })).toBeInTheDocument()
    } finally { phoneSpy.mockRestore() }
  })

  it('restores the draft when the server rejects a stale allowance', async () => {
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    vi.mocked(streamOracleChat).mockRejectedValueOnce(Object.assign(new Error('5-hour limit reached.'), { status: 429 }))
    render(<AIChatPanel userId="member" />)
    const message = screen.getByRole('textbox', { name: 'Message' })
    fireEvent.change(message, { target: { value: 'Save this question' } })
    fireEvent.keyDown(message, { key: 'Enter' })
    await waitFor(() => expect(message).toHaveValue('Save this question'))
    expect(vi.mocked(useOracleUsage).mock.results[0].value.refresh).toHaveBeenCalled()
  })

  it('does not show usage to guests', () => {
    render(<AIChatPanel userId={null} />)
    expect(screen.queryByRole('button', { name: 'Usage' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
    expect(screen.queryByRole('button', { name: 'Oracle settings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Usage' })).not.toBeInTheDocument()
  })

  it('renders guest mode new chat screen on initial load with no canned messages', () => {
    render(<AIChatPanel userId={null} />)

    expect(screen.getByTestId('synaptic-entity-hud')).toBeInTheDocument()
    expect(screen.queryByText(/Welcome! I am the/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Welcome back!/i)).not.toBeInTheDocument()
    expect(screen.getByText(/Guests get 5 messages a day/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign up/i })).toBeInTheDocument()
  })

  it('renders authenticated new chat screen without guest CTA or canned message when userId is provided', async () => {
    render(<AIChatPanel userId="usr_valid_user" />)

    expect(screen.getByTestId('synaptic-entity-hud')).toBeInTheDocument()
    expect(screen.queryByText(/Welcome! I am the/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Welcome back!/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Guests get 5 messages a day/i)).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Ask Synaptic Oracle.../i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Select model/i })).toBeInTheDocument()
  })

  it('shows model choices for admin users', async () => {
    const { getUserProfileFn } = await import('@/lib/server/api')
    ;(getUserProfileFn as any).mockResolvedValueOnce({ role: 'admin' })

    render(
      <AIChatPanel
        userId="usr_admin"
        user={{ email: 'admin@example.com', role: 'admin' }}
      />
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Select model/i })).toBeInTheDocument()
    })
  })

  it('reveals model names for profile admins and hides them after sign-out', async () => {
    const { getUserProfileFn } = await import('@/lib/server/api')
    vi.mocked(getUserProfileFn).mockResolvedValueOnce({ role: 'admin' } as any)
    const { rerender } = render(<AIChatPanel userId="admin" />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Select model' }), { key: 'Enter' })
    expect(await screen.findByText('DeepSeek V4.1 Flash 1017')).toBeInTheDocument()
    expect(screen.getByText('Claude Haiku 5.5')).toBeInTheDocument()
    rerender(<AIChatPanel userId={null} />)
    await waitFor(() => expect(screen.queryByText('Claude Haiku 5.5')).not.toBeInTheDocument())
  })

  it('defaults MAX members to DeepSeek and resets the choice after sign-out', async () => {
    const snapshot = buildOracleUsageSnapshot([], true)
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot, unavailable: false, blocked: false, refresh: vi.fn() })
    const { rerender } = render(<AIChatPanel userId="usr_max" />)
    expect(screen.getByRole('button', { name: /Select model/i })).toHaveTextContent('Oracle MAX')
    fireEvent.keyDown(screen.getByRole('button', { name: /Select model/i }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Oracle MAX' }))
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Select model/i })).toHaveTextContent('Oracle MAX')
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
    rerender(<AIChatPanel userId={null} />)
    expect(screen.getByRole('button', { name: /Select model/i })).toHaveTextContent('Oracle Lite')
    fireEvent.keyDown(screen.getByRole('button', { name: /Select model/i }), { key: 'Enter' })
    expect(await screen.findByRole('menuitemradio', { name: /Oracle MAX/i })).toHaveAttribute('aria-disabled', 'true')
    expect(await screen.findByRole('menuitemradio', { name: 'Oracle Lite' })).toHaveAttribute('aria-checked', 'true')
  })

  it('submits a shortcut in guest mode and ensures conversation starts with user message and no canned message before it', async () => {
    render(<AIChatPanel userId={null} />)

    const shortcutBtn = screen.getByRole('button', { name: /what is moltology/i })
    fireEvent.click(shortcutBtn)

    await waitFor(() => {
      expect(
        screen.getByText(/You're browsing as a guest/i)
      ).toBeInTheDocument()
    })

    // User message is present
    expect(screen.getByText('What is Moltology and why should I molt?')).toBeInTheDocument()

    // No canned welcome message before user message
    expect(screen.queryByText(/Welcome! I am the/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Welcome back!/i)).not.toBeInTheDocument()

    // In-message CTA card appears on assistant responses
    expect(screen.getAllByText(/Sign up free to save this chat/i).length).toBeGreaterThan(0)
    const accountButtons = screen.getAllByRole('button', { name: /Sign Up/i })
    expect(accountButtons.length).toBeGreaterThan(0)
  })

  it('opens AuthModal when clicking initial in-message sign up button in guest mode', async () => {
    render(<AIChatPanel userId={null} />)

    const initialSignUpBtn = screen.getByRole('button', { name: /Sign Up/i })
    fireEvent.click(initialSignUpBtn)

    await waitFor(() => {
      expect(screen.getAllByText(/Create Account/i).length).toBeGreaterThan(0)
    })
  })

  it('resets conversation directly from the header New chat button', async () => {
    render(<AIChatPanel userId="usr_valid_user" />)

    const shortcutBtn = screen.getByRole('button', { name: /what is moltology/i })
    fireEvent.click(shortcutBtn)

    await waitFor(() => {
      expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    })

    // Verify user message is present
    expect(screen.getByText('What is Moltology and why should I molt?')).toBeInTheDocument()
    expect(screen.queryByText(/Welcome! I am the/i)).not.toBeInTheDocument()

    const newChatBtn = screen.getByRole('button', { name: /^New Chat$/i })
    expect(newChatBtn).toBeInTheDocument()
    fireEvent.click(newChatBtn)

    await waitFor(() => {
      expect(screen.queryByText(/Stage 3 Exoshell requires complete chitin hardening/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/What is Moltology and why should I molt?/i)).not.toBeInTheDocument()
      expect(screen.getByPlaceholderText(/Ask Synaptic Oracle.../i)).toBeInTheDocument()
    })
  })

  it('has no background watermark logo', () => {
    const { container } = render(<AIChatPanel userId="usr_valid_user" />)
    expect(container.querySelector('svg.grayscale')).toBeNull()
  })

  it('does not render the extra moltology logo emblem in the top left header', () => {
    const { container } = render(<AIChatPanel userId="usr_valid_user" />)
    const header = container.querySelector('.border-b')
    expect(header).toBeInTheDocument()
    const headerLogo = header?.querySelector('svg path[fill-rule="evenodd"]')
    expect(headerLogo).toBeNull()
    expect(screen.queryByText('SYNAPTIC ORACLE')).toBeNull()
  })
})

describe('AIChatPanel designation refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
  })

  it('refetches the member profile when member-handle-changed fires', async () => {
    const { getUserProfileFn } = await import('@/lib/server/api')
    ;(getUserProfileFn as any)
      .mockResolvedValueOnce({ role: 'user', handle: null, larvaId: '7' })
      .mockResolvedValueOnce({ role: 'user', handle: 'claimed-name', larvaId: '7' })

    render(<AIChatPanel userId="usr_valid_user" />)

    await waitFor(() => {
      expect(getUserProfileFn).toHaveBeenCalledTimes(1)
    })

    window.dispatchEvent(new CustomEvent('member-handle-changed'))

    await waitFor(() => {
      expect(getUserProfileFn).toHaveBeenCalledTimes(2)
    })
  })
})

describe('AIChatPanel Chats List Panel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows an icon-only New chat beside Open chats and hides it while chats are expanded', () => {
    render(<AIChatPanel userId="usr_valid_user" />)
    const chatsBtn = screen.getByRole('button', { name: /(Open|Collapse) chats/i })
    expect(chatsBtn).toBeInTheDocument()
    expect(chatsBtn).toHaveAttribute('title', 'Open chats')
    const newChatBtn = screen.getByRole('button', { name: 'New chat' })
    expect(chatsBtn.nextElementSibling).toBe(newChatBtn)
    expect(newChatBtn).toHaveTextContent('')
    expect(newChatBtn).toHaveAttribute('title', 'New chat (Ctrl+Shift+O)')
    fireEvent.click(chatsBtn)
    expect(screen.queryByRole('button', { name: 'New chat' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New Chat' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse chats' }))
    expect(screen.getByRole('button', { name: 'New chat' })).toBeInTheDocument()
  })

  it('shows an always-on search row that filters chats and handles Escape before collapsing', async () => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    vi.mocked(getAIThreadsFn).mockResolvedValue([
      { id: 'alpha', title: 'Alpha briefing' },
      { id: 'bravo', title: 'Bravo notes' },
    ] as any)
    const onClose = vi.fn()
    render(<AIChatPanel userId="member" closeOnEscape onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
    const collapse = screen.getByRole('button', { name: 'Collapse chats' })
    expect(collapse).toHaveFocus()
    expect(collapse).toHaveAttribute('aria-controls', screen.getByTestId('oracle-chats-panel').id)
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Search chats' })).not.toBeInTheDocument()

    const row = screen.getByTestId('oracle-chats-search-row')
    const search = within(row).getByRole('searchbox', { name: 'Search chats' })
    expect(search).toHaveAttribute('placeholder', 'Search')
    expect(within(row).getByRole('button', { name: 'New Chat' })).toBeInTheDocument()
    search.focus()
    await screen.findByText('Bravo notes')
    fireEvent.change(search, { target: { value: 'Alpha' } })
    expect(screen.getByText('Alpha briefing')).toBeInTheDocument()
    expect(screen.queryByText('Bravo notes')).not.toBeInTheDocument()

    fireEvent.keyDown(search, { key: 'Escape' })
    expect(search).toHaveValue('')
    expect(search).toHaveFocus()
    expect(screen.getByText('Bravo notes')).toBeInTheDocument()
    expect(screen.getByTestId('oracle-chats-panel')).not.toHaveAttribute('aria-hidden', 'true')
    fireEvent.keyDown(search, { key: 'Escape' })
    const exitingPanel = screen.getByTestId('oracle-chats-panel')
    expect(exitingPanel).toHaveAttribute('aria-hidden', 'true')
    expect(exitingPanel).toHaveAttribute('inert')
    await waitFor(() => expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Open chats' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows a no-match note and restores focus after collapse', async () => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    vi.mocked(getAIThreadsFn).mockResolvedValue([{ id: 'alpha', title: 'Alpha briefing' }] as any)
    render(<AIChatPanel userId="member" />)
    fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
    await screen.findByText('Alpha briefing')
    const search = screen.getByRole('searchbox', { name: 'Search chats' })
    fireEvent.change(search, { target: { value: 'missing' } })
    expect(screen.getByText('No chats match "missing".')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: '' } })
    expect(screen.getByText('Alpha briefing')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse chats' }))
    expect(screen.getByRole('button', { name: 'Open chats' })).toHaveFocus()
  })

  it('opens a full-width list panel on a narrow viewport, not a small anchored menu', async () => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-1', title: 'First Carcinization Consultation', createdAt: new Date() },
      { id: 'thread-2', title: 'Deep Trench Strategy', createdAt: new Date() },
    ])

    render(<AIChatPanel userId="usr_valid_user" isCompact />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    const panel = await screen.findByTestId('oracle-chats-panel')
    expect(panel).toHaveAttribute('data-chats-layout', 'takeover')
    expect(panel).toHaveAttribute('aria-label', 'Chats')
    expect(panel.className).toMatch(/w-full/)
    expect(panel.className).toMatch(/flex-1/)
    expect(panel.className).not.toMatch(/absolute/)
    expect(panel.className).not.toMatch(/w-56/)
    expect(panel.className).not.toMatch(/max-h-\[48%\]/)
    expect(screen.getByText('Synaptic Oracle')).toBeInTheDocument()
    expect(screen.getByText('First Carcinization Consultation')).toBeInTheDocument()
    expect(screen.getByText('Deep Trench Strategy')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Back to conversation/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Close Chats$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start a new chat' })).toBeNull()
    expect(screen.getByRole('button', { name: /^New Chat$/i })).toBeInTheDocument()
  })

  it('keeps the chats menu free of retention text and blocks starting chat 51', async () => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    const threads = Array.from({ length: 50 }, (_, index) => ({
      id: `thread-${index}`,
      title: `Chat ${index + 1}`,
      archivedAt: index === 0 ? new Date().toISOString() : null,
    }))
    ;(getAIThreadsFn as any).mockResolvedValue(threads)

    render(<AIChatPanel userId="usr_valid_user" isCompact />)

    fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^New Chat$/i })).toBeDisabled()
    })
    expect(screen.getByRole('button', { name: /^New Chat$/i })).toHaveAttribute(
      'title',
      'You have 50 conversations. Delete one to start another.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Collapse chats' }))
    expect(screen.getByRole('button', { name: 'New chat' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'New chat' })).toHaveAttribute(
      'title', 'You have 50 conversations. Delete one to start another.'
    )
    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))
    expect(await screen.findByText('You have 50 conversations. Delete one to start another.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
    expect(await screen.findByText('Delete a chat to start another.')).toBeInTheDocument()
    expect(screen.queryByText(/chats used/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Archived conversations become eligible/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^New Chat$/i })).toBeDisabled()
  })

  it('returns to the conversation after selecting a thread from the list', async () => {
    const { getAIThreadsFn, getAIMessagesFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-alpha', title: 'Chitin Density Analysis' },
    ])
    ;(getAIMessagesFn as any).mockResolvedValue([
      { id: 'msg-1', role: 'user', content: 'What is my shell hardness?' },
      { id: 'msg-2', role: 'assistant', content: 'Your shell hardness index is 94%.' },
    ])

    render(<AIChatPanel userId="usr_valid_user" isCompact />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    await waitFor(() => {
      expect(screen.getByText('Chitin Density Analysis')).toBeInTheDocument()
    })

    const threadItem = screen.getByRole('button', { name: /Chitin Density Analysis/i })
    fireEvent.click(threadItem)

    await waitFor(() => {
      expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument()
      expect(screen.queryByText('Synaptic Oracle')).not.toBeInTheDocument()
      expect(screen.getByText('What is my shell hardness?')).toBeInTheDocument()
      expect(screen.getByText('Your shell hardness index is 94%.')).toBeInTheDocument()
    })
  })

  it('switches the visible transcript on the first chat selection without a reselect', async () => {
    const { getAIThreadsFn, getAIMessagesFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-a', title: 'First molt briefing' },
      { id: 'thread-b', title: 'Second trench notes' },
    ])

    const messagesByThread: Record<string, Array<{ id: string; role: string; content: string }>> = {
      'thread-a': [
        { id: 'a1', role: 'user', content: 'Alpha user turn' },
        { id: 'a2', role: 'assistant', content: 'Alpha oracle reply' },
      ],
      'thread-b': [
        { id: 'b1', role: 'user', content: 'Bravo user turn' },
        { id: 'b2', role: 'assistant', content: 'Bravo oracle reply' },
      ],
    }

    ;(getAIMessagesFn as any).mockImplementation(async ({ data }: { data: { threadId: string } }) => {
      if (data.threadId === 'thread-a') {
        await new Promise((resolve) => setTimeout(resolve, 40))
      }
      return messagesByThread[data.threadId] ?? []
    })

    render(<AIChatPanel userId="usr_valid_user" isCompact />)

    const openChatsAndSelect = async (title: RegExp) => {
      fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
      const threadButton = await screen.findByRole('button', { name: title })
      fireEvent.click(threadButton)
    }

    await openChatsAndSelect(/First molt briefing/i)

    await waitFor(() => {
      expect(screen.getByText('Alpha user turn')).toBeInTheDocument()
      expect(screen.getByText('Alpha oracle reply')).toBeInTheDocument()
    })

    await openChatsAndSelect(/Second trench notes/i)

    await waitFor(() => {
      expect(screen.getByText('Bravo user turn')).toBeInTheDocument()
      expect(screen.getByText('Bravo oracle reply')).toBeInTheDocument()
    })
    expect(screen.queryByText('Alpha user turn')).not.toBeInTheDocument()
    expect(screen.queryByText('Alpha oracle reply')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Ask Synaptic Oracle.../i)).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Bravo user turn')).toBeInTheDocument()
      expect(screen.queryByText('Alpha user turn')).not.toBeInTheDocument()
    })

    await openChatsAndSelect(/First molt briefing/i)

    await waitFor(() => {
      expect(screen.getByText('Alpha user turn')).toBeInTheDocument()
      expect(screen.getByText('Alpha oracle reply')).toBeInTheDocument()
    })
    expect(screen.queryByText('Bravo user turn')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Ask Synaptic Oracle.../i)).toBeInTheDocument()
  })

  it('loads a preselected thread transcript on first mount without requiring a second selection', async () => {
    const { getAIMessagesFn } = await import('@/lib/server/api')
    ;(getAIMessagesFn as any).mockResolvedValue([
      { id: 'm1', role: 'user', content: 'Already selected question' },
      { id: 'm2', role: 'assistant', content: 'Already selected answer' },
    ])

    render(<AIChatPanel userId="usr_valid_user" threadId="thread-preselected" />)

    await waitFor(() => {
      expect(getAIMessagesFn).toHaveBeenCalledWith({
        data: { threadId: 'thread-preselected', limit: 51, userId: 'usr_valid_user', token: 'mock-jwt' },
      })
      expect(screen.getByText('Already selected question')).toBeInTheDocument()
      expect(screen.getByText('Already selected answer')).toBeInTheDocument()
    })
    expect(screen.getByPlaceholderText(/Ask Synaptic Oracle.../i)).toBeInTheDocument()
  })

  it('returns to the current thread when using back on the list panel', async () => {
    const { getAIThreadsFn, getAIMessagesFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-alpha', title: 'Chitin Density Analysis' },
    ])
    ;(getAIMessagesFn as any).mockResolvedValue([
      { id: 'msg-1', role: 'user', content: 'What is my shell hardness?' },
      { id: 'msg-2', role: 'assistant', content: 'Your shell hardness index is 94%.' },
    ])

    render(<AIChatPanel userId="usr_valid_user" isCompact />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    await waitFor(() => {
      expect(screen.getByText('Chitin Density Analysis')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /Chitin Density Analysis/i }))

    await waitFor(() => {
      expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument()
      expect(screen.getByText('What is my shell hardness?')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
    expect(screen.getByTestId('oracle-chats-panel')).toBeInTheDocument()
    expect(screen.queryByText('What is my shell hardness?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    await waitFor(() => {
      expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument()
      expect(screen.getByText('What is my shell hardness?')).toBeInTheDocument()
    })
  })

  it('resets chat and closes the list panel when clicking sidebar New Chat button', async () => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-alpha', title: 'Chitin Density Analysis' },
    ])

    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    await waitFor(() => {
      expect(screen.getByText('Synaptic Oracle')).toBeInTheDocument()
    })

    const newChatBtn = screen.getByRole('button', { name: /^New Chat$/i })
    fireEvent.click(newChatBtn)

    await waitFor(() => {
      expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument()
      expect(screen.queryByText('Synaptic Oracle')).not.toBeInTheDocument()
    })
  })

  it('animates chats open and closed while keeping the exiting panel inert', async () => {
    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    expect(screen.getByText('Synaptic Oracle')).toBeInTheDocument()
    const panel = screen.getByTestId('oracle-chats-panel')
    expect(panel.className).toContain('animate-[oracle-chats-enter_200ms_ease-out]')
    expect(panel.className).toContain('motion-reduce:transition-none')
    expect(panel.className).toContain('motion-reduce:animate-none')

    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
    expect(panel).toHaveAttribute('aria-hidden', 'true')
    expect(panel).toHaveAttribute('inert')
    expect(panel.className).toContain('opacity-0')
    expect(panel).toHaveClass('-translate-x-2')
    expect(panel.className).not.toMatch(/transition-\[[^\]]*width/)
    await waitFor(() => expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))
    expect(screen.getByText('Synaptic Oracle')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument())
  })

  it.each([480, 640, 767])('uses a takeover at %ipx of available space even on desktop', async (width) => {
    const measurement = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
    try {
      render(<AIChatPanel />)
      fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
      expect(screen.getByTestId('oracle-chats-panel')).toHaveAttribute('data-chats-layout', 'takeover')
      expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument()
    } finally {
      measurement.mockRestore()
    }
  })

  it.each([768, 900])('opens a fixed-width chats column at %ipx', async (width) => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-1', title: 'First Carcinization Consultation' },
    ])

    const resizeListeners: Array<(entries: Array<{ contentRect: { width: number } }>) => void> = []
    class MockResizeObserver {
      constructor(cb: (entries: Array<{ contentRect: { width: number } }>) => void) {
        resizeListeners.push(cb)
      }
      observe() {
        resizeListeners.forEach((cb) => cb([{ contentRect: { width } }]))
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver)

    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    const panel = await screen.findByTestId('oracle-chats-panel')
    await waitFor(() => {
      expect(panel).toHaveAttribute('data-chats-layout', 'column')
    })
    expect(panel).toHaveClass('w-72', 'shrink-0', 'absolute')
    expect(panel.previousElementSibling).toHaveClass('w-72', 'shrink-0')
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
    expect(screen.getByText('First Carcinization Consultation')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /First Carcinization Consultation/i }))
    expect(screen.getByTestId('oracle-chats-panel')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New Chat' }))
    expect(screen.getByTestId('oracle-chats-panel')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
  })

  it('displays guest mode notice with Sign Up CTA when unauthenticated', async () => {
    render(<AIChatPanel userId={null} />)
    fireEvent.click(screen.getByRole('button', { name: /(Open|Collapse) chats/i }))

    expect(screen.getByText('Synaptic Oracle')).toBeInTheDocument()
    expect(screen.getAllByText(/GUEST MODE/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Guest chats aren't saved/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign up free/i })).toBeInTheDocument()
  })

  it('does not paint guest chrome while the session is pending', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: true } as any)
    render(<AIChatPanel />)

    expect(screen.queryByText(/GUEST MODE/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/You're exploring as a guest/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sign up free/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Sign Up$/i })).not.toBeInTheDocument()
  })

  it('does not treat an explicit parent userId of null as guest while the session is pending', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: true } as any)
    render(<AIChatPanel userId={null} />)

    expect(screen.queryByText(/GUEST MODE/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/You're exploring as a guest/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sign up free/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Sign Up$/i })).not.toBeInTheDocument()
  })
})

describe('AIChatPanel Thinking State & Error Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
  })

  it('renders thinking dots while awaiting assistant response', async () => {
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    let finishChat: (res: any) => void
    ;(streamOracleChat as any).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishChat = resolve
        })
    )

    render(<AIChatPanel userId="usr_valid_user" />)
    const shortcutBtn = screen.getByRole('button', { name: /what is moltology/i })
    fireEvent.click(shortcutBtn)

    // User message and thinking dots should be visible
    expect(screen.getByText('What is Moltology and why should I molt?')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: /Thinking.../i })).toBeInTheDocument()

    // Resolve chat
    finishChat!({ text: 'Response received.', threadId: 'thread-new' })
    await waitFor(() => {
      expect(screen.getByText('Response received.')).toBeInTheDocument()
      expect(screen.queryByRole('status', { name: /Thinking.../i })).not.toBeInTheDocument()
    })
  })

  it('handles stream errors by clearing empty assistant placeholder and showing error alert', async () => {
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    ;(streamOracleChat as any).mockRejectedValueOnce(
      new Error('The Oracle was unable to reach the neural matrix.')
    )

    render(<AIChatPanel userId="usr_valid_user" />)
    const shortcutBtn = screen.getByRole('button', { name: /what is moltology/i })
    fireEvent.click(shortcutBtn)

    await waitFor(() => {
      expect(
        screen.getByText('The Oracle was unable to reach the neural matrix.')
      ).toBeInTheDocument()
      expect(screen.queryByRole('status', { name: /Thinking.../i })).not.toBeInTheDocument()
    })
  })

  it('offers Retry on a failed send and resends the same question', async () => {
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    ;(streamOracleChat as any).mockRejectedValueOnce(new Error('Daily limit reached.'))

    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))

    const retry = await screen.findByRole('button', { name: 'Retry' })
    expect(screen.getByRole('alert')).toHaveTextContent('Daily limit reached.')

    fireEvent.click(retry)
    await waitFor(() => {
      expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    })
    expect(screen.getAllByText('What is Moltology and why should I molt?')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('puts a failed message back in the box with Edit', async () => {
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    ;(streamOracleChat as any).mockRejectedValueOnce(new Error('Network error.'))

    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement
    expect(box.value).toBe('What is Moltology and why should I molt?')
  })

  it('stops a streaming reply and keeps what arrived', async () => {
    const { streamOracleChat } = await import('@/lib/ai/stream-oracle-chat-client')
    ;(streamOracleChat as any).mockImplementationOnce(
      ({ signal, onChunk }: { signal: AbortSignal; onChunk: (t: string) => void }) =>
        new Promise((_, reject) => {
          onChunk('Partial wisdom')
          signal.addEventListener('abort', () => {
            const err = new Error('aborted')
            err.name = 'AbortError'
            reject(err)
          })
        })
    )

    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))

    fireEvent.click(await screen.findByRole('button', { name: 'Stop reply' }))
    await waitFor(() => {
      expect(screen.getByText('Stopped.')).toBeInTheDocument()
    })
    expect(screen.getByText('Partial wisdom')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument()
  })

  it('shows Copy on finished replies', async () => {
    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))
    expect(await screen.findByRole('button', { name: 'Copy message' })).toBeInTheDocument()
  })
})

describe('AIChatPanel Core & Full Conversation Mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.removeItem('moltology:oracle_view_mode')
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
  })

  afterEach(() => {
    localStorage.removeItem('moltology:oracle_view_mode')
  })

  it('opens in 3D Core by default, clears legacy view mode storage, and hides toggle on an empty new chat', async () => {
    localStorage.setItem('moltology:oracle_view_mode', 'standard')
    render(<AIChatPanel userId="usr_valid_user" />)

    expect(screen.getByTestId('synaptic-entity-hud')).toBeInTheDocument()
    expect(await screen.findByTestId('synaptic-entity-canvas')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ask the Oracle' })).toBeInTheDocument()
    expect(screen.queryByTestId('oracle-core-toggle')).not.toBeInTheDocument()
    expect(localStorage.getItem('moltology:oracle_view_mode')).toBeNull()
  })

  it('integrates Suggested and More ideas on the Core start screen and closes More ideas on Escape without closing the panel', async () => {
    const onClose = vi.fn()
    render(<AIChatPanel userId="usr_valid_user" closeOnEscape onClose={onClose} />)

    const views = screen.getByRole('tablist', { name: 'Prompt views' })
    expect(within(views).getByRole('tab', { name: 'Suggested' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('list', { name: 'Suggested questions' })).toBeInTheDocument()
    expect(screen.queryByTestId('oracle-more-ideas')).not.toBeInTheDocument()

    // Open More ideas floating glass card
    fireEvent.click(within(views).getByRole('tab', { name: 'More ideas' }))
    const card = screen.getByTestId('oracle-more-ideas')
    expect(card).toBeInTheDocument()

    // Switch category tabs and dismiss on Escape without triggering panel close
    const codexTab = within(card).getByRole('tab', { name: 'Codex' })
    fireEvent.click(codexTab)
    expect(codexTab).toHaveAttribute('aria-selected', 'true')
    expect(within(card).getByRole('button', { name: /A verse for a hard morning/i })).toBeInTheDocument()

    fireEvent.keyDown(codexTab, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByTestId('oracle-more-ideas')).not.toBeInTheDocument()

    // Reopen and submit an idea directly
    fireEvent.click(screen.getByRole('tab', { name: 'More ideas' }))
    const reopenedCard = screen.getByTestId('oracle-more-ideas')
    fireEvent.click(within(reopenedCard).getByRole('tab', { name: 'Codex' }))
    fireEvent.click(within(reopenedCard).getByRole('button', { name: /A verse for a hard morning/i }))

    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    })
    expect(screen.queryByTestId('oracle-more-ideas')).not.toBeInTheDocument()
  })

  it('toggles between 3D Core and Full Conversation from card controls while keeping draft and state, and resets on New chat', async () => {
    render(<AIChatPanel userId="usr_valid_user" />)

    expect(screen.queryByTestId('oracle-core-toggle')).not.toBeInTheDocument()

    // Type a draft and send a suggested shortcut in Core mode
    const input = screen.getByRole('textbox', { name: 'Message' })
    fireEvent.change(input, { target: { value: 'Protocol status check' } })
    expect(input).toHaveValue('Protocol status check')

    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))
    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    })

    // No Query label, no Focus Core eye button, and no top-right toggle while in Core view
    expect(screen.queryByText(/^Query$/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Minimize response HUD/i })).not.toBeInTheDocument()
    expect(screen.queryByTestId('oracle-core-toggle')).not.toBeInTheDocument()

    // Draft is preserved and the card header places Full conversation right beside Minimize
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Protocol status check')
    const expandFullBtn = screen.getByTestId('entity-expand-full')
    expect(screen.getByTestId('entity-minimize-card').nextElementSibling).toBe(expandFullBtn)
    fireEvent.click(expandFullBtn)

    expect(screen.queryByTestId('synaptic-entity-hud')).not.toBeInTheDocument()
    const chatView = document.querySelector('[data-oracle-view="chat"]') as HTMLElement
    expect(chatView).toBeInTheDocument()
    expect(within(chatView).queryByTestId('oracle-core-glyph')).not.toBeInTheDocument()
    expect(within(chatView).getByText('SYNAPTIC ORACLE').parentElement).toHaveClass('sr-only')
    expect(screen.getByText('What is Moltology and why should I molt?')).toBeInTheDocument()
    expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Protocol status check')

    // Return to Core via Exit full conversation
    fireEvent.click(screen.getByRole('button', { name: 'Exit full conversation' }))
    expect(screen.getByTestId('synaptic-entity-hud')).toBeInTheDocument()

    // Toggle back to Full Conversation, then click New chat to verify return to Core start screen
    fireEvent.click(screen.getByTestId('entity-expand-full'))
    expect(screen.queryByTestId('synaptic-entity-hud')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^New chat$/i }))
    await waitFor(() => {
      expect(screen.getByTestId('synaptic-entity-hud')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Ask the Oracle' })).toBeInTheDocument()
    })
    expect(screen.queryByTestId('oracle-core-toggle')).not.toBeInTheDocument()
  })

  it('keeps a preselected thread expanded on mount and opens newly switched threads expanded', async () => {
    const { getAIThreadsFn, getAIMessagesFn } = await import('@/lib/server/api')
    ;(getAIThreadsFn as any).mockResolvedValue([
      { id: 'thread-a', title: 'Alpha shell' },
      { id: 'thread-b', title: 'Beta pincer' },
    ])
    ;(getAIMessagesFn as any).mockImplementation(async ({ data }: { data: { threadId: string } }) => {
      if (data.threadId === 'thread-b') {
        return [
          { id: 'b1', role: 'user', content: 'Beta question' },
          { id: 'b2', role: 'assistant', content: 'Beta response' },
        ]
      }
      return [
        { id: 'a1', role: 'user', content: 'Alpha question' },
        { id: 'a2', role: 'assistant', content: '**Alpha** [response](/codex)' },
      ]
    })

    // Mounting a preselected thread keeps the card expanded (mount autoFocus must not minimize)
    const preselected = render(<AIChatPanel userId="usr_valid_user" threadId="thread-a" />)
    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText('Alpha question')).toBeInTheDocument()
    })
    preselected.unmount()

    // Uncontrolled panel: open thread-a from Chats, test minimize/auto-minimize/expand, then switch to thread-b
    render(<AIChatPanel userId="usr_valid_user" />)
    fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
    fireEvent.click(await screen.findByRole('button', { name: /Alpha shell/i }))
    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText('Alpha question')).toBeInTheDocument()
    })

    // Clicking Minimize collapses the card into the bar directly above the text box with Show & Full conversation controls
    fireEvent.click(screen.getByTestId('entity-minimize-card'))
    expect(screen.queryByTestId('entity-live-turn-card')).not.toBeInTheDocument()
    const bar = screen.getByTestId('entity-minimized-bar')
    expect(bar).toHaveTextContent('Alpha response')
    expect(within(bar).getByRole('button', { name: 'Show reply' })).toBeInTheDocument()
    expect(within(bar).getByTestId('entity-expand-full')).toBeInTheDocument()

    // Clicking the bar expands the card again
    fireEvent.click(within(bar).getByRole('button', { name: 'Expand reply' }))
    expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()

    // Focusing the text box to reply auto-minimizes the current conversation
    const box = screen.getByRole('textbox', { name: 'Message' })
    fireEvent.focus(box)
    expect(screen.queryByTestId('entity-live-turn-card')).not.toBeInTheDocument()
    expect(screen.getByTestId('entity-minimized-bar')).toBeInTheDocument()

    // Expanding again and typing a follow-up also auto-minimizes; sending expands the new reply
    fireEvent.click(screen.getByRole('button', { name: 'Show reply' }))
    expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: 'Follow up question' } })
    expect(screen.getByTestId('entity-minimized-bar')).toBeInTheDocument()

    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText('Follow up question')).toBeInTheDocument()
      expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    })

    // Typing minimizes again, then switching threads in Chats opens the new thread expanded
    fireEvent.change(box, { target: { value: 'Draft before switch' } })
    expect(screen.getByTestId('entity-minimized-bar')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
    fireEvent.click(await screen.findByRole('button', { name: /Beta pincer/i }))
    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText('Beta question')).toBeInTheDocument()
      expect(screen.getByText('Beta response')).toBeInTheDocument()
    })
  })

  it('shows skills, read cards, and Full conversation control beside Minimize in Core mode', async () => {
    const { getAIMessagesFn, getOracleCardsFn } = await import('@/lib/server/api')
    ;(getOracleCardsFn as any).mockResolvedValue({
      forum: [],
      news: [],
      changelog: [],
      academy: [],
      codex: [{ id: 'SCR-010', title: 'The Law of Ecdysis', volumeName: 'II', href: '/codex/scr-010', verse: null }],
    })
    ;(getAIMessagesFn as any).mockResolvedValueOnce([
      { id: 'm1', role: 'user', content: 'First benthic query' },
      { id: 'm2', role: 'assistant', content: 'First benthic response' },
      { id: 'm3', role: 'user', content: 'Latest benthic query' },
      {
        id: 'm4',
        role: 'assistant',
        content: 'Latest benthic response',
        parts: [
          { type: 'skill', id: 'deep-focus', name: 'Deep Focus', how: 'picked' },
          { type: 'reads', items: [{ kind: 'codex', count: 1, refs: ['SCR-010'] }] },
        ],
      },
    ])

    render(<AIChatPanel userId="usr_valid_user" threadId="thread-multi" />)

    await waitFor(() => {
      expect(screen.getByTestId('entity-live-turn-card')).toBeInTheDocument()
      expect(screen.getByText('Latest benthic query')).toBeInTheDocument()
      expect(screen.getByText('Latest benthic response')).toBeInTheDocument()
    })
    expect(screen.getByText('Using Deep Focus')).toBeInTheDocument()
    expect(await screen.findByTestId('oracle-read-cards')).toBeInTheDocument()
    expect(screen.queryByTestId('entity-context-drawer')).not.toBeInTheDocument()

    const expandFullBtn = screen.getByTestId('entity-expand-full')
    expect(expandFullBtn).toHaveAttribute('title', 'Full conversation (2 earlier)')
    fireEvent.click(expandFullBtn)

    expect(screen.queryByTestId('synaptic-entity-hud')).not.toBeInTheDocument()
    expect(screen.getByText('First benthic query')).toBeInTheDocument()
    expect(screen.getByText('First benthic response')).toBeInTheDocument()
    expect(screen.getByText('Latest benthic query')).toBeInTheDocument()
    expect(screen.getByText('Latest benthic response')).toBeInTheDocument()
  })

  it('uses a single-row horizontal strip for Suggested chips on narrow panels and wraps on wide panels', () => {
    const clientWidthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    try {
      clientWidthSpy.mockReturnValue(390)
      const { rerender } = render(<AIChatPanel userId="usr_valid_user" />)
      expect(screen.getByRole('list', { name: 'Suggested questions' })).toHaveClass('horizontal-scroll')

      clientWidthSpy.mockReturnValue(900)
      rerender(<AIChatPanel userId="usr_valid_user" />)
      // Trigger resize observer / resize check
      fireEvent.resize(window)
      expect(screen.getByRole('list', { name: 'Suggested questions' })).toHaveClass('flex-wrap')
    } finally {
      clientWidthSpy.mockRestore()
    }
  })
})

