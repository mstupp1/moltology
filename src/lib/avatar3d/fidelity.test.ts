import { BufferAttribute, Matrix4, PerspectiveCamera, PlaneGeometry, Quaternion, SkinnedMesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { AVATAR_POSES, AVATAR_RACES } from '../avatar/traits'
import { frameShot, homeFraming, STAGE_FOV } from './camera'
import { buildCharacter } from './character'
import { baselineLook } from './look'
import { captureSurface } from './parts'
import { plateCoverage, plateRuns } from './scripted'
import { PLATE, plateFrame } from './sets'

describe.each(AVATAR_RACES)('%s character rendering', (race) => {
  it('holds an expression through silence and closes the lips on a consonant', () => {
    const c = buildCharacter(baselineLook(race))
    const aperture = c.rig.mesh('mouthOpen', 'mouth')!.geometry
    const position = aperture.getAttribute('position') as BufferAttribute
    const height = () => {
      aperture.computeBoundingBox()
      return aperture.boundingBox!.getSize(new Vector3()).y
    }
    c.setFace('sad', true)
    c.setTalk(0, 'X')
    c.update(0, 0, false)
    expect(c.rig.bone('mouthOpen').visible).toBe(true)
    const frown = height()
    const version = position.version
    c.update(0, 0, false)
    expect(position.version).toBe(version)
    c.setTalk(0.5, 'A')
    c.update(0, 0, false)
    expect(height()).toBeLessThan(frown / 2)
    c.setFace('shocked', true)
    c.setTalk(0, 'X')
    c.update(0, 0, false)
    expect(height()).toBeGreaterThan(0.03)
    c.setFace('own', true)
    c.update(0, 0, false)
    expect(c.rig.bone('mouthLine').visible).toBe(true)
    expect(c.rig.bone('mouthOpen').visible).toBe(false)
    c.dispose()
  })

  it('fully closes both lids and staggers idle blinks across the cast', () => {
    const blink = (index: number) => {
      const c = buildCharacter({ ...baselineLook(race), expression: 'angry' }, index)
      c.update(1 / 30, 2.52, true)
      c.update(1 / 30, 2.59, true)
      const angles = ['L', 'R'].map(side =>
        c.rig.bone('lidUp' + side).quaternion.angleTo(c.rig.bone('lidLo' + side).quaternion))
      c.dispose()
      return angles
    }
    const first = blink(0)
    expect(Math.max(...first)).toBeLessThan(0.08)
    expect(Math.min(...blink(1))).toBeGreaterThan(0.3)
    expect(blink(0)).toEqual(first)
  })

  it('keeps objects upright in both claws across every pose', () => {
    const c = buildCharacter({
      ...baselineLook(race),
      equipment: {
        'claws-1': { visualKey: 'group-chat-phone', rarity: 'common' },
        'claws-2': { visualKey: 'ice-cold-can', rarity: 'common' },
      },
    })
    for (const pose of AVATAR_POSES) {
      c.setPose(pose, true)
      c.update(0, 0, false)
      for (const name of ['held:phone', 'held:can']) {
        const object = c.root.getObjectByName(name)!
        const up = new Vector3(0, 1, 0).applyQuaternion(object.getWorldQuaternion(new Quaternion()))
        expect(up.y, pose + ' ' + name).toBeGreaterThan(0.85)
      }
    }
    c.dispose()
  })

  it('binds the jacket to the moving torso with normalized weights', () => {
    const c = buildCharacter({
      ...baselineLook(race),
      equipment: { carapace: { visualKey: 'denim-jacket', rarity: 'common' } },
    })
    const fabrics: SkinnedMesh[] = []
    c.root.traverse(node => {
      if (node instanceof SkinnedMesh && node.name.startsWith('gear:denim-jacket:bend:')) fabrics.push(node)
    })
    expect(fabrics.length).toBeGreaterThan(0)
    let blended = 0
    let error = 0
    for (const cloth of fabrics) {
      const weights = cloth.geometry.getAttribute('skinWeight')
      for (let i = 0; i < weights.count; i++) {
        const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)
        error = Math.max(error, Math.abs(1 - sum))
        if (weights.getX(i) > 0 && weights.getY(i) > 0) blended++
      }
    }
    expect(error).toBeLessThan(1e-6)
    expect(blended).toBeGreaterThan(0)
    c.dispose()
  })
})

it('locks pattern coordinates and projection weights to the same rest space', () => {
  const plane = new PlaneGeometry(1, 1)
  const transform = new Matrix4().makeRotationY(Math.PI / 4).setPosition(1, 2, 3)
  captureSurface(plane, 'restPos', transform)
  const vertex = new Vector3().fromBufferAttribute(plane.getAttribute('position'), 0).applyMatrix4(transform)
  expect(new Vector3().fromBufferAttribute(plane.getAttribute('restPos'), 0).distanceTo(vertex)).toBeLessThan(1e-6)
  const weights = new Vector3().fromBufferAttribute(plane.getAttribute('tileWeights'), 0)
  expect(weights.x).toBeCloseTo(0.5, 2)
  expect(weights.y).toBe(0)
  expect(weights.x + weights.z).toBeCloseTo(1)
  plane.dispose()
})

it('covers the wide end of a moving shot without shifting the painted floor', () => {
  const shot = { pan: -1.8, tilt: 0.28, zoom: 2, dolly: { fromZoom: 0.62, seconds: 1 } }
  const coverage = plateCoverage({
    look: baselineLook('crab'), width: 1920, height: 1080, frames: 60, fps: 30, talk: [],
    cues: [{ t: 0, camera: shot }],
  }, [1.53])
  const frame = plateFrame(9 / 16, coverage)
  const base = plateFrame(9 / 16)
  expect(frame.centreY - 0.15 * frame.height).toBeCloseTo(base.centreY - 0.15 * base.height)
  const camera = new PerspectiveCamera(STAGE_FOV, 16 / 9, 0.1, 100)
  const aim = new Vector3()
  frameShot(homeFraming(1.53, camera.aspect), 1.53 * 0.8, shot.dolly.fromZoom, shot.tilt, shot.pan, 0, camera.position, aim)
  camera.lookAt(aim)
  camera.updateMatrixWorld()
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const ray = new Vector3(x, y, 0).unproject(camera).sub(camera.position)
    const hit = camera.position.clone().addScaledVector(ray, (PLATE.z - camera.position.z) / ray.z)
    expect(Math.abs(hit.x)).toBeLessThan(frame.width / 2)
    expect(Math.abs(hit.y - frame.centreY)).toBeLessThan(frame.height / 2)
  }
})

it('sizes the painting per run of shots, so one wide angle does not crop it everywhere', () => {
  const pair = { pan: 0, tilt: 0.1, zoom: 0.6, cut: true }
  const angled = { pan: 1.9, tilt: 0.1, zoom: 0.6, azimuth: 0.45, cut: true }
  const whip = { ...pair, dolly: { fromZoom: angled.zoom, seconds: 0.2, from: { pan: angled.pan, tilt: angled.tilt, azimuth: angled.azimuth } } }
  const timeline = (cues: { t: number; camera: object }[]) => ({ look: baselineLook('crab'), width: 1080, height: 1920, frames: 90, fps: 30, talk: [], cues }) as unknown as Parameters<typeof plateRuns>[0]
  const cut = plateRuns(timeline([{ t: 0, camera: pair }, { t: 1, camera: angled }, { t: 2, camera: pair }]), [1.53])
  expect(cut.map((r) => r.cue.t)).toEqual([0, 1, 2])
  expect(cut[0].coverage).toEqual(plateCoverage(timeline([{ t: 0, camera: pair }]), [1.53]))
  expect(cut[1].coverage.width).toBeGreaterThan(cut[0].coverage.width * 1.2)
  expect(cut[2].coverage).toEqual(cut[0].coverage)
  // Moves that are seen travelling from the last shot keep its painting.
  for (const camera of [{ ...pair, cut: false }, whip]) {
    const runs = plateRuns(timeline([{ t: 0, camera: angled }, { t: 1, camera }]), [1.53])
    expect(runs).toHaveLength(1)
    expect(runs[0].coverage.width).toBeCloseTo(cut[1].coverage.width)
  }
})

it('covers all four frustum corners on angled, wide-FOV, Dutch-tilted shots', () => {
  const shot = { pan: 0.25, tilt: 0.08, zoom: 1.5, azimuth: 0.45, fov: 46, roll: 0.12, targetZ: 0.4 }
  const coverage = plateCoverage({
    look: baselineLook('crab'), width: 1080, height: 1920, frames: 30, fps: 30, talk: [],
    cues: [{ t: 0, camera: shot }],
  }, [1.53])
  const frame = plateFrame(9 / 16, coverage)
  const camera = new PerspectiveCamera(shot.fov, 9 / 16, 0.1, 100)
  const aim = new Vector3()
  frameShot(homeFraming(1.53, camera.aspect), 1.53 * 0.8, shot.zoom, shot.tilt, shot.pan, 0, camera.position, aim, {
    azimuth: shot.azimuth,
    fov: shot.fov,
    targetZ: shot.targetZ,
  })
  camera.lookAt(aim)
  camera.rotateZ(shot.roll)
  camera.updateMatrixWorld(true)
  camera.updateProjectionMatrix()
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const ray = new Vector3(x, y, 0).unproject(camera).sub(camera.position)
    const hit = camera.position.clone().addScaledVector(ray, (PLATE.z - camera.position.z) / ray.z)
    expect(Math.abs(hit.x)).toBeLessThan(frame.width / 2)
    expect(Math.abs(hit.y - frame.centreY)).toBeLessThan(frame.height / 2)
  }
})
