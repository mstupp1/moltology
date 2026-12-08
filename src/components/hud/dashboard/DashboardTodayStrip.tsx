import React, { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { AuthModal } from '@/components/AuthModal'
import { DashboardProgressHeader, DashboardProgressReadout } from '@/components/hud/dashboard/DashboardProgressHeader'
import { HudButton } from '@/components/ui'
import { PendingBar, REVEAL_CLASS } from '@/components/ui/PendingBar'
import { useAuthSession } from '@/hooks/useAuthSession'
import { useDailyAlignment } from '@/hooks/useDailyAlignment'
import { useLastOracleThread } from '@/hooks/useLastOracleThread'
import { openAlignmentPanel } from '@/lib/alignment-panel'
import { oracleRouteSearch } from '@/lib/ai/last-oracle-thread'
import { pickDashboardNextStep } from '@/lib/dashboard-next-step'
import { STAGE_THRESHOLDS } from '@/lib/progression'
import { cn } from '@/lib/utils'

function Meter({ ratio, done = false, label }: { ratio: number; done?: boolean; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100)
  return (
    <div
      className="h-1 w-full overflow-hidden rounded-chip bg-surface-3"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div className={cn('h-full', done ? 'bg-emerald-500' : 'bg-cyan-glow')} style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Seven small marks, oldest to today. A rest day with no activity is a thin dash. */
function WeekMarks({ days }: { days: Array<{ date: string; pct: number; offDay?: boolean }> }) {
  return (
    <div className="flex h-1 items-center gap-1" aria-hidden="true">
      {days.map((day) => (
        <span
          key={day.date}
          className={cn(
            'flex-1 rounded-chip',
            day.pct >= 100
              ? 'h-1 bg-cyan-glow'
              : day.pct > 0
                ? 'h-1 bg-cyan-glow/35'
                : cn(day.offDay ? 'h-0.5' : 'h-1', 'bg-surface-3'),
          )}
        />
      ))}
    </div>
  )
}

/** The member's current stage, next action, and daily activity. */
export function DashboardTodayStrip() {
  const navigate = useNavigate()
  const session = useAuthSession()
  const { completedCount, totalCount, streakDays, streakHistory, progression, isLoading, xpReady, streakReady, showRestDay } =
    useDailyAlignment()
  const lastThread = useLastOracleThread()
  const [isAuthOpen, setIsAuthOpen] = useState(false)

  const isGuest = session.isGuest
  const restDay = !isGuest && showRestDay
  const step = pickDashboardNextStep({ isGuest, completedCount, totalCount, lastThread, restDay })
  const ready = !isLoading && !session.isPending
  const stageKnown = !session.isPending && xpReady
  const streakKnown = !session.isPending && streakReady
  const alignmentDone = completedCount >= totalCount
  const xpToNext = Math.max(0, progression.xpNeededForNextStage - progression.xpIntoStage)
  const stageName = progression.stageTitle.replace(/^THE /, '').toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())

  const runStep = () => {
    switch (step.kind) {
      case 'join':
        setIsAuthOpen(true)
        return
      case 'alignment':
        openAlignmentPanel()
        return
      case 'resume-oracle':
        navigate({ to: '/oracle', search: oracleRouteSearch(step.threadId) })
        return
      case 'oracle':
        navigate({ to: '/oracle' })
    }
  }

  const nextAction = ready || isGuest ? (
    <HudButton
      variant="primary"
      size="sm"
      className="w-full"
      onClick={runStep}
      title={step.kind === 'resume-oracle' ? step.threadTitle : undefined}
      data-testid="dashboard-next-step"
    >
      {step.label}
    </HudButton>
  ) : (
    <PendingBar width="100%" className="h-8 rounded-control" label="Loading your next step" />
  )

  return (
    <>
      <DashboardProgressHeader action={nextAction}>
        {!isGuest && (
          <>
            <DashboardProgressReadout
              label={stageKnown ? `Stage ${progression.stage} of ${STAGE_THRESHOLDS.length}` : 'Stage'}
              track={stageKnown && !progression.isMaxStage && (
                <Meter ratio={progression.progressRatio} label="Progress to the next stage" />
              )}
              detail={!stageKnown ? <PendingBar width="8ch" /> : progression.isMaxStage ? null : (
                <>{xpToNext.toLocaleString('en-US')} XP to <span className="whitespace-nowrap">Stage {progression.stage + 1}</span></>
              )}
            >
              {stageKnown ? <span className={REVEAL_CLASS}>{stageName}</span> : <PendingBar width="8ch" label="Loading your stage" />}
            </DashboardProgressReadout>
            <DashboardProgressReadout
              label="Streak"
              track={streakKnown && <WeekMarks days={streakHistory.slice(-7)} />}
              detail={streakKnown ? 'Last 7 days' : <PendingBar width="8ch" />}
            >
              {streakKnown ? `${streakDays} ${streakDays === 1 ? 'day' : 'days'}` : <PendingBar width="5ch" />}
            </DashboardProgressReadout>
            <DashboardProgressReadout
              label="Alignment"
              track={ready && !restDay && (
                <Meter ratio={completedCount / Math.max(totalCount, 1)} done={alignmentDone} label="Today’s alignment" />
              )}
              detail={!ready ? <PendingBar width="8ch" /> : restDay ? 'Streak protected' : alignmentDone ? (
                <span className="text-emerald-500">Done today</span>
              ) : (
                'Liturgies done'
              )}
            >
              {!ready ? <PendingBar width="3ch" /> : restDay ? 'Rest day' : `${completedCount}/${totalCount}`}
            </DashboardProgressReadout>
          </>
        )}
      </DashboardProgressHeader>

      {isGuest && <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} initialMode="signup" />}
    </>
  )
}
