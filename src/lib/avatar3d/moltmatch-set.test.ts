import { describe, expect, it } from 'vitest'
import { Box3, Vector3 } from 'three'
import { CAST } from '../cast'
import { buildCharacter } from './character'
import { lookFromConfig } from './look'
import { dressMoltmatch } from './moltmatch-set'
import { SET_NAMES } from './sets'

const member = (key: string, x: number, z: number, mark: string) => {
  const config = CAST.find((m) => m.key === key)!.config
  return { character: buildCharacter(lookFromConfig(config as never)), x, z, mark }
}

describe('moltmatch-stage set', () => {
  it('registers moltmatch-stage in SET_NAMES', () => {
    expect(SET_NAMES).toContain('moltmatch-stage')
  })

  it('elevates the stool contestant, places the divider and marquee, fits 3 podiums below lowest bachelor mouth, and adds host mic', () => {
    const members = [
      member('crab_juno_marsh', -4.85, 0.15, 'host'),
      member('lobster_vera_drift', -2.55, 0.2, 'stool'),
      member('crab_otto_basalt', 0.0, 0.0, 'podium-1'),
      member('lobster_sol_ember', 1.45, 0.0, 'podium-2'),
      member('crab_bo_pebble', 2.9, 0.0, 'podium-3'),
    ]
    const props = dressMoltmatch(members)

    expect(props.getObjectByName('moltmatch:stool')).toBeTruthy()
    expect(props.getObjectByName('moltmatch:divider')).toBeTruthy()
    expect(props.getObjectByName('moltmatch:marquee')).toBeTruthy()
    expect(props.getObjectByName('moltmatch:host-mic')).toBeTruthy()

    const podiums = props.children.filter((c) => c.name === 'moltmatch:podium')
    expect(podiums).toHaveLength(3)

    // Stool contestant is elevated cleanly above floor level
    expect(members[1].character.root.userData.seatY).toBeGreaterThan(0.25)

    // Podium deck stays below shortest bachelor's (Bo) mouth height
    const bo = members[4].character
    bo.root.updateMatrixWorld(true)
    const boMouthY = bo.rig.bones.get('mouthOpen')!.getWorldPosition(new Vector3()).y
    const podiumBox = new Box3().setFromObject(podiums[0])
    expect(podiumBox.max.y).toBeLessThan(boMouthY + 0.06)

    for (const m of members) m.character.dispose()
  })
})
