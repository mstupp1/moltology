import type { ReactNode, Ref } from 'react'
import { Search, X } from 'lucide-react'

export const commandSearchOverlayClass =
  'fixed inset-0 z-[99995] bg-abyss/85 backdrop-blur-sm flex items-stretch sm:items-start justify-center sm:pt-[12vh] sm:px-6 animate-in fade-in duration-150'

export const commandSearchPanelClass =
  'w-full sm:max-w-[720px] h-dvh sm:h-auto sm:max-h-[76vh] flex flex-col overflow-hidden font-sans text-sm bg-surface-1 sm:rounded-card sm:border sm:border-line sm:shadow-menu pt-[env(safe-area-inset-top,0px)] sm:pt-0'

export function CommandSearchField({
  label,
  placeholder,
  query,
  onQueryChange,
  onClose,
  inputRef,
  autoFocus,
  docked = false,
}: {
  label: string
  placeholder: string
  query: string
  onQueryChange: (query: string) => void
  onClose: () => void
  inputRef?: Ref<HTMLInputElement>
  autoFocus?: boolean
  docked?: boolean
}) {
  return (
    <div className={`shrink-0 flex items-center gap-2 sm:gap-3 pl-4 pr-2 sm:pl-5 sm:pr-3 h-14 sm:h-16 border-line-subtle ${docked ? 'border-t' : 'border-b'}`}>
      <Search className="w-5 h-5 text-ink-muted shrink-0" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        autoFocus={autoFocus}
        enterKeyHint="go"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={label}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        className="flex-1 min-w-0 bg-transparent text-ink placeholder:text-ink-muted focus:outline-hidden text-base sm:text-lg font-sans [&::-webkit-search-cancel-button]:hidden"
      />
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="shrink-0 rounded-control min-h-10 min-w-10 px-2 flex items-center justify-center text-ink-body hover:text-ink hover:bg-surface-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"
      >
        <span className="sm:hidden text-sm">Cancel</span>
        <X className="hidden sm:block w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  )
}

export function CommandSearchResult({
  testId,
  selected,
  onSelect,
  onOpen,
  leading,
  title,
  detail,
}: {
  testId?: string
  selected: boolean
  onSelect: () => void
  onOpen: () => void
  leading: ReactNode
  title: string
  detail?: string
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      data-selected={selected || undefined}
      onClick={onOpen}
      onMouseEnter={onSelect}
      className={`w-full text-left rounded-control px-2 sm:px-3 min-h-[52px] py-1.5 flex items-center gap-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-glow ${
        selected ? 'bg-surface-2 text-ink' : 'text-ink-body hover:bg-surface-2'
      }`}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block text-md sm:text-sm font-semibold text-ink truncate">{title}</span>
        {detail && <span className="block text-xs text-ink-muted truncate">{detail}</span>}
      </span>
    </button>
  )
}
