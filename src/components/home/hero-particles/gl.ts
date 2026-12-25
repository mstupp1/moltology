/** The few WebGL 2 helpers the homepage shell needs, so it can do without a 3D library. */

export interface Program {
  use: () => void
  /** Uniform locations by name; unused names are null, which WebGL ignores. */
  u: Record<string, WebGLUniformLocation | null>
}

/**
 * Compiles every program at once and resolves when the driver is done. Where the browser can
 * compile in parallel this never blocks the page; elsewhere it checks once, like normal.
 * Resolves null if any shader fails.
 */
export async function compilePrograms<K extends string>(
  gl: WebGL2RenderingContext,
  sources: Record<K, readonly [vertex: string, fragment: string]>,
  attributes: readonly string[],
): Promise<Record<K, Program> | null> {
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const linked = (Object.entries(sources) as [K, readonly [string, string]][]).map(([name, [vertex, fragment]]) => {
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)
      if (!shader || !program) continue
      gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      // Freed with the program.
      gl.deleteShader(shader)
    }
    if (program) {
      attributes.forEach((attribute, i) => gl.bindAttribLocation(program, i, attribute))
      gl.linkProgram(program)
    }
    return { name, program }
  })
  if (parallel) {
    while (!gl.isContextLost() && linked.some(({ program }) => program && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
      await new Promise((resolve) => setTimeout(resolve, 16))
    }
  }
  const out = {} as Record<K, Program>
  for (const { name, program } of linked) {
    if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (import.meta.env.DEV && program && !gl.isContextLost()) {
        const logs = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s)).filter(Boolean)
        console.warn(`[hero] ${name}: ${gl.getProgramInfoLog(program)} ${logs.join('\n')}`)
      }
      return null
    }
    const u: Program['u'] = {}
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i)
      if (info) u[info.name] = gl.getUniformLocation(program, info.name)
    }
    out[name] = { use: () => gl.useProgram(program), u }
  }
  return out
}

export function floatBuffer(gl: WebGL2RenderingContext, data: Float32Array): WebGLBuffer | null {
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  return buffer
}

/** A vertex array whose attributes may read from different buffers. Offsets and stride in floats. */
export function attributeArray(
  gl: WebGL2RenderingContext,
  main: WebGLBuffer | null,
  stride: number,
  attributes: readonly { size: number; offset: number; buffer?: WebGLBuffer | null }[],
): WebGLVertexArrayObject | null {
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  attributes.forEach(({ size, offset, buffer = main }, i) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset * 4)
  })
  gl.bindVertexArray(null)
  return vao
}

/** A vertex array over one interleaved float buffer. `sizes[i]` is the width of attribute `i`. */
export function vertexArray(gl: WebGL2RenderingContext, data: Float32Array, sizes: readonly number[], indices?: Uint16Array): WebGLVertexArrayObject | null {
  const stride = sizes.reduce((a, b) => a + b, 0)
  let offset = 0
  const vao = attributeArray(gl, floatBuffer(gl, data), stride, sizes.map((size) => ({ size, offset: (offset += size) - size })))
  gl.bindVertexArray(vao)
  if (indices) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
  }
  gl.bindVertexArray(null)
  return vao
}

/** A texture that can be drawn into, with an optional multisampled twin, depth-tested unless told otherwise. */
export class Target {
  width = 0
  height = 0
  readonly texture: WebGLTexture | null
  private readonly resolved: WebGLFramebuffer | null
  private readonly multi: WebGLFramebuffer | null = null
  private readonly color: WebGLRenderbuffer | null = null
  private readonly depth: WebGLRenderbuffer | null = null
  private readonly samples: number

  constructor(private readonly gl: WebGL2RenderingContext, multisampled = false, private readonly deep = multisampled) {
    this.texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
    this.resolved = gl.createFramebuffer()
    this.samples = multisampled ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number) : 0
    if (multisampled) {
      this.multi = gl.createFramebuffer()
      this.color = gl.createRenderbuffer()
      if (deep) this.depth = gl.createRenderbuffer()
    }
  }

  resize(width: number, height: number): void {
    const { gl } = this
    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.resolved)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0)
    if (!this.multi) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.multi)
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.color)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA8, w, h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.color)
    if (!this.deep) return
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth)
  }

  /** Makes this the drawing target and clears it. */
  begin(): void {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.multi ?? this.resolved)
    gl.viewport(0, 0, this.width, this.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(this.deep ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT)
  }

  /** Resolves the multisampled image into the texture. */
  end(): void {
    const { gl } = this
    if (!this.multi) return
    // The depth is never read back, so tile-based phone GPUs can skip storing it.
    if (this.deep) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT])
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.multi)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolved)
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0])
  }

  /** Copies a smaller version into another target. */
  shrinkInto(other: Target): void {
    const { gl } = this
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.resolved)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, other.resolved)
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, other.width, other.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
  }
}
