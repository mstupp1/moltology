import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useId, useMemo } from 'react'
import {
  X,
  PanelLeftOpen,
  SquarePen,
  AlertCircle,
  ArrowDown,
  ScrollText,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Conversation, ConversationContent } from '../ai-elements/conversation'
import {
  Message,
  MessageContent,
  MessageResponse,
  MessageThinkingDots,
  MessageCopyButton,
  MessageRetryButton,
  withStreamingCursor,
} from '../ai-elements/message'
import { useIsPhone, useKeyboardInset } from '../../hooks/useChatViewport'
import { OracleModelPicker, PromptInput } from '../ai-elements/prompt-input'
import { ORACLE_DRAFT_EVENT, reportAlignmentAction, takeOracleDraft } from '@/lib/alignment-actions'
import { pickLatestChat, type PromptIdeaGroup, type PromptShortcut } from './oracle-starters'
import {
  localDay,
  pickStarterChips,
  starterPageKind,
  starterPromptText,
  starterPromptsByGroup,
  type StarterContext,
} from '@/lib/oracle-starter-prompts'
import { OracleChatsPanel } from './OracleChatsPanel'
import {
  ChatListIcon,
  LEGACY_STORAGE_KEY_ORACLE_VIEW_MODE,
  OracleModeMenu,
  headerIconButtonClasses,
} from './OracleHeaderControls'
import { SynapticEntityHud } from './SynapticEntityHud'
import { useThreadActions, type ThreadPatch } from './useThreadActions'
import { getAIMessagesFn, getAIThreadsFn } from '../../lib/server/api'
import { useAccountProfile } from '../../hooks/useAccountProfile'
import { PAGE_SIZES } from '@/lib/pagination'
import { cn } from '@/lib/utils'
import { LoadMoreButton } from '@/components/ui/LoadMoreButton'
import { streamOracleChat } from '../../lib/ai/stream-oracle-chat-client'
import { createOracleEntityBridge, type OracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'
import { prefersReducedMotion } from '@/lib/ai/oracle-core-dive'
import { useSafeOracle, type OracleDisplayMode } from '../hud/OracleContext'
import { getOracleDefaultModelId, canUseOracleChatModel, getOracleModel, DEFAULT_ORACLE_PLACEHOLDER, type OracleAccessTier } from '../../lib/ai/oracle-models'
import { AuthModal } from '../AuthModal'
import { useAuthSession } from '../../hooks/useAuthSession'
import { resolveMemberPublicName } from '../../lib/member-handle'
import { getAuthJWTToken } from '../../lib/jwt'
import { parseLobsterAvatarConfig } from '@/lib/lobster-avatar'
import { oracleAuthData } from '../../lib/ai/oracle-auth-client'
import { useOracleUsage } from '@/hooks/useOracleUsage'
import { isAdmin } from '@/lib/permissions'
import { CHAT_LIMIT, getChatLimitError } from '@/lib/ai/chat-retention'
import { readSkillPart, usableSkills } from '@/lib/oracle-skills'
import { readReadsPart, type OracleReadItem } from '@/lib/oracle-reads'
import { OracleReadCards } from './OracleReadCards'
import { useHydrated } from '@/hooks/useHydrated'
import { useOracleSkills } from '@/hooks/useOracleSkills'

const INLINE_COMPOSER_MIN_WIDTH = 640

export interface AIChatPanelProps {
  user?: {
    id?: string
    sub?: string
    name?: string | null
    email?: string | null
    image?: string | null
    avatar?: string | null
    picture?: string | null
    role?: string | null
  } | null
  userId?: string | null
  threadId?: string | null
  onClose?: () => void
  onThreadCreated?: (newThreadId: string) => void
  onThreadChange?: (threadId: string | null) => void
  isCompact?: boolean
  className?: string
  /** Extra classes on the conversation header, e.g. room for the floating top-right controls on /oracle. */
  headerClassName?: string
  showModeControls?: boolean
  /** Full-page desktop keeps a persistent chats column; mobile uses the list takeover. */
  desktopChatsSidebar?: boolean
  placeholder?: string
  /** Close the panel when Escape is pressed inside it (popout). */
  closeOnEscape?: boolean
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
  isGuest?: boolean
  /** Set on a user message whose send failed before any reply arrived. */
  failedError?: string
  /** Set on an assistant reply the member stopped. */
  stopped?: boolean
  /** The skill that shaped an assistant reply. */
  skill?: { id: string; name: string }
  /** Site content the Oracle read for an assistant reply. */
  reads?: OracleReadItem[]
}

/** Distance from the bottom (px) that still counts as reading the latest turn. */
const NEAR_BOTTOM_PX = 80

const isAbortError = (err: unknown) =>
  (err as { name?: string } | null)?.name === 'AbortError'


function toChatMessage(r: any, isMounted: boolean): ChatMessage {
  const skill = r.role === 'assistant' ? readSkillPart(r.parts) : null
  const reads = r.role === 'assistant' ? readReadsPart(r.parts) : []
  return {
    id: r.id,
    role: r.role,
    content: r.content,
    ...(skill ? { skill: { id: skill.id, name: skill.name } } : {}),
    ...(reads.length ? { reads } : {}),
    timestamp:
      r.createdAt && isMounted
        ? new Date(r.createdAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })
        : '',
  }
}

/**
 * Pages are requested one message larger than shown: an extra (oldest) row means
 * older messages remain, and the oldest shown message becomes the next cursor.
 */
function splitEarlierPage(rows: ChatMessage[]): { messages: ChatMessage[]; earlierCursor: string | null } {
  if (rows.length <= PAGE_SIZES.oracleMessages) return { messages: rows, earlierCursor: null }
  const messages = rows.slice(rows.length - PAGE_SIZES.oracleMessages)
  return { messages, earlierCursor: messages[0]?.id ?? null }
}

export const AIChatPanel: React.FC<AIChatPanelProps> = ({
  user: propUser,
  userId: propUserId,
  threadId: propThreadId,
  placeholder = DEFAULT_ORACLE_PLACEHOLDER,
  headerClassName = '',
  onClose,
  onThreadCreated,
  onThreadChange,
  isCompact = false,
  className = '',
  showModeControls = true,
  desktopChatsSidebar = false,
  closeOnEscape = false,
}) => {
  const oracle = useSafeOracle()
  const session = useAuthSession()
  const sessionUser = session.user
  const user = propUser?.id || propUser?.sub ? propUser : sessionUser

  const userId = propUserId ?? user?.id ?? user?.sub ?? oracle?.userId ?? session.userId ?? null
  const usage = useOracleUsage(userId)
  const isAuthPending = !userId && session.isPending
  const isGuest = !userId && !isAuthPending

  const [localActiveThreadId, setLocalActiveThreadId] = useState<string | null>(propThreadId || null)
  const activeThreadId =
    oracle?.activeThreadId !== undefined ? oracle.activeThreadId : propThreadId !== undefined ? propThreadId : localActiveThreadId

  const [localThreads, setLocalThreads] = useState<any[]>([])
  const [localIsLoadingThreads, setLocalIsLoadingThreads] = useState(false)
  const localThreadsCountRef = useRef(0)
  const [isChatsOpen, setIsChatsOpen] = useState(false)
  const [isChatsMounted, setIsChatsMounted] = useState(false)
  const [panelWidth, setPanelWidth] = useState(0)
  const [desktopChatsOpen, setDesktopChatsOpen] = useState(true)
  const [desktopViewport, setDesktopViewport] = useState(false)
  const isDesktopPage = desktopChatsSidebar && desktopViewport && panelWidth >= 768
  const chatsOpen = isDesktopPage ? desktopChatsOpen : isChatsOpen
  const chatsLayout = panelWidth >= 768 ? 'column' : 'takeover'
  const chatsPanelId = useId()
  const restoreChatsFocusRef = useRef(false)
  const [focusChatsOnOpen, setFocusChatsOnOpen] = useState(false)
  useEffect(() => {
    if (chatsOpen) {
      setIsChatsMounted(true)
      return
    }
    if (!isChatsMounted) return
    const timer = setTimeout(() => setIsChatsMounted(false), window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 200)
    return () => clearTimeout(timer)
  }, [chatsOpen, isChatsMounted])
  const setChatsOpen = useCallback((open: boolean) => {
    if (isDesktopPage) {
      setDesktopChatsOpen(open)
      try {
        localStorage.setItem('moltology:oracle_page_chats', open ? 'open' : 'closed')
      } catch {}
    } else {
      setIsChatsOpen(open)
    }
  }, [isDesktopPage])
  const closeChats = useCallback((restoreFocus = true) => {
    restoreChatsFocusRef.current = restoreFocus
    setFocusChatsOnOpen(false)
    setChatsOpen(false)
  }, [setChatsOpen])

  useEffect(() => {
    if (!desktopChatsSidebar) return
    try {
      setDesktopChatsOpen(localStorage.getItem('moltology:oracle_page_chats') !== 'closed')
    } catch {}
  }, [desktopChatsSidebar])

  useEffect(() => {
    if (!desktopChatsSidebar) return
    const sync = () => setDesktopViewport(window.innerWidth >= 768)
    sync()
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [desktopChatsSidebar])

  const rootRef = useRef<HTMLDivElement>(null)
  const chatsButtonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!chatsOpen && restoreChatsFocusRef.current) {
      chatsButtonRef.current?.focus()
      restoreChatsFocusRef.current = false
    }
  }, [chatsOpen])

  const threads = oracle ? oracle.threads : localThreads
  const isLoadingThreads = oracle ? oracle.isLoadingThreads : localIsLoadingThreads
  const isAtChatLimit = Boolean(userId) && threads.length >= CHAT_LIMIT

  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const [modelChoice, setModelChoice] = useState<{ userId: string | null; id: string } | null>(null)
  const selectedModelId = modelChoice?.userId === userId ? modelChoice.id : null
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)
  // Shared, cached profile read (refreshes itself when the handle changes).
  const { profile: memberProfile } = useAccountProfile(userId)
  const memberHandle = memberProfile?.handle ?? null
  const memberLarvaId = memberProfile?.larvaId ?? null
  const memberAvatar = memberProfile === undefined ? undefined : parseLobsterAvatarConfig(memberProfile?.avatarConfig)
  const memberAvatarPending = Boolean(userId) && memberProfile === undefined
  const [draft, setDraft] = useState('')
  // A daily task can hand the chat box a starter line; sending it checks the task off.
  const draftTaskKeyRef = useRef<string | null>(null)
  useEffect(() => {
    const pickUp = () => {
      const waiting = takeOracleDraft()
      if (!waiting) return
      setDraft(waiting.text)
      draftTaskKeyRef.current = waiting.taskKey ?? null
    }
    pickUp()
    window.addEventListener(ORACLE_DRAFT_EVENT, pickUp)
    return () => window.removeEventListener(ORACLE_DRAFT_EVENT, pickUp)
  }, [])
  // Skills: what this member can use, and the one turned on for this chat (the chip).
  const { data: skillsData } = useOracleSkills(userId, Boolean(userId))
  const skillOptions = userId ? usableSkills(skillsData?.skills ?? []) : []
  const [activeSkillId, setActiveSkillId] = useState<string | null>(null)
  const activeSkill = skillOptions.find((s) => s.id === activeSkillId) ?? null
  const pendingSkillId = oracle?.pendingSkillId ?? null
  useEffect(() => {
    if (!pendingSkillId) return
    setActiveSkillId(pendingSkillId)
    oracle?.clearPendingSkill()
  }, [pendingSkillId, oracle])
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY_ORACLE_VIEW_MODE)
    } catch {}
  }, [])
  const entityBridgeRef = useRef<OracleEntityBridge | null>(null)
  if (!entityBridgeRef.current) {
    entityBridgeRef.current = createOracleEntityBridge()
  }
  const entityBridge = entityBridgeRef.current

  const handleDraftChange = useCallback(
    (nextDraft: string) => {
      setDraft(nextDraft)
      entityBridge.notifyUserTyping(nextDraft.length)
    },
    [entityBridge]
  )

  const [isAwayFromBottom, setIsAwayFromBottom] = useState(false)
  const conversationRef = useRef<HTMLDivElement>(null)
  const lastReplyRef = useRef<ChatMessage | undefined>(undefined)
  const readingPositionRef = useRef(0)
  const stickToBottomRef = useRef(true)
  const abortRef = useRef<AbortController | null>(null)


  useEffect(() => {
    setIsMounted(true)
  }, [])

  const refreshLocalThreads = async (): Promise<any[]> => {
    if (!userId) {
      setLocalThreads([])
      return []
    }
    const showLoading = localThreadsCountRef.current === 0
    if (showLoading) setLocalIsLoadingThreads(true)
    try {
      const data = await getAIThreadsFn({ data: await oracleAuthData(userId) })
      if (Array.isArray(data)) {
        localThreadsCountRef.current = data.length
        setLocalThreads(data)
        return data
      }
    } catch (err) {
      console.warn('Failed to load user AI threads:', err)
    } finally {
      if (showLoading) setLocalIsLoadingThreads(false)
    }
    return []
  }

  useEffect(() => {
    if (!oracle && userId) {
      refreshLocalThreads()
    }
  }, [oracle, userId])

  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return

    const syncWidth = (width: number) => {
      setPanelWidth((prev) => (prev === width ? prev : width))
    }

    syncWidth(el.clientWidth)

    const onResize = () => syncWidth(el.clientWidth)
    window.addEventListener('resize', onResize)
    if (typeof ResizeObserver === 'undefined') return () => window.removeEventListener('resize', onResize)
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth
      syncWidth(width)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [])

  useEffect(() => {
    if (!chatsOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      closeChats()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [chatsOpen, closeChats])

  const getTimeString = (d: Date = new Date()) => {
    if (!isMounted) return ''
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }

  const accessTier: OracleAccessTier = !userId ? 'guest' : usage.snapshot?.isPremium ? 'premium' : 'free'

  // Starter prompts for this visitor and the page behind the chat (the full Oracle page has none).
  // Day and page are only read after hydration, so server and first client render match.
  const hydrated = useHydrated()
  const pathname = hydrated ? window.location.pathname : ''
  const memberSince = (user as { createdAt?: string | Date } | null | undefined)?.createdAt
  const { starterChips, starterIdeas } = useMemo(() => {
    const memberDays = memberSince ? Math.floor((Date.now() - new Date(memberSince).getTime()) / 86_400_000) : undefined
    const ctx: StarterContext = {
      audience: accessTier === 'guest' ? 'guest' : accessTier === 'premium' ? 'max' : 'member',
      memberDays: Number.isFinite(memberDays) ? memberDays : undefined,
      page: pathname.startsWith('/oracle') ? null : starterPageKind(pathname),
      today: hydrated ? localDay() : '',
      seed: userId ?? 'guest',
    }
    const toShortcut = (p: { label: string; prompt?: string }): PromptShortcut => ({ label: p.label, prompt: starterPromptText(p) })
    return {
      starterChips: pickStarterChips(ctx).map(toShortcut),
      starterIdeas: starterPromptsByGroup(ctx).map((g): PromptIdeaGroup => ({ id: g.group, label: g.label, prompts: g.prompts.map(toShortcut) })),
    }
  }, [accessTier, memberSince, userId, pathname, hydrated])
  const requestedModel = selectedModelId ? getOracleModel(selectedModelId) : null
  const selectedModel = requestedModel && canUseOracleChatModel(requestedModel, accessTier)
    ? requestedModel : getOracleModel(getOracleDefaultModelId(accessTier))

  const [messages, setMessages] = useState<ChatMessage[]>([])
  // Id of the oldest loaded message while older ones remain on the server.
  const [earlierCursor, setEarlierCursor] = useState<string | null>(null)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  // Scroll height before older messages were prepended, so the view stays put.
  const prependAnchorRef = useRef<number | null>(null)
  // Tracks the thread whose messages are currently owned by this pane (loaded or
  // in-flight). Always start null so a mount with an already-selected thread
  // still fetches instead of rendering a blank pane.
  const loadedThreadIdRef = useRef<string | null>(null)
  const loadGenerationRef = useRef(0)

  const showConversation = !chatsOpen || chatsLayout === 'column'
  const isNewChat = messages.length === 0 && !activeThreadId
  const latest = messages.at(-1)
  const reply = latest?.role === 'assistant' ? latest : undefined

  const getThreadsForActions = useCallback(
    () => (oracle ? oracle.threads : localThreads),
    [oracle, localThreads]
  )

  const applyThreadPatch = useCallback(
    (threadId: string, patch: ThreadPatch) => {
      if (oracle) {
        oracle.patchThreadLocally(threadId, patch)
      } else {
        setLocalThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, ...patch } : t)))
      }
    },
    [oracle]
  )

  const removeThreadLocally = useCallback(
    (threadId: string) => {
      if (oracle) {
        oracle.removeThreadLocally(threadId)
      } else {
        setLocalThreads((prev) => prev.filter((t) => t.id !== threadId))
      }
    },
    [oracle]
  )

  const restoreThreadLocally = useCallback(
    (thread: any) => {
      if (oracle) {
        oracle.restoreThreadLocally(thread)
      } else {
        setLocalThreads((prev) => (prev.some((t) => t.id === thread.id) ? prev : [...prev, thread]))
      }
    },
    [oracle]
  )

  const handleActiveThreadRemoved = useCallback(
    (removedThreadId: string) => {
      if (activeThreadId === removedThreadId) {
        if (oracle) {
          oracle.setActiveThreadId(null)
        } else {
          setLocalActiveThreadId(null)
          onThreadChange?.(null)
        }
        setMessages([])
      }
    },
    [oracle, activeThreadId, onThreadChange]
  )

  const { pinThread, archiveThread, renameThread, deleteThread } = useThreadActions({
    userId,
    getThreads: getThreadsForActions,
    applyLocalPatch: applyThreadPatch,
    removeLocalThread: removeThreadLocally,
    restoreLocalThread: restoreThreadLocally,
    onActiveThreadRemoved: handleActiveThreadRemoved,
  })

  // Reset to empty messages when activeThreadId is null, or fetch thread messages if set
  useEffect(() => {
    if (!activeThreadId) {
      loadGenerationRef.current += 1
      loadedThreadIdRef.current = null
      setMessages((prev) => (prev.length === 0 ? prev : []))
      return
    }

    if (loadedThreadIdRef.current === activeThreadId) {
      return
    }

    const generation = ++loadGenerationRef.current
    loadedThreadIdRef.current = activeThreadId
    setMessages([])
    setEarlierCursor(null)

    if (!userId) return

    void oracleAuthData(userId)
      .then((auth) =>
        getAIMessagesFn({ data: { threadId: activeThreadId, limit: PAGE_SIZES.oracleMessages + 1, ...auth } }),
      )
      .then((records) => {
        if (generation !== loadGenerationRef.current) return
        if (Array.isArray(records) && records.length > 0) {
          const page = splitEarlierPage(records.map((r: any) => toChatMessage(r, isMounted)))
          setEarlierCursor(page.earlierCursor)
          setMessages(page.messages)
        } else {
          setMessages([])
        }
      })
      .catch((err) => {
        if (generation !== loadGenerationRef.current) return
        console.warn('Failed to load thread messages:', err)
        setMessages([])
      })
  }, [activeThreadId, userId, isMounted, isGuest, selectedModelId])

  const loadEarlierMessages = async () => {
    if (!earlierCursor || !activeThreadId || !userId || loadingEarlier) return
    const threadId = activeThreadId
    const generation = loadGenerationRef.current
    setLoadingEarlier(true)
    try {
      const auth = await oracleAuthData(userId)
      const records = await getAIMessagesFn({
        data: { threadId, limit: PAGE_SIZES.oracleMessages + 1, before: earlierCursor, ...auth },
      })
      if (generation !== loadGenerationRef.current) return
      const page = splitEarlierPage((Array.isArray(records) ? records : []).map((r: any) => toChatMessage(r, isMounted)))
      const el = conversationRef.current
      prependAnchorRef.current = el ? el.scrollHeight - el.scrollTop : null
      stickToBottomRef.current = false
      setEarlierCursor(page.earlierCursor)
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id))
        return [...page.messages.filter((m) => !seen.has(m.id)), ...prev]
      })
    } catch (err) {
      console.warn('Failed to load earlier messages:', err)
    } finally {
      setLoadingEarlier(false)
    }
  }

  // A cleared pane (new chat, removed thread) has nothing earlier to load.
  useEffect(() => {
    if (messages.length === 0 && earlierCursor) setEarlierCursor(null)
  }, [messages.length, earlierCursor])

  // After older messages land above, keep the same message under the reader's eye.
  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current
    const el = conversationRef.current
    if (anchor == null || !el) return
    prependAnchorRef.current = null
    el.scrollTop = el.scrollHeight - anchor
  }, [messages])

  // Keep the message pane pinned to the latest turn without scrolling outer HUD containers.
  const scrollConversationToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = conversationRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior })
    } else {
      el.scrollTop = el.scrollHeight
    }
  }, [])

  const handleConversationScroll = useCallback(() => {
    const el = conversationRef.current
    if (!el) return
    readingPositionRef.current = el.scrollTop
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX
    stickToBottomRef.current = nearBottom
    setIsAwayFromBottom(!nearBottom)
  }, [])

  // Follow a live stream until the reader scrolls up. A saved or single-shot
  // answer can be taller than the pane. Start at its first line in that case.
  useLayoutEffect(() => {
    const previous = lastReplyRef.current
    lastReplyRef.current = reply
    if (messages.length === 0) {
      readingPositionRef.current = 0
      stickToBottomRef.current = true
      setIsAwayFromBottom(false)
      return
    }
    const el = conversationRef.current
    if (!el || !stickToBottomRef.current) return
    if (!isSending && reply && (reply.id !== previous?.id || !previous.content)) {
      const answer = el.querySelector<HTMLElement>('[data-role="assistant"]:last-child')
      if (answer && answer.offsetHeight > el.clientHeight) {
        el.scrollTop = answer.offsetTop - 26
        handleConversationScroll()
        return
      }
    }
    scrollConversationToBottom()
  }, [messages, reply, isSending, scrollConversationToBottom, handleConversationScroll])

  // Opening Chats takes over a narrow pane. Restore its reading position on
  // return, and keep the end in sight when the composer or keyboard resizes.
  useLayoutEffect(() => {
    const el = conversationRef.current
    if (!el || !showConversation) return
    if (!stickToBottomRef.current) el.scrollTop = readingPositionRef.current
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) scrollConversationToBottom()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [showConversation, isNewChat, scrollConversationToBottom])

  const handleJumpToLatest = () => {
    // Let the scroll handler hide the control once the animation arrives.
    scrollConversationToBottom(prefersReducedMotion() ? 'auto' : 'smooth')
  }

  const sendMessage = async (text: string, baseMessages: ChatMessage[] = messages) => {
    setErrorMessage(null)
    if (usage.blocked) {
      setDraft((previous) => previous || text)
      return
    }
    if (userId && !activeThreadId && isAtChatLimit) {
      setErrorMessage(getChatLimitError().message)
      setDraft((prev) => prev || text)
      return
    }
    if (draftTaskKeyRef.current) {
      reportAlignmentAction(draftTaskKeyRef.current)
      draftTaskKeyRef.current = null
    }
    stickToBottomRef.current = true
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      timestamp: getTimeString(),
    }

    const assistantId = (Date.now() + 1).toString()
    setMessages([
      ...baseMessages,
      userMsg,
      {
        id: assistantId,
        role: 'assistant',
        content: '',
        timestamp: getTimeString(),
        isGuest: isGuest,
      },
    ])
    setIsSending(true)
    entityBridge.notifyStreamStart()
    const controller = new AbortController()
    abortRef.current = controller

    let pendingStreamText = ''
    let streamFrameId: number | null = null
    const flushStreamText = () => {
      streamFrameId = null
      const text = pendingStreamText
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, content: text } : m))
      )
    }
    const queueStreamText = (fullText: string) => {
      pendingStreamText = fullText
      entityBridge.ingestStreamText(fullText)
      if (streamFrameId == null) {
        streamFrameId = requestAnimationFrame(flushStreamText)
      }
    }

    const applyThreadId = (newThreadId: string) => {
      if (!newThreadId || newThreadId === activeThreadId) return
      loadedThreadIdRef.current = newThreadId
      if (oracle) {
        oracle.setActiveThreadId(newThreadId)
        oracle.refreshThreads()
      } else {
        setLocalActiveThreadId(newThreadId)
        if (userId) {
          refreshLocalThreads()
        }
      }
      if (onThreadCreated) {
        onThreadCreated(newThreadId)
      }
    }

    try {
      const payloadMessages = [...baseMessages, userMsg]
        .filter((m) => Boolean(m.content && m.content.trim()))
        .map((m) => ({
          role: m.role,
          content: m.content,
        }))

      const labelReply = (skillId: string) => {
        const skill = skillOptions.find((s) => s.id === skillId)
        if (!skill) return
        // A skill the Oracle picked stays on for the chat, like one the member picked.
        setActiveSkillId(skill.id)
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, skill: { id: skill.id, name: skill.name } } : m)),
        )
      }
      const res = await streamOracleChat({
        messages: payloadMessages,
        userId: userId || undefined,
        threadId: activeThreadId || undefined,
        model: requestedModel && canUseOracleChatModel(requestedModel, accessTier) ? requestedModel.id : undefined,
        skillId: activeSkill?.id,
        signal: controller.signal,
        onThreadId: applyThreadId,
        onChunk: queueStreamText,
        onSkill: labelReply,
        onReads: (reads) => {
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, reads } : m)))
        },
        // The page behind the chat, so "summarize this" means that page. The full
        // Oracle page has nothing behind it.
        page: typeof window !== 'undefined' && !window.location.pathname.startsWith('/oracle')
          ? window.location.pathname
          : undefined,
      })

      if (res.threadId) {
        applyThreadId(res.threadId)
        if (!activeThreadId && userId) {
          // The server has awaited title persistence before closing the stream.
          if (oracle) await oracle.refreshThreads()
          else await refreshLocalThreads()
        }
      }

      entityBridge.ingestStreamText(res.text)
      entityBridge.notifyStreamEnd(false)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: res.text,
                isGuest: Boolean(res.isGuest || isGuest),
              }
            : m
        )
      )
    } catch (err: any) {
      if (streamFrameId != null) {
        cancelAnimationFrame(streamFrameId)
        streamFrameId = null
      }
      const partial = pendingStreamText
      if (isAbortError(err) || controller.signal.aborted) {
        entityBridge.notifyStreamEnd(false)
        // Keep whatever arrived and mark it, so a stopped reply never looks finished.
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: partial, stopped: true } : m))
        )
      } else if (partial.trim()) {
        entityBridge.notifyStreamEnd(true)
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: partial } : m))
        )
        setErrorMessage(err?.message || 'The reply was cut off. Please try again.')
      } else {
        entityBridge.notifyStreamEnd(true)
        if (err?.status === 429) setDraft((previous) => previous || text)
        const failedError = err?.message || 'Something went wrong sending your message. Please try again.'
        setMessages((prev) =>
          prev
            .filter((m) => m.id !== assistantId)
            .map((m) => (m.id === userMsg.id ? { ...m, failedError } : m))
        )
      }
    } finally {
      if (streamFrameId != null) {
        cancelAnimationFrame(streamFrameId)
      }
      if (abortRef.current === controller) abortRef.current = null
      setIsSending(false)
      void usage.refresh()
    }
  }

  const handlePromptSubmit = ({ text }: { text: string }) => {
    void sendMessage(text)
  }

  const handleStop = () => {
    abortRef.current?.abort()
  }

  // Abort an in-flight reply when the pane unmounts or switches threads.
  useEffect(() => () => abortRef.current?.abort(), [])

  const handleRetryFailed = (failedId: string) => {
    const index = messages.findIndex((m) => m.id === failedId)
    if (index < 0) return
    void sendMessage(messages[index].content, messages.slice(0, index))
  }

  const handleEditFailed = (failedId: string) => {
    const failed = messages.find((m) => m.id === failedId)
    if (!failed) return
    setMessages((prev) => prev.filter((m) => m.id !== failedId))
    handleDraftChange(failed.content)
  }

  const handleModeSwitch = (targetMode: OracleDisplayMode) => {
    if (oracle) {
      oracle.setMode(targetMode)
    }
  }

  const handleToggleChats = () => {
    if (!chatsOpen) {
      if (oracle) {
        oracle.refreshThreads()
      } else if (userId) {
        refreshLocalThreads()
      }
    }
    if (chatsOpen) closeChats()
    else {
      setFocusChatsOnOpen(true)
      setChatsOpen(true)
    }
  }

  const handleSelectThread = (selectedId: string) => {
    if (selectedId !== activeThreadId) {
      abortRef.current?.abort()
      entityBridge.reset()
      loadedThreadIdRef.current = null
      setMessages([])
      setActiveSkillId(null)
    }
    if (oracle) {
      oracle.setActiveThreadId(selectedId)
    } else {
      setLocalActiveThreadId(selectedId)
      onThreadChange?.(selectedId)
    }
    if (chatsLayout === 'takeover') closeChats(false)
  }

  const handleNewChat = () => {
    abortRef.current?.abort()
    entityBridge.reset()
    if (oracle) {
      oracle.setActiveThreadId(null)
    } else {
      setLocalActiveThreadId(null)
      onThreadChange?.(null)
    }
    setMessages([])
    setErrorMessage(null)
    setActiveSkillId(null)
    if (chatsLayout === 'takeover') closeChats(false)
  }

  const handleClose = () => {
    if (oracle) {
      oracle.setMode('closed')
    }
    if (onClose) {
      onClose()
    }
  }

  // Choose the starter layout from the width left beside the chats list.
  const isNarrow = panelWidth - (chatsOpen && chatsLayout === 'column' ? 288 : 0) < INLINE_COMPOSER_MIN_WIDTH
  // Phones lift the docked box by the part of the keyboard that covers this panel.
  const isPhone = useIsPhone()
  const latestChat = useMemo(() => (userId ? pickLatestChat(threads) : null), [userId, threads])
  const keyboardInset = useKeyboardInset(isPhone, rootRef)

  // Ctrl/Cmd+Shift+O starts a new chat, as in ChatGPT.
  const newChatRef = useRef<() => void>(() => {})
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'o' || !e.shiftKey || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      newChatRef.current()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id

  newChatRef.current = () => {
    if (!isAtChatLimit) handleNewChat()
  }

  const handleRootKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !closeOnEscape || chatsOpen || isAuthModalOpen) return
    const target = e.target as HTMLElement | null
    const nested = target?.closest?.('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')
    if (nested && !nested.contains(e.currentTarget)) return
    e.preventDefault()
    handleClose()
  }

  const composer = (
    <PromptInput
      sendDisabled={usage.blocked}
      variant="floating"
      compact={isPhone}
      value={draft}
      onValueChange={handleDraftChange}
      onSubmit={handlePromptSubmit}
      onStop={handleStop}
      status={isSending ? 'streaming' : 'ready'}
      placeholder={placeholder}
      autoFocus
      accessTier={accessTier}
      skills={skillOptions}
      activeSkill={activeSkill}
      onPickSkill={setActiveSkillId}
      onClearSkill={() => setActiveSkillId(null)}
    />
  )
  const headerButton = headerIconButtonClasses(isPhone)
  const windowControls = (
    <>
      {/* Phones always use the full-screen overlay, so there is nothing to switch to. */}
      {showModeControls && oracle && oracle.mode !== 'closed' && !isPhone && (
        <OracleModeMenu mode={oracle.mode === 'page' ? 'fullscreen' : oracle.mode} onSelect={handleModeSwitch} />
      )}

      <button
        type="button"
        onClick={handleClose}
        className={headerButton}
        title="Close Panel"
        aria-label="Close"
      >
        <X className="w-4 h-4" />
      </button>
    </>
  )

  return (
    <div
      ref={rootRef}
      onKeyDown={handleRootKeyDown}
      style={keyboardInset ? { paddingBottom: keyboardInset } : undefined}
      className={`flex flex-col bg-surface-1/60 backdrop-blur-md border border-line-subtle shadow-menu font-sans overflow-hidden h-full w-full relative ${className}`}
    >
      <div className="oracle-chat-layout flex flex-1 min-h-0 overflow-hidden relative z-10">
        {/* Reserve the final width once; only the history surface animates. */}
        {chatsOpen && chatsLayout === 'column' && <div aria-hidden="true" className="w-72 shrink-0" />}
        {isChatsMounted && (
          <OracleChatsPanel
            id={chatsPanelId}
            touch={isPhone}
            onCollapse={() => closeChats()}
            onNewChat={handleNewChat}
            newChatDisabled={isAtChatLimit}
            newChatTitle={isAtChatLimit ? getChatLimitError().message : 'New chat (Ctrl+Shift+O)'}
            userId={userId}
            isAuthPending={isAuthPending}
            threads={threads}
            activeThreadId={activeThreadId}
            isLoadingThreads={isLoadingThreads}
            layout={chatsLayout}
            isOpen={chatsOpen}
            autoFocusOnOpen={focusChatsOnOpen}
            usageSnapshot={usage.snapshot}
            usageUnavailable={usage.unavailable}
            onSelectThread={handleSelectThread}
            onPin={pinThread}
            onArchive={archiveThread}
            onRename={renameThread}
            onDelete={deleteThread}
            onOpenAuthModal={() => {
              setIsAuthModalOpen(true)
              closeChats(false)
            }}
          />
        )}

        {showConversation && (
          <div className="oracle-pane flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative bg-abyss">
            {/* Header: conversation controls on the left, window controls on the right */}
            <div className={`oracle-header-row oracle-chat-header flex shrink-0 items-center justify-between px-2 select-none ${headerClassName}`}>
              <div className="flex items-center gap-0.5 min-w-0 flex-1">
                {!chatsOpen && (
                  <button
                    ref={chatsButtonRef}
                    type="button"
                    onClick={handleToggleChats}
                    className={headerButton}
                    title="Open chats"
                    aria-label="Open chats"
                    aria-expanded={false}
                    aria-controls={chatsPanelId}
                  >
                    {isPhone ? (
                      <ChatListIcon className="w-4 h-4" />
                    ) : (
                      <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                )}
                <div className="min-w-0 pointer-events-auto" onPointerDown={(e) => e.stopPropagation()}>
                  <OracleModelPicker
                    selectedModel={selectedModel}
                    accessTier={accessTier}
                    showModelNames={Boolean(userId) && isAdmin(user, memberProfile?.role ?? null)}
                    onSelectModel={(id) => {
                      if (canUseOracleChatModel(getOracleModel(id), accessTier)) setModelChoice({ userId, id })
                    }}
                  />
                </div>
              </div>

              <div
                className="flex items-center justify-end gap-0.5 shrink-0 pointer-events-auto"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleNewChat}
                  disabled={isAtChatLimit || chatsOpen}
                  aria-hidden={chatsOpen}
                  tabIndex={chatsOpen ? -1 : undefined}
                  className={cn(
                    headerButton,
                    'overflow-hidden transition-[width,min-width,opacity,transform,margin,color,background-color] duration-200 ease-out motion-reduce:transition-none',
                    chatsOpen
                      ? 'w-0 min-w-0 px-0 !opacity-0 scale-75 pointer-events-none -mr-0.5'
                      : 'opacity-100 scale-100',
                  )}
                  title={isAtChatLimit ? getChatLimitError().message : 'New chat (Ctrl+Shift+O)'}
                  aria-label="New chat"
                >
                  <SquarePen className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                {windowControls}
              </div>
            </div>

            {/* Error Alert */}
            {errorMessage && (
              <div className="bg-crimson-soft border-b border-crimson-aggro/40 px-3 py-1.5 text-2xs text-crimson-text flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-crimson-text shrink-0" />
                  <span>{errorMessage}</span>
                </div>
                <button onClick={() => setErrorMessage(null)} className="text-crimson-text hover:text-ink rounded-control px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow">
                  ×
                </button>
              </div>
            )}

            <SynapticEntityHud
              bridge={entityBridge}
              isGuest={isGuest}
              isPhone={isPhone}
              isCompact={isCompact}
              isNarrow={isNarrow}
              isNewChat={isNewChat}
              disabled={isSending || usage.blocked}
              shortcuts={starterChips}
              moreIdeas={starterIdeas}
              onSubmitShortcut={handlePromptSubmit}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              composer={composer}
              continueChat={
                isNewChat && latestChat && !(chatsOpen && chatsLayout === 'column')
                  ? { title: latestChat.title || 'Untitled chat', onOpen: () => handleSelectThread(latestChat.id) }
                  : null
              }
            >
              <div data-oracle-view="chat" className="flex-1 min-h-0 relative flex flex-col">
                <Conversation
                  ref={conversationRef}
                  onScroll={handleConversationScroll}
                  className="oracle-thread pt-6 sm:pt-7 relative min-h-0 overscroll-contain"
                  aria-label="Conversation"
                  role="log"
                  aria-live="polite"
                  aria-busy={isSending}
                >
                  <ConversationContent>
                    {earlierCursor && (
                      <LoadMoreButton
                        label="Load earlier messages"
                        loading={loadingEarlier}
                        testId="oracle-load-earlier"
                        className="pb-2"
                        onClick={() => void loadEarlierMessages()}
                      />
                    )}
                    {messages.map((msg) => {
                      const isAssistant = msg.role === 'assistant'
                      const isStreamingThis = isSending && msg.id === lastAssistantId
                      const showGuestNudge =
                        isAssistant && (msg.isGuest || isGuest) && Boolean(msg.content) && !isStreamingThis && msg.id === lastAssistantId
                      const actions = msg.failedError ? (
                        <>
                          <MessageRetryButton onRetry={() => handleRetryFailed(msg.id)} />
                          <button
                            type="button"
                            onClick={() => handleEditFailed(msg.id)}
                            className="inline-flex items-center h-7 px-1.5 rounded-control text-2xs text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                          >
                            Edit
                          </button>
                        </>
                      ) : isAssistant && msg.content && !isStreamingThis ? (
                        <>
                          <MessageCopyButton text={msg.content} />
                          {showGuestNudge && (
                            <button
                              type="button"
                              onClick={() => setIsAuthModalOpen(true)}
                              className="ml-2 text-xs text-ink-muted hover:text-cyan-glow rounded-control cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                            >
                              Sign up free to save this chat
                            </button>
                          )}
                        </>
                      ) : undefined

                      return (
                        <Message
                          key={msg.id}
                          data-role={msg.role}
                          className={msg === latest || (reply && msg === messages.at(-2)) ? 'oracle-enter' : ''}
                          from={msg.role === 'user' ? 'user' : 'assistant'}
                          timestamp={msg.timestamp}
                          senderLabel={
                            msg.role === 'user'
                              ? resolveMemberPublicName({
                                  userId,
                                  handle: memberHandle,
                                  larvaId: memberLarvaId,
                                })
                              : undefined
                          }
                          user={msg.role === 'user' && user ? { ...user, avatarConfig: memberAvatar } : undefined}
                          avatarPending={msg.role === 'user' ? memberAvatarPending : undefined}
                          actions={actions}
                          actionsAlwaysVisible={Boolean(msg.failedError || showGuestNudge)}
                        >
                          <MessageContent>
                            {isAssistant && msg.skill && (
                              <Link
                                to="/character/shop"
                                search={{ tab: 'skills', skill: msg.skill.id } as never}
                                className="mb-1 inline-flex items-center gap-1 rounded-chip text-2xs font-medium text-ink-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
                                title="About this skill"
                              >
                                <ScrollText className="w-3 h-3 text-cyan-glow" aria-hidden="true" />
                                Using {msg.skill.name}
                              </Link>
                            )}
                            {msg.role === 'user' ? (
                              msg.content
                            ) : msg.content ? (
                              <MessageResponse className="!text-md [overflow-wrap:anywhere]">
                                {isStreamingThis ? withStreamingCursor(msg.content) : msg.content}
                              </MessageResponse>
                            ) : msg.stopped ? null : (
                              <MessageThinkingDots />
                            )}
                            {msg.stopped && (
                              <p className="text-2xs text-ink-muted">
                                {msg.content ? 'Stopped.' : 'Stopped before a reply came through.'}
                              </p>
                            )}
                            {isAssistant && msg.reads?.length ? (
                              <OracleReadCards reads={msg.reads} signedIn={Boolean(userId)} />
                            ) : null}
                          </MessageContent>
                          {msg.failedError && (
                            <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-2xs text-crimson-text">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{msg.failedError}</span>
                            </p>
                          )}
                        </Message>
                      )
                    })}
                  </ConversationContent>
                </Conversation>
                <div
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute inset-x-0 bottom-0 h-16 max-h-full bg-gradient-to-t from-abyss via-abyss/70 to-transparent transition-opacity duration-150 motion-reduce:transition-none',
                    !isAwayFromBottom && 'opacity-0',
                  )}
                />
                <button
                  type="button"
                  aria-label="Jump to latest"
                  aria-hidden={!isAwayFromBottom}
                  disabled={!isAwayFromBottom}
                  onClick={handleJumpToLatest}
                  className={cn(
                    'absolute bottom-3 left-1/2 -translate-x-1/2 z-20 inline-flex size-8 items-center justify-center rounded-full bg-surface-2 border border-line shadow-menu text-ink-body hover:text-ink hover:border-line-hover cursor-pointer',
                    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow transition duration-150 motion-reduce:transition-none',
                    isPhone && 'after:absolute after:-inset-1.5 after:rounded-full',
                    !isAwayFromBottom && 'pointer-events-none translate-y-1 opacity-0',
                  )}
                >
                  <ArrowDown className="size-3.5" aria-hidden />
                </button>
              </div>
            </SynapticEntityHud>
          </div>
        )}
      </div>

      {/* Auth Modal Triggered from In-Chat Gating CTAs */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        initialMode="signup"
      />
    </div>
  )
}

