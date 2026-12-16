export interface DanceFloor {
  bpm: number
  headline: string
  hue: number
}

/** Composite behind the transparent WebGL stage. One slow sweep per two bars. */
export function danceFloor({ bpm, headline, hue }: DanceFloor, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.scale(width / 540, height / 960)
  return (seconds: number, cast: HTMLCanvasElement) => {
    const beat = (seconds * bpm) / 60
    const pulse = Math.exp(-4 * (beat % 1))
    const h = hue + (beat >= 16 ? 85 : 0) + 14 * Math.sin(beat / 4)
    const color = (offset: number, light: number, alpha = 1) => `hsla(${h + offset},95%,${light}%,${alpha})`
    const wash = ctx.createRadialGradient(270, 430, 0, 270, 430, 520)
    wash.addColorStop(0, color(0, 48 + pulse * 6))
    wash.addColorStop(0.65, color(38, 14))
    wash.addColorStop(1, '#04051b')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, 540, 960)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = color(112, 70, 0.09)
        ctx.beginPath()
        const x = 270 + side * (i * 90 + 180 * Math.sin((beat * Math.PI) / 4))
        ctx.moveTo(270 + side * 230, 525)
        ctx.lineTo(x, 0)
        ctx.lineTo(x + 72, 0)
        ctx.fill()
      }
    }
    ctx.strokeStyle = color(108, 78, 0.55)
    ctx.lineWidth = 3
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.arc(270, 443, 160 + 13 * i + 6 * pulse, 0, Math.PI * 2)
      ctx.stroke()
    }
    for (let i = 0; i < 54; i++) {
      const v = (i * 71 + beat * 18) % 650
      ctx.fillStyle = color(100, 90, 0.42)
      ctx.beginPath()
      ctx.arc((137 * i + 8 * Math.sin(v / 22)) % 540, 620 - v, 1 + (i % 3), 0, 7)
      ctx.fill()
    }
    ctx.fillStyle = '#080722'
    ctx.fillRect(0, 520, 540, 440)
    for (let i = 0; i < 11; i++) {
      const y = 520 + 3.7 * i ** 2
      const bottom = 520 + 3.7 * (i + 1) ** 2
      for (let j = -11; j <= 11; j++) {
        const lit = (i + Math.abs(j) + Math.floor(beat / 2)) % 5 === 0
        ctx.fillStyle = color(12 * i, lit ? 44 : 19, lit ? 0.72 : 0.52)
        ctx.beginPath()
        for (const [row, col] of [
          [y, j],
          [y, j + 1],
          [bottom - 2, j + 1],
          [bottom - 2, j],
        ]) {
          ctx.lineTo(270 + (col - 0.5) * (30 + (row - 520) / 3) + (col === j ? 1 : -1), row)
        }
        ctx.fill()
      }
    }
    ctx.drawImage(cast, 0, 0, 540, 960)
    if (beat < 8) {
      ctx.textAlign = 'center'
      ctx.font = '900 55px Arial'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#0a0524'
      ctx.lineWidth = 11
      ctx.fillStyle = '#fffbb7'
      ctx.strokeText(headline, 270, 170, 468)
      ctx.fillText(headline, 270, 170, 468)
    }
    return canvas
  }
}
