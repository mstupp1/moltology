import React, { createContext, useContext, useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useAuthSession } from '@/hooks/useAuthSession'
import { getAIThreadsFn } from '@/lib/server/api'
import { oracleAuthData } from '@/lib/ai/oracle-auth-client'
import { markOracleCoreIntroSeen } from '@/lib/ai/oracle-core-intro'

export type OracleDisplayMode = 'popout' | 'sidebar' | 'fullscreen'
export type OracleMode = 'closed' | 'page' | OracleDisplayMode

// v2 (2026-11-19): fullscreen became the desktop default. The old key saved every open,
// so nearly everyone had 'popout' stored without ever picking it; a fresh key lets every
// desktop member see fullscreen first, then remembers the mode they switch to.
export const STORAGE_KEY_ORACLE_LAST_MODE = 'moltology:oracle_last_mode_v2'
const LEGACY_STORAGE_KEY_ORACLE_LAST_MODE = 'moltology:oracle_last_mode'

export interface OracleThread {
  id: string
  title: string
  createdAt?: string | Date
  updatedAt?: string | Date
  pinnedAt?: string | Date | null
  archivedAt?: string | Date | null
}

interface OracleContextType {
  mode: OracleMode
  lastActiveMode: OracleDisplayMode
  setMode: (mode: Exclude<OracleMode, 'page'>) => void
  toggleMode: (targetMode?: OracleDisplayMode) => void
  activeThreadId: string | null
  setActiveThreadId: (id: string | null) => void
  threads: OracleThread[]
  isLoadingThreads: boolean
  refreshThreads: () => Promise<OracleThread[] | void>
  patchThreadLocally: (threadId: string, patch: Partial<OracleThread>) => void
  removeThreadLocally: (threadId: string) => void
  restoreThreadLocally: (thread: OracleThread) => void
  userId: string | null
  /** A skill to turn on in the chat box the next time it renders (set by Use in Oracle). */
  pendingSkillId: string | null
  clearPendingSkill: () => void
  /** Opens the Oracle on a new chat with this skill turned on. */
  openWithSkill: (skillId: string) => void
  /** Opens the Oracle on a new chat (used with a waiting draft from a daily task). */
  openNewChat: () => void
}

const OracleContext = createContext<OracleContextType | undefined>(undefined)

export const OracleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation()
  const navigate = useNavigate()
  const currentPath = location.pathname

  const session = useAuthSession()
  const userId = session.userId

  const [mode, setModeState] = useState<OracleMode>(() =>
    currentPath === '/oracle' ? 'page' : 'closed'
  )
  const [lastActiveMode, setLastActiveMode] = useState<OracleDisplayMode>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY_ORACLE_LAST_MODE)
        if (saved === 'page') return 'fullscreen'
        if (saved === 'sidebar' || saved === 'popout' || saved === 'fullscreen') {
          return saved
        }
        localStorage.removeItem(LEGACY_STORAGE_KEY_ORACLE_LAST_MODE)
      } catch {}
    }
    // Desktop opens fullscreen until the member picks another mode (phones always use the overlay).
    return 'fullscreen'
  })
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)
  const [pendingSkillId, setPendingSkillId] = useState<string | null>(null)
  const [threads, setThreads] = useState<OracleThread[]>([])
  const [isLoadingThreads, setIsLoadingThreads] = useState(false)
  const threadsCountRef = useRef(0)

  // Track the route the user was on prior to navigating to /oracle
  const lastNonOracleRouteRef = useRef<string>('/dashboard')

  useEffect(() => {
    if (currentPath !== '/oracle') {
      lastNonOracleRouteRef.current = currentPath
    }
  }, [currentPath])

  // Direct Oracle links keep their own route. Leaving the underlying page dismisses fullscreen.
  const previousPathRef = useRef(currentPath)
  useEffect(() => {
    const previousPath = previousPathRef.current
    previousPathRef.current = currentPath
    if (currentPath === '/oracle') {
      if (mode !== 'page') {
        setModeState('page')
      }
    } else {
      if (mode === 'page' || (mode === 'fullscreen' && previousPath !== '/oracle')) {
        setModeState('closed')
      }
    }
  }, [currentPath])

  // Once the Oracle has opened in any mode, the core's first-visit tip has done its job.
  useEffect(() => {
    if (mode !== 'closed') markOracleCoreIntroSeen()
  }, [mode])

  // Load threads for authenticated user
  const refreshThreads = async (): Promise<OracleThread[]> => {
    if (!userId) {
      setThreads([])
      return []
    }
    // Silent refresh once a list is on screen, so the sidebar updates in place without flashing.
    const showLoading = threadsCountRef.current === 0
    if (showLoading) setIsLoadingThreads(true)
    try {
      const data = await getAIThreadsFn({ data: await oracleAuthData(userId) })
      if (Array.isArray(data)) {
        threadsCountRef.current = data.length
        setThreads(data)
        return data as OracleThread[]
      }
    } catch (err) {
      console.warn('Failed to load user AI threads:', err)
    } finally {
      if (showLoading) setIsLoadingThreads(false)
    }
    return []
  }

  useEffect(() => {
    if (session.isPending && !userId) return
    refreshThreads()
  }, [userId, session.isPending])

  const patchThreadLocally = (threadId: string, patch: Partial<OracleThread>) => {
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, ...patch } : t)))
  }

  const removeThreadLocally = (threadId: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== threadId))
  }

  const restoreThreadLocally = (thread: OracleThread) => {
    setThreads((prev) => (prev.some((t) => t.id === thread.id) ? prev : [...prev, thread]))
  }

  const resolveMode = (requested: Exclude<OracleMode, 'page'>): Exclude<OracleMode, 'page'> => {
    const width = typeof window !== 'undefined' ? window.innerWidth : Infinity
    if (requested === 'closed') return requested
    if (width < 640) return 'popout'
    if (requested === 'sidebar' && width < 768) return 'fullscreen'
    return requested
  }

  const setMode = (newMode: Exclude<OracleMode, 'page'>, remember = true) => {
    const targetMode = resolveMode(newMode)

    // A phone or a viewport resize should not overwrite the chosen desktop display mode.
    if (remember && typeof window !== 'undefined' && targetMode !== 'closed' && window.innerWidth >= 640) {
      setLastActiveMode(targetMode)
      try {
        localStorage.setItem(STORAGE_KEY_ORACLE_LAST_MODE, targetMode)
      } catch {}
    }

    // If leaving sidebar mode, reset saved popout size and drop leftover position keys
    if (mode === 'sidebar' && (targetMode === 'popout' || targetMode === 'closed') && typeof window !== 'undefined') {
      try {
        localStorage.removeItem('moltology:oracle_popout_size')
        localStorage.removeItem('moltology:oracle_popout_pos')
        localStorage.removeItem('moltology:oracle_button_pos')
      } catch {}
    }

    if (targetMode === mode) return

    setModeState(targetMode)

    if (currentPath === '/oracle') {
      navigate({ to: lastNonOracleRouteRef.current })
    }
  }

  // A docked panel must remain reachable when the viewport becomes narrow.
  useEffect(() => {
    if (mode !== 'sidebar') return
    const onResize = () => {
      if (window.innerWidth < 768) setMode('sidebar', false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [mode])

  const toggleMode = (targetMode = lastActiveMode) => {
    const resolvedMode = resolveMode(targetMode)
    setMode(mode === resolvedMode ? 'closed' : resolvedMode)
  }

  const openWithSkill = (skillId: string) => {
    setActiveThreadId(null)
    setPendingSkillId(skillId)
    if (mode === 'closed') setMode(lastActiveMode)
  }

  const openNewChat = () => {
    setActiveThreadId(null)
    if (mode === 'closed') setMode(lastActiveMode)
  }

  return (
    <OracleContext.Provider
      value={{
        mode,
        lastActiveMode,
        setMode,
        toggleMode,
        activeThreadId,
        setActiveThreadId,
        threads,
        isLoadingThreads,
        refreshThreads,
        patchThreadLocally,
        removeThreadLocally,
        restoreThreadLocally,
        userId,
        pendingSkillId,
        clearPendingSkill: () => setPendingSkillId(null),
        openWithSkill,
        openNewChat,
      }}
    >
      {children}
    </OracleContext.Provider>
  )
}

export const useOracle = () => {
  const context = useContext(OracleContext)
  if (!context) {
    throw new Error('useOracle must be used within an OracleProvider')
  }
  return context
}

export const useSafeOracle = () => {
  return useContext(OracleContext)
}

