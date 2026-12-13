/**
 * The MoltMatch dating game-show set: a retro-luxe underwater TV studio with an elevated velvet
 * cocktail stool & side mic for the questioner on the left, a gold-framed frosted-glass divider
 * wall blocking sightlines, three numbered buzzer podiums with gooseneck mics on the right, an
 * overhead glowing MOLTMATCH marquee sign, and an optional host stand mic on the far left.
 */
import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  CylinderGeometry,
  CircleGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { DressMember } from './podcast-set'

const NAVY = '#111930'
const NAVY_TRIM = '#1c2848'
const BRASS = '#d4a23a'
const CHROME = '#aeb8c6'
const DARK_METAL = '#1f232c'
const VELVET = '#8f1f3a'

const mat = (color: string, roughness = 0.55, metalness = 0.15) =>
  new MeshStandardMaterial({ color, roughness, metalness })

function shadowed<T extends Mesh>(mesh: T): T {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function rod(a: Vector3, b: Vector3, radius: number, material: Material): Mesh {
  const length = Math.max(0.01, a.distanceTo(b))
  const mesh = new Mesh(new CylinderGeometry(radius, radius, length, 10), material)
  mesh.position.copy(a).add(b).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return shadowed(mesh)
}

/** The permanent soundstage behind the movable furniture. Leave it out when
 * the director supplies a painted set. The folds and bulbs parallax on moves. */
export function moltmatchTheatre(): Group {
  const group = new Group()
  group.name = 'moltmatch:theatre'
  const folds = new PlaneGeometry(28, 14, 840, 20)
  const p = folds.attributes.position
  const wash = new BufferAttribute(new Float32Array(p.count * 3), 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const phase = x * 9 + 0.35 * Math.sin(x * 3 + y * 0.35)
    p.setZ(i, 0.12 * Math.cos(phase) + 0.026 * Math.sin(2 * phase) + 0.018 * x * x)
    // Two pools of overhead light taper to indigo in the flies and at the hem.
    const light = Math.exp(-0.32 * (Math.abs(x) - 2.6) ** 2 - 0.34 * (y + 4.2) ** 2)
    wash.setXYZ(i, 0.12 + light, 0.22 + light, 0.48 + light * 0.52)
  }
  folds.setAttribute('color', wash)
  folds.computeVertexNormals()
  const velvet = new MeshPhysicalMaterial({
    color: '#601433', vertexColors: true, roughness: 0.94, sheen: 0.36, sheenColor: '#693355', sheenRoughness: 0.68,
  })
  const curtain = new Mesh(folds, velvet)
  curtain.position.set(0, 6.95, -4.5)
  group.add(curtain)

  const brass = mat('#e8ae58', 0.3, 0.72)
  const enamel = mat('#142245', 0.33, 0.34)
  const bulbs = new MeshStandardMaterial({ color: '#fff2ca', emissive: '#ffb85a', emissiveIntensity: 3 })
  const radius = 3.72
  const arch = new Group()
  arch.position.set(0.18, 0, -3)
  for (const offset of [-0.36, -0.15, 0, 0.15]) {
    const rail = new Mesh(new TorusGeometry(radius + offset, offset === 0 ? 0.155 : 0.033, 16, 160, Math.PI), offset === 0 ? enamel : brass)
    rail.position.z = offset === 0 ? 0 : 0.07
    arch.add(rail)
  }
  const count = 49
  const lights = new InstancedMesh(new SphereGeometry(0.055, 20, 12), bulbs, count)
  for (let i = 0; i < count; i++) {
    const angle = Math.PI * i / (count - 1)
    lights.setMatrixAt(i, new Matrix4().makeTranslation(radius * Math.cos(angle), radius * Math.sin(angle), 0.16))
  }
  arch.add(lights)
  group.add(arch)

  const deck = new Mesh(new PlaneGeometry(30, 30), new MeshStandardMaterial({
    color: '#18213c', roughness: 0.58, metalness: 0.24, envMapIntensity: 0.26,
  }))
  deck.rotation.x = -Math.PI / 2
  deck.receiveShadow = true
  group.add(deck)
  for (const r of [4.05, 4.28, 4.38, 6.2]) {
    const inlay = new Mesh(new RingGeometry(r, r + (r === 4.28 ? 0.055 : 0.025), 192), r === 4.28 ? bulbs : brass)
    inlay.rotation.x = -Math.PI / 2
    inlay.position.set(-0.68, 0.001, -0.3)
    group.add(inlay)
  }
  return group
}

function mouthAnchor(member: DressMember): Vector3 {
  const { character } = member
  character.root.updateMatrixWorld(true)
  const node: Object3D | undefined = character.rig.bones.get('mouthOpen')
  if (!node) return new Vector3(0, 1.2, 0.3)
  return node.getWorldPosition(new Vector3()).sub(character.root.position)
}

function softShadowTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48)
  g.addColorStop(0, 'rgba(2, 4, 10, 0.84)')
  g.addColorStop(0.55, 'rgba(2, 4, 10, 0.48)')
  g.addColorStop(1, 'rgba(2, 4, 10, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function podiumBadgeTexture(num: 1 | 2 | 3, accent: string): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#0b1224'
  ctx.fillRect(0, 0, size, size)

  const glow = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, 118)
  glow.addColorStop(0, `${accent}44`)
  glow.addColorStop(0.7, `${accent}18`)
  glow.addColorStop(1, 'rgba(11,18,36,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)

  ctx.strokeStyle = accent
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, 102, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = '#f5d27a'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, 86, 0, Math.PI * 2)
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.font = '900 138px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = accent
  ctx.shadowBlur = 18
  ctx.fillText(String(num), size / 2, size / 2 + 6)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function marqueeTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const w = 1024
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, '#161f3b')
  bg.addColorStop(0.5, '#0c1224')
  bg.addColorStop(1, '#18142b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  ctx.strokeStyle = '#f5b93a'
  ctx.lineWidth = 8
  ctx.strokeRect(12, 12, w - 24, h - 24)

  // Marquee rim bulbs along top and bottom edge
  for (let i = 0; i < 19; i++) {
    const bx = 44 + (i * (w - 88)) / 18
    for (const by of [28, h - 28]) {
      ctx.fillStyle = i % 2 === 0 ? '#ffe18c' : '#ff8a6b'
      ctx.beginPath()
      ctx.arc(bx, by, 6, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'italic 900 122px Georgia, "Times New Roman", serif'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 14
  ctx.strokeStyle = '#060914'
  ctx.strokeText('MOLTMATCH', w / 2, h / 2 + 4)

  const titleGrad = ctx.createLinearGradient(0, 66, 0, 190)
  titleGrad.addColorStop(0, '#ffe89c')
  titleGrad.addColorStop(0.48, '#ff9f43')
  titleGrad.addColorStop(1, '#ff4d6d')
  ctx.fillStyle = titleGrad
  ctx.shadowColor = 'rgba(255, 115, 75, 0.55)'
  ctx.shadowBlur = 22
  ctx.fillText('MOLTMATCH', w / 2, h / 2 + 4)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function addContactShadow(group: Group, x: number, z: number, w: number, d: number, tex: CanvasTexture | null) {
  if (!tex) return
  const plane = new Mesh(
    new PlaneGeometry(w, d),
    new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85 }),
  )
  plane.rotation.x = -Math.PI / 2
  plane.position.set(x, 0.003, z)
  plane.renderOrder = -1
  group.add(plane)
}

function inferMark(member: DressMember): string {
  if (member.mark) return member.mark
  if (member.x < -3.5) return 'host'
  if (member.x < -1.5) return 'stool'
  if (member.x < 0.7) return 'podium-1'
  if (member.x < 2.15) return 'podium-2'
  return 'podium-3'
}

function buildStool(x: number, z: number, mouthY: number, shadowTex: CanvasTexture | null): Group {
  const group = new Group()
  group.name = 'moltmatch:stool'
  const brass = mat(BRASS, 0.3, 0.8)
  const chrome = mat(CHROME, 0.25, 0.85)
  const velvet = mat(VELVET, 0.82, 0.05)
  const darkBase = mat(DARK_METAL, 0.5, 0.65)

  // Raised circular cocktail platform + velvet ring so elevated feet rest solidly without clipping a cushion.
  const basePlate = new Mesh(new CylinderGeometry(0.56, 0.64, 0.08, 32), darkBase)
  basePlate.position.set(x, 0.04, z)
  group.add(shadowed(basePlate))

  const riser = new Mesh(new CylinderGeometry(0.46, 0.52, 0.26, 32), brass)
  riser.position.set(x, 0.21, z)
  group.add(shadowed(riser))

  const footPlate = new Mesh(new CylinderGeometry(0.5, 0.5, 0.04, 32), mat('#241826', 0.6, 0.2))
  footPlate.position.set(x, 0.34, z)
  group.add(shadowed(footPlate))

  const trimRing = new Mesh(
    new TorusGeometry(0.49, 0.018, 10, 36),
    new MeshStandardMaterial({ color: '#ff9f43', emissive: new Color('#9e4e0a'), emissiveIntensity: 0.7, roughness: 0.3 }),
  )
  trimRing.rotation.x = Math.PI / 2
  trimRing.position.set(x, 0.34, z)
  group.add(trimRing)

  // Plush stool cushion behind the contestant's lower body + brass upright support.
  const stoolZ = z - 0.22
  const col = new Mesh(new CylinderGeometry(0.05, 0.065, 0.32, 16), chrome)
  col.position.set(x, 0.5, stoolZ)
  group.add(shadowed(col))

  const cushion = new Mesh(new CylinderGeometry(0.32, 0.3, 0.11, 28), velvet)
  cushion.position.set(x, 0.68, stoolZ)
  group.add(shadowed(cushion))

  const lowBack = new Mesh(new BoxGeometry(0.46, 0.28, 0.08), velvet)
  lowBack.position.set(x, 0.86, stoolZ - 0.24)
  group.add(shadowed(lowBack))

  // Sleek cocktail side mic stand just off the contestant's outer shoulder.
  const micX = x - 0.54
  const micBase = new Mesh(new CylinderGeometry(0.12, 0.14, 0.03, 18), darkBase)
  micBase.position.set(micX, 0.015, z + 0.22)
  group.add(shadowed(micBase))
  const standTop = new Vector3(micX, Math.max(0.85, mouthY - 0.22), z + 0.22)
  group.add(rod(new Vector3(micX, 0.03, z + 0.22), standTop, 0.018, chrome))
  const micHead = new Vector3(x - 0.26, Math.max(0.9, mouthY - 0.12), z + 0.34)
  group.add(rod(standTop, micHead, 0.014, brass))
  const capsule = new Mesh(new SphereGeometry(0.048, 14, 12), mat('#181a20', 0.8, 0.2))
  capsule.position.copy(micHead)
  group.add(shadowed(capsule))

  addContactShadow(group, x, z, 1.5, 1.5, shadowTex)
  return group
}

function buildDividerWall(shadowTex: CanvasTexture | null): Group {
  const group = new Group()
  group.name = 'moltmatch:divider'
  const x = -1.32
  const zCenter = 0.22
  const depth = 1.56
  const height = 2.38
  const gold = mat(BRASS, 0.28, 0.85)
  const plinthMat = mat(NAVY, 0.5, 0.35)
  const glass = new MeshPhysicalMaterial({
    color: '#1e425c',
    roughness: 0.22,
    metalness: 0.08,
    clearcoat: 0.65,
    transparent: true,
    opacity: 0.86,
  })

  const plinth = new Mesh(new BoxGeometry(0.24, 0.16, depth + 0.18), plinthMat)
  plinth.position.set(x, 0.08, zCenter)
  group.add(shadowed(plinth))

  const panel = new Mesh(new BoxGeometry(0.06, height - 0.28, depth - 0.12), glass)
  panel.position.set(x, 0.16 + (height - 0.28) / 2, zCenter)
  group.add(shadowed(panel))

  // Art-deco gold border posts, header beam, and vertical mullions
  for (const dz of [-depth / 2, 0, depth / 2]) {
    const post = new Mesh(new BoxGeometry(0.11, height - 0.16, dz === 0 ? 0.05 : 0.11), gold)
    post.position.set(x, 0.16 + (height - 0.16) / 2, zCenter + dz)
    group.add(shadowed(post))
  }
  const topRail = new Mesh(new BoxGeometry(0.16, 0.12, depth + 0.16), gold)
  topRail.position.set(x, height + 0.04, zCenter)
  group.add(shadowed(topRail))

  const midRail = new Mesh(new BoxGeometry(0.1, 0.06, depth), gold)
  midRail.position.set(x, height * 0.52, zCenter)
  group.add(shadowed(midRail))

  const emblem = new Mesh(
    new SphereGeometry(0.14, 18, 14),
    new MeshStandardMaterial({ color: '#f5b93a', emissive: new Color('#b86812'), emissiveIntensity: 0.85, roughness: 0.3 }),
  )
  emblem.scale.set(0.5, 1.0, 1.0)
  emblem.position.set(x, height * 0.52, zCenter)
  group.add(emblem)

  addContactShadow(group, x, zCenter, 0.85, depth + 0.7, shadowTex)
  return group
}

function buildPodium(
  num: 1 | 2 | 3,
  x: number,
  z: number,
  podiumY: number,
  worldMouth: Vector3,
  shadowTex: CanvasTexture | null,
): Group {
  const group = new Group()
  group.name = 'moltmatch:podium'
  const accents: Record<1 | 2 | 3, string> = { 1: '#00c3ff', 2: '#f59e0b', 3: '#ff453a' }
  const accent = accents[num]
  const width = 0.86
  const depth = 0.44
  const frontZ = z + 0.54

  const bodyMat = mat(NAVY, 0.48, 0.25)
  const trimMat = mat(NAVY_TRIM, 0.4, 0.35)
  const brass = mat(BRASS, 0.28, 0.82)
  const chrome = mat(CHROME, 0.25, 0.85)

  const plinth = new Mesh(new BoxGeometry(width + 0.08, 0.06, depth + 0.08), mat('#0b1020', 0.5, 0.45))
  plinth.position.set(x, 0.03, frontZ)
  group.add(shadowed(plinth))

  const shaftH = Math.max(0.45, podiumY - 0.1)
  const shaft = new Mesh(new RoundedBoxGeometry(width - 0.08, shaftH, depth - 0.06, 4, 0.055), bodyMat)
  shaft.position.set(x, 0.06 + shaftH / 2, frontZ)
  group.add(shadowed(shaft))

  const topDeck = new Mesh(new RoundedBoxGeometry(width + 0.06, 0.06, depth + 0.08, 3, 0.022), trimMat)
  topDeck.position.set(x, podiumY - 0.01, frontZ)
  group.add(shadowed(topDeck))

  const neonStrip = new Mesh(
    new BoxGeometry(width + 0.07, 0.022, depth + 0.09),
    new MeshStandardMaterial({ color: accent, emissive: new Color(accent), emissiveIntensity: 0.85, roughness: 0.3 }),
  )
  neonStrip.position.set(x, podiumY - 0.045, frontZ)
  group.add(neonStrip)

  // Glowing front badge showing 1, 2, or 3
  const badgeTex = podiumBadgeTexture(num, accent)
  const badgeMat = badgeTex
    ? new MeshBasicMaterial({ map: badgeTex, toneMapped: false })
    : new MeshStandardMaterial({ color: accent, emissive: new Color(accent), emissiveIntensity: 0.5 })
  const badge = new Mesh(new CircleGeometry(0.208, 64), badgeMat)
  badge.position.set(x, Math.max(0.36, podiumY - 0.34), frontZ + (depth - 0.06) / 2 + 0.012)
  group.add(badge)
  const bezel = new Mesh(new TorusGeometry(0.207, 0.014, 12, 64), brass)
  bezel.position.copy(badge.position)
  group.add(shadowed(bezel))
  for (const side of [-1, 1]) {
    const fluting = new Mesh(new RoundedBoxGeometry(0.024, shaftH, 0.026, 2, 0.009), brass)
    fluting.position.set(x + side * 0.308, shaft.position.y, frontZ + 0.19)
    group.add(shadowed(fluting))
  }

  // Glossy red buzzer dome on top right corner of podium
  const buzzerBase = new Mesh(new CylinderGeometry(0.085, 0.095, 0.025, 18), brass)
  buzzerBase.position.set(x + 0.22, podiumY + 0.03, frontZ + 0.04)
  group.add(shadowed(buzzerBase))
  const buzzerDome = new Mesh(
    new SphereGeometry(0.07, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new MeshStandardMaterial({ color: '#ff3b30', emissive: new Color('#991610'), emissiveIntensity: 0.45, roughness: 0.2 }),
  )
  buzzerDome.position.set(x + 0.22, podiumY + 0.04, frontZ + 0.04)
  group.add(shadowed(buzzerDome))

  // Gooseneck mic angled cleanly toward the bachelor's mouth
  const base = new Vector3(x - 0.24, podiumY + 0.02, frontZ - 0.04)
  const elbow = new Vector3(x - 0.24, Math.max(podiumY + 0.1, worldMouth.y - 0.22), frontZ - 0.14)
  const tip = new Vector3(x - 0.19, Math.max(podiumY + 0.14, worldMouth.y - 0.18), worldMouth.z + 0.22)
  group.add(rod(base, elbow, 0.014, chrome))
  group.add(rod(elbow, tip, 0.012, brass))
  const micHead = new Mesh(new SphereGeometry(0.042, 12, 10), mat('#151820', 0.85, 0.15))
  micHead.position.copy(tip)
  group.add(shadowed(micHead))

  addContactShadow(group, x, frontZ, width + 0.55, depth + 0.65, shadowTex)
  return group
}

function buildMarquee(): Group {
  const group = new Group()
  group.name = 'moltmatch:marquee'
  const signW = 3.85
  const signH = 0.92
  const x = 0.18
  const y = 3.38
  const z = -1.25

  const cabinet = new Mesh(new BoxGeometry(signW + 0.18, signH + 0.16, 0.16), mat(NAVY, 0.4, 0.4))
  cabinet.position.set(x, y, z)
  cabinet.rotation.x = 0.06
  group.add(shadowed(cabinet))

  const bezel = new Mesh(new BoxGeometry(signW + 0.22, signH + 0.2, 0.12), mat(BRASS, 0.28, 0.85))
  bezel.position.set(x, y, z - 0.03)
  bezel.rotation.x = 0.06
  group.add(shadowed(bezel))

  const tex = marqueeTexture()
  const faceMat = tex
    ? new MeshBasicMaterial({ map: tex, toneMapped: false })
    : new MeshStandardMaterial({ color: '#f5b93a', emissive: new Color('#9e5210'), emissiveIntensity: 0.7 })
  const face = new Mesh(new PlaneGeometry(signW, signH), faceMat)
  face.position.set(x, y, z + 0.085)
  face.rotation.x = 0.06
  group.add(face)

  // Carry the sign back to the arch instead of ending the wires in mid-air.
  const rigMat = mat(DARK_METAL, 0.4, 0.75)
  for (const dx of [-signW * 0.38, signW * 0.38]) {
    group.add(rod(new Vector3(x + dx, y, z), new Vector3(x + dx, y, -3), 0.04, rigMat))
  }
  return group
}

function buildHostMic(x: number, z: number, mouthY: number): Group {
  const group = new Group()
  group.name = 'moltmatch:host-mic'
  const chrome = mat(CHROME, 0.25, 0.85)
  const dark = mat(DARK_METAL, 0.5, 0.65)
  const mx = x + 0.62
  const mz = z + 0.42

  const base = new Mesh(new CylinderGeometry(0.13, 0.15, 0.035, 20), dark)
  base.position.set(mx, 0.0175, mz)
  group.add(shadowed(base))

  const top = new Vector3(mx, Math.max(0.84, mouthY - 0.22), mz)
  group.add(rod(new Vector3(mx, 0.035, mz), top, 0.018, chrome))

  const head = new Vector3(x + 0.3, Math.max(0.86, mouthY - 0.18), z + 0.5)
  group.add(rod(top, head, 0.014, chrome))
  const capsule = new Mesh(new CylinderGeometry(0.032, 0.024, 0.15, 14), mat('#242834', 0.4, 0.6))
  capsule.position.copy(head)
  capsule.rotation.z = Math.PI / 3.4
  group.add(shadowed(capsule))
  return group
}

/**
 * Fits the MoltMatch game-show stage around the cast: elevates the `stool` questioner, places
 * the art-deco divider wall, fits 3 numbered buzzer podiums in front of `podium-1..3`, mounts
 * the overhead MOLTMATCH marquee, and adds a floor stand mic for an optional `host`.
 */
export function dressMoltmatch(members: DressMember[]): Group {
  const props = new Group()
  props.name = 'moltmatch:props'
  const shadowTex = softShadowTexture()

  const byMark = new Map<string, { member: DressMember; mouth: Vector3 }>()
  for (const member of members) {
    byMark.set(inferMark(member), { member, mouth: mouthAnchor(member) })
  }

  // Always show the signature divider wall + overhead marquee on the MoltMatch stage.
  props.add(buildDividerWall(shadowTex))
  props.add(buildMarquee())

  const stoolSpot = byMark.get('stool')
  if (stoolSpot) {
    stoolSpot.member.character.root.userData.seatY = 0.34
    const worldMouthY = stoolSpot.mouth.y + 0.34
    props.add(buildStool(stoolSpot.member.x, stoolSpot.member.z, worldMouthY, shadowTex))
  }

  const podiumMarks: Array<{ mark: 'podium-1' | 'podium-2' | 'podium-3'; num: 1 | 2 | 3 }> = [
    { mark: 'podium-1', num: 1 },
    { mark: 'podium-2', num: 2 },
    { mark: 'podium-3', num: 3 },
  ]
  const bachelors = podiumMarks.map((p) => byMark.get(p.mark)).filter((b): b is NonNullable<typeof b> => Boolean(b))
  const lowestMouth = bachelors.length ? Math.min(...bachelors.map((b) => b.mouth.y)) : 1.15
  const podiumY = Math.min(1.16, Math.max(0.68, lowestMouth - 0.24))

  for (const { mark, num } of podiumMarks) {
    const spot = byMark.get(mark)
    if (!spot) continue
    const excess = Math.max(0, spot.mouth.y - podiumY - 0.34)
    const seatY = -Math.min(0.26, excess)
    spot.member.character.root.userData.seatY = seatY
    const worldMouth = spot.mouth.clone().add(new Vector3(spot.member.x, seatY, spot.member.z))
    props.add(buildPodium(num, spot.member.x, spot.member.z, podiumY, worldMouth, shadowTex))
  }

  const hostSpot = byMark.get('host')
  if (hostSpot) {
    props.add(buildHostMic(hostSpot.member.x, hostSpot.member.z, hostSpot.mouth.y))
  }

  return props
}
