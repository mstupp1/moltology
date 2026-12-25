/**
 * Browser side of the animation renderer: bundled by render.ts and run in headless Chrome. It
 * builds one manual stage the size of the video and hands back each frame as a PNG.
 */
import { Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Texture } from 'three'
import { danceFloor, danceTitle, decodeDanceArt, type DanceFloor } from './dance-floor'
import { createStage } from '../../../src/lib/avatar3d/stage'
import { withLoftDetail } from '../../../src/lib/avatar3d/loft'
import { timelinePlayer, type AnimationTimeline } from '../../../src/lib/avatar3d/scripted'
import { accumulator, lensPoint, scatter, type Accumulator } from './accumulate'
import { preloadTextures, TEXTURE_MARKINGS } from '../../../src/lib/avatar3d/textures'

declare global {
  interface Window {
    __danceFont?: string
    __anim: {
      setup: (timeline: AnimationTimeline & { dance?: DanceFloor }, options?: { shadows?: boolean; master?: boolean }) => Promise<void>
      frame: (index: number) => Promise<string>
    }
  }
}

let player: ReturnType<typeof timelinePlayer> | null = null
let canvas: HTMLCanvasElement | null = null
let resolveFrame: CanvasRenderingContext2D | null = null
let contextLost = false
let fps = 30
let film: Accumulator | null = null
let shoot: ((index: number) => boolean) | null = null
let floor: ReturnType<typeof danceFloor> | undefined
let composite: ((frame: number, cast: HTMLCanvasElement) => HTMLCanvasElement) | undefined
let behindState: { mesh: Mesh; from: number; to: number } | null = null

window.__anim = {
  async setup(timeline, options) {
    // Use the same fine surfaces and occlusion for the cast reference
    // library as for finished footage. Keep draft renders at native size.
    const master = options?.master ?? (timeline.lighting === 'scene' && Math.min(timeline.width, timeline.height) >= 1080)
    // Keep the film sampling rate. Cap the new still supersampling path
    // at a 4096 px drawing buffer for large reference sheets.
    const samples = Math.max(1, Math.round(timeline.samples ?? 1))
    const averaged = samples > 1 || (timeline.style ?? 'natural') !== 'natural'
    // Drawn at twice the size even when averaged: cloth weave and shell grain fade out at plain size.
    const oversample = master && (!options?.master || Math.max(timeline.width, timeline.height) <= 2048)
    let danceFontFamily: string | undefined
    if (timeline.dance && window.__danceFont) {
      const face = await new FontFace('MoltDanceDisplay', `url(${window.__danceFont})`).load()
      document.fonts.add(face)
      danceFontFamily = 'MoltDanceDisplay'
    }
    const title = timeline.dance && danceTitle(timeline.dance, timeline.width, timeline.height, danceFontFamily)
    floor = timeline.dance && danceFloor(timeline.dance, await decodeDanceArt(timeline.dance.art))
    composite = title && ((frame, cast) => title(frame / timeline.fps, cast))
    fps = timeline.fps
    contextLost = false
    resolveFrame = null
    film = averaged ? accumulator(timeline.width, timeline.height) : null
    shoot = null
    behindState = null
    if (oversample && !averaged) {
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
      pixelRatio: oversample ? 2 : 1,
      bake: master ? { directions: 64, size: 768 } : undefined,
      onContextLost: () => { contextLost = true },
      lighting: timeline.lighting ?? 'scene',
      sceneLight: timeline.sceneLight,
      quality: 'high',
      shadows: options?.shadows,
    })
    player = withLoftDetail(master ? 1.4 : 1, () => timelinePlayer(stage, timeline))
    if (floor) stage.setProps(floor.root)
    if (film) {
      const exposed = film
      const play = player
      const stopMotion = timeline.style === 'stop-motion'
      const ratio = oversample ? 2 : 1
      const scale = (ratio * Math.min(timeline.width, timeline.height)) / 1080
      const cuts = new Set(timeline.cues.filter((c) => c.camera?.cut).map((c) => Math.ceil(c.t * timeline.fps - 1e-4)))
      let held = -9
      shoot = (index) => {
        // Puppets are moved every other frame, but a cut is a cut.
        if (stopMotion && index - held < 2 && !cuts.has(index)) return false
        held = index
        exposed.begin(samples)
        play.seek(index, {
          samples,
          // Dancing gets a faster shutter, or the blur swallows the hits.
          shutter: stopMotion ? 0.001 : timeline.dance ? 0.25 : 0.5,
          before: (k) => {
            const pixel = scatter(k)
            const lens = lensPoint(k, samples)
            // Close shots go soft behind the subject; wide ones stay sharp all the way back.
            const soft = samples < 4 ? 0 : Math.max(0, Math.min(4.2, (play.zoom() - 0.95) * 3)) * scale
            stage.setLens({ x: (pixel.x - 0.5) * ratio, y: (pixel.y - 0.5) * ratio, right: lens.x * soft, up: lens.y * soft })
          },
          after: () => exposed.add(canvas!),
        })
        exposed.finish(timeline.style, index / timeline.fps)
        return true
      }
    }
    if (timeline.behindCastOverlay) {
      const ov = timeline.behindCastOverlay
      const img = new Image()
      img.src = ov.dataUrl
      await img.decode()
      const tex = new Texture(img)
      tex.colorSpace = SRGBColorSpace
      tex.needsUpdate = true
      const mesh = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false, toneMapped: false }),
      )
      mesh.renderOrder = -0.5
      mesh.frustumCulled = false
      stage.setBehindLayer?.({ mesh, depthOffset: ov.depthOffset })
      behindState = { mesh, from: ov.from, to: ov.to }
    }
    await player.ready
  },
  async frame(index) {
    if (!player || !canvas) throw new Error('setup() first')
    if (contextLost) throw new Error(`WebGL context lost before frame ${index}`)
    if (behindState) {
      const t = index / fps
      behindState.mesh.visible = t >= behindState.from - 1e-6 && t <= behindState.to + 1e-6
    }
    if (floor) await floor.update(index / fps)
    if (shoot && film) {
      shoot(index)
      return (composite?.(index, film.canvas) ?? film.canvas).toDataURL('image/png')
    }
    player.seek(index)
    if (resolveFrame) {
      const output = resolveFrame.canvas
      resolveFrame.drawImage(canvas, 0, 0, output.width, output.height)
      return output.toDataURL('image/png')
    }
    return (composite?.(index, canvas) ?? canvas).toDataURL('image/png')
  },
}
