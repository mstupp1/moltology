import { VERTEX_FLOATS, type ShellMesh } from './model'
import { vertexArray, type Program } from './gl'

/** Interleaved layout of the shell mesh: position, normal, [order, along, rim, open], [flex, material]. */
const MESH_LAYOUT = [3, 3, 4, 2] as const

/** What the shell looks like in one frame. Anything left out is at rest. */
export interface ShellLook {
  rotation: Float32Array
  /** Half size of the drawn box, in shell radii. */
  extent: readonly [number, number]
  time: number
  /** 0 nothing grown, 1 whole; past 1.3 the growing edge stops glowing. */
  front: number
  fresh?: number
  flash?: number
  sweep?: number
  detail?: boolean
  /** 0 whole, 1 dissolved, as this shell gives way to the other one. */
  dissolved?: number
}

export const MODE = { solid: 0, husk: 1, outline: 2 } as const

/** Head toward the viewer, seen from a little above. Column-major, y up. */
export function rotation(yaw: number, pitch: number, roll: number, out = new Float32Array(9)): Float32Array {
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)]
  const row = [
    [cy, 0, sy],
    [sp * sy, cp, -sp * cy],
    [-cp * sy, sp, cp * cy],
  ]
  for (let c = 0; c < 3; c++) {
    out[c * 3] = cr * row[0][c] - sr * row[1][c]
    out[c * 3 + 1] = sr * row[0][c] + cr * row[1][c]
    out[c * 3 + 2] = row[2][c]
  }
  return out
}

/** Draws the shell mesh; shared by the hero and the small companion. */
export function createShellPass(gl: WebGL2RenderingContext, program: Program, mesh: ShellMesh) {
  if (mesh.vertices.length / VERTEX_FLOATS !== mesh.vertexCount) throw new Error('Unexpected shell mesh layout')
  const vao = vertexArray(gl, mesh.vertices, MESH_LAYOUT, mesh.indices)
  const { u } = program
  return {
    draw(look: ShellLook, mode: number = MODE.solid, lift = 0, gone = 0): void {
      program.use()
      gl.uniformMatrix3fv(u.uRot, false, look.rotation)
      gl.uniform2f(u.uExtent, look.extent[0], look.extent[1])
      gl.uniform1f(u.uTime, look.time)
      gl.uniform1f(u.uFront, look.front)
      gl.uniform1f(u.uFresh, look.fresh ?? 0)
      gl.uniform1f(u.uFlash, look.flash ?? 0)
      gl.uniform1f(u.uSweep, look.sweep ?? -9)
      gl.uniform1f(u.uDetail, look.detail === false ? 0 : 1)
      gl.uniform1f(u.uMode, mode)
      gl.uniform1f(u.uLift, lift)
      gl.uniform1f(u.uGone, mode === MODE.solid ? (look.dissolved ?? 0) : gone)
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(mode === MODE.solid)
      gl.bindVertexArray(vao)
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0)
      gl.depthMask(true)
      gl.disable(gl.DEPTH_TEST)
    },
  }
}
