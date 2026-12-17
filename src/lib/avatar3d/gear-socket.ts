/** Socket-mounted gear shares materials, batching and a fitted seat above the brows. */
import { BufferGeometry, Color, Group, Mesh, MeshPhysicalMaterial, type Material, type Quaternion } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { workedSurface } from './materials'
import type { Rig } from './rig'

export interface GearItem {
  meshes: Mesh[]
  /** Props have one pivot between the fingers. Adjust it after the wrist turns. */
  grip?: { bone: string; model: Group; update: (orientation: Quaternion) => void }
  dispose: () => void
}

export interface SocketGear extends GearItem {
  socket: string
  node: Group
}

/** Colours a hat takes from its catalog entry. Left out, each hat uses its own. */
export interface GearColours {
  key?: string
  material: string
  trim: string
  accent: string
}

export function item(socket: string, build: (add: (geo: Mesh['geometry'], material: Material) => Mesh) => void): SocketGear {
  const node = new Group()
  const owned = new Set<Material>()
  const parts: Mesh[] = []
  build((geometry, material) => {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    node.add(mesh)
    owned.add(material)
    parts.push(mesh)
    return mesh
  })
  // Socket parts are authored in the same local space. Opaque parts
  // with the same finish can share a draw, including custom sweeps
  // without UVs. Keep lenses and special render passes separate.
  const batches = new Map<Material, Mesh[]>()
  const sweeps = new Map<Material, Mesh[]>()
  for (const mesh of parts) {
    const { material, geometry } = mesh
    if (Array.isArray(material) || material.transparent || !mesh.castShadow || !mesh.receiveShadow || mesh.renderOrder) continue
    if (!geometry.index || !geometry.attributes.normal || Object.keys(geometry.attributes).length !== (geometry.attributes.uv ? 3 : 2)) continue
    const group = geometry.attributes.uv ? batches : sweeps
    const batch = group.get(material) ?? []
    batch.push(mesh)
    group.set(material, batch)
  }
  for (const batch of [...batches.values(), ...sweeps.values()]) {
    if (batch.length < 2) continue
    const merged = mergeGeometries(batch.map((m) => m.geometry))
    if (!merged) continue
    batch[0].geometry = merged
    for (const mesh of batch.slice(1)) mesh.removeFromParent()
  }
  return {
    socket,
    node,
    meshes: parts.filter((part) => part.parent === node),
    dispose: () => {
      node.removeFromParent()
      for (const mesh of node.children) if (mesh instanceof Mesh) mesh.geometry.dispose()
      for (const material of owned) material.dispose()
    },
  }
}

export const metal = (color: string, roughness = 0.24) => workedSurface(new MeshPhysicalMaterial({ color: new Color(color), metalness: 1, roughness, clearcoat: 0.3 }), 'metal')
export const gloss = (color: string) => new MeshPhysicalMaterial({ color: new Color(color), roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 })
export const darker = (hex: string, by: number) => `#${new Color(hex).multiplyScalar(1 - by).getHexString()}`
/** Felt and feathers: matte, with a faint sheen in its own colour so dark cloth stays dark. */
export const felt = (color: string) => workedSurface(new MeshPhysicalMaterial({ color: new Color(color), roughness: 0.95, sheen: 0.5, sheenRoughness: 0.8, sheenColor: new Color(color).lerp(new Color('#ffffff'), 0.35) }), 'cloth')
export const cloth = (color: string) => workedSurface(new MeshPhysicalMaterial({ color: new Color(color), roughness: 0.9, sheen: 1, sheenRoughness: 0.8, sheenColor: new Color('#ffffff') }), 'cloth')

/** The brow can sit above the hat socket, especially on short lobster heads.
 * Roll the front up over it, keeping the back seated against the shell. */
export function brimFit(rig?: Rig) {
  const seat = rig?.sockets.get('head')
  const brow = rig?.restWorldOf('browL').position
  const head = rig?.wear?.head
  // The crab socket has a fixed radius even on broader shells. Raise the band
  // just enough to keep its rolled lower edge above the shell at the sides.
  const seatWidth = seat?.at && head ? head.loft.key(head.loft.sAt(seat.at.y)).r / seat.radius : 1
  const liftAtSeat = Math.max(0, seatWidth - 1) * 0.26
  const rise = seat?.at && brow ? (brow.y - seat.at.y) / seat.radius : 0
  return (geo: BufferGeometry) => {
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const z = p.getZ(i)
      const t = Math.min(1, Math.max(0, (z + 0.35) / 1.2))
      const front = t * t * (3 - 2 * t)
      const lift = (liftAtSeat + Math.max(0, rise + 0.21 - liftAtSeat) * front) * Math.min(1, Math.max(0, 1 - y / 0.95))
      p.setY(i, y + lift)
    }
    geo.computeVertexNormals()
    return geo
  }
}
