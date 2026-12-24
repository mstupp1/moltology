import { Box3, type Material } from 'three'
import { describe, expect, it } from 'vitest'
import { STARTER_CHARACTER_EQUIPMENT } from '../avatar/starter-equipment'
import { buildCharacter } from './character'
import { baselineLook } from './look'
import { createMolt, huskLook, MOLT_BEATS, MOLT_HEAVES, MOLT_STEP_ASIDE, moltFrame, SHAKE_FLICKS, stepAside } from './molt'
import { HUSK_ENDINGS, pickEnding } from './molt-endings'

describe('molt', () => {
  it.each(HUSK_ENDINGS)('moves without jumps, from its mark to beside the shell (%s)', (ending) => {
    const start = moltFrame(0, ending)
    expect([start.x, start.y, start.z, start.shed]).toEqual([0, 0, 0, false])
    let was = start
    for (let t = 0; t <= MOLT_BEATS.end; t += 1 / 60) {
      const now = moltFrame(t, ending)
      for (const key of ['x', 'y', 'z'] as const) expect(Math.abs(now[key] - was[key]), `${key} at ${t}`).toBeLessThan(0.1)
      for (const key of ['pitch', 'rock', 'yaw', 'claw', 'limp', 'sit'] as const) expect(Math.abs(now.ending[key] - was.ending[key]), `${key} at ${t}`).toBeLessThan(0.13)
      expect(now.y).toBeGreaterThanOrEqual(0)
      was = now
    }
    const end = moltFrame(MOLT_BEATS.end, ending)
    expect(end.x).toBeCloseTo(MOLT_STEP_ASIDE, 1)
    expect(end.y).toBe(0)
    expect(end.yaw).toBeCloseTo(0)
    expect(Object.values(end.ending).some((v) => Math.abs(v) > 0.9)).toBe(true)
  })

  it.each((['crab', 'lobster'] as const).flatMap((race) => ([2, 3, 4] as const).map((stage) => [race, stage] as const)))('lands clear of the shell it left (%s into stage %s)', (race, stage) => {
    const half = (look: ReturnType<typeof baselineLook>) => {
      const who = buildCharacter(look)
      who.setPose(look.pose, true)
      who.update(0, 0, false)
      const box = new Box3().setFromObject(who.root, true)
      who.dispose()
      return Math.max(-box.min.x, box.max.x)
    }
    const now = { ...baselineLook(race), pose: 'rest' as const, stage }
    const shell = huskLook({ ...now, stage: (stage - 1) as 1 | 2 | 3 })
    expect(stepAside(now)).toBeGreaterThan(half(now) + half(shell))
  })

  it('heaves twice and shakes slowly', () => {
    expect(MOLT_HEAVES).toHaveLength(2)
    // One way and back again takes a good part of a second, even at its quickest.
    for (let i = 2; i < SHAKE_FLICKS.length; i++) expect(SHAKE_FLICKS[i].at - SHAKE_FLICKS[i - 2].at).toBeGreaterThan(0.4)
  })

  it('plays all five endings, never one twice running', () => {
    const seen = new Set<string>()
    let last: (typeof HUSK_ENDINGS)[number] | null = null
    for (let i = 0; i < 200; i++) {
      const next = pickEnding(last)
      expect(next).not.toBe(last)
      seen.add((last = next))
    }
    expect(seen.size).toBe(5)
    expect(pickEnding(null, () => 1)).toBe('wilt')
  })

  it('leaves the gear on the character, not on the shell', () => {
    expect(huskLook({ ...baselineLook('crab'), equipment: STARTER_CHARACTER_EQUIPMENT }).equipment).toBeUndefined()
  })

  it.each(['crab', 'lobster'] as const)('shows the %s shell only once it splits and gives the character back as it was', (race) => {
    const look = baselineLook(race)
    const member = buildCharacter(look)
    const scale = member.root.scale.x
    const molt = createMolt(member)
    molt.brace()
    molt.begin('claw')
    for (let i = 0; i < 60; i++) molt.update(1 / 60, false)
    expect(molt.husk.root.visible).toBe(false)
    expect(member.root.scale.x).toBeGreaterThan(scale)
    let splits = 0
    let done = false
    for (let i = 0; i < 400; i++) {
      const step = molt.update(1 / 30, false)
      member.update(1 / 30, i / 30)
      if (step.split) splits++
      done = step.done
    }
    expect([splits, done, molt.husk.root.visible]).toEqual([1, true, true])
    expect(member.look.palette.base).not.toBe(look.palette.base)
    molt.dispose()
    expect(member.look).toEqual(look)
    expect(member.root.scale.toArray()).toEqual([scale, scale, scale])
    expect([member.root.rotation.x, member.root.rotation.z]).toEqual([0, 0])
    molt.husk.dispose()
    member.dispose()
  })

  it.each((['crab', 'lobster'] as const).flatMap((race) => HUSK_ENDINGS.map((ending) => [race, ending] as const)))('keeps every foot out of the ground (%s, %s)', (race, ending) => {
    const member = buildCharacter(baselineLook(race))
    const molt = createMolt(member)
    molt.brace()
    molt.begin(ending)
    const lowest = (c: typeof member) => Math.min(...['footL', 'footR'].map((f) => new Box3().setFromObject(c.rig.bone(f), true).min.y))
    const sunk: string[] = []
    const shell = molt.husk.root
    let early = false
    const settled = moltFrame(MOLT_BEATS.see, ending).ending
    for (let t = 0; t < MOLT_BEATS.end; t += 1 / 20) {
      const { frame } = molt.update(1 / 20, false)
      member.root.rotation.y = frame.yaw
      member.root.position.set(frame.x, frame.y, frame.z)
      member.update(1 / 20, t)
      molt.follow()
      if (lowest(member) < -0.002) sunk.push(`character ${t.toFixed(2)} ${lowest(member).toFixed(3)}`)
      if (!frame.shed) continue
      shell.position.y = shell.userData.jumpY
      shell.updateMatrixWorld(true)
      if (lowest(molt.husk) < -0.002) sunk.push(`shell ${t.toFixed(2)} ${lowest(molt.husk).toFixed(3)}`)
      if (t < MOLT_BEATS.pop + 0.7) early ||= Object.values(frame.ending).some((v) => v !== 0)
    }
    expect(sunk).toEqual([])
    expect(early, 'the empty shell stands for three quarters of a second first').toBe(false)
    expect(Object.values(settled).some((v) => Math.abs(v) > 0.9), 'and is done before the character looks').toBe(true)
    molt.dispose()
    molt.husk.dispose()
    member.dispose()
  }, 30_000)

  it('gives the character back if it is called off before it begins', () => {
    const look = baselineLook('lobster')
    const member = buildCharacter(look)
    const shaders = member.rig.meshes.map((m) => (m.material as Material).onBeforeCompile)
    const molt = createMolt(member)
    expect(member.look).toEqual(look)
    molt.brace()
    molt.dispose()
    expect(member.look).toEqual(look)
    expect(member.rig.meshes.map((m) => (m.material as Material).onBeforeCompile)).toEqual(shaders)
    molt.husk.dispose()
    member.dispose()
  })

  it('plays again from the start with what it already built', () => {
    const look = baselineLook('crab')
    const member = buildCharacter(look)
    const molt = createMolt(member)
    const pieces = molt.mess.children.length
    const play = (ending: (typeof HUSK_ENDINGS)[number]) => {
      molt.brace()
      molt.begin(ending, true)
      const seen: number[][] = []
      let splits = 0
      let done = false
      for (let i = 0; i < 11 * 30; i++) {
        const step = molt.update(1 / 30, false)
        if (step.split) splits++
        done = step.done
        member.update(1 / 30, i / 30)
        const shell = molt.husk.root
        if (i % 10 === 0) seen.push([shell.rotation.x, shell.rotation.y, shell.rotation.z, shell.userData.jumpY, ...shell.scale.toArray(), ...molt.husk.rig.bone('thighL').quaternion.toArray(), ...molt.husk.rig.bone('forearmR').quaternion.toArray()])
      }
      expect([splits, done, molt.husk.root.visible]).toEqual([1, true, true])
      return seen
    }
    const first = play('wilt')
    // Each of the others in between, to leave as much behind as they can.
    for (const ending of ['timber', 'sit', 'turn', 'claw'] as const) {
      molt.rewind()
      expect(member.look).toEqual(look)
      expect([molt.husk.root.visible, molt.mess.children.length]).toEqual([false, pieces])
      play(ending)
    }
    molt.rewind()
    play('wilt').forEach((now, i) => now.forEach((v, k) => expect(v).toBeCloseTo(first[i][k], 4)))
    molt.dispose()
    expect(member.look).toEqual(look)
    molt.husk.dispose()
    member.dispose()
  }, 30_000)

  it.each(['crab', 'lobster'] as const)('lets a %s of the next stage out of the old shell, and can do it again', (race) => {
    const [before, after] = [1, 2].map((stage) => ({ ...baselineLook(race), stage: stage as 1 | 2 }))
    const member = buildCharacter(before)
    const grown = buildCharacter(after)
    const [small, big] = [member.root.scale.x, grown.root.scale.x]
    const molt = createMolt(member, grown)
    expect([member.root.visible, grown.root.visible]).toEqual([true, false])
    for (let round = 0; round < 2; round++) {
      molt.brace()
      molt.begin('sit', true)
      for (let t = 0; t < MOLT_BEATS.end + 0.1; t += 1 / 20) {
        const { frame } = molt.update(1 / 20, false)
        const out = frame.shed ? grown : member
        expect([member.root.visible, grown.root.visible]).toEqual([out === member, out === grown])
        out.root.position.set(frame.x, frame.y, frame.z)
        out.update(1 / 20, t)
        molt.follow()
        const low = Math.min(...['footL', 'footR'].map((f) => new Box3().setFromObject(out.rig.bone(f), true).min.y))
        expect(low).toBeGreaterThan(-0.002)
      }
      expect(grown.root.scale.x).toBeCloseTo(big, 4)
      expect(grown.look).toEqual(after)
      molt.rewind()
      expect([member.root.visible, grown.root.visible, member.look]).toEqual([true, false, before])
      expect(member.root.scale.x).toBeCloseTo(small, 6)
    }
    molt.dispose()
    molt.husk.dispose()
    member.dispose()
  }, 30_000)

  it('goes straight to the result when motion is reduced', () => {
    const member = buildCharacter(baselineLook('crab'))
    const molt = createMolt(member)
    molt.brace()
    molt.begin('claw')
    const step = molt.update(0, true)
    expect([step.split, step.done, molt.husk.root.visible]).toEqual([true, true, true])
    molt.dispose()
    molt.husk.dispose()
    member.dispose()
  })
})
