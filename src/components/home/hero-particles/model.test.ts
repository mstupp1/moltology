import { describe, expect, it } from 'vitest'
import { buildCrabMesh, buildLobsterMesh, MATERIAL, mulberry32, PLATE_EDGES, POINT_FLOATS, samplePoints, VERTEX_FLOATS, type ShellMesh } from './model'

const lobster = buildLobsterMesh()
const crab = buildCrabMesh()
const vertices = (mesh: ShellMesh) =>
  Array.from({ length: mesh.vertexCount }, (_, i) => mesh.vertices.subarray(i * VERTEX_FLOATS, (i + 1) * VERTEX_FLOATS))
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length

describe.each([['crab', crab], ['lobster', lobster]])('the %s', (_name, mesh) => {
  it('is one finite mesh small enough for 16-bit indices, with unit normals', () => {
    expect(mesh.vertexCount).toBeGreaterThan(5000)
    expect(mesh.vertexCount).toBeLessThan(65536)
    expect(mesh.indices.length % 3).toBe(0)
    expect(mesh.indices.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(mesh.vertexCount)
    expect(mesh.vertices.every(Number.isFinite)).toBe(true)
    expect(vertices(mesh).every((v) => Math.abs(Math.hypot(v[3], v[4], v[5]) - 1) < 1e-3)).toBe(true)
  })

  it('keeps every attribute in range and fits the box it is drawn in', () => {
    for (const v of vertices(mesh)) {
      expect(Math.min(v[6], v[7], v[8], v[9])).toBeGreaterThanOrEqual(0)
      expect(Math.max(v[6], v[7], v[8], v[9])).toBeLessThanOrEqual(1.0001)
      expect(Math.max(Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]))).toBeLessThan(1.2)
    }
  })
})

describe('normals and growth', () => {
  it('point outward on the lobster, mirrored parts included', () => {
    const sides = vertices(lobster).filter((v) => v[11] === MATERIAL.soft && Math.abs(v[2]) > 0.08)
    expect(sides.filter((v) => v[5] * v[2] > 0).length / sides.length).toBeGreaterThan(0.98)
  })

  it('point up over the crab’s back and down under its belly', () => {
    const shell = vertices(crab).slice(0, 38 * 120)
    expect(mean(shell.slice(120, 18 * 120).map((v) => v[4]))).toBeGreaterThan(0.6)
    expect(mean(shell.slice(28 * 120).map((v) => v[4]))).toBeLessThan(-0.6)
  })

  it('grow the lobster from the head to the tail', () => {
    const order = (keep: (along: number) => boolean) => mean(vertices(lobster).filter((v) => keep(v[7])).map((v) => v[6]))
    expect(order((along) => along < 0.1)).toBeLessThan(order((along) => along > PLATE_EDGES[6]) - 0.4)
  })
})

describe('samplePoints', () => {
  it('is deterministic, favours the rims and handles none', () => {
    const points = samplePoints(lobster, 3000, 3)
    expect(points).toEqual(samplePoints(lobster, 3000, 3))
    expect(points.length).toBe(3000 * POINT_FLOATS)
    expect(mean(Array.from({ length: 3000 }, (_, i) => points[i * POINT_FLOATS + 8]))).toBeGreaterThan(0.1)
    expect(samplePoints(lobster, 0).length).toBe(0)
  })

  it('pairs the two shapes: same seeds, both in growing order', () => {
    const [a, b] = [samplePoints(crab, 500), samplePoints(lobster, 500)]
    for (let i = 0; i < 500; i++) {
      const at = i * POINT_FLOATS
      expect([a[at + 10], a[at + 11]]).toEqual([b[at + 10], b[at + 11]])
      if (i === 0) continue
      expect(a[at + 6]).toBeGreaterThanOrEqual(a[at + 6 - POINT_FLOATS])
      expect(b[at + 6]).toBeGreaterThanOrEqual(b[at + 6 - POINT_FLOATS])
    }
  })
})

describe('mulberry32', () => {
  it('returns numbers in [0, 1)', () => {
    const rand = mulberry32(1)
    for (let i = 0; i < 100; i++) {
      const v = rand()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})
