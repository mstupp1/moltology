/** Small fittings shared by garments, tools and headwear. All are centred on the local origin. */
import { LatheGeometry, TorusGeometry, Vector2 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** A turned profile in (radius, height) order. Put the join at the back. */
export const turned = (profile: [number, number][], segments = 32) =>
  new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments, Math.PI)

/** A rounded panel with independent corner radius and depth. */
export function panel(w: number, h: number, d: number, r: number, segments = 2) {
  const thick = Math.max(2 * r, d)
  return new RoundedBoxGeometry(w, h, thick, segments, r).scale(1, 1, d / thick)
}

/** A continuous rolled frame in the XY plane. Width and height are to the
 * centre of the rail. Each corner has two tangent ends joined by a straight. */
export function roundedFrame(w: number, h: number, radius: number, rail: number, depth = rail) {
  const steps = 4
  const cols = (steps + 1) * 4
  const geo = new TorusGeometry(1, rail, 8, cols)
  const { position, normal } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    const col = (i % (cols + 1)) % cols
    const q = Math.floor(col / (steps + 1))
    const a = (q + (col % (steps + 1)) / steps) * Math.PI / 2
    const x = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - radius)
    const y = (q < 2 ? 1 : -1) * (h / 2 - radius)
    const b = Math.floor(i / (cols + 1)) * Math.PI / 4
    const r = radius + rail * Math.cos(b)
    position.setXYZ(i, x + r * Math.cos(a), y + r * Math.sin(a), depth * Math.sin(b))
    normal.setXYZ(i, Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), rail / depth * Math.sin(b))
  }
  geo.normalizeNormals()
  return geo
}

/** Three continuous bands on a curved feather. The front and back share
 * the same colours, and the narrow quill stands proud of both faces. */
export function tailFeather(length: number, width: number) {
  const section = (rows: [number, number][]) => {
    const g = turned(rows, 12)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const t = p.getY(i)
      const z = (p.getZ(i) * 0.18 + 0.22 * x * x - 0.54 * t * t) * width
      p.setXYZ(i, x * width, (t - 0.072 * x * x) * length, z)
    }
    g.computeVertexNormals()
    return g
  }
  const vane = section([[0, 0], [0.32, 0.12], [0.6, 0.33], [0.86, 0.55], [0.97, 0.68]])
  const band = section([[0.97, 0.68], [1, 0.78], [0.996, 0.843]])
  const tip = section([[0.996, 0.843], [0.92, 0.915], [0.69, 0.969], [0.33, 0.993], [0, 1]])
  const shaft = section([[0, 0], [0.103, 0.1], [0.08, 0.4], [0.051, 0.7], [0, 0.93]])
  const p = shaft.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / length
    p.setZ(i, 12 * (p.getZ(i) + 0.54 * t * t * width) - 0.54 * t * t * width)
  }
  shaft.computeVertexNormals()
  return { vane, band, tip, shaft }
}
