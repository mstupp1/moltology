import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { MessageSquare } from 'lucide-react'
import {
  CommandSearchField,
  CommandSearchResult,
  commandSearchOverlayClass,
  commandSearchPanelClass,
} from '@/components/hud/CommandSearchSurface'
import { useKeyboardInset } from '@/hooks/useChatViewport'
import { filterThreadsByQuery } from '@/lib/ai/thread-groups'
import { ThreadListSkeleton } from './ThreadList'
import type { ManagedThread } from './useThreadActions'

export function OracleChatSearch({
  open,
  onOpenChange,
  trigger,
  touch,
  threads,
  loading,
  onSelectThread,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
  touch: boolean
  threads: ManagedThread[]
  loading: boolean
  onSelectThread: (id: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const results = loading ? [] : filterThreadsByQuery(threads, query)
  const index = Math.min(selectedIndex, Math.max(0, results.length - 1))
  const listRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const keyboardInset = useKeyboardInset(open && touch, viewportRef)

  useEffect(() => {
    listRef.current?.querySelector('[data-selected]')?.scrollIntoView?.({ block: 'nearest' })
  }, [index, query, open])

  const handleQueryChange = (value: string) => {
    setQuery(value)
    setSelectedIndex(0)
  }

  const changeOpen = (next: boolean) => {
    if (!next) handleQueryChange('')
    if (next && touch) {
      // Mobile Safari opens the keyboard only when focus follows the tap synchronously.
      flushSync(() => onOpenChange(true))
      inputRef.current?.focus({ preventScroll: true })
      return
    }
    onOpenChange(next)
  }

  const select = (id: string) => {
    changeOpen(false)
    onSelectThread(id)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.target !== inputRef.current || !results.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const offset = event.key === 'ArrowDown' ? 1 : -1
      setSelectedIndex((index + offset + results.length) % results.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      select(results[index].id)
    }
  }

  const field = (
    <CommandSearchField
      inputRef={inputRef}
      label="Search chats"
      placeholder="Search chats"
      query={query}
      onQueryChange={handleQueryChange}
      onClose={() => changeOpen(false)}
      docked={touch}
    />
  )

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={commandSearchOverlayClass} />
        <div ref={viewportRef} className="fixed inset-0 z-[99996] flex justify-center pointer-events-none sm:items-start sm:pt-[12vh] sm:px-6">
          <Dialog.Content
            aria-describedby={undefined}
            className={`${commandSearchPanelClass} pointer-events-auto min-h-0`}
            style={touch ? { paddingBottom: keyboardInset || 'env(safe-area-inset-bottom, 0px)' } : undefined}
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              inputRef.current?.focus({ preventScroll: true })
            }}
            onEscapeKeyDown={(event) => {
              event.preventDefault()
              changeOpen(false)
            }}
            onKeyDown={handleKeyDown}
          >
            <Dialog.Title className="sr-only">Search chats</Dialog.Title>
            {!touch && field}
            <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 sm:px-3 py-2">
              {loading && <ThreadListSkeleton />}
              {!loading && results.length === 0 && (
                <p role="status" className="px-3 py-8 text-center text-sm text-ink-muted">
                  {query.trim() ? 'No chats match your search.' : 'No saved chats.'}
                </p>
              )}
              {results.map((thread, resultIndex) => (
                <CommandSearchResult
                  key={thread.id}
                  title={thread.title || 'Untitled chat'}
                  detail={thread.archivedAt ? 'Archived' : undefined}
                  leading={<MessageSquare className="mx-2 size-4 shrink-0 text-ink-muted" aria-hidden="true" />}
                  selected={resultIndex === index}
                  onSelect={() => setSelectedIndex(resultIndex)}
                  onOpen={() => select(thread.id)}
                />
              ))}
            </div>
            {touch && field}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
