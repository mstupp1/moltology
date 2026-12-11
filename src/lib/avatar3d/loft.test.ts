import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { keySampler, loft, spineFrame, uprightFrame } from './loft'

describe('loft surfaces', () => {
  it.each([1, -1])('inverts unevenly spaced keys in direction %i', (direction) => {
    const keys = [0, 0.01, 0.7, 0.8, 2].map((d, i) => ({ d: d * direction, r: i === 0 || i === 4 ? 0 : 1, z: 0.2 * d }))
    const sample = keySampler(keys)
    for (let i = 0; i <= 100; i++) {
      const s = i / 100
      expect(sample.sAt(sample(s).d)).toBeCloseTo(s, 7)
    }
    expect(sample.sAt(-direction)).toBeCloseTo(0, 7)
    expect(sample.sAt(3 * direction)).toBeCloseTo(1, 7)
  })

  it('makes flat and offset caps with outward normals and no collapsed triangles', () => {
    const { geometry } = loft({
      keys: [{ d: 0, r: 0 }, { d: 0, r: 1 }, { d: 1, r: 1 }, { d: 2, r: 0, z: 0.6 }],
      frame: uprightFrame,
      rows: 10,
      radial: 12,
    })
    const pos = geometry.getAttribute('position')
    const normals = geometry.getAttribute('normal')
    expect(normals.getY(0)).toBeCloseTo(-1)
    expect(normals.getY(normals.count - 1)).toBeCloseTo(1)
    const index = geometry.index!
    const at = (i: number) => new Vector3().fromBufferAttribute(pos, index.getX(i))
    for (let i = 0; i < index.count; i += 3) {
      const face = at(i + 1).sub(at(i)).cross(at(i + 2).sub(at(i)))
      expect(face.dot(new Vector3().fromBufferAttribute(normals, index.getX(i)))).toBeGreaterThan(0)
    }
    geometry.dispose()
  })

  it('transports trim continuously through a camera-facing bend', () => {
    const { frame, length } = spineFrame([new Vector3(), new Vector3(1, 0, 1), new Vector3(1, 0, 3), new Vector3(0, 0, 4)])
    const ring = { o: new Vector3(), u: new Vector3(), v: new Vector3() }
    for (let i = 0; i <= 32; i++) {
      const previous = ring.v.clone()
      frame({ d: length * i / 32, r: 1 }, ring)
      if (i) expect(ring.v.dot(previous)).toBeGreaterThan(0.9)
    }
  })
})
