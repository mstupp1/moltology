import { describe, expect, it } from 'vitest'
import { planSimulatedMemberBackfill, type BackfillMemberRow } from './backfill-simulated-members'

describe('planSimulatedMemberBackfill', () => {
  it('ignores real members and plans cadence/focus/style/avatar/audit updates deterministically', () => {
    const rows: BackfillMemberRow[] = [
      {
        id: 'real-1',
        handle: 'Human',
        stage: 1,
        isSimulated: false,
        avatarConfig: null,
        simulatedPersona: null,
        moltmaxScore: null,
      },
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `sim-${i}`,
        handle: `Bot_${i}`,
        stage: (i % 4) + 1,
        isSimulated: true,
        avatarConfig: i === 0 ? null : { style: 'critters', seed: `s-${i}` },
        simulatedPersona: { archetype: 'Acolyte', tone: 'Dry', activityCadence: 'normal' as const },
        moltmaxScore: i === 1 ? 68 : null,
      })),
    ]

    const first = planSimulatedMemberBackfill(rows)
    const second = planSimulatedMemberBackfill(rows)
    expect(first).toEqual(second)
    expect(first.some((p) => p.id === 'real-1')).toBe(false)
    expect(first.find((p) => p.id === 'sim-0')?.needsAvatar).toBe(true)
    expect(first.find((p) => p.id === 'sim-1')?.audit).toBeNull()
    expect(first.every((p) => Boolean(p.nextPersona.focus && p.nextPersona.writingStyle))).toBe(true)
    expect(new Set(first.map((p) => p.nextPersona.activityCadence)).size).toBeGreaterThanOrEqual(2)
  })
})
