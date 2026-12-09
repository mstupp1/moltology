import React, { useEffect, useImperativeHandle, useRef } from 'react'

export type MoltmatchFXBurstKind = 'like' | 'pass' | 'super' | 'match' | 'poke'

export interface MoltmatchFXHandle {
  burst: (kind: MoltmatchFXBurstKind, options?: { x?: number; y?: number; streak?: number }) => void
  trail: (x: number, y: number, kind: 'like' | 'pass' | 'super') => void
}

type SpriteKind =
  | 'crab'
  | 'gem'
  | 'clawHeart'
  | 'pearl'
  | 'bubble'
  | 'starfish'
  | 'jelly'
  | 'shedShell'
  | 'kelpLeaf'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  gravity: number
  drag: number
  size: number
  rotation: number
  spin: number
  swayAmp: number
  swayFreq: number
  phase: number
  alpha: number
  age: number
  life: number
  kind: SpriteKind
  color: string
  accent: string
}

const RIGHT_PALETTE = [
  { color: '#00c3ff', accent: '#9fe8ff' },
  { color: '#10b981', accent: '#a7f3d0' },
  { color: '#f2643f', accent: '#ffb48c' },
  { color: '#ffcb2e', accent: '#fff6b8' },
]

const SUPER_PALETTE = [
  { color: '#ffcb2e', accent: '#fff6b8' },
  { color: '#00c3ff', accent: '#e4f2ff' },
  { color: '#ff7ab8', accent: '#ffd6ea' },
  { color: '#10b981', accent: '#d8f7a8' },
]

const PASS_PALETTE = [
  { color: '#8fa0a0', accent: '#c3cdcd' },
  { color: '#ff6a60', accent: '#ffb48c' },
  { color: '#18b7a6', accent: '#a8f7e8' },
]

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!
}

function drawCrab(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = color
  ctx.strokeStyle = accent
  ctx.lineWidth = Math.max(1.2, r * 0.14)

  // Tiny legs
  for (const dir of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(dir * r * 0.6, r * 0.1)
    ctx.lineTo(dir * r * 1.15, r * 0.35)
    ctx.moveTo(dir * r * 0.55, r * 0.35)
    ctx.lineTo(dir * r * 1.05, r * 0.68)
    ctx.stroke()
  }

  // Cute pincer arms
  for (const dir of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(dir * r * 0.92, -r * 0.55, r * 0.34, 0.35, Math.PI * 1.65)
    ctx.fill()
  }

  // Shell dome
  ctx.beginPath()
  ctx.ellipse(0, r * 0.1, r * 0.78, r * 0.56, 0, 0, Math.PI * 2)
  ctx.fill()

  // Highlight on shell
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.ellipse(-r * 0.2, -r * 0.1, r * 0.28, r * 0.12, -0.35, 0, Math.PI * 2)
  ctx.fill()

  // Eye stalks + eyes
  ctx.fillStyle = '#030708'
  ctx.beginPath()
  ctx.arc(-r * 0.25, -r * 0.38, r * 0.13, 0, Math.PI * 2)
  ctx.arc(r * 0.25, -r * 0.38, r * 0.13, 0, Math.PI * 2)
  ctx.fill()

  // Smile
  ctx.strokeStyle = '#030708'
  ctx.lineWidth = Math.max(1.1, r * 0.1)
  ctx.beginPath()
  ctx.arc(0, r * 0.12, r * 0.24, 0.2, Math.PI - 0.2)
  ctx.stroke()
}

function drawGem(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -r)
  ctx.lineTo(r * 0.78, -r * 0.15)
  ctx.lineTo(0, r)
  ctx.lineTo(-r * 0.78, -r * 0.15)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.moveTo(0, -r)
  ctx.lineTo(r * 0.32, -r * 0.15)
  ctx.lineTo(0, r * 0.3)
  ctx.lineTo(-r * 0.32, -r * 0.15)
  ctx.closePath()
  ctx.fill()
}

function drawClawHeart(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, r * 0.85)
  ctx.bezierCurveTo(-r * 1.15, r * 0.15, -r * 0.95, -r * 0.85, 0, -r * 0.28)
  ctx.bezierCurveTo(r * 0.95, -r * 0.85, r * 1.15, r * 0.15, 0, r * 0.85)
  ctx.fill()

  // Little pincer notch highlight
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(-r * 0.34, -r * 0.28, r * 0.17, 0, Math.PI * 2)
  ctx.fill()
}

function drawBubble(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.2, r * 0.14)
  ctx.fillStyle = 'rgba(0, 195, 255, 0.12)'
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
  ctx.beginPath()
  ctx.arc(-r * 0.26, -r * 0.26, r * 0.18, 0, Math.PI * 2)
  ctx.fill()
}

function drawPearl(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.2, r * 0.12)
  ctx.stroke()

  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(-r * 0.2, -r * 0.2, r * 0.16, 0, Math.PI * 2)
  ctx.fill()
}

function drawStarfish(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2
    const rad = i % 2 === 0 ? r * 0.95 : r * 0.42
    const px = Math.cos(angle) * rad
    const py = Math.sin(angle) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2)
  ctx.fill()
}

function drawJelly(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(0, -r * 0.15, r * 0.68, Math.PI, 0)
  ctx.quadraticCurveTo(r * 0.68, r * 0.15, 0, r * 0.08)
  ctx.quadraticCurveTo(-r * 0.68, r * 0.15, -r * 0.68, -r * 0.15)
  ctx.fill()

  ctx.strokeStyle = accent
  ctx.lineWidth = Math.max(1.1, r * 0.12)
  for (const offset of [-0.35, 0, 0.35]) {
    ctx.beginPath()
    ctx.moveTo(offset * r, r * 0.08)
    ctx.quadraticCurveTo(offset * r + r * 0.16, r * 0.5, offset * r - r * 0.08, r * 0.9)
    ctx.stroke()
  }
}

function drawShedShell(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.strokeStyle = accent
  ctx.fillStyle = color
  ctx.globalAlpha *= 0.72
  ctx.lineWidth = Math.max(1.2, r * 0.12)
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.75, Math.PI * 0.9, Math.PI * 2.1)
  ctx.lineTo(r * 0.4, r * 0.4)
  ctx.lineTo(-r * 0.4, r * 0.4)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
}

function drawKelpLeaf(ctx: CanvasRenderingContext2D, r: number, color: string, accent: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.34, r * 0.9, 0.2, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = accent
  ctx.lineWidth = Math.max(1, r * 0.09)
  ctx.beginPath()
  ctx.moveTo(0, -r * 0.75)
  ctx.lineTo(0, r * 0.75)
  ctx.stroke()
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle) {
  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha))
  ctx.translate(p.x, p.y)
  ctx.rotate(p.rotation)
  switch (p.kind) {
    case 'crab':
      drawCrab(ctx, p.size, p.color, p.accent)
      break
    case 'gem':
      drawGem(ctx, p.size, p.color, p.accent)
      break
    case 'clawHeart':
      drawClawHeart(ctx, p.size, p.color, p.accent)
      break
    case 'bubble':
      drawBubble(ctx, p.size, p.color)
      break
    case 'pearl':
      drawPearl(ctx, p.size, p.color, p.accent)
      break
    case 'starfish':
      drawStarfish(ctx, p.size, p.color, p.accent)
      break
    case 'jelly':
      drawJelly(ctx, p.size, p.color, p.accent)
      break
    case 'shedShell':
      drawShedShell(ctx, p.size, p.color, p.accent)
      break
    case 'kelpLeaf':
      drawKelpLeaf(ctx, p.size, p.color, p.accent)
      break
  }
  ctx.restore()
}

export const MoltmatchFXCanvas = React.forwardRef<MoltmatchFXHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef<Particle[]>([])
  const rafRef = useRef<number | null>(null)
  const lastTimeRef = useRef<number>(0)

  const reducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const startLoop = () => {
    if (rafRef.current !== null) return
    lastTimeRef.current = performance.now()

    const tick = (now: number) => {
      const canvas = canvasRef.current
      if (!canvas) {
        rafRef.current = null
        return
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        rafRef.current = null
        return
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = window.innerWidth
      const h = window.innerHeight
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr)
        canvas.height = Math.floor(h * dpr)
      }

      const dt = Math.min(0.05, Math.max(0.004, (now - lastTimeRef.current) / 1000))
      lastTimeRef.current = now

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const next: Particle[] = []
      for (const p of particlesRef.current) {
        p.age += dt
        if (p.age >= p.life) continue

        p.vx *= Math.pow(p.drag, dt * 60)
        p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt
        p.x += (p.vx + Math.sin(p.age * p.swayFreq + p.phase) * p.swayAmp) * dt
        p.y += p.vy * dt
        p.rotation += p.spin * dt

        const fadeStart = p.life * 0.65
        p.alpha = p.age > fadeStart ? Math.max(0, 1 - (p.age - fadeStart) / (p.life - fadeStart)) : 1

        if (p.y < -80 || p.y > h + 90) continue
        drawParticle(ctx, p)
        next.push(p)
      }

      particlesRef.current = next
      if (next.length > 0) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        ctx.clearRect(0, 0, w, h)
        rafRef.current = null
      }
    }

    rafRef.current = requestAnimationFrame(tick)
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  useImperativeHandle(ref, () => ({
    burst(kind, options) {
      if (typeof window === 'undefined' || reducedMotion()) return
      const w = window.innerWidth
      const h = window.innerHeight
      const originX = options?.x ?? w * 0.5
      const originY = options?.y ?? h * 0.48
      const streak = options?.streak ?? 0

      if (kind === 'match') {
        // Huge ocean shower from top + central celebratory burst
        const kinds: SpriteKind[] = ['crab', 'gem', 'clawHeart', 'pearl', 'starfish', 'jelly']
        for (let i = 0; i < 64; i++) {
          const swatch = pick(SUPER_PALETTE)
          const fromTop = i < 36
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2
          const speed = 220 + Math.random() * 440
          particlesRef.current.push({
            x: fromTop ? Math.random() * w : originX + (Math.random() - 0.5) * 80,
            y: fromTop ? -20 - Math.random() * 140 : originY + (Math.random() - 0.5) * 40,
            vx: fromTop ? (Math.random() - 0.5) * 140 : Math.cos(angle) * speed,
            vy: fromTop ? 80 + Math.random() * 180 : Math.sin(angle) * speed - 90,
            gravity: 390 + Math.random() * 160,
            drag: 0.985,
            size: 9 + Math.random() * 11,
            rotation: (Math.random() - 0.5) * 0.8,
            spin: (Math.random() - 0.5) * 3.8,
            swayAmp: 24 + Math.random() * 32,
            swayFreq: 2.2 + Math.random() * 2.4,
            phase: Math.random() * Math.PI * 2,
            alpha: 1,
            age: 0,
            life: 2.4 + Math.random() * 1.4,
            kind: pick(kinds),
            color: swatch.color,
            accent: swatch.accent,
          })
        }
        for (let i = 0; i < 20; i++) {
          particlesRef.current.push({
            x: originX + (Math.random() - 0.5) * (w * 0.55),
            y: h * (0.55 + Math.random() * 0.35),
            vx: (Math.random() - 0.5) * 50,
            vy: -(110 + Math.random() * 140),
            gravity: -35,
            drag: 0.992,
            size: 6 + Math.random() * 9,
            rotation: 0,
            spin: 0,
            swayAmp: 26,
            swayFreq: 3.4,
            phase: Math.random() * 6.28,
            alpha: 1,
            age: 0,
            life: 2 + Math.random() * 1.2,
            kind: 'bubble',
            color: '#9fe8ff',
            accent: '#ffffff',
          })
        }
        startLoop()
        return
      }

      if (kind === 'like' || kind === 'super' || kind === 'poke') {
        const count = kind === 'super' ? 36 : kind === 'poke' ? 22 : 24
        const palette = kind === 'super' ? SUPER_PALETTE : RIGHT_PALETTE
        const baseKinds: SpriteKind[] = ['crab', 'gem', 'clawHeart', 'pearl']
        if (streak >= 4 || kind === 'super') baseKinds.push('starfish', 'jelly')

        for (let i = 0; i < count; i++) {
          const swatch = pick(palette)
          const spread = kind === 'super' ? 2.3 : 1.85
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread
          const speed = (kind === 'super' ? 290 : 230) + Math.random() * 290
          particlesRef.current.push({
            x: originX + (Math.random() - 0.5) * 70,
            y: originY + (Math.random() - 0.5) * 40,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 60,
            gravity: 440 + Math.random() * 160,
            drag: 0.985,
            size: (kind === 'super' ? 9 : 8) + Math.random() * 9,
            rotation: (Math.random() - 0.5) * 0.6,
            spin: (Math.random() - 0.5) * 4.2,
            swayAmp: 18 + Math.random() * 26,
            swayFreq: 2.5 + Math.random() * 2,
            phase: Math.random() * 6.28,
            alpha: 1,
            age: 0,
            life: 1.6 + Math.random() * 0.9,
            kind: pick(baseKinds),
            color: swatch.color,
            accent: swatch.accent,
          })
        }
        // Buoyant bubbles rising alongside the falling fountain
        for (let i = 0; i < 9; i++) {
          particlesRef.current.push({
            x: originX + (Math.random() - 0.5) * 140,
            y: originY + Math.random() * 40,
            vx: (Math.random() - 0.5) * 60,
            vy: -(110 + Math.random() * 110),
            gravity: -40,
            drag: 0.99,
            size: 5 + Math.random() * 7,
            rotation: 0,
            spin: 0,
            swayAmp: 20,
            swayFreq: 3.5,
            phase: Math.random() * 6.28,
            alpha: 1,
            age: 0,
            life: 1.4 + Math.random() * 0.7,
            kind: 'bubble',
            color: '#00c3ff',
            accent: '#ffffff',
          })
        }
        startLoop()
        return
      }

      // 'pass' -> playful shed shells, kelp leaves, and drifting bubbles
      for (let i = 0; i < 16; i++) {
        const swatch = pick(PASS_PALETTE)
        const isBubble = i % 3 === 0
        particlesRef.current.push({
          x: originX + (Math.random() - 0.5) * 100,
          y: originY + (Math.random() - 0.5) * 50,
          vx: -(80 + Math.random() * 140),
          vy: isBubble ? -(80 + Math.random() * 80) : -(40 + Math.random() * 120),
          gravity: isBubble ? -25 : 290 + Math.random() * 120,
          drag: 0.985,
          size: isBubble ? 5 + Math.random() * 6 : 8 + Math.random() * 7,
          rotation: (Math.random() - 0.5) * 0.8,
          spin: (Math.random() - 0.5) * 3.2,
          swayAmp: 24,
          swayFreq: 2.8,
          phase: Math.random() * 6.28,
          alpha: 1,
          age: 0,
          life: 1.2 + Math.random() * 0.7,
          kind: isBubble ? 'bubble' : i % 2 === 0 ? 'shedShell' : 'kelpLeaf',
          color: swatch.color,
          accent: swatch.accent,
        })
      }
      startLoop()
    },

    trail(x, y, kind) {
      if (typeof window === 'undefined' || reducedMotion()) return
      if (particlesRef.current.length > 140) return
      const swatch =
        kind === 'super' ? pick(SUPER_PALETTE) : kind === 'like' ? pick(RIGHT_PALETTE) : pick(PASS_PALETTE)
      const sprite: SpriteKind =
        kind === 'pass'
          ? Math.random() < 0.5
            ? 'bubble'
            : 'kelpLeaf'
          : Math.random() < 0.5
            ? 'bubble'
            : 'pearl'
      particlesRef.current.push({
        x: x + (Math.random() - 0.5) * 28,
        y: y + (Math.random() - 0.5) * 28,
        vx: (Math.random() - 0.5) * 55,
        vy: sprite === 'bubble' ? -(55 + Math.random() * 60) : 45 + Math.random() * 70,
        gravity: sprite === 'bubble' ? -18 : 160,
        drag: 0.98,
        size: 5 + Math.random() * 4,
        rotation: Math.random() * 3.14,
        spin: (Math.random() - 0.5) * 2.4,
        swayAmp: 12,
        swayFreq: 3,
        phase: Math.random() * 6.28,
        alpha: 0.9,
        age: 0,
        life: 0.75 + Math.random() * 0.4,
        kind: sprite,
        color: swatch.color,
        accent: swatch.accent,
      })
      startLoop()
    },
  }))

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="moltmatch-fx-canvas"
      className="fixed inset-0 z-[320] pointer-events-none w-full h-full"
    />
  )
})

MoltmatchFXCanvas.displayName = 'MoltmatchFXCanvas'
