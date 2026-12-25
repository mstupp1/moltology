import React from 'react'
import { DataTexture, ShaderLib, type Vector2, type WebGLRenderer } from 'three'
import { EMBLEM_SPIN, EMBLEM_TURNTABLE, emblemSpinPose } from '@/lib/emblem-light'
import { render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BrandIcon3D, createBrandEmblemGeometry, emblemMaterials, parseBrandIconShapes } from './BrandIcon3D'

describe('BrandIcon3D', () => {
  it('parses the canonical 3-part Synaptic Path emblem into centered 3D shapes', () => {
    const shapes = parseBrandIconShapes()
    expect(shapes).toHaveLength(3)

    const geo = createBrandEmblemGeometry()
    geo.computeBoundingBox()
    const bbox = geo.boundingBox!

    // Centered horizontally and vertically around 0 within the [-50, 50] normalized box
    expect(Math.abs((bbox.min.x + bbox.max.x) / 2)).toBeLessThan(0.5)
    expect(Math.abs((bbox.min.y + bbox.max.y) / 2)).toBeLessThan(0.5)
    // Centered on the Z extrusion axis around 0
    expect(Math.abs((bbox.min.z + bbox.max.z) / 2)).toBeLessThan(0.1)
    // Domed faces: thicker than the 7.8 slab, and still a slim medallion
    expect(bbox.max.z - bbox.min.z).toBeGreaterThan(14)
    expect(bbox.max.z - bbox.min.z).toBeLessThan(22)
    // Includes both front/back cap group and side/bevel group
    expect(geo.groups.length).toBeGreaterThanOrEqual(2)
    geo.dispose()
  })

  it('domes the faces without tearing them from their rims', () => {
    const geo = createBrandEmblemGeometry()
    const { position, normal } = geo.attributes
    const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((n) => n.toFixed(2)).join()
    const [caps, walls] = geo.groups
    const wallPoints = new Set<string>()
    for (let i = walls.start; i < walls.start + walls.count; i++) wallPoints.add(key(i))

    // Any cap edge used by a single triangle is the rim, and must land on the bevel's height.
    const edges = new Map<string, number>()
    for (let i = caps.start; i < caps.start + caps.count; i += 3) {
      for (const [a, b] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
        const id = [key(a), key(b)].sort().join('|')
        edges.set(id, (edges.get(id) ?? 0) + 1)
      }
    }
    const rim = [...edges].filter(([, uses]) => uses === 1).flatMap(([id]) => id.split('|'))
    expect(rim.length).toBeGreaterThan(50)
    const rimHeights = new Set(rim.map((point) => Math.abs(Number(point.split(',')[2])).toFixed(1)))
    expect([...rimHeights]).toEqual(['3.9'])
    expect(rim.filter((point) => wallPoints.has(point)).length / rim.length).toBeGreaterThan(0.6)

    let tilted = 0
    for (let i = caps.start; i < caps.start + caps.count; i++) {
      expect(Number.isFinite(normal.getZ(i))).toBe(true)
      if (Math.abs(normal.getZ(i)) < 0.97) tilted += 1
    }
    expect(tilted).toBeGreaterThan(0)
    geo.dispose()
  })

  it('keeps violet an accent in the warm enamel', () => {
    const { face, bevel } = emblemMaterials()
    const { data } = (face.map as DataTexture).image
    let violet = 0
    for (let i = 0; i < data!.length; i += 4) if (data![i + 2] > data![i]) violet += 1
    expect(violet).toBeGreaterThan(0)
    expect(violet / (data!.length / 4)).toBeLessThan(0.12)
    face.map!.dispose()
    face.dispose()
    bevel.dispose()
  })

  it('spins one full turn, slowest facing the viewer', () => {
    const speed = (t: number) => emblemSpinPose(t + 0.001).y - emblemSpinPose(t).y
    expect(emblemSpinPose(1).y - emblemSpinPose(0).y).toBeCloseTo(Math.PI * 2)
    expect(emblemSpinPose(0).y).toBeCloseTo(-0.32, 1)
    const times = Array.from({ length: 100 }, (_, i) => i / 100)
    const facing = times.reduce((a, b) => (Math.abs(Math.sin(emblemSpinPose(b).y)) < Math.abs(Math.sin(emblemSpinPose(a).y)) ? b : a))
    const edgeOn = times.reduce((a, b) => (Math.abs(Math.cos(emblemSpinPose(b).y)) < Math.abs(Math.cos(emblemSpinPose(a).y)) ? b : a))
    expect(speed(edgeOn)).toBeGreaterThan(speed(facing) * 2)
  })

  it('projects one continuous enamel texture over the centre and both wings', () => {
    const geo = createBrandEmblemGeometry()
    const { position, uv } = geo.attributes
    const caps = geo.groups.filter((g) => g.materialIndex === 0)
    expect(caps).toHaveLength(3)
    for (const group of caps) {
      let error = 0
      for (let i = group.start; i < group.start + group.count; i++) {
        error = Math.max(error, Math.abs(uv.getX(i) - position.getX(i) / 100 - 0.5), Math.abs(uv.getY(i) - position.getY(i) / 100 - 0.5))
      }
      expect(error).toBeLessThan(1e-6)
    }
    const { face, bevel } = emblemMaterials()
    expect(face.map).toBeInstanceOf(DataTexture)
    const { width, height, data } = (face.map as DataTexture).image
    expect(height).toBeGreaterThan(1)
    // Different hues on either side of the mark at the same height.
    const rgb = (u: number) => {
      const i = (Math.floor(height * 0.4) * width + Math.floor(width * u)) * 4
      return Array.from(data!.slice(i, i + 3))
    }
    expect(rgb(0.12)).not.toEqual(rgb(0.88))
    face.map!.dispose()
    face.dispose()
    bevel.dispose()
    geo.dispose()
  })

  it('moves the enamel without uploading new pixels and closes both baked loops', () => {
    const { face, bevel, setFlow } = emblemMaterials()
    const shader = { ...ShaderLib.matcap, uniforms: {} } as Parameters<typeof face.onBeforeCompile>[0]
    face.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.fragmentShader).toContain('texture2D(map, p)')
    expect(shader.fragmentShader).toContain('float gloss')
    const flow: Vector2 = shader.uniforms.enamelFlow.value
    const version = face.map!.version
    for (const period of [undefined, EMBLEM_TURNTABLE.seconds, EMBLEM_SPIN.seconds]) {
      setFlow(0, period)
      const start = flow.clone()
      setFlow(0.25, period)
      expect(flow.distanceTo(start)).toBeGreaterThan(0)
      setFlow(1, period)
      expect(flow.distanceTo(start)).toBeCloseTo(0)
    }
    expect(face.map!.version).toBe(version)
    face.map!.dispose()
    face.dispose()
    bevel.dispose()
  })

  it('renders a decorative 3D container with 2D vector fallback when WebGL is unavailable', () => {
    const { container } = render(<BrandIcon3D size={96} aria-hidden="true" />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByTestId('brand-icon-3d')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('canvas')).toBeInTheDocument()
    expect(container.querySelector('svg')).toBeInTheDocument()
  })

  it('exposes role="img" and aria-label when not decorative and supports SSR', () => {
    render(<BrandIcon3D label="3D Order Emblem" />)
    expect(screen.getByRole('img', { name: '3D Order Emblem' })).toBeInTheDocument()

    const html = renderToString(<BrandIcon3D label="3D Order Emblem" />)
    expect(html).toContain('aria-label="3D Order Emblem"')
  })
})
