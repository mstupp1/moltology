import { describe, expect, it, vi } from 'vitest'
import { ARCADE_GAME_IDS, ARCADE_GAMES, isPlausibleScore } from '../arcade'
import {
  resolveBotArcadeSkillTier,
  rollSimulatedMoltmaxAudit,
  sampleSimulatedArcadeRun,
  simulateArcadeRuns,
  simulateDailyQuestions,
  simulatePokes,
} from './simulation-features'

vi.mock('./gems', () => ({ awardGems: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./db-services', () => ({ syncUserProgression: vi.fn().mockResolvedValue({ xp: 100, stage: 1 }) }))
vi.mock('./pokes', () => ({ sendPoke: vi.fn().mockResolvedValue({ turn: 'waiting', lastAction: 'pinch', count: 1 }) }))

describe('simulation features', () => {
  it('computes stage-correlated Moltmax Audit scores with valid clearance labels', () => {
    const low = Array.from({ length: 20 }, () => rollSimulatedMoltmaxAudit(1).moltmaxScore)
    const high = Array.from({ length: 20 }, () => rollSimulatedMoltmaxAudit(4).moltmaxScore)
    const avgLow = low.reduce((a, b) => a + b, 0) / low.length
    const avgHigh = high.reduce((a, b) => a + b, 0) / high.length
    expect(avgHigh).toBeGreaterThan(avgLow)

    const sample = rollSimulatedMoltmaxAudit(2)
    expect(sample.moltmaxScore).toBeGreaterThanOrEqual(12)
    expect(sample.moltmaxScore).toBeLessThanOrEqual(99)
    expect(sample.moltmaxClearance).toMatch(/^[LSEC]-[123]$/)
    expect(sample.submergenceDepthRating).toBeGreaterThanOrEqual(1000)
  })

  it('produces mostly modest, always beatable, and plausibility-valid arcade runs', () => {
    const tiers = Array.from({ length: 200 }, (_, i) => resolveBotArcadeSkillTier(`bot-${i}`, 'riptide'))
    const casualRatio = tiers.filter((t) => t === 'casual').length / tiers.length
    expect(casualRatio).toBeGreaterThan(0.55)
    expect(casualRatio).toBeLessThan(0.85)

    for (const gameId of ARCADE_GAME_IDS) {
      for (let i = 0; i < 30; i++) {
        const run = sampleSimulatedArcadeRun(`bot-${i}`, gameId)
        expect(isPlausibleScore(ARCADE_GAMES[gameId], run.score, run.elapsedMs)).toBe(true)
        if (gameId === 'riptide') expect(run.score).toBeLessThanOrEqual(32)
      }
    }
  })

  it('prioritizes reciprocating real-member pokes and never cold-pokes real users', async () => {
    const { sendPoke } = await import('./pokes')
    vi.mocked(sendPoke).mockClear()

    const queryQueue = [
      [{ id: 'sim-1', isSimulated: true }, { id: 'sim-2', isSimulated: true }],
      [
        { userAId: 'real-1', userBId: 'sim-1', lastPokerId: 'real-1', updatedAt: new Date() },
        { userAId: 'sim-1', userBId: 'sim-2', lastPokerId: 'sim-1', updatedAt: new Date() },
      ],
      [{ userAId: 'sim-1', userBId: 'sim-2' }],
    ]
    const db = {
      select: () => {
        const result = Promise.resolve(queryQueue.shift() ?? [])
        const chain: any = { then: result.then.bind(result) }
        for (const m of ['from', 'where', 'orderBy', 'limit']) chain[m] = vi.fn(() => chain)
        return chain
      },
    }

    const res = await simulatePokes(db as never, { maxPokes: 2, rng: () => 0.1 })
    expect(res.reciprocatedReal).toBe(1)
    expect(res.reciprocatedSim).toBe(1)
    expect(res.freshSim).toBe(0)
    expect(vi.mocked(sendPoke)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pokerId: 'sim-1', targetId: 'real-1' }),
    )
  })

  it('supports dry-run arcade and daily question simulation without writes', async () => {
    const arcadeDb = {
      select: () => ({
        from: () => ({
          where: async () => [
            { id: 'sim-1', simulatedPersona: null },
            { id: 'sim-2', simulatedPersona: null },
          ],
        }),
      }),
      insert: vi.fn(),
    }
    const arcadeRes = await simulateArcadeRuns(arcadeDb as never, { dryRun: true, runCount: 2 })
    expect(arcadeRes.runs).toHaveLength(2)
    expect(arcadeDb.insert).not.toHaveBeenCalled()

    const qotdQueue = [
      [{ id: 'q-1', date: '2026-12-25', choices: ['A', 'B', 'C', 'D'], correctIndex: 1 }],
      [{ id: 'sim-1', stage: 2, simulatedPersona: null }, { id: 'sim-2', stage: 1, simulatedPersona: null }],
      [{ userId: 'sim-1' }],
    ]
    const qotdDb = {
      select: () => {
        const result = Promise.resolve(qotdQueue.shift() ?? [])
        const chain: any = { then: result.then.bind(result) }
        for (const m of ['from', 'where', 'orderBy', 'limit']) chain[m] = vi.fn(() => chain)
        return chain
      },
      insert: vi.fn(),
    }
    const qotdRes = await simulateDailyQuestions(qotdDb as never, { dryRun: true, participantCount: 3 })
    expect(qotdRes.answered).toBe(1)
    expect(qotdRes.date).toBe('2026-12-25')
    expect(qotdDb.insert).not.toHaveBeenCalled()
  })
})
