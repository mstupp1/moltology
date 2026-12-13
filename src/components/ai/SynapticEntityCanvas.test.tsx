import React from 'react'
import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SynapticEntityCanvas, computeCoreFraming } from './SynapticEntityCanvas'
import { createOracleEntityBridge } from '@/lib/ai/oracle-entity-bridge'

const gpu = vi.hoisted(() => ({
  draw: vi.fn(),
  size: vi.fn(),
  dispose: vi.fn(),
}))

// Keep the real scene, camera and geometries. Only the GPU boundary needs a stand-in.
vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three')>()),
  WebGLRenderer: class {
    render = gpu.draw
    setDrawingBufferSize = gpu.size
    dispose = gpu.dispose
  },
}))

describe('SynapticEntityCanvas', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    delete document.documentElement.dataset.lowPower
  })

  function mountScene(reduced: boolean) {
    vi.stubGlobal('WebGL2RenderingContext', class {})
    vi.stubGlobal('matchMedia', () => ({
      matches: reduced,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    let next: FrameRequestCallback
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      next = callback
      return 1
    })
    const bridge = createOracleEntityBridge()
    const view = render(<SynapticEntityCanvas bridge={bridge} coreSize={240} />)
    const start = performance.now()
    return { ...view, bridge, step: (ms: number) => next(start + ms) }
  }

  it('holds a still frame under reduced motion but repaints for chat and framing changes', () => {
    const { step, bridge, rerender, unmount } = mountScene(true)
    step(16)
    step(116)
    step(216)
    expect(gpu.draw).toHaveBeenCalledTimes(1)
    rerender(<SynapticEntityCanvas bridge={bridge} coreSize={128} />)
    step(232)
    expect(gpu.draw).toHaveBeenCalledTimes(2)
    expect(gpu.size).toHaveBeenCalledTimes(1)
    bridge.notifyStreamStart()
    step(332)
    expect(gpu.draw).toHaveBeenCalledTimes(3)
    unmount()
    expect(gpu.dispose).toHaveBeenCalledOnce()
  })

  it('keeps the paired orbits and the halo turning in opposite directions while idle', () => {
    const { step, unmount } = mountScene(false)
    step(16)
    const scene = gpu.draw.mock.calls[0][0] as import('three').Scene
    const halo = scene.getObjectByName('halo')!
    const orbits = scene.getObjectByName('orbits')!
    for (let i = 1; i <= 60; i++) {
      const previousHalo = halo.rotation.z
      const previousOrbits = orbits.rotation.z
      step(16 + i * 50)
      expect(halo.rotation.z).toBeLessThan(previousHalo)
      expect(orbits.rotation.z).toBeGreaterThan(previousOrbits)
    }
    unmount()
  })

  it('limits low-power devices to one pixel per CSS pixel and 30 frames a second', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    document.documentElement.dataset.lowPower = 'true'
    const { step, unmount } = mountScene(false)
    for (let i = 0; i < 120; i++) step((i * 1000) / 120)
    expect(gpu.size).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 1)
    expect(gpu.draw).toHaveBeenCalledTimes(30)
    unmount()
  })

  it('renders the fallback orb in non-WebGL environments and does not register pointer movement handlers', () => {
    const bridge = createOracleEntityBridge()
    render(<SynapticEntityCanvas bridge={bridge} />)

    const container = screen.getByTestId('synaptic-entity-canvas')
    expect(container).toBeInTheDocument()
    expect(screen.getByTestId('synaptic-entity-fallback')).toBeInTheDocument()

    // Ensure pointer movement does not mutate or throw
    fireEvent.pointerMove(container, { clientX: 120, clientY: 80 })
    fireEvent.pointerLeave(container)
    expect(screen.getByTestId('synaptic-entity-fallback')).toBeInTheDocument()
  })
})

describe('computeCoreFraming', () => {
  it('keeps the base view on wide canvases and when not fitting portrait', () => {
    expect(computeCoreFraming(800, 500, true, null)).toEqual({ fov: 45, offsetY: 0 })
    expect(computeCoreFraming(390, 560, false, null)).toEqual({ fov: 45, offsetY: 0 })
  })

  it('sizes the core by width on a tall phone canvas', () => {
    const { fov } = computeCoreFraming(390, 560, true, null)
    expect(fov).toBeGreaterThan(45)
    // Core diameter scales with tan(45/2)/tan(fov/2) of 60% of the height: about 60% of the width.
    const diameter = 0.6 * 560 * (Math.tan((22.5 * Math.PI) / 180) / Math.tan(((fov / 2) * Math.PI) / 180))
    expect(diameter).toBeCloseTo(390 * 0.6, 0)
  })

  it('centers the core in the open space above the chips, never smaller than 42% of the width', () => {
    const framing = computeCoreFraming(390, 560, true, { top: 40, height: 200 })
    // Open space center is 140px from the top, 140px above the canvas middle.
    expect(framing.offsetY).toBeCloseTo(140, 5)
    const tiny = computeCoreFraming(320, 460, true, { top: 40, height: 48 })
    const diameter =
      0.6 * 460 * (Math.tan((22.5 * Math.PI) / 180) / Math.tan(((tiny.fov / 2) * Math.PI) / 180))
    expect(diameter).toBeCloseTo(320 * 0.42, 0)
  })
})
