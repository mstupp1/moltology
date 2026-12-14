import React from 'react'
import {
  Check,
  ChevronsUpDown,
  Fullscreen,
  MessageSquareText,
  PanelRight,
  PictureInPicture2,
  type LucideIcon,
} from 'lucide-react'
import {
  HudDropdownMenu,
  HudDropdownMenuTrigger,
  HudDropdownMenuContent,
  HudDropdownMenuItem,
} from '@/components/ui/HudDropdownMenu'
import type { OracleMode } from '../hud/OracleContext'
import { OracleCoreGlyph } from './OracleCoreGlyph'

export type OracleDisplayMode = Exclude<OracleMode, 'closed'>
export type OracleViewMode = 'core' | 'conversation'

export const LEGACY_STORAGE_KEY_ORACLE_VIEW_MODE = 'moltology:oracle_view_mode'

interface DisplayModeOption {
  mode: OracleDisplayMode
  label: string
  icon: LucideIcon
  /** Sidebar mode only exists from tablet width up. */
  desktopOnly?: boolean
}

export const ORACLE_DISPLAY_MODES: DisplayModeOption[] = [
  { mode: 'sidebar', label: 'Sidebar', icon: PanelRight, desktopOnly: true },
  { mode: 'popout', label: 'Floating', icon: PictureInPicture2 },
  { mode: 'page', label: 'Fullscreen', icon: Fullscreen },
]

/** Shared look for the square icon buttons in the chat header. */
export const headerIconButtonClasses = (touch: boolean) =>
  `inline-flex items-center justify-center shrink-0 rounded-control text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-ink-muted ${
    touch ? 'min-w-11 min-h-11' : 'w-8 h-8'
  }`

interface OracleEntityModeToggleProps {
  viewMode: OracleViewMode
  onToggle: () => void
  touch?: boolean
}

/**
 * Full-conversation toggle in the Oracle header. In core view it shows a message icon
 * to read the full conversation (shrinking the core into this button via oracle-core-dive);
 * in conversation view it shows a still of the core to dive back in.
 */
export const OracleEntityModeToggle = React.forwardRef<HTMLButtonElement, OracleEntityModeToggleProps>(
  function OracleEntityModeToggle({ viewMode, onToggle, touch = false }, ref) {
    const isConversation = viewMode === 'conversation'
    const label = isConversation ? 'Back to core' : 'Read full conversation'
    return (
      <button
        ref={ref}
        type="button"
        onClick={onToggle}
        data-view={viewMode}
        aria-label={label}
        title={label}
        data-testid="oracle-core-toggle"
        className={`${headerIconButtonClasses(touch)} group relative`}
      >
        <span
          className={`absolute inset-0 grid place-items-center transition-[opacity,transform] duration-200 motion-reduce:transition-none ${
            isConversation ? 'opacity-100 scale-100 group-hover:scale-110' : 'opacity-0 scale-50'
          }`}
        >
          <OracleCoreGlyph size={touch ? 24 : 20} quiet />
        </span>
        <MessageSquareText
          aria-hidden="true"
          className={`w-4 h-4 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${
            isConversation ? 'opacity-0 scale-50' : 'opacity-100 scale-100'
          }`}
        />
      </button>
    )
  },
)

/** Two stacked lines, the long one on top: the chat list toggle. */
export const ChatListIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 9h16" />
    <path d="M4 15h10" />
  </svg>
)

interface OracleModeMenuProps {
  mode: OracleDisplayMode
  onSelect: (mode: OracleDisplayMode) => void
  touch?: boolean
}

/**
 * Display-mode switcher: the trigger shows the current mode's icon, the menu lists the others.
 * Phones have no switcher: the Oracle is always the full page there.
 */
export const OracleModeMenu: React.FC<OracleModeMenuProps> = ({ mode, onSelect, touch = false }) => {
  const current = ORACLE_DISPLAY_MODES.find((option) => option.mode === mode) ?? ORACLE_DISPLAY_MODES[1]
  const CurrentIcon = current.icon

  return (
    <HudDropdownMenu modal={false}>
      <HudDropdownMenuTrigger asChild>
        <button
          type="button"
          className={`${headerIconButtonClasses(touch)} gap-0.5 !w-auto px-1.5 data-[state=open]:bg-surface-2 data-[state=open]:text-ink`}
          aria-label={`Display mode: ${current.label}`}
          title="Display mode"
        >
          <CurrentIcon className="w-4 h-4" />
          <ChevronsUpDown className="w-3 h-3 opacity-70" />
        </button>
      </HudDropdownMenuTrigger>
      <HudDropdownMenuContent align="end" sideOffset={6} className="min-w-[164px]">
        {ORACLE_DISPLAY_MODES.map((option) => {
          const Icon = option.icon
          const isCurrent = option.mode === mode
          return (
            <HudDropdownMenuItem
              key={option.mode}
              onSelect={() => {
                if (!isCurrent) onSelect(option.mode)
              }}
              className={option.desktopOnly ? 'hidden md:flex' : undefined}
              aria-checked={isCurrent}
              role="menuitemradio"
            >
              <Icon className="w-4 h-4 shrink-0 text-ink-muted" />
              <span className="flex-1">{option.label}</span>
              {isCurrent && <Check className="w-3.5 h-3.5 shrink-0 text-cyan-glow" />}
            </HudDropdownMenuItem>
          )
        })}
      </HudDropdownMenuContent>
    </HudDropdownMenu>
  )
}
