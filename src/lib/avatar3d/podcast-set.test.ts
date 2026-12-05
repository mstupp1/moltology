import { describe, expect, it } from 'vitest'
import { Box3, Vector3 } from 'three'
import { CAST } from '../cast'
import { buildCharacter } from './character'
import { lookFromConfig } from './look'
import { dressPodcast } from './podcast-set'
import { SET_NAMES } from './sets'

const member = (key: string, x: number) => {
  const config = CAST.find((m) => m.key === key)!.config
  return { character: buildCharacter(lookFromConfig(config as never)), x, z: 0 }
}

describe('podcast studio', () => {
  it('is one of the sets', () => {
    expect(SET_NAMES).toContain('podcast-studio')
  })

  it('fits a mic to each speaker, headphones to each head, and a desk below the lowest mouth', () => {
    const members = [member('lobster_vera_drift', -1.05), member('crab_bo_pebble', 1.05)]
    const props = dressPodcast(members)
    const mics = props.children.filter((c) => c.name === 'podcast:mic')
    const chairs = props.children.filter((c) => c.name === 'podcast:chair')
    expect(mics).toHaveLength(2)
    expect(chairs).toHaveLength(2)
    for (const m of members) {
      expect(m.character.rig.sockets.get('ears')!.node.getObjectByName('podcast:headphones')).toBeTruthy()
    }
    // Bo is the shorter one: the desk top stays under Bo's mouth.
    const bo = members[1].character
    bo.root.updateMatrixWorld(true)
    const mouth = bo.rig.bones.get('mouthOpen')!.getWorldPosition(new Vector3())
    const desk = new Box3().setFromObject(props.children[0])
    expect(desk.max.y).toBeLessThan(mouth.y)
  })

  it('routes studio headphones behind the head when wearing a hat, and avoids doubling ear gear', () => {
    const junoBase = CAST.find((m) => m.key === 'crab_juno_marsh')!.config
    const junoWithHat = buildCharacter(
      lookFromConfig({
        ...junoBase,
        equipment: { head: { visualKey: 'santa-hat', rarity: 'uncommon' } },
      } as never),
    )
    const nellWithHat = buildCharacter(
      lookFromConfig({
        ...CAST.find((m) => m.key === 'lobster_nell_quill')!.config,
        equipment: {
          head: { visualKey: 'snow-pom-beanie', rarity: 'common' },
          face: { visualKey: 'creator-headset', rarity: 'common' },
        },
      } as never),
    )
    const props = dressPodcast([
      { character: junoWithHat, x: -1.05, z: 0 },
      { character: nellWithHat, x: 1.05, z: 0 },
    ])
    expect(props.children.filter((c) => c.name === 'podcast:mic')).toHaveLength(2)
    // Juno gets podcast headphones routed behind the head (back of band in -Z, not +Y crown).
    const junoPhones = junoWithHat.rig.sockets.get('ears')!.node.getObjectByName('podcast:headphones')!
    expect(junoPhones).toBeTruthy()
    const bandBox = new Box3().setFromObject(junoPhones.children[0])
    expect(bandBox.min.z).toBeLessThan(-0.3)
    expect(bandBox.max.y).toBeLessThan(0.2)
    // Nell already wears creator-headset in `face`, so dressPodcast does not stack podcast:headphones on top.
    const nellEars = nellWithHat.rig.sockets.get('ears')!.node
    expect(nellEars.children).toHaveLength(1)
    expect(nellEars.getObjectByName('podcast:headphones')).toBeUndefined()
  })
})
