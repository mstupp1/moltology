import React from 'react'
import { DataTexture, ShaderLib, type Vector2, type WebGLRenderer } from 'three'
import { EMBLEM_SPIN, EMBLEM_TURNTABLE } from '@/lib/emblem-light'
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
    expect(bbox.max.z - bbox.min.z).toBeCloseTo(8)
    // Includes both front/back cap group and side/bevel group
    expect(geo.groups.length).toBeGreaterThanOrEqual(2)
    geo.dispose()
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
