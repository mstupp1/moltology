import React, { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { AuthModal } from '@/components/AuthModal'
import { HudTitlePanel } from '@/components/hud/HudTitlePanel'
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

function Readout({ label, children, track, detail }: {
  label: string
  children: React.ReactNode
  track?: React.ReactNode
  detail?: React.ReactNode
}) {
  return (
    <div className="row-span-4 grid min-w-0 grid-rows-subgrid px-2 first:pl-0 last:pr-0 sm:px-4">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="row-span-3 grid grid-rows-subgrid">
        <div className="break-words font-grotesk text-base font-semibold leading-tight tabular-nums text-ink sm:text-lg">{children}</div>
        <div>{track}</div>
        <div className="text-2xs text-ink-muted">{detail}</div>
      </dd>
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
      onClick={runStep}
      title={step.kind === 'resume-oracle' ? step.threadTitle : undefined}
      data-testid="dashboard-next-step"
    >
      {step.label}
    </HudButton>
  ) : (
    <PendingBar width="10rem" className="h-8 rounded-control" label="Loading your next step" />
  )

  return (
    <>
      <HudTitlePanel title="Dashboard" treatment="band" actions={nextAction} />

      {!isGuest && (
        <section aria-label="Progress and daily alignment" data-testid="dashboard-today">
          <dl className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-y-1.5 divide-x divide-line-subtle rounded-card border border-line-subtle bg-surface-1 p-3 sm:grid-cols-3 sm:p-4">
            <Readout
              label={stageKnown ? `Stage ${progression.stage} of ${STAGE_THRESHOLDS.length}` : 'Stage'}
              track={stageKnown && !progression.isMaxStage && (
                <Meter ratio={progression.progressRatio} label="Progress to the next stage" />
              )}
              detail={!stageKnown ? <PendingBar width="8ch" /> : progression.isMaxStage ? null : (
                <>{xpToNext.toLocaleString('en-US')} XP to <span className="whitespace-nowrap">Stage {progression.stage + 1}</span></>
              )}
            >
              {stageKnown ? <span className={REVEAL_CLASS}>{stageName}</span> : <PendingBar width="8ch" label="Loading your stage" />}
            </Readout>
            <Readout
              label="Streak"
              track={streakKnown && <WeekMarks days={streakHistory.slice(-7)} />}
              detail={streakKnown ? 'Last 7 days' : <PendingBar width="8ch" />}
            >
              {streakKnown ? `${streakDays} ${streakDays === 1 ? 'day' : 'days'}` : <PendingBar width="5ch" />}
            </Readout>
            <Readout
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
            </Readout>
          </dl>
        </section>
      )}

      {isGuest && <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} initialMode="signup" />}
    </>
  )
}
