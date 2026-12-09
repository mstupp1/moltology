/**
 * Procedural 3D eye-candy bursts for fast character spins: plump 5-point stars, crisp 4-point
 * sparkles, spiraling 3D whoosh ribbons, and an expanding launch pulse ring on the floor.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Scene,
} from 'three'

export interface SpinFx {
  burst: (height: number, dir: 1 | -1, intensity?: number, origin?: { x: number; z: number }) => void
  update: (dt: number) => void
  isActive: () => boolean
  dispose: () => void
}

interface ParticleState {
  sprite: Sprite
  material: SpriteMaterial
  active: boolean
  age: number
  delay: number
  life: number
  isStar: boolean
  baseScale: number
  twinklePhase: number
  twinkleFreq: number
  rotSpeed: number
  vx: number
  vy: number
  vz: number
  gravity: number
  drag: number
  peakOpacity: number
  spawnY: number
  spawnR: number
  spawnAngle: number
  dir: 1 | -1
}

interface RibbonState {
  mesh: Mesh
  geometry: BufferGeometry
  material: MeshBasicMaterial
  active: boolean
  age: number
  life: number
  baseY: number
  rise: number
  baseScale: number
  speed: number
  peakOpacity: number
  dir: 1 | -1
}

const STAR_PALETTE = [
  0xffdd4a, // warm gold
  0xffdd4a, // weighted toward gold
  0x38e8ff, // bright cyan
  0xff7ac6, // coral-pink
  0x62f5c8, // seafoam-mint
  0xffffff, // starlight white
] as const

const RIBBON_COLORS = [0x54f0ff, 0xffffff, 0xffe066, 0x7ef7ff] as const

function starTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const cy = size / 2

  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48)
  glow.addColorStop(0, 'rgba(255,255,255,0.95)')
  glow.addColorStop(0.42, 'rgba(255,255,255,0.42)')
  glow.addColorStop(0.75, 'rgba(255,255,255,0.12)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)

  const outerR = size * 0.34
  const innerR = size * 0.175
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2
    const r = i % 2 === 0 ? outerR : innerR
    const px = cx + Math.cos(angle) * r
    const py = cy + Math.sin(angle) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.lineJoin = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.15)
  core.addColorStop(0, 'rgba(255,255,255,1)')
  core.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = core
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.15, 0, Math.PI * 2)
  ctx.fill()

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function sparkleTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const cy = size / 2

  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.45)
  glow.addColorStop(0, 'rgba(255,255,255,0.95)')
  glow.addColorStop(0.32, 'rgba(255,255,255,0.34)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)

  const arm = size * 0.44
  const pinch = size * 0.08
  ctx.beginPath()
  ctx.moveTo(cx, cy - arm)
  ctx.quadraticCurveTo(cx + pinch, cy - pinch, cx + arm, cy)
  ctx.quadraticCurveTo(cx + pinch, cy + pinch, cx, cy + arm)
  ctx.quadraticCurveTo(cx - pinch, cy + pinch, cx - arm, cy)
  ctx.quadraticCurveTo(cx - pinch, cy - pinch, cx, cy - arm)
  ctx.closePath()
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function whooshTexture(): CanvasTexture {
  const w = 256
  const h = 64
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  // Soft luminous wind wake
  const aura = ctx.createLinearGradient(0, 0, w, 0)
  aura.addColorStop(0, 'rgba(255,255,255,0)')
  aura.addColorStop(0.25, 'rgba(255,255,255,0.16)')
  aura.addColorStop(0.75, 'rgba(255,255,255,0.42)')
  aura.addColorStop(0.92, 'rgba(255,255,255,0.28)')
  aura.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = aura
  ctx.beginPath()
  ctx.ellipse(w * 0.56, h * 0.48, w * 0.44, h * 0.34, 0, 0, Math.PI * 2)
  ctx.fill()

  // Crisp bright primary whoosh streak
  const mainGrad = ctx.createLinearGradient(0, 0, w, 0)
  mainGrad.addColorStop(0, 'rgba(255,255,255,0)')
  mainGrad.addColorStop(0.2, 'rgba(255,255,255,0.45)')
  mainGrad.addColorStop(0.62, 'rgba(255,255,255,0.95)')
  mainGrad.addColorStop(0.86, 'rgba(255,255,255,1)')
  mainGrad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = mainGrad
  ctx.beginPath()
  ctx.moveTo(w * 0.02, h * 0.44)
  ctx.quadraticCurveTo(w * 0.56, h * 0.24, w * 0.98, h * 0.44)
  ctx.quadraticCurveTo(w * 0.56, h * 0.64, w * 0.02, h * 0.44)
  ctx.closePath()
  ctx.fill()

  // Sleek parallel speed accent line
  const accentGrad = ctx.createLinearGradient(w * 0.1, 0, w * 0.9, 0)
  accentGrad.addColorStop(0, 'rgba(255,255,255,0)')
  accentGrad.addColorStop(0.35, 'rgba(255,255,255,0.6)')
  accentGrad.addColorStop(0.78, 'rgba(255,255,255,0.9)')
  accentGrad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = accentGrad
  ctx.beginPath()
  ctx.moveTo(w * 0.1, h * 0.74)
  ctx.quadraticCurveTo(w * 0.52, h * 0.67, w * 0.88, h * 0.74)
  ctx.quadraticCurveTo(w * 0.52, h * 0.81, w * 0.1, h * 0.74)
  ctx.closePath()
  ctx.fill()

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function pulseRingTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const g = ctx.createRadialGradient(cx, cx, size * 0.16, cx, cx, cx)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(0.54, 'rgba(80,235,255,0.08)')
  g.addColorStop(0.76, 'rgba(180,250,255,0.88)')
  g.addColorStop(0.87, 'rgba(255,235,140,0.48)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function buildRibbonGeometry(radius: number, arcSpan: number, width: number, rise: number): BufferGeometry {
  const segments = 36
  const positions = new Float32Array((segments + 1) * 2 * 3)
  const uvs = new Float32Array((segments + 1) * 2 * 2)
  const indices: number[] = []

  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const theta = u * arcSpan
    const x = radius * Math.sin(theta)
    const z = radius * Math.cos(theta)
    const cy = (u - 0.5) * rise
    const halfH = width * (0.22 + 0.78 * Math.sin(Math.pow(u, 0.75) * Math.PI))

    const k = i * 2
    positions.set([x, cy - halfH, z, x, cy + halfH, z], k * 3)
    uvs.set([u, 0, u, 1], k * 2)

    if (i < segments) {
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

export function createSpinFx(scene: Scene, options: { low?: boolean } = {}): SpinFx {
  const low = Boolean(options.low)
  const group = new Group()
  group.visible = false
  scene.add(group)

  const starTex = starTexture()
  const sparkleTex = sparkleTexture()
  const whooshTex = whooshTexture()
  const ringTex = pulseRingTexture()

  const poolSize = low ? 20 : 32
  const particles: ParticleState[] = []
  for (let i = 0; i < poolSize; i++) {
    const isStar = i < poolSize / 2
    const material = new SpriteMaterial({
      map: isStar ? starTex : sparkleTex,
      transparent: true,
      depthWrite: false,
      blending: isStar ? NormalBlending : AdditiveBlending,
      opacity: 0,
    })
    const sprite = new Sprite(material)
    sprite.visible = false
    sprite.renderOrder = 3
    group.add(sprite)
    particles.push({
      sprite,
      material,
      active: false,
      age: 0,
      delay: 0,
      life: 0.7,
      isStar,
      baseScale: 0.16,
      twinklePhase: 0,
      twinkleFreq: 10,
      rotSpeed: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: -1.5,
      drag: 2.1,
      peakOpacity: 0.95,
      spawnY: 0.8,
      spawnR: 0.25,
      spawnAngle: 0,
      dir: 1,
    })
  }

  const ribbonSpecs = [
    { radius: 0.68, arc: Math.PI * 1.25, width: 0.19, rise: 0.34, color: RIBBON_COLORS[0] },
    { radius: 0.82, arc: Math.PI * 1.38, width: 0.16, rise: 0.4, color: RIBBON_COLORS[1] },
    { radius: 0.74, arc: Math.PI * 1.18, width: 0.18, rise: 0.3, color: RIBBON_COLORS[2] },
    { radius: 0.92, arc: Math.PI * 1.44, width: 0.15, rise: 0.44, color: RIBBON_COLORS[3] },
  ]
  const ribbons: RibbonState[] = ribbonSpecs.map((spec) => {
    const geometry = buildRibbonGeometry(spec.radius, spec.arc, spec.width, spec.rise)
    const material = new MeshBasicMaterial({
      map: whooshTex,
      color: spec.color,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      opacity: 0,
    })
    const mesh = new Mesh(geometry, material)
    mesh.visible = false
    mesh.renderOrder = 2
    group.add(mesh)
    return {
      mesh,
      geometry,
      material,
      active: false,
      age: 0,
      life: 0.78,
      baseY: 0.8,
      rise: 0.35,
      baseScale: 1,
      speed: 12,
      peakOpacity: 0.8,
      dir: 1,
    }
  })

  const ringGeo = new PlaneGeometry(2.2, 2.2)
  const ringMat = new MeshBasicMaterial({
    map: ringTex,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    opacity: 0,
  })
  const ringMesh = new Mesh(ringGeo, ringMat)
  ringMesh.rotation.x = -Math.PI / 2
  ringMesh.position.y = 0.008
  ringMesh.visible = false
  ringMesh.renderOrder = 2
  group.add(ringMesh)

  let ringActive = false
  let ringAge = 0
  const RING_LIFE = 0.58
  let active = false

  const initParticle = (p: ParticleState, height: number, dir: 1 | -1, waveTwo: boolean, scaleBoost: number) => {
    const color = STAR_PALETTE[Math.floor(Math.random() * STAR_PALETTE.length)]!
    p.material.color.setHex(color)
    p.material.rotation = Math.random() * Math.PI * 2
    p.material.opacity = 0
    p.sprite.visible = false
    p.active = true
    p.age = 0
    p.dir = dir
    p.delay = waveTwo ? 0.12 + Math.random() * 0.36 : Math.random() * 0.06
    p.life = waveTwo ? 0.56 + Math.random() * 0.34 : 0.65 + Math.random() * 0.35
    p.baseScale = (p.isStar ? 0.11 + Math.random() * 0.095 : 0.095 + Math.random() * 0.085) * scaleBoost
    p.twinklePhase = Math.random() * Math.PI * 2
    p.twinkleFreq = 9 + Math.random() * 9
    p.rotSpeed = dir * (2.5 + Math.random() * 5.5) * (Math.random() < 0.25 ? -1 : 1)
    p.peakOpacity = p.isStar ? 0.96 : 0.92
    p.drag = waveTwo ? 1.9 : 2.2
    p.gravity = waveTwo ? -1.25 : -1.6

    const angle = Math.random() * Math.PI * 2
    const r = (waveTwo ? 0.28 + Math.random() * 0.32 : 0.18 + Math.random() * 0.22) * Math.max(0.85, height / 1.8)
    const y = height * (waveTwo ? 0.55 + Math.random() * 0.5 : 0.35 + Math.random() * 0.4)
    p.spawnAngle = angle
    p.spawnR = r
    p.spawnY = y
    p.sprite.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r)

    const outSpeed = (waveTwo ? 0.75 + Math.random() * 0.9 : 1.05 + Math.random() * 1.15) * scaleBoost
    const tangSpeed = dir * (waveTwo ? 1.15 + Math.random() * 0.95 : 1.3 + Math.random() * 1.1) * scaleBoost
    const rx = Math.sin(angle)
    const rz = Math.cos(angle)
    // Tangent in +Y rotation direction: (+cos(angle), -sin(angle))
    const tx = rz
    const tz = -rx
    p.vx = rx * outSpeed + tx * tangSpeed
    p.vz = rz * outSpeed + tz * tangSpeed
    p.vy = (waveTwo ? 0.55 + Math.random() * 0.85 : 1.05 + Math.random() * 1.15) * scaleBoost
  }

  return {
    burst(height, dir, intensity = 1, origin = { x: 0, z: 0 }) {
      const clampInt = Math.min(1.3, Math.max(0.85, intensity))
      group.position.set(origin.x, 0, origin.z)
      group.visible = true
      active = true

      const waveOneCount = Math.round(poolSize * 0.6)
      for (let i = 0; i < poolSize; i++) {
        initParticle(particles[i]!, height, dir, i >= waveOneCount, clampInt)
      }

      const tilts = [
        [0.18, -0.12],
        [-0.15, 0.18],
        [0.22, 0.1],
        [-0.18, -0.15],
      ] as const
      const heights = [0.34, 0.52, 0.7, 0.86]
      const baseScales = [0.94, 1.04, 0.92, 1.0]
      const peakOpacities = [0.98, 0.94, 0.9, 0.88]
      const hScale = Math.max(0.85, height / 1.8)

      ribbons.forEach((rb, idx) => {
        rb.active = true
        rb.age = 0
        rb.life = 0.85 + idx * 0.04
        rb.dir = dir
        rb.baseY = height * heights[idx]!
        rb.rise = height * (0.22 + idx * 0.05)
        rb.baseScale = baseScales[idx]! * hScale
        rb.speed = (10.5 + idx * 2.2) * clampInt
        rb.peakOpacity = peakOpacities[idx]!
        rb.mesh.scale.set(dir * rb.baseScale, rb.baseScale, rb.baseScale)
        rb.mesh.position.set(0, rb.baseY, 0)
        rb.mesh.rotation.set(tilts[idx]![0], idx * 1.6, tilts[idx]![1])
        rb.material.opacity = 0
        rb.mesh.visible = true
      })

      ringActive = true
      ringAge = 0
      ringMesh.visible = true
      ringMesh.scale.setScalar(0.55)
      ringMat.opacity = 0.92
    },

    update(dt) {
      if (!active || dt <= 0) return
      let anyAlive = false

      for (const p of particles) {
        if (!p.active) continue
        p.age += dt
        if (p.age < p.delay) {
          anyAlive = true
          continue
        }
        const liveAge = p.age - p.delay
        if (liveAge >= p.life) {
          p.active = false
          p.sprite.visible = false
          continue
        }
        anyAlive = true
        p.sprite.visible = true
        const q = liveAge / p.life
        const damp = Math.exp(-dt * p.drag)
        p.vx *= damp
        p.vz *= damp
        p.vy = p.vy * damp + p.gravity * dt
        p.sprite.position.x += p.vx * dt
        p.sprite.position.y = Math.max(0.05, p.sprite.position.y + p.vy * dt)
        p.sprite.position.z += p.vz * dt
        p.material.rotation += p.rotSpeed * dt

        const pop = Math.min(1, q / 0.14)
        const popScale = pop < 1 ? 0.35 + 0.8 * Math.sin(pop * Math.PI * 0.65) : 1
        const shrink = q > 0.62 ? 1 - (q - 0.62) / 0.38 : 1
        const twinkle = 0.86 + 0.22 * Math.sin(liveAge * p.twinkleFreq + p.twinklePhase)
        p.sprite.scale.setScalar(Math.max(0.001, p.baseScale * popScale * (0.35 + 0.65 * shrink) * twinkle))

        const fadeIn = Math.min(1, q / 0.12)
        const fadeOut = q > 0.55 ? Math.pow(1 - (q - 0.55) / 0.45, 1.35) : 1
        p.material.opacity = p.peakOpacity * fadeIn * fadeOut
      }

      for (const rb of ribbons) {
        if (!rb.active) continue
        rb.age += dt
        if (rb.age >= rb.life) {
          rb.active = false
          rb.mesh.visible = false
          continue
        }
        anyAlive = true
        const q = rb.age / rb.life
        rb.mesh.rotation.y += rb.dir * rb.speed * (1 - 0.35 * q) * dt
        rb.mesh.position.y = rb.baseY + rb.rise * Math.sin(q * Math.PI * 0.6)
        const radial = rb.baseScale * (0.85 + 0.55 * q)
        rb.mesh.scale.set(rb.dir * radial, rb.baseScale * (1 - 0.25 * q), radial)
        const fadeIn = Math.sin(Math.min(1, q / 0.14) * Math.PI * 0.5)
        const fadeOut = q > 0.52 ? Math.pow(1 - (q - 0.52) / 0.48, 1.35) : 1
        rb.material.opacity = rb.peakOpacity * fadeIn * fadeOut
      }

      if (ringActive) {
        ringAge += dt
        if (ringAge >= RING_LIFE) {
          ringActive = false
          ringMesh.visible = false
        } else {
          anyAlive = true
          const q = ringAge / RING_LIFE
          const easeOut = 1 - Math.pow(1 - q, 2.2)
          ringMesh.scale.setScalar(0.55 + 1.3 * easeOut)
          ringMat.opacity = 0.92 * Math.pow(1 - q, 1.35)
        }
      }

      active = anyAlive
      if (!active) group.visible = false
    },

    isActive: () => active,

    dispose() {
      active = false
      group.removeFromParent()
      starTex.dispose()
      sparkleTex.dispose()
      whooshTex.dispose()
      ringTex.dispose()
      for (const p of particles) p.material.dispose()
      for (const rb of ribbons) {
        rb.geometry.dispose()
        rb.material.dispose()
      }
      ringGeo.dispose()
      ringMat.dispose()
    },
  }
}
