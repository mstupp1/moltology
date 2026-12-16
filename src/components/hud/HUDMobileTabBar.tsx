import React from 'react'
import { Lock, MoreHorizontal } from 'lucide-react'
import { OracleCoreGlyph } from '../ai/OracleCoreGlyph'
import { OracleCoreTip } from '../ai/OracleCoreTip'
import { markOracleCoreIntroSeen, useOracleCoreIntro } from '@/lib/ai/oracle-core-intro'

export interface MobileTab {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  path: string
  /** Signed out and the page needs an account: a small lock on the icon. */
  locked?: boolean
}

export interface HUDMobileTabBarProps {
  tabs: MobileTab[]
  /** Id of the tab for the current page, or 'more' when the page lives in the More sheet. */
  activeId: string | null
  moreOpen: boolean
  /** Count shown on More, e.g. waiting friend requests for Profile inside it. */
  moreBadge?: number
  onNavigate: (path: string) => void
  onToggleMore: () => void
  moreButtonRef?: React.Ref<HTMLButtonElement>
  /** The floating Oracle above the right edge of the bar. */
  core?: {
    current: boolean
    onPress: () => void
  }
}

/**
 * Phone navigation: the main pages as a bottom bar drawn like the collapsed
 * desktop rail (icon over a short label, cyan marker on the current page),
 * with the rest of the pages in a More sheet.
 */
export function HUDMobileTabBar({
  tabs,
  activeId,
  moreOpen,
  moreBadge = 0,
  onNavigate,
  onToggleMore,
  moreButtonRef,
  core,
}: HUDMobileTabBarProps) {
  // First-visit tip over the core; held back while the More sheet or the Oracle itself is open.
  const showLauncher = Boolean(core) && !core?.current && !moreOpen
  const showIntro = useOracleCoreIntro(showLauncher)

  // An overlay takes the active marker from the page underneath it.
  const currentTab = moreOpen ? 'more' : core?.current ? null : activeId

  const cell =
    'relative flex-1 min-w-0 flex flex-col items-center justify-center gap-1 py-2 transition-colors duration-150 cursor-pointer select-none touch-manipulation focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-glow'

  const renderCell = (
    key: string,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    current: boolean,
    props: React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> },
    badge?: React.ReactNode,
  ) => (
    <button key={key} type="button" className={`${cell} ${current ? 'bg-surface-2' : 'hover:bg-surface-2'}`} {...props}>
      {current && <span aria-hidden className="absolute inset-x-3 top-0 h-[2px] bg-cyan-glow" />}
      <span className="relative inline-flex">
        <Icon className={`w-5 h-5 shrink-0 ${current ? 'text-cyan-glow' : 'text-ink-muted'}`} />
        {badge}
      </span>
      <span
        className={`text-2xs font-medium leading-none truncate max-w-full ${
          current ? 'text-ink' : 'text-ink-muted'
        }`}
      >
        {label}
      </span>
    </button>
  )

  const navigation = (
    <nav
      aria-label="Main"
      data-testid="mobile-tab-bar"
      className="md:hidden order-last shrink-0 relative z-[99991] flex items-stretch h-[calc(var(--hud-tabbar-height)+env(safe-area-inset-bottom,0px))] bg-surface-1 border-t border-line-subtle pb-[env(safe-area-inset-bottom,0px)] font-sans"
    >
      {tabs.map((tab) => {
        const current = currentTab === tab.id
        return renderCell(
          tab.id,
          tab.label,
          tab.icon,
          current,
          {
            onClick: () => onNavigate(tab.path),
            'aria-current': current ? 'page' : undefined,
            title: tab.locked ? 'Needs an account' : undefined,
          },
          tab.locked ? (
            <Lock
              aria-hidden
              data-testid="guest-lock-icon"
              className="absolute -top-1 -right-2 w-2.5 h-2.5 text-crimson-text/80"
            />
          ) : null,
        )
      })}
      {renderCell(
        'more',
        'More',
        MoreHorizontal,
        currentTab === 'more',
        {
          ref: moreButtonRef,
          onClick: onToggleMore,
          'aria-expanded': moreOpen,
          'aria-haspopup': 'dialog',
          'aria-label':
            moreBadge > 0
              ? `More, ${moreBadge} friend request${moreBadge === 1 ? '' : 's'} waiting`
              : 'More',
        },
        moreBadge > 0 ? (
          <span
            aria-hidden
            data-testid="more-badge"
            className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-cyan-glow text-2xs font-semibold leading-4 text-center text-abyss tabular-nums"
          >
            {moreBadge > 9 ? '9+' : moreBadge}
          </span>
        ) : null,
      )}
    </nav>
  )

  return (
    <>
      {navigation}
      {core && (
        <div
          inert={!showLauncher}
          aria-hidden={!showLauncher}
          className={`md:hidden fixed z-40 right-4 bottom-[calc(var(--hud-tabbar-height)+env(safe-area-inset-bottom,0px)+1rem)] flex items-center gap-3 transition duration-200 ease-out motion-reduce:transition-none ${
            showLauncher ? '' : 'opacity-0 translate-y-2 pointer-events-none'
          }`}
        >
          {showIntro && (
            <OracleCoreTip placement="left" onOpen={core.onPress} onDismiss={markOracleCoreIntroSeen} />
          )}
          <button
            type="button"
            onClick={core.onPress}
            disabled={!showLauncher}
            aria-label="Oracle"
            aria-haspopup="dialog"
            data-mobile-oracle-launcher
            data-testid="mobile-oracle-core"
            className="flex rounded-full cursor-pointer touch-manipulation transition-transform duration-150 active:scale-95 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-glow"
          >
            <OracleCoreGlyph size={52} beacon={showIntro} quiet={!showLauncher} />
          </button>
        </div>
      )}
    </>
  )
}
