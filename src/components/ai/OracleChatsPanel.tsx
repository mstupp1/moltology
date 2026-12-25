import React, { useEffect, useId, useRef, useState } from 'react'
import { ChartNoAxesColumn, Lock, PanelLeftClose, Search, Settings, SquarePen, UserPlus, X } from 'lucide-react'
import { ThreadList, ThreadListSkeleton } from './ThreadList'
import type { ManagedThread } from './useThreadActions'
import { BenthicCTAButton } from '../hud/BenthicCTAButton'
import { HudButton } from '@/components/ui/HudButton'
import { HudGhostSkeleton } from '@/components/ui/HudGhostLoader'
import { CHAT_LIMIT } from '@/lib/ai/chat-retention'
import { OracleChatSearch } from './OracleChatSearch'
import { OracleUsage } from './OracleUsage'
import { OracleSettingsDialog } from './OracleChatSettings'
import { headerIconButtonClasses } from './OracleHeaderControls'
import type { OracleUsageSnapshot } from '@/lib/ai/usage-limits'

export interface OracleChatsPanelProps {
  id: string
  touch: boolean
  onCollapse: () => void
  onNewChat?: () => void
  newChatDisabled: boolean
  newChatTitle: string
  userId: string | null
  isAuthPending: boolean
  threads: ManagedThread[]
  activeThreadId: string | null
  isLoadingThreads: boolean
  layout?: 'column' | 'takeover'
  isOpen?: boolean
  usageSnapshot: OracleUsageSnapshot | null
  usageUnavailable: boolean
  onSelectThread: (id: string) => void
  onPin: (threadId: string, pinned: boolean) => void
  onArchive: (threadId: string, archived: boolean) => void
  onRename: (threadId: string, title: string) => void
  onDelete: (threadId: string) => void
  onOpenAuthModal: () => void
}

export const OracleChatsPanel: React.FC<OracleChatsPanelProps> = ({
  id,
  touch,
  onCollapse,
  onNewChat,
  newChatDisabled,
  newChatTitle,
  userId,
  isAuthPending,
  threads,
  activeThreadId,
  isLoadingThreads,
  layout = 'takeover',
  isOpen = true,
  usageSnapshot,
  usageUnavailable,
  onSelectThread,
  onPin,
  onArchive,
  onRename,
  onDelete,
  onOpenAuthModal,
}) => {
  const [showUsage, setShowUsage] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const usageId = useId()
  const [searchOpen, setSearchOpen] = useState(false)
  const collapseButtonRef = useRef<HTMLButtonElement>(null)
  const prevOpenRef = useRef(isOpen)
  const headerButton = headerIconButtonClasses(touch)
  const mobileBottomIconButton =
    'pointer-events-auto inline-flex items-center justify-center shrink-0 min-w-11 min-h-11 rounded-full border shadow-menu transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'
  const hasAccount = Boolean(userId && !isAuthPending)

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) collapseButtonRef.current?.focus()
    if (!isOpen) setSearchOpen(false)
    prevOpenRef.current = isOpen
  }, [isOpen])

  return (
    <section
      id={id}
      role="region"
      aria-label="Chats"
      data-testid="oracle-chats-panel"
      data-chats-layout={layout}
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`flex flex-col min-h-0 h-full bg-surface-1/95 backdrop-blur-xl font-sans overflow-hidden transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${isOpen ? 'animate-[oracle-chats-enter_200ms_ease-out] motion-reduce:animate-none' : ''} ${layout === 'column'
        ? 'absolute inset-y-0 left-0 z-20 w-72 shrink-0 border-r border-line-subtle'
        : isOpen ? 'relative w-full flex-1' : 'absolute inset-0 z-20 w-full'} ${isOpen ? 'opacity-100 translate-x-0' : 'pointer-events-none opacity-0 -translate-x-2'}`}
    >
      <div className="oracle-header-row flex shrink-0 items-center gap-1 px-3">
        <h2 className="min-w-0 flex-1 text-base font-semibold text-ink select-none">Synaptic Oracle</h2>
        {hasAccount && (
          <OracleChatSearch
            open={isOpen && searchOpen}
            onOpenChange={setSearchOpen}
            touch={touch}
            threads={threads}
            loading={isLoadingThreads}
            onSelectThread={onSelectThread}
            trigger={
              <button type="button" title="Search chats" aria-label="Search chats" className={headerButton}>
                <Search className="size-4" aria-hidden="true" />
              </button>
            }
          />
        )}
        <button
          ref={collapseButtonRef}
          type="button"
          title="Collapse chats"
          aria-label="Collapse chats"
          aria-expanded={true}
          aria-controls={id}
          onClick={onCollapse}
          className={headerButton}
        >
          {touch ? (
            <X className="w-4 h-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {!touch && onNewChat && (
        <div className="shrink-0 px-2 pb-2">
          <HudButton
            type="button"
            variant="ghost"
            size="sm"
            fullWidth
            className="justify-start text-ink"
            title={newChatTitle}
            onClick={onNewChat}
            disabled={newChatDisabled}
            icon={<SquarePen className="size-4" aria-hidden="true" />}
          >
            New chat
          </HudButton>
        </div>
      )}

      <div className={`flex-1 overflow-y-auto px-2 min-h-0 ${touch ? 'pb-20' : 'pb-2'}`}>
        {userId && !isAuthPending && !isLoadingThreads && threads.length >= CHAT_LIMIT && (
          <p className="px-2 pb-2 text-2xs text-ink" data-testid="chat-limit-note">
            Delete a chat to start another.
          </p>
        )}
        {isAuthPending ? (
          <div className="p-3 space-y-2 font-sans" data-testid="oracle-chats-auth-skeleton">
            <HudGhostSkeleton variant="cyan" preset="badge" width={88} height={14} />
            <HudGhostSkeleton variant="neutral" preset="text" width="100%" height={24} />
            <HudGhostSkeleton variant="neutral" preset="text" width="80%" height={24} />
          </div>
        ) : userId ? (
          isLoadingThreads ? (
            <ThreadListSkeleton />
          ) : threads.length === 0 ? (
            <div className="py-6 px-3 text-center text-xs text-ink-muted space-y-2">
              <p className="text-xs text-ink-muted">No chats yet. Your conversations will show up here.</p>
            </div>
          ) : (
            <ThreadList
              threads={threads}
              activeThreadId={activeThreadId}
              isLoadingThreads={false}
              density="comfortable"
              searchQuery=""
              onSelectThread={onSelectThread}
              onPin={onPin}
              onArchive={onArchive}
              onRename={onRename}
              onDelete={onDelete}
            />
          )
        ) : (
          <div className="p-3 space-y-3 font-sans">
            <div className="flex items-center space-x-2 text-cyan-glow">
              <Lock className="w-4 h-4 text-cyan-glow shrink-0" />
              <span className="eyebrow">GUEST MODE</span>
            </div>
            <p className="text-2xs text-ink-muted leading-relaxed">
              Guest chats aren't saved. Sign up free to keep them.
            </p>
            <BenthicCTAButton
              variant="cyan"
              size="sm"
              fullWidth
              onClick={onOpenAuthModal}
            >
              <span className="flex items-center justify-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5" />
                <span>Sign up free</span>
              </span>
            </BenthicCTAButton>
          </div>
        )}
      </div>
      {touch && (hasAccount || onNewChat) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col justify-end">
          {hasAccount && (
            <div
              id={usageId}
              aria-hidden={!showUsage}
              inert={!showUsage}
              className={`grid transition-[grid-template-rows,opacity] duration-250 ease-in-out motion-reduce:transition-none ${
                showUsage
                  ? 'grid-rows-[1fr] opacity-100 pointer-events-auto bg-surface-1/95 backdrop-blur-xl border-t border-line-subtle'
                  : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <section aria-label="Usage" className="max-h-64 overflow-y-auto p-3 space-y-3">
                  {!usageSnapshot && !usageUnavailable && <p role="status" className="text-2xs text-ink-muted">Loading usage…</p>}
                  <OracleUsage snapshot={usageSnapshot} unavailable={usageUnavailable} expanded />
                </section>
              </div>
            </div>
          )}
          <div
            data-testid="mobile-chats-bottom-bar"
            className={`px-3 pb-3 flex items-center gap-2 ${
              showUsage
                ? 'pt-2 bg-surface-1/95 backdrop-blur-xl'
                : 'pt-10 bg-gradient-to-t from-surface-1 from-45% via-surface-1/85 to-transparent'
            }`}
          >
            {hasAccount && (
              <>
                <button
                  type="button"
                  title="Oracle settings"
                  aria-label="Oracle settings"
                  aria-haspopup="dialog"
                  onClick={() => setShowSettings(true)}
                  className={`${mobileBottomIconButton} bg-surface-2 border-line-subtle text-ink-muted hover:text-ink hover:bg-surface-3 hover:border-line`}
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Usage"
                  aria-label="Usage"
                  aria-expanded={showUsage}
                  aria-controls={usageId}
                  onClick={() => setShowUsage(open => !open)}
                  className={`${mobileBottomIconButton} ${
                    showUsage
                      ? 'bg-surface-3 border-line text-ink'
                      : 'bg-surface-2 border-line-subtle text-ink-muted hover:text-ink hover:bg-surface-3 hover:border-line'
                  }`}
                >
                  <ChartNoAxesColumn className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            )}
            {onNewChat && (
              <HudButton
                type="button"
                variant={hasAccount ? 'primary' : 'secondary'}
                className="pointer-events-auto ml-auto min-h-11 px-4 rounded-full shadow-menu"
                title={newChatTitle}
                aria-label="New chat"
                onClick={onNewChat}
                disabled={newChatDisabled}
                icon={<SquarePen className="size-4" aria-hidden="true" />}
              >
                Chat
              </HudButton>
            )}
          </div>
        </div>
      )}
      {!touch && hasAccount && (
        <div className="shrink-0 border-t border-line-subtle p-2">
          <div
            id={usageId}
            aria-hidden={!showUsage}
            inert={!showUsage}
            className={`grid transition-[grid-template-rows,opacity] duration-250 ease-in-out motion-reduce:transition-none ${showUsage ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
          >
            <div className="min-h-0 overflow-hidden">
              <section aria-label="Usage" className="max-h-64 overflow-y-auto p-2 pb-4 space-y-3">
                {!usageSnapshot && !usageUnavailable && <p role="status" className="text-2xs text-ink-muted">Loading usage…</p>}
                <OracleUsage snapshot={usageSnapshot} unavailable={usageUnavailable} expanded />
              </section>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Oracle settings"
              aria-label="Oracle settings"
              aria-haspopup="dialog"
              onClick={() => setShowSettings(true)}
              className={headerButton}
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Usage"
              aria-label="Usage"
              aria-expanded={showUsage}
              aria-controls={usageId}
              onClick={() => setShowUsage(open => !open)}
              className={`${headerButton} ${showUsage ? 'bg-surface-2 text-ink' : ''}`}
            >
              <ChartNoAxesColumn className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <OracleSettingsDialog open={showSettings} onClose={() => setShowSettings(false)} />
    </section>
  )
}
