import { describe, expect, it } from 'vitest'
import { AVATAR_ACCESSORIES, AVATAR_ANTENNAE, AVATAR_BUILDS, AVATAR_CLAWS, AVATAR_HEAD_SHAPES, AVATAR_MOUTHS, AVATAR_POSES, AVATAR_RACES, AVATAR_TEMPERAMENTS, SHELL_MARKINGS, SHELL_PALETTES } from '../avatar/traits'
import { Box3, PerspectiveCamera, Quaternion, Vector3, type Mesh, type Object3D } from 'three'
import { EQUIPMENT_VISUALS, getEquipmentVisual } from '../avatar/equipment'
import { STARTER_CHARACTER_EQUIPMENT } from '../avatar/starter-equipment'
import type { EquippedAppearance } from '../character-appearance'
import { ALL_EQUIPMENT_CATALOG } from '../equipment-seed-data'
import { buildCharacter } from './character'
import { supportsEquipment } from './equipment'
import { SUPPORTED_ACCESSORIES } from './gear'
import { FACE_GEAR, HATS } from '../gear/types'
import { resolveAvatarTraits, type LobsterAvatarConfig } from '../lobster-avatar'
import { baselineLook, lookChange, lookFromConfig } from './look'
import { REACTION_SECONDS } from './motion'
import { POSES } from './poses'
import { keySampler, withLoftDetail } from './loft'
import { EYE_STRETCH } from './species'
import { framePortrait } from './stage'

type Built = ReturnType<typeof buildCharacter>

/** Width and height of the open mouth as drawn now (it is shaped point by point, not by its bone's scale). */
function openMouthSize(character: Built): Vector3 {
  const hole = character.rig.bones.get('mouthOpen')!.children.find((c) => c.name.endsWith(':mouth')) as Mesh
  hole.geometry.computeBoundingBox()
  return hole.geometry.boundingBox!.getSize(new Vector3())
}

const SOCKETS = ['head', 'ears', 'face', 'back', 'chest', 'waist', 'clawL', 'clawR', 'wristL', 'wristR', 'footL', 'footR']

/** Meshes that belong to equipped gear: armour plates and anything mounted on a socket. */
function gearMeshes(root: Object3D): Mesh[] {
  const out: Mesh[] = []
  root.traverse((node) => {
    const mesh = node as Mesh
    if (!mesh.isMesh) return
    let inSocket = false
    for (let p = node.parent; p; p = p.parent) if (p.name.startsWith('socket:')) inSocket = true
    if (mesh.name.startsWith('gear:') || inSocket) out.push(mesh)
  })
  return out
}

function finite(character: ReturnType<typeof buildCharacter>): boolean {
  return character.rig.meshes.every((mesh) => {
    for (const name of ['position', 'normal', 'restPos'] as const) {
      const array = mesh.geometry.getAttribute(name).array
      for (let i = 0; i < array.length; i++) if (!Number.isFinite(array[i])) return false
    }
    return true
  })
}

describe('avatar3d', () => {
  it.each(AVATAR_RACES)('builds a %s with the reference anatomy and every gear socket', (race) => {
    const character = buildCharacter(baselineLook(race))
    const bones = [...character.rig.bones.keys()]
    // Two pincer arms, two short side legs and one long kneed leg per side.
    for (const tag of ['L', 'R']) {
      for (const bone of ['arm', 'forearm', 'claw', 'thumb', 'thigh', 'shin', 'foot', 'sideLeg1a', 'sideLeg1c', 'sideLeg2a', 'sideLeg2c', 'eye', 'lidUp', 'brow', 'antenna']) {
        expect(bones).toContain(`${bone}${tag}`)
      }
    }
    for (const socket of SOCKETS) expect(character.rig.sockets.has(socket)).toBe(true)
    expect(finite(character)).toBe(true)
    expect(character.triangles()).toBeLessThan(120_000)
    character.dispose()
  })

  it('builds every shape, claw, mouth, marking, antenna and hat option without breaking geometry', () => {
    for (const race of AVATAR_RACES) {
      const base = baselineLook(race)
      const looks = [
        ...AVATAR_HEAD_SHAPES.map((headShape) => ({ ...base, headShape })),
        ...AVATAR_BUILDS.map((build) => ({ ...base, build })),
        ...AVATAR_CLAWS.map((claws) => ({ ...base, claws })),
        ...AVATAR_MOUTHS.map((mouth) => ({ ...base, mouth })),
        ...SHELL_MARKINGS.map((marking) => ({ ...base, marking })),
        ...AVATAR_ANTENNAE.map((antennae) => ({ ...base, antennae })),
        ...AVATAR_ACCESSORIES.map((accessory) => ({ ...base, accessory })),
      ]
      for (const look of looks) {
        const character = buildCharacter(look)
        expect(finite(character)).toBe(true)
        character.dispose()
      }
    }
  }, 60_000)

  it('keeps feet planted and limbs attached in every pose', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      const rest = character.rig.bone('footL').getWorldPosition(character.rig.bone('footL').position.clone())
      for (const pose of AVATAR_POSES) {
        character.setPose(pose, true)
        character.update(0, 0, false)
        character.root.updateMatrixWorld(true)
        const foot = character.rig.bone('footL')
        // A pose may set a foot down somewhere else; otherwise it stays exactly where it stood.
        const stand = rest.clone().add(new Vector3(...(POSES[pose].feet?.left ?? [0, 0, 0])))
        expect(foot.getWorldPosition(foot.position.clone()).distanceTo(stand), pose).toBeLessThan(1e-5)
        for (const [name, bone] of character.rig.bones) {
          expect(Number.isFinite(bone.quaternion.x), `${pose} ${name}`).toBe(true)
        }
      }
      character.dispose()
    }
  })

  it('opens every pincer toward the head in the hanging and raised-claw poses', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      for (const pose of ['rest', 'cheer', 'wave', 'flex'] as const) {
        character.setPose(pose, true)
        character.update(0, 0, false)
        character.root.updateMatrixWorld(true)
        const eye = (tag: string) => character.rig.bone(`eye${tag}`).getWorldPosition(new Vector3())
        const head = eye('L').add(eye('R')).multiplyScalar(0.5)
        // The left claw is the mirrored mesh, so its opening is along local -X and the right one's along +X.
        for (const [tag, side] of [['L', -1], ['R', 1]] as const) {
          const claw = character.rig.bone(`claw${tag}`)
          const opening = new Vector3(side, 0, 0).applyQuaternion(claw.getWorldQuaternion(new Quaternion()))
          const toHead = head.clone().sub(claw.getWorldPosition(new Vector3())).normalize()
          expect(opening.dot(toHead), `${race} ${pose} claw${tag}`).toBeGreaterThan(0.2)
        }
      }
      character.dispose()
    }
  })

  it('has a 3D build for every hat and face accessory, old accessory values included', () => {
    expect([...SUPPORTED_ACCESSORIES].sort()).toEqual([...HATS, ...FACE_GEAR].sort())
    for (const a of AVATAR_ACCESSORIES) if (a !== 'none') expect(SUPPORTED_ACCESSORIES).toContain(a)
  })

  it('mounts a hat on the head socket, scaled to the head', () => {
    const character = buildCharacter({ ...baselineLook('lobster'), accessory: 'crown' })
    const socket = character.rig.sockets.get('head')!
    expect(socket.node.children).toHaveLength(1)
    expect(socket.node.children[0].scale.x).toBeCloseTo(socket.radius)
    character.dispose()
  })

  it('batches the crown by finish and includes gear in the triangle count', () => {
    const character = buildCharacter({ ...baselineLook('lobster'), accessory: 'crown' })
    const gear = gearMeshes(character.root)
    expect(gear).toHaveLength(3)
    const count = (meshes: Mesh[]) => meshes.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0)
    expect(character.triangles()).toBe(count(character.rig.meshes) + count(gear))
    character.dispose()
  })

  it.each(AVATAR_RACES)('fits each %s glove independently and skips the covered shell', (race) => {
    for (const tag of ['L', 'R']) {
      const equipment = { [tag === 'L' ? 'claws-1' : 'claws-2']: { visualKey: 'creator-mitten', rarity: 'common' } } as EquippedAppearance
      const character = withLoftDetail(0.7, () => buildCharacter({ ...baselineLook(race), equipment }))
      const opposite = tag === 'L' ? 'R' : 'L'
      for (const part of ['claw', 'thumb']) {
        const shell = character.rig.mesh(part + tag)!
        const bare = character.rig.mesh(part + opposite)!
        expect(shell.visible).toBe(false)
        expect(bare.visible).toBe(true)
        expect(shell.geometry.index!.count).toBeLessThan(bare.geometry.index!.count)
        const glove = gearMeshes(character.root).find((m) => m.parent === shell.parent && m.name.endsWith(':cloth'))!
        expect(glove.geometry.index!.count).toBe(shell.geometry.index!.count)
        const inside = shell.geometry.getAttribute('position')
        const outside = glove.geometry.getAttribute('position')
        const d = new Vector3().fromBufferAttribute(inside, 0).distanceTo(new Vector3().fromBufferAttribute(outside, 0))
        expect(d).toBeGreaterThan(0.015)
      }
      character.dispose()
    }
  })

  it.each(AVATAR_RACES)('plants %s shoes at the bare foot height and restores covered feet on removal', (race) => {
    for (const { key: visualKey } of Object.values(EQUIPMENT_VISUALS).filter(v => v.shape === 'shoes')) {
      const equipment: EquippedAppearance = { legs: { visualKey, rarity: 'common' } }
      const character = withLoftDetail(0.7, () => buildCharacter({ ...baselineLook(race), equipment }))
      const { rig } = character
      for (const tag of ['L', 'R']) {
        const foot = rig.mesh('foot' + tag)!
        expect(foot.visible).toBe(visualKey === 'rope-sandals')
        const shoe = gearMeshes(foot.parent!)
        const box = new Box3()
        for (const m of shoe) {
          m.geometry.computeBoundingBox()
          box.union(m.geometry.boundingBox!)
        }
        expect(box.min.y).toBeCloseTo(-rig.wear!.leg.ankle, 5)
        expect(box.max.z).toBeGreaterThan(rig.wear!.leg.footLength * 0.84)
      }
      character.dispose()
      expect(rig.mesh('footL')!.visible).toBe(true)
      expect(rig.mesh('footR')!.visible).toBe(true)
    }
  })

  it.each(AVATAR_RACES)('keeps tools upright and off the floor in either %s claw', (race) => {
    const tools = Object.values(EQUIPMENT_VISUALS).filter(v => v.shape === 'held-prop' || v.shape === 'hammer')
    const box = new Box3()
    const orientation = new Quaternion()
    const up = new Vector3()
    for (const tool of tools) {
      const piece = { visualKey: tool.key, rarity: 'common' as const }
      const equipment = { 'claws-1': piece, 'claws-2': piece }
      const c = withLoftDetail(0.7, () => buildCharacter({ ...baselineLook(race), equipment }))
      for (const pose of AVATAR_POSES) {
        c.setPose(pose, true)
        c.update(0, 0, false)
        c.root.updateMatrixWorld(true)
        for (const tag of ['L', 'R']) {
          const model = c.rig.sockets.get('claw' + tag)!.node.children[0]
          const label = [tool.key, pose, tag].join(' ')
          up.set(0, 1, 0).applyQuaternion(model.getWorldQuaternion(orientation))
          expect(up.y, label).toBeGreaterThan(0.85)
          expect(box.setFromObject(model, true).min.y, label).toBeGreaterThanOrEqual(0)
        }
      }
      c.dispose()
    }
  }, 30_000)

  it.each(AVATAR_RACES)('keeps a %s badge in front of the hoodie in every pose', (race) => {
    const equipment: EquippedAppearance = {
      carapace: { visualKey: 'zip-hoodie', rarity: 'common' },
      belt: { visualKey: 'badge-lanyard', rarity: 'common' },
    }
    for (const build of AVATAR_BUILDS) {
      const c = buildCharacter({ ...baselineLook(race), build, equipment })
      const gear = gearMeshes(c.root)
      const badge = gear.find((m) => m.name.startsWith('gear:badge-lanyard:') && m.name.endsWith(':soft'))!
      const hoodie = gear.filter((m) => m.name.startsWith('gear:zip-hoodie:bend:'))
      expect(hoodie.length).toBeGreaterThan(0)
      badge.geometry.computeBoundingBox()
      const card = badge.geometry.boundingBox!
      const point = new Vector3()
      for (const pose of AVATAR_POSES) {
        c.setPose(pose, true)
        c.update(0, 0, false)
        c.root.updateMatrixWorld(true)
        // Compare the posed fabric directly behind the card in the card's
        // frame. The hoodie flexes between two bones as the wearer turns.
        let front = -Infinity
        for (const m of hoodie) {
          const toCard = badge.matrixWorld.clone().invert().multiply(m.matrixWorld)
          for (let i = 0; i < m.geometry.attributes.position.count; i++) {
            m.getVertexPosition(i, point).applyMatrix4(toCard)
            if (point.x < card.min.x || point.x > card.max.x || point.y < card.min.y || point.y > card.max.y) continue
            front = Math.max(front, point.z)
          }
        }
        expect(Number.isFinite(front), build + ' ' + pose).toBe(true)
        expect(card.min.z, build + ' ' + pose).toBeGreaterThan(front)
      }
      c.dispose()
    }
  })

  it.each(AVATAR_RACES)('fits the %s buckle outside the Santa suit fur', (race) => {
    const equipment: EquippedAppearance = {
      carapace: { visualKey: 'santa-suit', rarity: 'common' },
      belt: { visualKey: 'santa-belt', rarity: 'common' },
    }
    const c = buildCharacter({ ...baselineLook(race), equipment })
    const gear = gearMeshes(c.root)
    const fur = gear.filter((m) => m.name === 'gear:santa-suit:bend:soft')
    const frame = gear.find((m) => m.name === 'gear:santa-belt:pelvis:trim')!
    // Skinned geometry is authored in character space. The rigid buckle
    // is in pelvis space, so bring the fur into that frame.
    const pelvis = c.rig.restWorldOf('pelvis')
    const inverse = pelvis.quaternion.clone().invert()
    const fluff: Vector3[] = []
    for (const mesh of fur) {
      const pos = mesh.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) fluff.push(new Vector3().fromBufferAttribute(pos, i).sub(pelvis.position).applyQuaternion(inverse))
    }
    // On a crab the belt leans with the shell, so check each height of the buckle against the fur there.
    const metal = frame.geometry.getAttribute('position')
    const point = new Vector3()
    let compared = 0
    for (let y = 0; y < 5; y++) {
      frame.geometry.computeBoundingBox()
      const { min, max } = frame.geometry.boundingBox!
      const at = min.y + ((y + 0.5) / 5) * (max.y - min.y)
      const near = 0.012
      const front = Math.max(...fluff.filter((p) => Math.abs(p.y - at) < near && p.x > min.x && p.x < max.x && p.z > 0).map((p) => p.z))
      let face = -Infinity
      for (let i = 0; i < metal.count; i++) {
        point.fromBufferAttribute(metal, i)
        if (Math.abs(point.y - at) < near) face = Math.max(face, point.z)
      }
      if (!Number.isFinite(front) || !Number.isFinite(face)) continue
      compared++
      expect(face).toBeGreaterThan(front)
    }
    expect(compared).toBeGreaterThan(2)
    c.dispose()
  })

  it.each(AVATAR_RACES)('frames the %s halo in portraits and draws it in two opaque batches', (race) => {
    for (const detail of [1, 0.7]) {
      const look = baselineLook(race)
      const hat = detail === 1
        ? { accessory: 'halo' as const }
        : { equipment: { head: { visualKey: 'creator-halo', rarity: 'common' } } as EquippedAppearance }
      const character = withLoftDetail(detail, () => buildCharacter({ ...look, ...hat }))
      const halo = gearMeshes(character.root)
      expect(halo).toHaveLength(2)
      expect(halo.every((m) => !Array.isArray(m.material) && !m.material.transparent)).toBe(true)
      const triangles = halo.reduce((sum, m) => sum + m.geometry.index!.count / 3, 0)
      expect(triangles).toBeLessThan(detail === 1 ? 3000 : 2300)
      character.root.updateMatrixWorld(true)
      const top = Math.max(...halo.map((mesh) => new Box3().setFromObject(mesh).max.y))
      expect(character.portrait.y + character.portrait.size / 2).toBeGreaterThan(top)
      const focus = character.focusOf('head')!
      // The stage leaves 8% padding around a slot close-up.
      expect(focus.at.y + focus.size * 1.08 / 2).toBeGreaterThan(top)
      character.dispose()
    }
  })

  it.each(AVATAR_RACES)('keeps the %s starter outfit within budget with both arms shaded independently', (race) => {
    const look = { ...baselineLook(race), equipment: STARTER_CHARACTER_EQUIPMENT }
    const full = buildCharacter(look)
    const small = withLoftDetail(0.7, () => buildCharacter(look))
    expect(full.triangles()).toBeLessThan(120_000)
    expect(small.triangles()).toBeLessThan(full.triangles() * 0.8)
    for (const character of [full, small]) {
      for (const [bone, group] of [['clawL', 1], ['clawR', 2]] as const) {
        const plate = gearMeshes(character.root).find((m) => m.parent?.name === bone && m.name.endsWith(':plate'))!
        const bake = plate.geometry.getAttribute('bake')
        expect(bake.count).toBe(plate.geometry.getAttribute('position').count)
        expect(bake.getX(0)).toBe(1)
        expect(bake.getY(0)).toBe(group)
      }
      character.dispose()
    }
  })

  it.each(AVATAR_RACES)('keeps the %s headset at eye level and the bow above the crown', (race) => {
    for (const headShape of AVATAR_HEAD_SHAPES) {
      const equipment: EquippedAppearance = {
        head: { visualKey: 'creator-bow', rarity: 'common' },
        face: { visualKey: 'creator-headset', rarity: 'common' },
      }
      const character = buildCharacter({ ...baselineLook(race), equipment, headShape })
      const { head } = character.rig.wear!
      const ears = character.rig.sockets.get('ears')!
      expect(Math.abs(ears.at!.y - head.eyeY)).toBeLessThan(head.eyeRadius * 0.35)
      expect(gearMeshes(ears.node)).toHaveLength(4)
      const seat = character.rig.sockets.get('head')!
      const loops = gearMeshes(seat.node)[0].geometry
      loops.computeBoundingBox()
      const box = loops.boundingBox!
      expect(seat.at!.y + box.max.y * seat.radius).toBeGreaterThan(head.top + seat.radius * 0.4)
      expect(box.min.x).toBeLessThan(0)
      expect(box.max.x).toBeGreaterThan(1)
      character.dispose()
    }
  })

  it('wears a hat on head and eyewear or headset on face simultaneously without errors', () => {
    for (const race of AVATAR_RACES) {
      for (const faceKey of ['wire-reading-glasses', 'creator-headset'] as const) {
        const equipment: EquippedAppearance = {
          head: { visualKey: 'santa-hat', rarity: 'uncommon' },
          face: { visualKey: faceKey, rarity: 'common' },
        }
        const character = buildCharacter({ ...baselineLook(race), equipment })
        expect(character.rig.sockets.get('head')!.node.children.length).toBeGreaterThan(0)
        expect(gearMeshes(character.root).length).toBeGreaterThan(1)
        character.dispose()
      }
    }
  })

  it.each(AVATAR_RACES)('builds every catalog item on a %s, attached to the body part it covers', (race) => {
    const bare = buildCharacter(baselineLook(race))
    const frame = bare.portrait
    bare.dispose()
    const slotsFor = { carapace: ['carapace'], belt: ['belt'], legs: ['legs'], antennae: ['antennae'], head: ['head'], face: ['face'], claws: ['claws-1', 'claws-2'] } as const
    for (const item of ALL_EQUIPMENT_CATALOG) {
      const visual = getEquipmentVisual(item.appearanceKey ?? item.slug)!
      for (const slot of slotsFor[visual.category]) {
        const equipment: EquippedAppearance = { [slot]: { visualKey: visual.key, rarity: item.rarity } }
        const character = buildCharacter({ ...baselineLook(race), equipment })
        expect(character.portrait, `${visual.key} on ${slot}`).toEqual(frame)
        const gear = gearMeshes(character.root)
        expect(gear.length, `${visual.key} on ${slot}`).toBeGreaterThan(0)
        for (const mesh of gear) {
          for (const attribute of ['position', 'normal']) {
            const array = mesh.geometry.getAttribute(attribute).array
            expect(array.length).toBeGreaterThan(0)
            for (let i = 0; i < array.length; i++) if (!Number.isFinite(array[i])) throw new Error(`${visual.key}: bad ${attribute}`)
          }
        }
        character.dispose()
        expect(gearMeshes(character.root)).toHaveLength(0)
      }
    }
  }, 120_000)

  it('builds every rarity variant in the catalog and the starter set', () => {
    for (const item of ALL_EQUIPMENT_CATALOG) expect(supportsEquipment(item.appearanceKey || item.slug), item.slug).toBe(true)
    const character = buildCharacter({ ...baselineLook('crab'), pose: 'cheer', equipment: STARTER_CHARACTER_EQUIPMENT })
    expect(gearMeshes(character.root).length).toBeGreaterThan(6)
    // Every textured gear surface samples from a fixed, baked position (no live scale).
    for (const mesh of gearMeshes(character.root)) {
      if (!([mesh.material].flat() as { userData: Record<string, unknown> }[]).some((m) => m.userData.workUniforms)) continue
      const work = mesh.geometry.getAttribute('workPos')
      expect(work?.count, mesh.name).toBe(mesh.geometry.getAttribute('position').count)
    }
    character.dispose()
  })

  it('turns a saved character into the same character in 3D', () => {
    const config: LobsterAvatarConfig = { style: 'critters', seed: 'reef-42', race: 'crab', shellColor: 'cobalt', marking: 'spots', height: 'tall', armScale: 2, equipment: STARTER_CHARACTER_EQUIPMENT }
    const traits = resolveAvatarTraits(config)
    const look = lookFromConfig(config)
    expect(look).toMatchObject({ race: 'crab', marking: 'spots', mouth: traits.mouth, antennae: traits.antennae, expression: traits.eyelidStyle, eyeColor: traits.eyeColor, pose: traits.pose, claws: 'classic', accessory: 'none', armScale: 1.3 })
    expect(look.palette.id).toBe('cobalt')
    expect(look.heightScale).toBeGreaterThan(1)
    expect(look.equipment).toBe(STARTER_CHARACTER_EQUIPMENT)
    // A bare seed is enough: unset traits fall back to the seeded ones, as in 2D.
    const seeded = buildCharacter(lookFromConfig({ style: 'critters', seed: 'only-a-seed' }))
    expect(finite(seeded)).toBe(true)
    expect(seeded.portrait.size).toBeGreaterThan(0)
    seeded.dispose()
  })

  it('never overshoots unevenly spaced keys, so thin parts cannot fold', () => {
    const sample = keySampler([
      { d: 0, r: 0 },
      { d: 0.01, r: 1 },
      { d: 1, r: 1 },
      { d: 1.01, r: 0 },
    ])
    let last = -Infinity
    for (let i = 0; i <= 200; i++) {
      const k = sample(i / 200)
      expect(k.d).toBeGreaterThanOrEqual(last - 1e-9)
      expect(k.r).toBeLessThanOrEqual(1 + 1e-9)
      last = k.d
    }
  })

  it('spreads height over body and legs, so tall legs never read as stilts, and keeps the feet on the ground', () => {
    for (const race of AVATAR_RACES) {
      const measure = (heightScale: number) => {
        const c = buildCharacter({ ...baselineLook(race), heightScale })
        c.root.updateMatrixWorld(true)
        const ankle = c.rig.bone('footL').getWorldPosition(new Vector3()).y
        const hip = c.rig.bone('thighL').getWorldPosition(new Vector3()).y
        const out = { height: c.height, head: c.portrait.size, leg: hip - ankle, ankle }
        c.dispose()
        return out
      }
      const short = measure(0.88)
      const regular = measure(1)
      const tall = measure(1.4)
      expect(tall.height / regular.height).toBeCloseTo(1.4, 1)
      expect(short.height).toBeLessThan(regular.height)
      // Legs grow somewhat more than the body, but the body grows too: a bigger character, not stilts.
      expect(tall.leg / regular.leg).toBeGreaterThan(tall.head / regular.head)
      expect((tall.leg / regular.leg) / (tall.head / regular.head)).toBeLessThan(1.4)
      expect(tall.head / regular.head).toBeGreaterThan(1.2)
      expect(short.leg / regular.leg).toBeLessThan(0.85)
      expect(Math.abs(tall.ankle - regular.ankle)).toBeLessThan(0.05)
    }
  })
  it('bends the knees instead of stretching the legs when the hips sink', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      const at = (name: string) => character.rig.bone(name).getWorldPosition(new Vector3())
      const lengths = () => [at('thighL').distanceTo(at('shinL')), at('shinL').distanceTo(at('footL'))]
      character.root.updateMatrixWorld(true)
      const before = lengths()
      const hip = at('thighL').y
      character.setPose('ready', true)
      character.update(0, 0, false)
      character.root.updateMatrixWorld(true)
      const after = lengths()
      expect(at('thighL').y).toBeLessThan(hip - 0.05)
      expect(after[0]).toBeCloseTo(before[0], 5)
      expect(after[1]).toBeCloseTo(before[1], 5)
      character.dispose()
    }
  })

  it('keeps the middle legs alive while idling, each out of step, and still for stills', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter({ ...baselineLook(race), temperament: 'calm' })
      const names = ['sideLeg1aL', 'sideLeg2aL', 'sideLeg1aR', 'sideLeg2aR']
      const at = (time: number, idle = true) => {
        character.update(1 / 60, time, idle)
        return names.map((name) => character.rig.bone(name).quaternion.clone())
      }
      const held = at(0, false)
      expect(at(10, false).every((q, i) => q.angleTo(held[i]) < 1e-6)).toBe(true)
      const a = at(2)
      const b = at(3.5)
      for (let i = 0; i < names.length; i++) {
        const moved = a[i].angleTo(b[i])
        // Moving, but only a little: well under ten degrees.
        expect(moved).toBeGreaterThan(0.005)
        expect(moved).toBeLessThan(0.17)
      }
      // No two legs hold the same offset from rest at the same moment.
      const offsets = a.map((q, i) => q.angleTo(held[i]))
      expect(new Set(offsets.map((o) => o.toFixed(4))).size).toBe(names.length)
      character.dispose()
    }
  })

  it('pulls a face over its own expression and lets it go again', () => {
    const character = buildCharacter({ ...baselineLook('crab'), expression: 'relaxed' })
    const lid = character.rig.bones.get('lidUpL')!
    const brow = character.rig.bones.get('browR')!
    character.update(0, 0, false)
    const rest = lid.quaternion.clone()
    const browRest = brow.position.y
    character.setFace('deadpan', true)
    character.update(0, 0, false)
    // Heavier lids: the upper lid turns down by the difference between the two expressions.
    expect(lid.quaternion.angleTo(rest)).toBeCloseTo(((37 - 10) * Math.PI) / 180, 2)
    character.setFace('skeptical')
    let t = 0
    for (let i = 0; i < 20; i++) character.update(0.05, (t += 0.05), true)
    expect(brow.position.y).toBeGreaterThan(browRest + 0.015)
    character.setFace('own')
    character.update(0, t, false)
    expect(lid.quaternion.angleTo(rest)).toBeLessThan(1e-4)
    character.dispose()
  })

  it('plays every acting reaction through and comes back to its pose', () => {
    const character = buildCharacter({ ...baselineLook('crab'), pose: 'rest' })
    const pose = () => [...character.rig.bones.values()].map((b) => b.quaternion.clone())
    const apart = (a: Quaternion[], b: Quaternion[]) => Math.max(...a.map((q, i) => q.angleTo(b[i])))
    character.update(0, 0, false)
    const held = pose()
    let t = 0
    for (const kind of ['doubletake', 'jawdrop', 'sigh', 'laugh', 'recoil', 'facepalm', 'stare'] as const) {
      character.react(kind, -1)
      let moved = 0
      for (let i = 0; i < Math.ceil(REACTION_SECONDS[kind] / 0.05) + 4; i++) {
        character.update(0.05, (t += 0.05), true)
        moved = Math.max(moved, apart(pose(), held))
      }
      expect(moved, kind).toBeGreaterThan(0.05)
      for (const bone of character.rig.bones.values()) expect(Number.isFinite(bone.quaternion.w)).toBe(true)
    }
    character.update(0, t, false)
    expect(apart(pose(), held)).toBeLessThan(1e-3)
    character.dispose()
  })

  it('keeps feet and legs completely stationary while rotating the character', () => {
    for (const race of AVATAR_RACES) {
      const turned = buildCharacter({ ...baselineLook(race), temperament: 'calm' })
      const still = buildCharacter({ ...baselineLook(race), temperament: 'calm' })
      const legBones = ['thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const
      let t = 0
      for (let i = 0; i < 60; i++) {
        t += 1 / 60
        turned.root.rotation.y += 0.14
        turned.update(1 / 60, t, true)
        still.update(1 / 60, t, true)
        for (const name of legBones) {
          const a = turned.rig.bone(name)
          const b = still.rig.bone(name)
          expect(a.position.distanceTo(b.position), `${race} ${name} f${i}`).toBeLessThan(1e-6)
          expect(a.quaternion.angleTo(b.quaternion), `${race} ${name} f${i}`).toBeLessThan(1e-6)
        }
      }
      turned.dispose()
      still.dispose()
    }
  })

  it('jumps high with happy eyes and smiling mouth during twirl, then restores expression and pose', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter({ ...baselineLook(race), pose: 'rest', expression: 'angry' })
      const footL = character.rig.bone('footL')
      const mouth = character.rig.bone('mouthOpen')
      const lidUp = character.rig.bone('lidUpL')
      const lidLo = character.rig.bone('lidLoL')
      const restBones = [...character.rig.bones.values()].map((b) => b.quaternion.clone())

      character.update(0, 0, false)
      character.root.updateMatrixWorld(true)
      const restFootY = footL.getWorldPosition(new Vector3()).y
      const angryUp = lidUp.quaternion.clone()
      const angryLo = lidLo.quaternion.clone()

      character.react('twirl', 1)
      let t = 0
      let maxFootLift = 0
      let sawMouthOpen = false
      let maxUpShift = 0
      let maxLoShift = 0
      const steps = Math.ceil((REACTION_SECONDS.twirl + 0.35) / 0.04)
      for (let i = 0; i < steps; i++) {
        character.update(0.04, (t += 0.04), true)
        character.root.updateMatrixWorld(true)
        maxFootLift = Math.max(maxFootLift, footL.getWorldPosition(new Vector3()).y - restFootY)
        if (mouth.visible) sawMouthOpen = true
        maxUpShift = Math.max(maxUpShift, lidUp.quaternion.angleTo(angryUp))
        maxLoShift = Math.max(maxLoShift, lidLo.quaternion.angleTo(angryLo))
      }

      expect(maxFootLift, race).toBeGreaterThan(0.24)
      expect(sawMouthOpen, race).toBe(true)
      expect(maxUpShift, race).toBeGreaterThan(0.15)
      expect(maxLoShift, race).toBeGreaterThan(0.15)

      character.update(0, t, false)
      expect(mouth.visible, race).toBe(false)
      expect(lidUp.quaternion.angleTo(angryUp), race).toBeLessThan(1e-3)
      expect(lidLo.quaternion.angleTo(angryLo), race).toBeLessThan(1e-3)
      const endBones = [...character.rig.bones.values()].map((b) => b.quaternion.clone())
      expect(Math.max(...endBones.map((q, i) => q.angleTo(restBones[i]!))), race).toBeLessThan(1e-3)
      character.dispose()
    }
  })

  it('plays a reaction and then returns to the pose it was holding', () => {
    const character = buildCharacter({ ...baselineLook('lobster'), pose: 'wave' })
    const pose = () => [...character.rig.bones.values()].map((b) => b.quaternion.clone())
    const apart = (a: Quaternion[], b: Quaternion[]) => Math.max(...a.map((q, i) => q.angleTo(b[i])))
    character.update(0, 0, false)
    const held = pose()
    character.react('celebrate')
    let t = 0
    for (let i = 0; i < 20; i++) character.update(0.05, (t += 0.05), true)
    expect(apart(pose(), held)).toBeGreaterThan(0.3)
    for (let i = 0; i < 80; i++) character.update(0.05, (t += 0.05), true)
    expect(t).toBeGreaterThan(REACTION_SECONDS.celebrate + 2)
    // Held still again, it is back in the wave.
    character.update(0, t, false)
    expect(apart(pose(), held)).toBeLessThan(1e-3)
    for (const bone of character.rig.bones.values()) expect(Number.isFinite(bone.quaternion.w)).toBe(true)
    character.dispose()
  })

  it('opens its mouth with the voice level and shuts it in silence', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      const mouth = character.rig.bones.get('mouthOpen')!
      const size = () => openMouthSize(character)
      character.update(0.033, 0.033, true)
      expect(mouth.visible, race).toBe(false)
      character.setTalk(1)
      character.update(0.033, 0.066, true)
      expect(mouth.visible, race).toBe(true)
      const loud = size().y
      character.setTalk(0.2)
      character.update(0.033, 0.1, true)
      expect(size().y, race).toBeLessThan(loud)
      // It closes over a couple of frames, like a drawn mouth, not on the very next one.
      character.setTalk(0)
      for (let f = 0; f < 3; f++) character.update(0.033, 0.133 + f * 0.033, true)
      expect(mouth.visible, race).toBe(false)
      character.dispose()
    }
  })

  it.each(AVATAR_RACES)('keeps the %s eyes level and the halo inside the circular portrait across head shapes', (race) => {
    const camera = new PerspectiveCamera(26, 1, 0.1, 50)
    const point = new Vector3()
    for (const headShape of AVATAR_HEAD_SHAPES) {
      for (const [headScale, heightScale] of [[0.88, 0.88], [1, 1], [1.14, 1.25]]) {
        // Curled antennae spread the lobster halo furthest toward the rim.
        const look = { ...baselineLook(race), headShape, headScale, heightScale, antennae: 'curl' as const }
        const bare = buildCharacter(look)
        const character = buildCharacter({ ...look, accessory: 'halo' })
        expect(character.portrait).toEqual(bare.portrait)
        bare.dispose()
        character.update(0, 0, false)
        framePortrait(camera, character.portrait)
        camera.updateMatrixWorld()
        const eye = character.rig.bone('eyeSocketL').getWorldPosition(point).project(camera)
        // In projected coordinates the frame is two units wide and the eyes are symmetric.
        const spacing = Math.abs(eye.x)
        expect(spacing).toBeGreaterThan(race === 'crab' ? 0.21 : 0.17)
        expect(spacing).toBeLessThan(race === 'crab' ? 0.25 : 0.19)
        expect((1 - eye.y) / 2).toBeCloseTo(0.545, 2)
        let radius = 0
        for (const mesh of gearMeshes(character.root)) {
          const pos = mesh.geometry.getAttribute('position')
          for (let i = 0; i < pos.count; i++) {
            point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera)
            radius = Math.max(radius, Math.hypot(point.x, point.y))
          }
        }
        // The interactive portrait grows by 3% on hover.
        expect(radius * 1.03, `${headShape} at ${headScale}`).toBeLessThan(1)
        character.dispose()
      }
    }
  })

  it('lays the open mouth on the curve of the face, ringed by a lip', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      character.setTalk(0.6, 'D')
      for (let f = 0; f < 6; f++) character.update(0.033, 1 + f * 0.033, true)
      const bone = character.rig.bones.get('mouthOpen')!
      const hole = bone.children.find((c) => c.name.endsWith(':mouth')) as Mesh
      const lip = bone.children.find((c) => c.name.endsWith(':shell')) as Mesh
      expect(lip, race).toBeTruthy()
      // The far left and right of the opening fall back with the head, not out in a flat plane.
      const pos = hole.geometry.getAttribute('position')
      let edge = 0
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > Math.abs(pos.getX(edge))) edge = i
      expect(pos.getZ(edge), race).toBeLessThan(-0.003)
      // The lip goes all the way round the opening.
      lip.geometry.computeBoundingBox()
      const lipSize = lip.geometry.boundingBox!.getSize(new Vector3())
      const holeSize = openMouthSize(character)
      expect(lipSize.x, race).toBeGreaterThan(holeSize.x)
      expect(lipSize.y, race).toBeGreaterThan(holeSize.y)
      character.dispose()
    }
  })

  it('makes the cartoon mouth shapes: lips pressed, teeth, rounds and a raised tongue', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      const bone = (name: string) => character.rig.bones.get(name)!
      const settle = (shape: Parameters<typeof character.setTalk>[1]) => {
        character.setTalk(0.6, shape)
        for (let f = 0; f < 6; f++) character.update(0.033, 1 + f * 0.033, true)
      }
      settle('A')
      // Pressed lips: one thin dark line with no teeth, not the resting smile.
      expect(bone('mouthOpen').visible, race).toBe(true)
      expect(bone('mouthLine').visible, race).toBe(false)
      expect(bone('mouthTeethUp').visible || bone('mouthTeethLo').visible, race).toBe(false)
      const pressed = openMouthSize(character).y
      settle('B')
      expect(openMouthSize(character).y, race).toBeGreaterThan(pressed * 3)
      expect(bone('mouthTeethUp').visible && bone('mouthTeethLo').visible, race).toBe(true)
      expect(bone('mouthTongue').visible, race).toBe(false)
      settle('D')
      const wide = openMouthSize(character)
      const tongueLow = bone('mouthTongue').position.clone()
      expect(bone('mouthTeethLo').visible, race).toBe(false)
      settle('F')
      expect(openMouthSize(character).x, race).toBeLessThan(wide.x * 0.5)
      expect(openMouthSize(character).y, race).toBeLessThan(wide.y)
      settle('H')
      // The tongue rises toward the top teeth (up the face, which is along the mouth's own y).
      expect(bone('mouthTongue').position.distanceTo(tongueLow), race).toBeGreaterThan(0.01)
      for (const name of ['mouthOpen', 'mouthTeethUp', 'mouthTeethLo', 'mouthTongue']) {
        const s = bone(name).scale
        expect(Number.isFinite(s.x + s.y + bone(name).position.y), `${race} ${name}`).toBe(true)
      }
      character.dispose()
    }
  })

  it('turns its eyes toward the pointer and keeps every temperament finite', () => {
    for (const temperament of AVATAR_TEMPERAMENTS) {
      const character = buildCharacter({ ...baselineLook('crab'), temperament })
      const gaze = () => new Vector3(0, 0, 1).applyQuaternion(character.rig.bone('eyeL').getWorldQuaternion(new Quaternion()))
      character.lookAt({ x: 1.5, y: 0 })
      for (let i = 1; i <= 40; i++) character.update(0.05, i * 0.05, true)
      character.root.updateMatrixWorld(true)
      const right = gaze().x
      character.lookAt({ x: -1.5, y: 0 })
      for (let i = 41; i <= 80; i++) character.update(0.05, i * 0.05, true)
      character.root.updateMatrixWorld(true)
      expect(right, temperament).toBeGreaterThan(gaze().x + 0.1)
      for (const [name, bone] of character.rig.bones) expect(Number.isFinite(bone.quaternion.x + bone.position.y), `${temperament} ${name}`).toBe(true)
      character.dispose()
    }
  })

  it('centers camera gaze and keeps left/right gaze symmetric without initial blink in scripted mode', () => {
    const eyeYawAvg = (character: Built) => {
      character.root.updateMatrixWorld(true)
      const yawOf = (bone: string) => {
        const d = new Vector3(0, 0, 1).applyQuaternion(character.rig.bone(bone).getWorldQuaternion(new Quaternion()))
        return (Math.atan2(d.x, d.z) * 180) / Math.PI
      }
      return (yawOf('eyeL') + yawOf('eyeR')) / 2
    }
    for (const race of AVATAR_RACES) {
      for (const temperament of AVATAR_TEMPERAMENTS) {
        const character = buildCharacter({ ...baselineLook(race), temperament })
        // Preserves reference side-glance when idle = false (static stills)
        character.update(0, 0, false)
        expect(eyeYawAvg(character), `${race} ${temperament} static`).toBeGreaterThan(8)

        character.avoidContacts(true)
        for (const pose of ['rest', 'point'] as const) {
          character.setPose(pose, true)
          character.lookAt({ x: 0, y: 0 }, true)
          for (let i = 1; i <= 40; i++) character.update(0.05, i * 0.05, true)
          expect(Math.abs(eyeYawAvg(character)), `${race} ${temperament} ${pose} camera`).toBeLessThan(3)
        }
        character.setPose('rest', true)
        character.lookAt({ x: -1.4, y: 0 }, true)
        const lidOpenRest = character.rig.bone('lidUpL').quaternion.clone()
        character.update(1 / 30, 0.01, true)
        // Immediate lookAt on a cut must not trigger a blink
        expect(character.rig.bone('lidUpL').quaternion.angleTo(lidOpenRest), `${race} ${temperament} no snap blink`).toBeLessThan(0.05)
        for (let i = 2; i <= 40; i++) character.update(0.05, i * 0.05, true)
        const leftYaw = eyeYawAvg(character)

        character.lookAt({ x: 1.4, y: 0 }, true)
        for (let i = 41; i <= 80; i++) character.update(0.05, i * 0.05, true)
        const rightYaw = eyeYawAvg(character)

        expect(leftYaw, `${race} ${temperament} left`).toBeLessThan(-15)
        expect(rightYaw, `${race} ${temperament} right`).toBeGreaterThan(15)
        expect(Math.abs(Math.abs(leftYaw) - Math.abs(rightYaw)), `${race} ${temperament} symmetry`).toBeLessThan(3)
        character.dispose()
      }
    }
  })

  it('tells a repaint from a rebuild', () => {
    const base = baselineLook('lobster')
    expect(lookChange(base, { ...base, pose: 'think', temperament: 'goofy' })).toBe('motion')
    expect(lookChange(base, { ...base, finish: 'chrome', marking: 'tiger', eyeColor: 'ruby', markingScale: 1.4 })).toBe('paint')
    expect(lookChange(base, { ...base, headShape: 'wide' })).toBe('shape')
    expect(lookChange(base, { ...base, headScale: 1.1 })).toBe('shape')
  })

  it('repaints in place without touching geometry', () => {
    const character = buildCharacter(baselineLook('lobster'))
    const mesh = character.rig.mesh('chest')!
    const geometry = mesh.geometry
    const material = mesh.material as unknown as { color: { getHexString: () => string }; userData: { uniforms: { uMarking: { value: number } } } }
    const before = material.color.getHexString()
    const palette = SHELL_PALETTES.find((p) => p.id === 'cobalt')!
    character.repaint({ ...character.look, palette, marking: 'tiger' })
    expect(mesh.geometry).toBe(geometry)
    expect(material.color.getHexString()).not.toBe(before)
    expect(material.userData.uniforms.uMarking.value).toBeGreaterThan(0)
    expect(character.look.palette.id).toBe('cobalt')
    character.dispose()
  })

  it('sizes the head without breaking the body', () => {
    for (const race of AVATAR_RACES) {
      const small = buildCharacter({ ...baselineLook(race), headScale: 0.88 })
      const big = buildCharacter({ ...baselineLook(race), headScale: 1.14 })
      expect(big.height).toBeGreaterThan(small.height)
      expect(finite(small) && finite(big)).toBe(true)
      small.dispose()
      big.dispose()
    }
  })

  it.each(AVATAR_RACES)('keeps raised %s pincers outside the sun hat in every pose', (race) => {
    const character = buildCharacter({
      ...baselineLook(race), headShape: 'wide',
      equipment: { head: { visualKey: 'wide-brim-sun-hat', rarity: 'uncommon' } },
    })
    const { rig } = character
    const seat = rig.sockets.get('head')!
    const brim = Math.max(...gearMeshes(seat.node).map((mesh) => {
      mesh.geometry.computeBoundingBox()
      return mesh.geometry.boundingBox!.max.x
    }))
    expect(character.focusOf('head')!.size).toBeGreaterThan(2 * brim * seat.radius)
    const p = new Vector3()
    for (const pose of AVATAR_POSES) {
      character.setPose(pose, true)
      character.update(0, 0, false)
      character.root.updateMatrixWorld(true)
      const toHat = seat.node.matrixWorld.clone().invert()
      let nearest = Infinity
      for (const name of ['clawL', 'clawR', 'thumbL', 'thumbR']) {
        const mesh = rig.mesh(name)!
        const transform = toHat.clone().multiply(mesh.matrixWorld)
        const pos = mesh.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(transform).divideScalar(seat.radius)
          if (Math.abs(p.y) < 0.2) nearest = Math.min(nearest, Math.hypot(p.x, p.z))
        }
      }
      expect(nearest, pose).toBeGreaterThan(brim)
    }
    character.dispose()
  })

  it.each(AVATAR_RACES)('fits %s frames between the eyelids and the smile under brimmed hats', (race) => {
    const eyeShapes = Object.keys(EYE_STRETCH) as (keyof typeof EYE_STRETCH)[]
    const outfits = [
      ['wide-brim-sun-hat', 'tide-shades'],
      ['bucket-hat', 'tortoiseshell-glasses'],
      ['six-panel-cap', 'wire-reading-glasses'],
    ]
    for (const [hat, glasses] of outfits) {
      for (const [i, headShape] of AVATAR_HEAD_SHAPES.entries()) {
        const character = buildCharacter({
          ...baselineLook(race), headShape, build: AVATAR_BUILDS[i % AVATAR_BUILDS.length],
          eyeShape: eyeShapes[i % eyeShapes.length], mouth: 'tongue',
          equipment: { head: { visualKey: hat, rarity: 'common' }, face: { visualKey: glasses, rarity: 'common' } },
        })
        const { rig } = character
        const face = rig.sockets.get('face')!
        const seat = rig.sockets.get('head')!
        const label = `${race} ${headShape} ${hat} ${glasses}`
        const smile = rig.mesh('mouthLine', 'mouth')!.geometry.getAttribute('restPos')
        let smileTop = -Infinity
        for (let j = 0; j < smile.count; j++) smileTop = Math.max(smileTop, smile.getY(j))
        const frames = gearMeshes(face.node)
        const lenses = frames.filter((m) => !Array.isArray(m.material) && m.material.transparent)
        expect(lenses, label).toHaveLength(2)
        const p = new Vector3()
        let low = Infinity
        let high = -Infinity
        let nearest = Infinity
        const eye = rig.restWorldOf('eyeSocketL')
        const inv = eye.quaternion.clone().invert()
        const eyeScale = rig.bone('eyeSocketL').scale
        for (const mesh of frames) {
          const pos = mesh.geometry.attributes.position
          for (let j = 0; j < pos.count; j++) {
            p.fromBufferAttribute(pos, j).multiplyScalar(face.radius).add(face.at!)
            low = Math.min(low, p.y)
            high = Math.max(high, p.y)
            // Check both mirrored halves against the same oriented eye.
            p.x = Math.abs(p.x)
            p.sub(eye.position).applyQuaternion(inv).divide(eyeScale)
            nearest = Math.min(nearest, p.length())
          }
        }
        expect(low, label).toBeGreaterThan(smileTop)
        expect(nearest, label).toBeGreaterThan(rig.wear!.head.eyeRadius * 1.08)
        let brim = Infinity
        for (const mesh of gearMeshes(seat.node)) {
          const pos = mesh.geometry.attributes.position
          for (let j = 0; j < pos.count; j++) {
            if (pos.getZ(j) > 1) brim = Math.min(brim, seat.at!.y + pos.getY(j) * seat.radius)
          }
        }
        expect(Number.isFinite(brim), label).toBe(true)
        expect(brim, label).toBeGreaterThan(high)
        character.dispose()
      }
    }
  }, 30_000)

  it('fits clear visors over every species, head shape, and eye shape without covering the mouth', () => {
    const eyeShapes = Object.keys(EYE_STRETCH) as (keyof typeof EYE_STRETCH)[]
    for (const visualKey of ['soft-shell-visor', 'holo-glass-visor'] as const) {
      for (const race of AVATAR_RACES) {
        const base = baselineLook(race)
        const configs = [
          ...AVATAR_HEAD_SHAPES.map((headShape, i) => ({ ...base, headShape, build: AVATAR_BUILDS[i % AVATAR_BUILDS.length] })),
          ...eyeShapes.map((eyeShape) => ({ ...base, eyeShape })),
        ]
        for (const look of configs) {
          const character = buildCharacter({ ...look, equipment: { face: { visualKey, rarity: 'rare' } } })
          character.root.updateMatrixWorld(true)
          const faceSocket = character.rig.sockets.get('face')!
          const meshes = gearMeshes(character.root)
          expect(meshes.length, `${visualKey} ${race} ${look.headShape} ${look.eyeShape}`).toBeGreaterThanOrEqual(6)

          const eyeMid = character.rig
            .bone('eyeL')
            .getWorldPosition(new Vector3())
            .add(character.rig.bone('eyeR').getWorldPosition(new Vector3()))
            .multiplyScalar(0.5)
          const mouthY = character.rig.wear!.head.mouthY
          const glassMesh = meshes.find((m) => !Array.isArray(m.material) && m.material.transparent && m.material.opacity < 0.5)!
          expect(glassMesh).toBeDefined()

          let minVisorY = Infinity
          let maxGlassZ = -Infinity
          const pt = new Vector3()
          for (const mesh of meshes) {
            const pos = mesh.geometry.getAttribute('position')
            expect(pos.count).toBeGreaterThan(0)
            for (let i = 0; i < pos.count; i++) {
              pt.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
              expect(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z)).toBe(true)
              if (mesh.parent?.parent === faceSocket.node) minVisorY = Math.min(minVisorY, pt.y)
              if (mesh === glassMesh) maxGlassZ = Math.max(maxGlassZ, pt.z)
            }
            if (!Array.isArray(mesh.material) && mesh.material.userData.workUniforms) {
              const work = mesh.geometry.getAttribute('workPos')
              expect(work?.count).toBe(pos.count)
            }
          }

          expect(Number.isFinite(minVisorY)).toBe(true)
          expect(maxGlassZ, `${visualKey} ${race} ${look.headShape} ${look.eyeShape} z`).toBeGreaterThan(eyeMid.z)
          expect(minVisorY, `${visualKey} ${race} ${look.headShape} ${look.eyeShape} mouth clearance`).toBeGreaterThan(mouthY + 0.02)

          character.dispose()
          expect(gearMeshes(character.root)).toHaveLength(0)
        }
      }
    }
  }, 60_000)

  it('keeps twirl and celebrate open smiles wide, eye-clear, and with a convex inset tongue', () => {
    const cases = [
      { race: 'crab' as const, headShape: 'bean' as const },
      { race: 'crab' as const, headShape: 'round' as const },
      { race: 'lobster' as const, headShape: 'bean' as const },
    ]
    const cols = 32
    const rows = 8
    const stride = cols + 1
    const v = new Vector3()
    const d = new Vector3()
    for (const { race, headShape } of cases) {
      const character = buildCharacter({ ...baselineLook(race), headShape })
      const r = character.rig.wear!.head.eyeRadius
      const [wx, wy] = EYE_STRETCH[character.look.eyeShape]
      const eyes = (['L', 'R'] as const).map((tag) => ({
        pos: character.rig.restWorldOf(`eyeSocket${tag}`).position,
        inv: character.rig.restWorldOf(`eyeSocket${tag}`).quaternion.clone().invert(),
      }))
      for (const kind of ['twirl', 'celebrate'] as const) {
        character.react(kind, 1)
        for (let i = 0; i < 18; i++) character.update(0.033, i * 0.033, true)
        character.root.updateMatrixWorld(true)
        const label = `${race} ${headShape} ${kind}`
        const holeSize = openMouthSize(character)
        expect(holeSize.x, label).toBeGreaterThan(holeSize.y * 1.4)

        const chest = character.rig.bone('chest')
        const invChest = chest.matrixWorld.clone().invert()
        const restChest = character.rig.restWorldOf('chest').position
        const lip = character.rig.mesh('mouthOpen', 'shell')!
        const lipPos = lip.geometry.getAttribute('position')
        let minClear = Infinity
        for (let i = 0; i < lipPos.count; i++) {
          v.fromBufferAttribute(lipPos, i).applyMatrix4(lip.matrixWorld).applyMatrix4(invChest).add(restChest)
          for (const eye of eyes) {
            d.copy(v).sub(eye.pos).applyQuaternion(eye.inv)
            minClear = Math.min(minClear, Math.hypot(d.x / wx, d.y / wy, d.z) / r)
          }
        }
        expect(minClear, `${label} eye clearance`).toBeGreaterThan(1.1)

        // Tongue sits strictly inside the mouth aperture with top >= bottom and a convex center peak.
        const hole = character.rig.mesh('mouthOpen', 'mouth')!
        const tongue = character.rig.mesh('mouthTongue', 'tongue')!
        expect(tongue.parent!.visible, label).toBe(true)
        const tPos = tongue.geometry.getAttribute('position')
        const hPos = hole.geometry.getAttribute('position')
        let holeMinY = Infinity
        for (let j = 0; j < hPos.count; j++) {
          v.fromBufferAttribute(hPos, j).applyMatrix4(hole.matrixWorld).applyMatrix4(invChest).add(restChest)
          holeMinY = Math.min(holeMinY, v.y)
        }
        let tongueMinY = Infinity
        let centerTopY = -Infinity
        let edgeTopY = -Infinity
        let centerThick = 0
        for (let j = 0; j <= cols; j++) {
          const topY = v.fromBufferAttribute(tPos, j).applyMatrix4(tongue.matrixWorld).applyMatrix4(invChest).add(restChest).y
          const botY = v.fromBufferAttribute(tPos, rows * stride + j).applyMatrix4(tongue.matrixWorld).applyMatrix4(invChest).add(restChest).y
          expect(topY, `${label} col ${j}`).toBeGreaterThanOrEqual(botY - 1e-6)
          tongueMinY = Math.min(tongueMinY, botY)
          const u = Math.abs(Math.cos((Math.PI * j) / cols))
          if (u < 0.35) {
            centerTopY = Math.max(centerTopY, topY)
            centerThick = Math.max(centerThick, topY - botY)
          }
          if (u > 0.98) edgeTopY = Math.max(edgeTopY, topY)
        }
        expect(centerTopY, `${label} convex tongue`).toBeGreaterThan(edgeTopY + 0.003)
        expect(centerThick, `${label} tongue thickness`).toBeGreaterThan(0.015)
        expect(tongueMinY, `${label} bottom inset`).toBeGreaterThan(holeMinY + 0.0005)
      }
      character.dispose()
    }
  })

  it('shows clenched teeth on wince reactions and avoids grinning on jawdrop', () => {
    for (const race of AVATAR_RACES) {
      const character = buildCharacter(baselineLook(race))
      const r = character.rig.wear!.head.eyeRadius
      const [wx, wy] = EYE_STRETCH[character.look.eyeShape]
      const eyes = (['L', 'R'] as const).map((tag) => ({
        pos: character.rig.restWorldOf(`eyeSocket${tag}`).position,
        inv: character.rig.restWorldOf(`eyeSocket${tag}`).quaternion.clone().invert(),
      }))

      for (const kind of ['recoil', 'snap'] as const) {
        character.react(kind, 1)
        for (let i = 0; i < 10; i++) character.update(0.033, 1 + i * 0.033, true)
        expect(character.rig.bone('mouthOpen').visible, `${race} ${kind}`).toBe(true)
        expect(character.rig.bone('mouthTeethUp').visible, `${race} ${kind} teethUp`).toBe(true)
        expect(character.rig.bone('mouthTeethLo').visible, `${race} ${kind} teethLo`).toBe(true)
        expect(character.rig.bone('mouthTongue').visible, `${race} ${kind} tongue`).toBe(false)
      }

      character.bonk()
      character.update(0.03, 5, true)
      character.update(0.06, 5.06, true)
      expect(character.rig.bone('mouthOpen').visible, `${race} bonk`).toBe(true)
      expect(character.rig.bone('mouthTeethUp').visible, `${race} bonk teethUp`).toBe(true)
      expect(character.rig.bone('mouthTeethLo').visible, `${race} bonk teethLo`).toBe(true)
      expect(character.rig.bone('mouthTongue').visible, `${race} bonk tongue`).toBe(false)

      character.react('jawdrop', 1)
      for (let i = 0; i < 18; i++) character.update(0.033, 7 + i * 0.033, true)
      character.root.updateMatrixWorld(true)
      expect(character.rig.bone('mouthOpen').visible, `${race} jawdrop`).toBe(true)
      expect(character.rig.bone('mouthTeethUp').visible, `${race} jawdrop teethUp`).toBe(false)
      expect(character.rig.bone('mouthTeethLo').visible, `${race} jawdrop teethLo`).toBe(false)
      const chest = character.rig.bone('chest')
      const invChest = chest.matrixWorld.clone().invert()
      const restChest = character.rig.restWorldOf('chest').position
      const lip = character.rig.mesh('mouthOpen', 'shell')!
      const pos = lip.geometry.getAttribute('position')
      const v = new Vector3()
      const d = new Vector3()
      let minClear = Infinity
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(lip.matrixWorld).applyMatrix4(invChest).add(restChest)
        for (const eye of eyes) {
          d.copy(v).sub(eye.pos).applyQuaternion(eye.inv)
          minClear = Math.min(minClear, Math.hypot(d.x / wx, d.y / wy, d.z) / r)
        }
      }
      expect(minClear, `${race} jawdrop eye clearance`).toBeGreaterThan(1.1)
      character.dispose()
    }
  })

  it('draws shocked as a round open mouth and keeps static beam tongue non-inverted', () => {
    for (const race of AVATAR_RACES) {
      const shocked = buildCharacter(baselineLook(race))
      shocked.setFace('shocked', true)
      shocked.update(0, 0, false)
      expect(shocked.rig.bone('mouthOpen').visible, race).toBe(true)
      expect(shocked.rig.bone('mouthTongue').visible, `${race} shocked tongue`).toBe(false)
      const holeSize = openMouthSize(shocked)
      const ratio = holeSize.x / holeSize.y
      expect(ratio, `${race} shocked ratio`).toBeGreaterThan(0.7)
      expect(ratio, `${race} shocked ratio`).toBeLessThan(1.4)
      shocked.dispose()
    }

    for (const { race, headShape } of [
      { race: 'crab' as const, headShape: 'bean' as const },
      { race: 'crab' as const, headShape: 'round' as const },
      { race: 'lobster' as const, headShape: 'bean' as const },
    ]) {
      const beam = buildCharacter({ ...baselineLook(race), headShape, mouth: 'beam' })
      const tongue = beam.rig.mesh('mouthLine', 'tongue')!
      const pos = tongue.geometry.getAttribute('position')
      const cols = 24
      const rows = 8
      const stride = cols + 1
      let centerTopY = -Infinity
      let edgeTopY = -Infinity
      for (let j = 0; j <= cols; j++) {
        const topY = pos.getY(j)
        const botY = pos.getY(rows * stride + j)
        expect(topY, `${race} ${headShape} col ${j}`).toBeGreaterThanOrEqual(botY - 1e-6)
        const u = Math.abs(j / cols - 0.5) * 2
        if (u < 0.25) centerTopY = Math.max(centerTopY, topY)
        if (u > 0.9) edgeTopY = Math.max(edgeTopY, topY)
      }
      expect(centerTopY, `${race} ${headShape} static beam convex`).toBeGreaterThan(edgeTopY + 0.003)
      beam.dispose()
    }
  })
})
