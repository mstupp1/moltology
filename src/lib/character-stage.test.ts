import { describe, expect, it } from 'vitest'
import { toActivityActorView } from './activity-events'
import { avatarConfigShape } from './avatar/config-schema'
import { lookFromConfig } from './avatar3d/look'
import { characterStage, parseLobsterAvatarConfig, rerollAvatarConfig, type LobsterAvatarConfig } from './lobster-avatar'
import { shownLookHash } from './server/avatar-still'
import { z } from 'zod'

const saved: LobsterAvatarConfig = { style: 'critters', seed: 'larva-a', race: 'crab' }

describe('the stage a character is drawn at', () => {
  it('reaches the 3D look, and is left out when nobody set one', () => {
    expect(lookFromConfig({ ...saved, stage: 3 }).stage).toBe(3)
    expect(lookFromConfig(saved).stage).toBeUndefined()
  })

  it('accepts only the four stages', () => {
    expect([1, 2, 3, 4, 0, 5, 2.5, '2'].map((stage) => parseLobsterAvatarConfig({ ...saved, stage })?.stage)).toEqual([1, 2, 3, 4, undefined, undefined, undefined, undefined])
    expect([null, undefined, 0, 1, 4, 9].map(characterStage)).toEqual([1, 1, 1, 1, 4, 4])
  })

  it('cannot be saved by a member: the saved character has no stage', () => {
    expect(z.object(avatarConfigShape).parse({ ...saved, stage: 4 })).not.toHaveProperty('stage')
  })

  it('names pictures by the stage in the profile, not one claimed in the saved character', () => {
    const row = (stage: number) => ({ equipmentVersion: 0, equippedAppearance: {}, stage })
    expect(shownLookHash({ ...saved, stage: 4 }, row(1))).toBe(shownLookHash(saved, row(1)))
    expect(shownLookHash(saved, row(2))).not.toBe(shownLookHash(saved, row(1)))
  })

  it('shows members in the activity feed at their stage', () => {
    expect(toActivityActorView({ userId: 'u', actorStage: 3, actorAvatarConfig: saved }).avatarConfig).toMatchObject({ stage: 3 })
  })

  it('survives a random reroll in the editor', () => {
    expect(rerollAvatarConfig({ ...saved, stage: 2 }).stage).toBe(2)
    expect(rerollAvatarConfig(saved)).not.toHaveProperty('stage')
  })
})
