import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useId, useMemo } from 'react'
import {
  X,
  PanelLeftOpen,
  SquarePen,
  AlertCircle,
  Shield,
  UserPlus,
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
import { PromptInput } from '../ai-elements/prompt-input'
import { ORACLE_DRAFT_EVENT, reportAlignmentAction, takeOracleDraft } from '@/lib/alignment-actions'
import { NewChatScreen, pickLatestChat, pickRecentChats, type PromptIdeaGroup, type PromptShortcut } from './NewChatScreen'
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
  OracleEntityModeToggle,
  OracleModeMenu,
  STORAGE_KEY_ORACLE_VIEW_MODE,
  headerIconButtonClasses,
  type OracleViewMode,
} from './OracleHeaderControls'
import { SynapticEntityHud } from './SynapticEntityHud'
import { useThreadActions, type ThreadPatch } from './useThreadActions'
import { getAIMessagesFn, getAIThreadsFn } from '../../lib/server/api'
import { useAccountProfile } from '../../hooks/useAccountProfile'
import { PAGE_SIZES } from '@/lib/pagination'
import { LoadMoreButton } from '@/components/ui/LoadMoreButton'
import { streamOracleChat } from '../../lib/ai/stream-oracle-chat-client'
import { createOracleEntityBridge, type OracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'
import {
  CORE_DIVE_IN_MS,
  canPlayCoreMotion,
  diveIntoCore,
  fadeInChat,
  fadeOutChat,
  surfaceFromCore,
} from '@/lib/ai/oracle-core-dive'
import { useSafeOracle, OracleMode } from '../hud/OracleContext'
import { getOracleDefaultModelId, canUseOracleChatModel, getOracleModel, DEFAULT_ORACLE_PLACEHOLDER, type OracleAccessTier } from '../../lib/ai/oracle-models'
import { AuthModal } from '../AuthModal'
import { useAuthSession } from '../../hooks/useAuthSession'
import { BenthicCTAButton } from '../hud/BenthicCTAButton'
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
  /** Enabled only by the full-page /oracle workspace. */
  allowEntityMode?: boolean
  /** Initial view mode ('standard' chat vs 'entity' 3D core). */
  initialViewMode?: OracleViewMode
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
  initialViewMode,
  allowEntityMode = false,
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
  const [preferredViewMode, setViewMode] = useState<OracleViewMode>(initialViewMode ?? 'standard')
  const viewMode = allowEntityMode ? preferredViewMode : 'standard'

  useEffect(() => {
    if (!allowEntityMode || initialViewMode) return
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ORACLE_VIEW_MODE)
      if (saved === 'entity' || saved === 'standard') setViewMode(saved)
    } catch {}
  }, [allowEntityMode, initialViewMode])
  const entityBridgeRef = useRef<OracleEntityBridge | null>(null)
  if (!entityBridgeRef.current) {
    entityBridgeRef.current = createOracleEntityBridge()
  }
  const entityBridge = entityBridgeRef.current

  // Core view toggle motion ("dive in"): the chat fades, then the core opens out of the
  // header's small core button; on the way out it shrinks back into it. Instant under
  // reduced motion or where the Web Animations API is missing.
  const coreToggleRef = useRef<HTMLButtonElement>(null)
  const coreLayerRef = useRef<HTMLDivElement>(null)
  const coreSwitchingRef = useRef(false)
  const [coreDive, setCoreDive] = useState<'in' | 'out' | null>(null)

  const commitViewMode = useCallback((next: OracleViewMode) => {
    setViewMode(next)
    try {
      localStorage.setItem(STORAGE_KEY_ORACLE_VIEW_MODE, next)
    } catch {}
  }, [])

  const handleToggleViewMode = useCallback(async () => {
    if (coreSwitchingRef.current) return
    if (viewMode !== 'entity') {
      const chatView = rootRef.current?.querySelector('[data-oracle-view="chat"]')
      if (canPlayCoreMotion(chatView)) {
        coreSwitchingRef.current = true
        await fadeOutChat(chatView)
        setCoreDive('in')
      }
      commitViewMode('entity')
      return
    }
    const layer = coreLayerRef.current
    if (canPlayCoreMotion(layer)) {
      coreSwitchingRef.current = true
      await surfaceFromCore(layer, coreToggleRef.current)
      setCoreDive('out')
    }
    commitViewMode('standard')
  }, [viewMode, commitViewMode])

  useLayoutEffect(() => {
    if (!coreDive) return
    if (coreDive === 'in' && viewMode === 'entity' && coreLayerRef.current) {
      void diveIntoCore(coreLayerRef.current, coreToggleRef.current).finally(() => {
        coreSwitchingRef.current = false
      })
    } else {
      if (coreDive === 'out') fadeInChat(rootRef.current?.querySelector('[data-oracle-view="chat"]') ?? null)
      coreSwitchingRef.current = false
    }
    setCoreDive(null)
  }, [coreDive, viewMode])

  const handleDraftChange = useCallback(
    (nextDraft: string) => {
      setDraft(nextDraft)
      entityBridge.notifyUserTyping(nextDraft.length)
    },
    [entityBridge]
  )

  const [isAwayFromBottom, setIsAwayFromBottom] = useState(false)
  const conversationRef = useRef<HTMLDivElement>(null)
  const hadUserMessagesRef = useRef(false)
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

  // Check if current conversation has active user messages
  const hasUserMessages = messages.some((m) => m.role === 'user')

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

  // Follow new text only while the member is at the bottom. Scrolling up to reread
  // stops the pull and shows a Jump to latest button instead.
  useLayoutEffect(() => {
    if (!hasUserMessages) {
      hadUserMessagesRef.current = false
      stickToBottomRef.current = true
      setIsAwayFromBottom(false)
      return
    }

    const justEnteredConversation = !hadUserMessagesRef.current
    hadUserMessagesRef.current = true
    if (justEnteredConversation) stickToBottomRef.current = true
    if (!stickToBottomRef.current) return
    scrollConversationToBottom(justEnteredConversation || isSending ? 'auto' : 'smooth')
  }, [messages, isSending, hasUserMessages, scrollConversationToBottom])

  const handleConversationScroll = useCallback(() => {
    const el = conversationRef.current
    if (!el) return
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX
    stickToBottomRef.current = nearBottom
    setIsAwayFromBottom((prev) => (prev === !nearBottom ? prev : !nearBottom))
  }, [])

  const handleJumpToLatest = () => {
    stickToBottomRef.current = true
    setIsAwayFromBottom(false)
    scrollConversationToBottom('smooth')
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

  const handleModeSwitch = (targetMode: OracleMode) => {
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
    else setChatsOpen(true)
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

  const showConversation = !chatsOpen || chatsLayout === 'column'
  const isNewChat = !hasUserMessages && !activeThreadId
  // Narrow panels (phones, popout, sidebar) keep the prompt box docked at the bottom
  // from the first message, so it sits above the keyboard and never jumps after sending.
  const isNarrow = panelWidth - (chatsOpen && chatsLayout === 'column' ? 288 : 0) < INLINE_COMPOSER_MIN_WIDTH
  // Phones lift the docked box by the part of the keyboard that covers this panel.
  const isPhone = useIsPhone()
  // A few recent chats on the empty screen; hidden while the full chats column is open beside it.
  const recentChats = useMemo(
    () => (userId && !(chatsOpen && chatsLayout === 'column') ? pickRecentChats(threads) : []),
    [userId, chatsOpen, chatsLayout, threads]
  )
  const latestChat = useMemo(() => (userId ? pickLatestChat(threads) : null), [userId, threads])
  // Phones: while the big core is showing, the bottom bar's orb drains into it.
  const setCoreViewOpen = oracle?.setCoreViewOpen
  const coreViewShowing = allowEntityMode && isPhone && viewMode === 'entity'
  useEffect(() => {
    if (!setCoreViewOpen) return
    setCoreViewOpen(coreViewShowing)
    return () => setCoreViewOpen(false)
  }, [setCoreViewOpen, coreViewShowing])
  const keyboardInset = useKeyboardInset(isPhone, rootRef)

  // The keyboard shrinks the message pane, so keep the latest turn in view as it opens.
  useLayoutEffect(() => {
    if (keyboardInset > 0 && stickToBottomRef.current) scrollConversationToBottom('auto')
  }, [keyboardInset, scrollConversationToBottom])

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
  const activeThreadTitle = activeThreadId
    ? (threads.find((t: any) => t.id === activeThreadId)?.title as string | undefined) || null
    : null
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id

  newChatRef.current = () => {
    if (!isAtChatLimit) handleNewChat()
  }

  const handleRootKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !closeOnEscape || chatsOpen || isAuthModalOpen) return
    const target = e.target as HTMLElement | null
    if (target?.closest?.('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')) return
    e.preventDefault()
    handleClose()
  }

  const composer = (variant: 'docked' | 'inline' | 'floating') => (
    <div>
      <PromptInput
        sendDisabled={usage.blocked}
        variant={variant}
        compact={isPhone}
        value={draft}
        onValueChange={handleDraftChange}
        onSubmit={handlePromptSubmit}
        onStop={handleStop}
        status={isSending ? 'streaming' : 'ready'}
        placeholder={placeholder}
        autoFocus
        accessTier={accessTier}
        showModelNames={Boolean(userId) && isAdmin(user, memberProfile?.role ?? null)}
        selectedModel={selectedModel}
        onSelectModel={(id) => {
          if (canUseOracleChatModel(getOracleModel(id), accessTier)) setModelChoice({ userId, id })
        }}
        skills={skillOptions}
        activeSkill={activeSkill}
        onPickSkill={setActiveSkillId}
        onClearSkill={() => setActiveSkillId(null)}
      />
    </div>
  )
  const headerButton = headerIconButtonClasses(isPhone)
  const windowControls = (
    <>
      {allowEntityMode && (
        <OracleEntityModeToggle
          ref={coreToggleRef}
          viewMode={viewMode}
          onToggle={handleToggleViewMode}
          touch={isPhone}
        />
      )}

      {/* Phones always use the full page, so there is nothing to switch to. */}
      {showModeControls && oracle && oracle.mode !== 'closed' && !isPhone && (
        <OracleModeMenu mode={oracle.mode} onSelect={handleModeSwitch} />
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
      <div className="flex flex-1 min-h-0 overflow-hidden relative z-10">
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
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative">
            {/* Header: conversation controls on the left, window controls on the right */}
            <div className={`h-12 px-2 border-b border-line-subtle flex items-center justify-between gap-2 shrink-0 select-none relative z-10 ${headerClassName}`}>
              <div className="flex items-center gap-0.5 min-w-0 flex-1">
                {!chatsOpen && (
                  <>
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
                      <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNewChat}
                      disabled={isAtChatLimit}
                      className={headerButton}
                      title={isAtChatLimit ? getChatLimitError().message : 'New chat (Ctrl+Shift+O)'}
                      aria-label="New chat"
                    >
                      <SquarePen className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                {activeThreadTitle && (
                  <span
                    className="ml-1.5 text-sm font-medium text-ink truncate pointer-events-none"
                    title={activeThreadTitle}
                  >
                    {activeThreadTitle}
                  </span>
                )}
              </div>

              <div
                className="flex items-center gap-0.5 shrink-0 pointer-events-auto"
                onPointerDown={(e) => e.stopPropagation()}
              >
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

            {viewMode === 'entity' ? (
              <div ref={coreLayerRef} data-oracle-view="core" className="flex-1 min-h-0 flex flex-col">
              <SynapticEntityHud
                deferCanvasMs={coreDive === 'in' ? CORE_DIVE_IN_MS * 0.55 : 0}
                bridge={entityBridge}
                messages={messages}
                isSending={isSending}
                isGuest={isGuest}
                isPhone={isPhone}
                isCompact={isCompact}
                shortcuts={starterChips}
                onSubmitShortcut={handlePromptSubmit}
                onRetryFailed={handleRetryFailed}
                onEditFailed={handleEditFailed}
                onOpenAuthModal={() => setIsAuthModalOpen(true)}
                composer={composer('floating')}
                continueChat={
                  isNewChat && latestChat
                    ? { title: latestChat.title || 'Untitled chat', onOpen: () => handleSelectThread(latestChat.id) }
                    : null
                }
              />
              </div>
            ) : (
              <>
                {isNewChat ? (
                  <div data-oracle-view="chat" className="flex-1 overflow-y-auto min-h-0 relative">
                    <NewChatScreen
                      isGuest={isGuest}
                      onSubmit={handlePromptSubmit}
                      disabled={isSending || usage.blocked}
                      onOpenAuthModal={() => setIsAuthModalOpen(true)}
                      shortcuts={starterChips}
                      moreIdeas={starterIdeas}
                      composer={isNarrow ? undefined : composer('inline')}
                      recentChats={recentChats}
                      onOpenChat={handleSelectThread}
                      onShowAllChats={handleToggleChats}
                    />
                  </div>
                ) : (
                  <div data-oracle-view="chat" className="flex-1 min-h-0 relative flex flex-col">
                    <Conversation
                      ref={conversationRef}
                      onScroll={handleConversationScroll}
                      className="flex-1 min-h-0 pb-16"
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
                            isAssistant && (msg.isGuest || isGuest) && Boolean(msg.content) && msg.id === lastAssistantId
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
                            <MessageCopyButton text={msg.content} />
                          ) : undefined

                          return (
                            <Message
                              key={msg.id}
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
                              actionsAlwaysVisible={Boolean(msg.failedError)}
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
                                  <MessageResponse>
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
                                {showGuestNudge && (
                                  <div className="mt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-surface-2 px-3 py-2 rounded-control border border-line-subtle">
                                    <div className="text-2xs text-ink-body font-sans flex items-center gap-1.5 min-w-0">
                                      <Shield className="w-3 h-3 text-cyan-glow shrink-0" />
                                      <span>Sign up free to save this chat and keep asking.</span>
                                    </div>
                                    <BenthicCTAButton
                                      variant="cyan"
                                      size="sm"
                                      onClick={() => setIsAuthModalOpen(true)}
                                      className="w-full sm:w-auto shrink-0 !min-h-0 !py-0.5 !px-2.5"
                                    >
                                      <span className="flex items-center justify-center gap-1.5">
                                        <UserPlus className="w-3.5 h-3.5" />
                                        <span>Sign up</span>
                                      </span>
                                    </BenthicCTAButton>
                                  </div>
                                )}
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

                    {isAwayFromBottom && (
                      <button
                        type="button"
                        aria-label="Jump to latest"
                        onClick={handleJumpToLatest}
                        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 inline-flex size-8 items-center justify-center rounded-full bg-surface-2 border border-line shadow-menu text-ink-body hover:text-ink hover:border-line-hover transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow animate-in fade-in slide-in-from-bottom-1 duration-150"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {(!isNewChat || isNarrow) && (
                  // Overlap only the fade; the input stays in flow as its draft grows.
                  // Pointer events pass through the fade to the conversation beneath it.
                  <div className="relative z-10 shrink-0 -mt-12 pointer-events-none">{composer('docked')}</div>
                )}
              </>
            )}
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

