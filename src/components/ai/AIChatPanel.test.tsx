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
    expect(await screen.findByText('DeepSeek V4.1 Flash 1214')).toBeInTheDocument()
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

    // The save prompt follows the latest guest reply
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
    const header = container.querySelector('.oracle-chat-header')
    expect(header).toBeInTheDocument()
    expect(header).not.toHaveClass('border-b')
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

  it('uses the two-line chat list icon and X for mobile chats toggle, leaving desktop sidebar icons unchanged', () => {
    const phoneSpy = vi.spyOn(viewport, 'useIsPhone').mockReturnValue(true)
    try {
      const { unmount } = render(<AIChatPanel userId="usr_valid_user" />)
      const mobileOpenBtn = screen.getByRole('button', { name: 'Open chats' })
      expect(mobileOpenBtn.querySelector('.lucide-panel-left-open')).toBeNull()
      expect(Array.from(mobileOpenBtn.querySelectorAll('path')).map((p) => p.getAttribute('d'))).toEqual([
        'M4 9h16',
        'M4 15h10',
      ])
      fireEvent.click(mobileOpenBtn)
      const mobileCollapseBtn = screen.getByRole('button', { name: 'Collapse chats' })
      expect(mobileCollapseBtn.querySelector('.lucide-x')).toBeInTheDocument()
      expect(mobileCollapseBtn.querySelector('.lucide-panel-left-close')).toBeNull()
      const newChatButton = screen.getByRole('button', { name: 'New chat' })
      expect(newChatButton).toHaveTextContent('Chat')
      expect(newChatButton).toHaveClass('rounded-full')
      const mobileBottomBar = screen.getByTestId('mobile-chats-bottom-bar')
      expect(mobileBottomBar).toHaveClass('bg-gradient-to-t')
      expect(screen.getByRole('button', { name: 'Oracle settings' })).toHaveClass('rounded-full')
      expect(screen.getByRole('button', { name: 'Usage' })).toHaveClass('rounded-full')
      fireEvent.click(screen.getByRole('button', { name: 'Search chats' }))
      expect(screen.getByRole('searchbox', { name: 'Search chats' })).toHaveFocus()
      unmount()

      phoneSpy.mockReturnValue(false)
      render(<AIChatPanel userId="usr_valid_user" />)
      const desktopOpenBtn = screen.getByRole('button', { name: 'Open chats' })
      expect(desktopOpenBtn.querySelector('.lucide-panel-left-open')).toBeInTheDocument()
      fireEvent.click(desktopOpenBtn)
      const desktopCollapseBtn = screen.getByRole('button', { name: 'Collapse chats' })
      expect(desktopCollapseBtn.querySelector('.lucide-panel-left-close')).toBeInTheDocument()
      expect(desktopCollapseBtn.querySelector('.lucide-x')).toBeNull()
    } finally {
      phoneSpy.mockRestore()
    }
  })

  it('puts the model beside Open chats and New chat before Close on phones', () => {
    render(<AIChatPanel userId="usr_valid_user" />)
    const chatsBtn = screen.getByRole('button', { name: /(Open|Collapse) chats/i })
    expect(chatsBtn).toBeInTheDocument()
    expect(chatsBtn).toHaveAttribute('title', 'Open chats')
    const newChatBtn = screen.getByRole('button', { name: 'New chat' })
    const model = screen.getByRole('button', { name: 'Select model' })
    expect(chatsBtn.nextElementSibling).toContainElement(model)
    expect(model.closest('form')).toBeNull()
    expect(newChatBtn.nextElementSibling).toBe(screen.getByRole('button', { name: 'Close' }))
    expect(newChatBtn).toHaveTextContent('')
    expect(newChatBtn).toHaveAttribute('title', 'New chat (Ctrl+Shift+O)')
    fireEvent.click(chatsBtn)
    expect(within(screen.getByRole('region', { name: 'Chats' })).getByRole('button', { name: 'New chat' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse chats' }))
    expect(screen.getByRole('button', { name: 'New chat' })).toBeInTheDocument()
  })

  it('opens chat-only search, handles Escape, and restores focus before collapsing the sidebar', async () => {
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
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()

    await screen.findByText('Bravo notes')
    const trigger = screen.getByRole('button', { name: 'Search chats' })
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Search chats' })
    const search = within(dialog).getByRole('searchbox', { name: 'Search chats' })
    await waitFor(() => expect(search).toHaveFocus())
    fireEvent.change(search, { target: { value: 'Alpha' } })
    expect(within(dialog).getByRole('button', { name: 'Alpha briefing' })).toBeInTheDocument()
    expect(within(dialog).queryByText('Bravo notes')).not.toBeInTheDocument()

    fireEvent.keyDown(search, { key: 'Escape' })
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).not.toBeInTheDocument()
    expect(screen.getByText('Bravo notes')).toBeInTheDocument()
    fireEvent.keyDown(trigger, { key: 'Escape' })
    const exitingPanel = screen.getByTestId('oracle-chats-panel')
    expect(exitingPanel).toHaveAttribute('aria-hidden', 'true')
    expect(exitingPanel).toHaveAttribute('inert')
    await waitFor(() => expect(screen.queryByTestId('oracle-chats-panel')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Open chats' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows a no-match note and opens a chat from the search results by keyboard', async () => {
    const { getAIThreadsFn } = await import('@/lib/server/api')
    vi.mocked(getAIThreadsFn).mockResolvedValue([
      { id: 'alpha', title: 'Alpha briefing' },
      { id: 'bravo', title: 'Bravo notes', archivedAt: new Date() },
    ] as any)
    const onThreadChange = vi.fn()
    render(<AIChatPanel userId="member" onThreadChange={onThreadChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open chats' }))
    await screen.findByText('Alpha briefing')
    fireEvent.click(screen.getByRole('button', { name: 'Search chats' }))
    const dialog = screen.getByRole('dialog', { name: 'Search chats' })
    const search = within(dialog).getByRole('searchbox', { name: 'Search chats' })
    fireEvent.change(search, { target: { value: 'missing' } })
    expect(within(dialog).getByText('No chats match your search.')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(onThreadChange).toHaveBeenCalledWith('bravo')
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).not.toBeInTheDocument()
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
      expect(screen.queryByText('Chitin Density Analysis')).not.toBeInTheDocument()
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

    const { container } = render(<AIChatPanel userId="usr_valid_user" />)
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
    // Desktop sidebar keeps its New Chat button while the top-right header New chat hides gracefully.
    const headerNewChat = container.querySelector('.oracle-chat-header button[aria-label="New chat"]')
    expect(headerNewChat).toHaveAttribute('aria-hidden', 'true')
    expect(headerNewChat).toHaveClass('w-0', 'pointer-events-none')
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
    expect(screen.getByTestId('oracle-chats-panel')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse chats' }))
    expect(screen.getByRole('button', { name: 'New chat' })).toBeInTheDocument()
  })

  it('does not steal focus when desktopChatsSidebar starts open, but focuses Collapse chats after reopening', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1024)
    localStorage.removeItem('moltology:oracle_page_chats')
    class MockResizeObserver {
      constructor(private cb: (entries: Array<{ contentRect: { width: number } }>) => void) {}
      observe() {
        this.cb([{ contentRect: { width: 1024 } }])
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver)

    try {
      render(<AIChatPanel userId="usr_valid_user" desktopChatsSidebar />)
      const initialCollapse = await screen.findByRole('button', { name: 'Collapse chats' })
      expect(initialCollapse).not.toHaveFocus()

      fireEvent.click(initialCollapse)
      const openBtn = await screen.findByRole('button', { name: 'Open chats' })
      expect(openBtn).toHaveFocus()

      fireEvent.click(openBtn)
      const reopenedCollapse = await screen.findByRole('button', { name: 'Collapse chats' })
      await waitFor(() => expect(reopenedCollapse).toHaveFocus())
    } finally {
      localStorage.removeItem('moltology:oracle_page_chats')
    }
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

describe('AIChatPanel continuous conversation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.removeItem('moltology:oracle_view_mode')
    vi.mocked(useOracleUsage).mockReturnValue({ snapshot: null, unavailable: false, blocked: false, refresh: vi.fn() })
  })

  afterEach(() => {
    localStorage.removeItem('moltology:oracle_view_mode')
  })

  it('opens in 3D Core by default, clears legacy view mode storage, and hides toggle on an empty new chat', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(420)
    localStorage.setItem('moltology:oracle_view_mode', 'standard')
    try {
      render(<AIChatPanel userId="usr_valid_user" />)

      expect(screen.getByTestId('synaptic-entity-hud')).toBeInTheDocument()
      expect(await screen.findByTestId('synaptic-entity-canvas')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Ask the Oracle' })).toBeInTheDocument()
      expect(screen.queryByTestId('oracle-core-toggle')).not.toBeInTheDocument()
      expect(localStorage.getItem('moltology:oracle_view_mode')).toBeNull()
    } finally {
      height.mockRestore()
      width.mockRestore()
    }
  })

  it('integrates Suggested and More ideas on the Core start screen and closes More ideas on Escape without closing the panel', async () => {
    const onClose = vi.fn()
    render(
      <div role="dialog" aria-label="Synaptic Oracle">
        <AIChatPanel userId="usr_valid_user" closeOnEscape onClose={onClose} />
      </div>
    )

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
      expect(screen.getByRole('log', { name: 'Conversation' })).toBeInTheDocument()
      expect(screen.getByText(/Stage 3 Exoshell requires complete chitin hardening/i)).toBeInTheDocument()
    })
    expect(screen.queryByTestId('oracle-more-ideas')).not.toBeInTheDocument()
  })

  it('keeps one composer and all turns visible without a view switch', async () => {
    render(<AIChatPanel userId={null} />)
    const input = screen.getByRole('textbox', { name: 'Message' })
    const core = screen.getByTestId('synaptic-core-space')
    fireEvent.change(input, { target: { value: 'Follow up question' } })
    fireEvent.click(screen.getByRole('button', { name: /what is moltology/i }))

    const log = screen.getByRole('log', { name: 'Conversation' })
    await within(log).findByText(/You're browsing as a guest/)
    expect(screen.getByRole('textbox', { name: 'Message' })).toBe(input)
    expect(input).toHaveValue('Follow up question')
    expect(screen.getByTestId('synaptic-core-space')).toBe(core)
    expect(core).toHaveClass('oracle-dock')
    expect(log).not.toContainElement(core)
    expect(log).not.toContainElement(input)
    expect(screen.queryByRole('button', { name: /Full conversation|Minimize conversation/i })).toBeNull()

    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(within(log).getAllByRole('button', { name: 'Copy message' })).toHaveLength(2))
    expect(within(log).getByText('What is Moltology and why should I molt?')).toBeVisible()
    expect(within(log).getByText('Follow up question')).toBeVisible()
    expect(within(log).getAllByText(/You're browsing as a guest/)).toHaveLength(2)
    expect(within(log).getAllByRole('button', { name: /Sign up free/ })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
    expect(screen.queryByRole('log')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ask the Oracle' })).toBeVisible()
    expect(screen.getByTestId('synaptic-core-space')).toBe(core)
    expect(core).not.toHaveClass('oracle-dock')
  })

  it('keeps the reader in place when earlier messages are prepended', async () => {
    const { getAIMessagesFn } = await import('@/lib/server/api')
    const rows = Array.from({ length: 51 }, (_, i) => ({
      id: String(i), role: i % 2 ? 'user' : 'assistant', content: `Turn ${i}`,
    }))
    vi.mocked(getAIMessagesFn).mockResolvedValueOnce(rows as any).mockResolvedValueOnce(rows.slice(0, 1) as any)
    render(<AIChatPanel userId="usr_valid_user" threadId="thread-long" />)
    const load = await screen.findByRole('button', { name: /Load earlier messages/i })
    const log = screen.getByRole('log')
    expect(within(log).queryByText('Turn 0')).toBeNull()
    Object.defineProperty(log, 'scrollHeight', {
      get: () => within(log).queryByText('Turn 0') ? 1600 : 1200,
    })
    log.scrollTop = 40
    fireEvent.scroll(log)
    const jump = screen.getByRole('button', { name: 'Jump to latest' })
    expect(jump.parentElement).toBe(log.parentElement)
    expect(jump).toHaveClass('absolute', 'bottom-3')
    fireEvent.click(load)
    expect(await within(log).findByText('Turn 0')).toBeInTheDocument()
    expect(log.scrollTop).toBe(440)
    log.scrollTop = 1600
    fireEvent.scroll(log)
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull()
    expect(within(log).getByText('Turn 50')).toBeInTheDocument()
    expect(screen.queryByTestId('oracle-load-earlier')).toBeNull()
  })

  it('opens a saved thread with earlier turns, skills and read cards in the same transcript', async () => {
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
      expect(screen.getByRole('log', { name: 'Conversation' })).toBeInTheDocument()
      expect(screen.getByText('Latest benthic query')).toBeInTheDocument()
      expect(screen.getByText('Latest benthic response')).toBeInTheDocument()
    })
    expect(screen.getByText('Using Deep Focus')).toBeInTheDocument()
    expect(await screen.findByTestId('oracle-read-cards')).toBeInTheDocument()
    const log = screen.getByRole('log')
    expect(within(log).getByText('First benthic query')).toBeVisible()
    expect(within(log).getByText('First benthic response')).toBeVisible()
    expect(within(log).getByText('Latest benthic query')).toBeVisible()
    expect(within(log).getByText('Latest benthic response')).toBeVisible()
    expect(within(log).getByTestId('oracle-read-cards')).toBeVisible()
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

