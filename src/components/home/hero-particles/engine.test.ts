import { describe, expect, it, vi } from 'vitest'
import { createPacer, GROW_SPAN, growthFront, INTRO_HOLD, startHeroScene } from './engine'
import { rotation } from './shell-pass'

describe('growthFront', () => {
  it('holds while the static plays, then passes the whole shell', () => {
    expect(growthFront(0)).toBe(0)
    expect(growthFront(INTRO_HOLD)).toBe(0)
    expect(growthFront(INTRO_HOLD + GROW_SPAN / 2)).toBeGreaterThan(0)
    expect(growthFront(INTRO_HOLD + GROW_SPAN + 2)).toBeGreaterThan(1.3)
  })
})

describe('createPacer', () => {
  it('ignores the busy first frames and odd hiccups, and reports a device that stays slow', () => {
    const slow = vi.fn()
    const pace = createPacer(slow)
    for (let i = 0; i < 39; i++) pace(0.1)
    for (let i = 0; i < 200; i++) pace(i % 10 === 0 ? 0.05 : 1 / 60)
    expect(slow).not.toHaveBeenCalled()
    for (let i = 0; i < 30; i++) pace(0.033)
    expect(slow).toHaveBeenCalledTimes(1)
    // The new quality gets its own warm-up before it is judged.
    for (let i = 0; i < 30; i++) pace(0.033)
    expect(slow).toHaveBeenCalledTimes(1)
  })
})

describe('rotation', () => {
  it('brings the head toward the viewer for a positive turn and tips the back forward', () => {
    const m = rotation(0.5, 0, 0)
    // Column 0 is where the x axis lands: the head is at -x, so its depth is -m[2].
    expect(-m[2]).toBeGreaterThan(0)
    expect(rotation(0, 0.4, 0)[5]).toBeGreaterThan(0)
  })
})

describe('startHeroScene', () => {
  const setup = (context2d: unknown) => {
    const canvas = document.createElement('canvas')
    canvas.getContext = ((kind: string) => (kind === '2d' ? context2d : null)) as unknown as HTMLCanvasElement['getContext']
    const el = () => document.createElement('div')
    return { canvas, host: el(), anchor: el(), sea: el() }
  }

  it('draws one still shell without WebGL 2, and says the water is not coming', async () => {
    const ctx = { scale: vi.fn(), fillRect: vi.fn() }
    const onReady = vi.fn()
    const handle = await startHeroScene({ ...setup(ctx), onReady })
    expect(handle).not.toBeNull()
    expect(onReady).toHaveBeenCalledWith(false)
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(1000)
  })

  it('returns null with no canvas at all, so the CSS scene stays', async () => {
    expect(await startHeroScene(setup(null))).toBeNull()
  })
})
