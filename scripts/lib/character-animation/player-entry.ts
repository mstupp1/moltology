/**
 * Browser side of the animation renderer: bundled by render.ts and run in headless Chrome. It
 * builds one manual stage the size of the video and hands back each frame as a PNG.
 */
import { createStage } from '../../../src/lib/avatar3d/stage'
import { withLoftDetail } from '../../../src/lib/avatar3d/loft'
import { timelinePlayer, type AnimationTimeline } from '../../../src/lib/avatar3d/scripted'
import { preloadTextures, TEXTURE_MARKINGS } from '../../../src/lib/avatar3d/textures'

declare global {
  interface Window {
    __anim: {
      setup: (timeline: AnimationTimeline, options?: { shadows?: boolean }) => Promise<void>
      frame: (index: number) => string
    }
  }
}

let player: ReturnType<typeof timelinePlayer> | null = null
let canvas: HTMLCanvasElement | null = null
let resolveFrame: CanvasRenderingContext2D | null = null
let contextLost = false

window.__anim = {
  async setup(timeline, options) {
    // Keep previews and transparent cast cutouts cheap. At delivery size, sample
    // four times per output pixel, including the highlights inside silhouettes.
    const master = timeline.lighting === 'scene' && Math.min(timeline.width, timeline.height) >= 1080
    contextLost = false
    resolveFrame = null
    if (master) {
      const output = document.createElement('canvas')
      output.width = timeline.width
      output.height = timeline.height
      resolveFrame = output.getContext('2d')
      if (!resolveFrame) throw new Error('Cannot create animation output canvas')
      resolveFrame.globalCompositeOperation = 'copy'
      resolveFrame.imageSmoothingQuality = 'high'
    }
    // Shell textures arrive as data URLs (render.ts); load them all before the first frame.
    await Promise.all(TEXTURE_MARKINGS.map((marking) => preloadTextures({ marking, accessory: 'crown' })))
    canvas = document.createElement('canvas')
    canvas.width = timeline.width
    canvas.height = timeline.height
    canvas.style.width = `${timeline.width}px`
    canvas.style.height = `${timeline.height}px`
    document.body.appendChild(canvas)
    const stage = createStage(canvas, {
      manual: true,
      preserveDrawingBuffer: true,
      pixelRatio: master ? 2 : 1,
      bake: master ? { directions: 64, size: 768 } : undefined,
      onContextLost: () => { contextLost = true },
      lighting: timeline.lighting ?? 'scene',
      sceneLight: timeline.sceneLight,
      quality: 'high',
      shadows: options?.shadows,
    })
    player = withLoftDetail(master ? 1.4 : 1, () => timelinePlayer(stage, timeline))
    await player.ready
  },
  frame(index) {
    if (!player || !canvas) throw new Error('setup() first')
    if (contextLost) throw new Error(`WebGL context lost before frame ${index}`)
    player.seek(index)
    if (resolveFrame) {
      const output = resolveFrame.canvas
      resolveFrame.drawImage(canvas, 0, 0, output.width, output.height)
      return output.toDataURL('image/png')
    }
    return canvas.toDataURL('image/png')
  },
}
