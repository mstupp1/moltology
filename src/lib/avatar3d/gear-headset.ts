/** Both headset designs use the ear seat and follow the wearer's cheek to the mic. */
import { CatmullRomCurve3, MeshPhysicalMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry } from 'three'
import { turned } from './gear-detail'
import { darker, felt, gloss, item, metal, type GearColours } from './gear-socket'
import type { Rig, SocketInfo } from './rig'

export function headset(socket: SocketInfo | undefined, c: GearColours | undefined, rig: Rig | undefined, compact: boolean) {
  return item('ears', (add) => {
    const dark = gloss(c ? darker(c.material, compact ? 0 : 0.35) : '#1c2430')
    const pad = felt(c ? darker(c.material, 0.62) : '#101822')
    const trim = metal(c?.trim ?? '#86a9bf', 0.34)
    const accent = c?.accent ?? (compact ? '#ffcf2e' : '#22d3ee')
    const light = new MeshPhysicalMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.68, roughness: 0.4 })
    const head = rig?.wear?.head
    const crown = rig?.sockets.get('head')
    const behind = Boolean(crown?.node.children.length || crown?.node.userData.occupied)
    const rise = socket?.rise && socket.radius ? socket.rise / socket.radius : 1
    // Reverse the arch when a hat occupies the crown. Curve the spring
    // and the pad together, with exposed adjusters by the ear cups.
    const arch = (radius: number, wire: number, inset: number, depth: number) => {
      const g = new TorusGeometry(radius, wire, 8, 40, Math.PI - 2 * inset).rotateZ(inset)
      g.scale(1, behind ? 1 : Math.max(0.55, rise + (compact ? 0.076 : 0.129)) / 1.08, depth)
      if (behind) g.rotateX(-Math.PI / 2 - 0.18)
      return g
    }
    add(arch(1.075, compact ? 0.029 : 0.044, 0, 1.39), trim)
    add(arch(1.066, compact ? 0.038 : 0.078, compact ? 0.89 : 0.47, 1.53), compact ? dark : pad)

    for (const side of [1, -1]) {
      const size = compact ? (side > 0 ? 0.68 : 0.45) : 1
      const cup = (g: BufferGeometry) => g.scale(size, size, size)
        .rotateZ(-side * Math.PI / 2).scale(1, 1.12, 1).translate(side * 0.998, 0, 0)
      const ring = (r: number, wire: number, height: number) =>
        cup(new TorusGeometry(r, wire, 8, 24).rotateX(Math.PI / 2).translate(0, height, 0))
      add(ring(0.229, 0.087, 0.008), pad)
      add(cup(turned([
        [0, 0.028], [0.253, 0.028], [0.289, 0.082], [0.282, 0.187],
        [0.234, 0.242], [0.163, 0.254], [0.136, 0.241], [0.11, 0.274], [0, 0.277],
      ], 28)), dark)
      add(ring(0.282, 0.017, 0.155), trim)
      add(ring(0.19, 0.024, 0.25), compact ? trim : light)
      // A machined dial on the gaming set, a single live indicator on the boom set.
      if (!compact || side > 0) {
        add(cup(turned([[0.085, 0.251], [0.092, 0.286], [0.076, 0.301], [0, 0.301]], 16)), trim)
        add(cup(new SphereGeometry(0.051, 12, 8).scale(1, 0.52, 1).translate(0, 0.302, 0)), light)
      }
      if (!compact) {
        const yoke = new CatmullRomCurve3([
          new Vector3(-0.274, 0.153, 0), new Vector3(-0.18, 0.165, 0.247),
          new Vector3(0, 0.135, 0.349), new Vector3(0.18, 0.165, 0.247), new Vector3(0.274, 0.153, 0),
        ])
        add(cup(new TubeGeometry(yoke, 18, 0.026, 6).rotateY(Math.PI / 2)), trim)
      }
    }
    const mic = new Vector3(0.56, -0.4, 1.04)
    if (socket?.at && head) {
      const point = head.loft.point(head.loft.sAt(head.mouthY + 0.019), compact ? 1.031 : 0.944)
      mic.copy(point).sub(socket.at).divideScalar(socket.radius)
      mic.z += compact ? 0.165 : 0.194
    }
    const arm = new CatmullRomCurve3([
      new Vector3(compact ? 1.109 : 1.177, -0.074, 0.121),
      new Vector3(1.114, mic.y * 0.68, mic.z * 0.59),
      new Vector3(0.899, mic.y - 0.022, mic.z * 0.922), mic,
    ])
    add(new TubeGeometry(arm, 20, compact ? 0.019 : 0.027, 8), trim)
    const mount = (g: BufferGeometry) => {
      const size = compact ? 0.82 : 1
      return g.scale(size, size, size).rotateZ(-Math.PI / 2).rotateY(0.24).translate(mic.x, mic.y, mic.z)
    }
    add(mount(turned([[0, -0.151], [0.066, -0.129], [0.091, -0.072], [0.098, 0.022], [0.089, 0.064], [0.057, 0.085], [0, 0.085]], 18)), pad)
    add(mount(turned([[0.086, 0.058], [0.084, 0.091], [0.064, 0.137], [0.042, 0.156], [0.021, 0.156]], 16)), dark)
    add(mount(new TorusGeometry(0.089, 0.013, 6, 16).rotateX(Math.PI / 2).translate(0, 0.063, 0)), light)
  })
}
