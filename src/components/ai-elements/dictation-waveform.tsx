import { useEffect, useRef } from 'react'

const BAR_SPACING = 5
const BAR_WIDTH = 2
const SAMPLE_INTERVAL_MS = 32
const HISTORY_LENGTH = 256

export function DictationWaveform() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!canvas || reducedMotion?.matches || !window.AudioContext || !navigator.mediaDevices?.getUserMedia) return
    const ink = canvas.getContext('2d')
    if (!ink) return

    const levels = new Float32Array(HISTORY_LENGTH)
    let active = true
    let frame = 0
    let context: AudioContext | undefined
    let stream: MediaStream | undefined

    const releaseAudio = () => {
      active = false
      window.cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => track.stop())
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }

    const listen = async () => {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!active) {
        microphone.getTracks().forEach((track) => track.stop())
        return
      }
      stream = microphone
      context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      context.createMediaStreamSource(stream).connect(analyser)
      await context.resume()
      if (!active) return

      const samples = new Float32Array(analyser.fftSize)
      const color = getComputedStyle(canvas).color
      let lastSample = 0
      let level = 0
      const draw = (now: number) => {
        frame = window.requestAnimationFrame(draw)
        if (now - lastSample >= SAMPLE_INTERVAL_MS) {
          lastSample = now
          analyser.getFloatTimeDomainData(samples)
          let energy = 0
          for (const sample of samples) energy += sample * sample
          const volume = Math.max(0, Math.sqrt(energy / samples.length) - 0.008)
          const target = volume / (volume + 0.07)
          level += (target - level) * (target > level ? 0.85 : 0.45)
          levels.copyWithin(0, 1)
          levels[HISTORY_LENGTH - 1] = level
        }

        const width = canvas.clientWidth
        const height = canvas.clientHeight
        if (!width || !height) return
        const ratio = window.devicePixelRatio
        const pixelWidth = Math.round(width * ratio)
        const pixelHeight = Math.round(height * ratio)
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth
          canvas.height = pixelHeight
        }
        ink.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)
        ink.clearRect(0, 0, width, height)
        ink.fillStyle = color

        const scroll = ((now - lastSample) / SAMPLE_INTERVAL_MS) * BAR_SPACING
        let x = width - BAR_WIDTH - scroll
        for (let index = HISTORY_LENGTH - 1; index >= 0 && x >= 0; index -= 1, x -= BAR_SPACING) {
          const amplitude = levels[index]
          const barHeight = BAR_WIDTH + amplitude * (height - 4)
          const fade = Math.min(1, x / 48)
          ink.globalAlpha = fade * (0.35 + 0.65 * amplitude)
          ink.beginPath()
          ink.roundRect(x, (height - barHeight) / 2, BAR_WIDTH, barHeight, BAR_WIDTH / 2)
          ink.fill()
        }
      }
      frame = window.requestAnimationFrame(draw)
    }

    // Dictation can continue if the browser cannot supply audio for the visual meter.
    void listen().catch(releaseAudio)
    return releaseAudio
  }, [])

  return (
    <div role="status" className="flex h-9 items-center gap-4 px-1.5">
      <span className="flex shrink-0 items-center gap-2 text-xs text-ink-muted">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-crimson-text" />
        Listening
      </span>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="h-7 w-0 min-w-0 flex-1 text-cyan-glow motion-reduce:hidden"
      />
    </div>
  )
}
