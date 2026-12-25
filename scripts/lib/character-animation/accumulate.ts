/**
 * Averages several drawings of the stage into one finished frame, in the browser. Each drawing is
 * the picture a moment later, through a slightly different point of the lens: together they give
 * motion blur, smooth edges and a soft background, as a film camera's open shutter does.
 */

import type { PictureStyle } from '../../../src/lib/avatar3d/scripted'

/** Evenly scattered points in the unit square (Halton 2, 3), the same on every render. */
export function scatter(k: number): { x: number; y: number } {
  const radical = (base: number) => {
    let f = 1
    let r = 0
    for (let i = k + 1; i > 0; i = Math.floor(i / base)) {
      f /= base
      r += f * (i % base)
    }
    return r
  }
  return { x: radical(2), y: radical(3) }
}

/** Where sample `k` of `count` goes through the lens: a point on the unit disc, spread evenly. */
export function lensPoint(k: number, count: number): { x: number; y: number } {
  const r = Math.sqrt((k + 0.5) / count)
  // Visit the disc out of order, or blur from movement and from the lens would line up into streaks.
  const a = ((k * 5 + 2) % count) * 2.399963 + 0.6
  return { x: r * Math.cos(a), y: r * Math.sin(a) }
}

const VERTEX = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`

// Light adds up in linear values, not in the encoded ones a canvas holds.
const ADD = `#version 300 es
precision highp float;
uniform sampler2D map; uniform float share; in vec2 uv; out vec4 colour;
void main() {
  vec4 c = texture(map, uv);
  vec3 s = c.a > 0.0 ? min(c.rgb / c.a, 1.0) : vec3(0.0);
  vec3 l = mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(0.04045, s));
  colour = vec4(l * c.a, c.a) * share;
}`
/** Picture styles by number, as the finishing shader knows them. */
const STYLES: Record<PictureStyle, number> = { natural: 0, 'stop-motion': 1, storybook: 2, comic: 3, noir: 4, vhs: 5 }

// The last pass: back to encoded values, and the picture style. `unit` is one pixel of a 1080-wide
// frame, so a small preview has the same look as the finished film.
const FINISH = `#version 300 es
precision highp float;
uniform sampler2D map; uniform vec2 size; uniform float unit; uniform float time; uniform int style;
in vec2 uv; out vec4 colour;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float grey(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 at(vec2 p) {
  vec4 c = texture(map, p);
  vec3 l = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  return vec4(mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l)), c.a);
}
vec4 near(vec2 p, vec2 pixels) { return at(p + pixels * unit / size); }
vec3 saturate(vec3 c, float k) { return mix(vec3(grey(c)), c, k); }
/** The calmest of four corners round the pixel: flat dabs of colour that keep their edges. */
vec3 dab(vec2 p, float reach) {
  vec3 best = vec3(0.0); float calm = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 way = vec2(q % 2 == 0 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0);
    vec3 m = vec3(0.0), v = vec3(0.0);
    for (int i = 0; i < 5; i++) for (int j = 0; j < 5; j++) {
      vec3 c = near(p, way * vec2(float(i), float(j)) * reach / 4.0).rgb;
      m += c; v += c * c;
    }
    m /= 25.0; v = abs(v / 25.0 - m * m);
    float spread = v.r + v.g + v.b;
    if (spread < calm) { calm = spread; best = m; }
  }
  return best;
}
float edge(vec2 p, float reach) {
  vec3 l = near(p, vec2(-reach, 0.0)).rgb, r = near(p, vec2(reach, 0.0)).rgb;
  vec3 d = near(p, vec2(0.0, -reach)).rgb, u = near(p, vec2(0.0, reach)).rgb;
  return length(r - l) + length(u - d);
}
float vignette(vec2 p, float k) { vec2 q = p - 0.5; return 1.0 - k * smoothstep(0.12, 0.5, dot(q, q)); }
void main() {
  vec2 pixel = gl_FragCoord.xy / unit;
  vec4 c = at(uv);
  vec3 s = c.rgb;
  if (style == 1) {
    // A lamp on a table: a touch warmer, and never quite the same brightness from one pose to the next.
    s = pow(s, vec3(0.97, 1.0, 1.05)) * (1.0 + 0.022 * (hash(vec3(floor(time * 15.0), 3.0, 7.0)) - 0.5));
    s *= vignette(uv, 0.3);
  } else if (style == 2) {
    s = dab(uv, 8.0);
    float line = smoothstep(0.35, 0.9, edge(uv, 1.6));
    s = saturate(s, 1.12) * (1.0 - 0.28 * line);
    // Paper, still under a moving picture.
    float paper = hash(vec3(floor(pixel / 2.0), 1.0)) * 0.6 + hash(vec3(floor(pixel / 5.0), 2.0)) * 0.4;
    s = mix(s, vec3(1.0, 0.97, 0.9), 0.06) + (paper - 0.5) * 0.045;
  } else if (style == 3) {
    vec3 flat_ = dab(uv, 5.0);
    float g = grey(flat_);
    float steps = floor(pow(g, 0.8) * 5.0 + 0.5) / 5.0;
    flat_ *= pow(max(steps, 0.05), 1.25) / max(g, 0.05);
    flat_ = saturate(clamp(flat_, 0.0, 1.0), 1.35);
    // Printed dots, at 45 degrees, growing into the shadows.
    vec2 grid = mat2(0.7071, -0.7071, 0.7071, 0.7071) * pixel / 9.0;
    float dot_ = length(fract(grid) - 0.5);
    float ink = clamp(1.0 - g * 1.7, 0.0, 0.72);
    flat_ *= 1.0 - 0.38 * (1.0 - smoothstep(ink * 0.62 - 0.08, ink * 0.62 + 0.08, dot_)) * step(0.02, ink);
    float line = smoothstep(0.42, 0.72, edge(uv, 2.0));
    s = mix(flat_, vec3(0.05, 0.04, 0.09), line * 0.92);
  } else if (style == 4) {
    float g = dot(s, vec3(0.34, 0.5, 0.16));
    g = smoothstep(0.04, 0.86, g);
    g = mix(g, g * g * (3.0 - 2.0 * g), 0.5) * vignette(uv, 0.75);
    g += (hash(vec3(floor(pixel / 1.6), floor(time * 24.0))) - 0.5) * 0.1 * (1.0 - 0.5 * g);
    s = vec3(g) * vec3(1.0, 0.985, 0.955);
  } else if (style == 5) {
    float row = floor(pixel.y / 3.0);
    float wobble = (hash(vec3(row, floor(time * 30.0), 1.0)) - 0.5) * 1.6;
    // A torn band of tracking noise wanders up the picture now and then.
    float band = smoothstep(0.018, 0.0, abs(uv.y - fract(time * 0.13))) * step(0.55, hash(vec3(floor(time * 0.8), 5.0, 2.0)));
    wobble += band * 26.0 * (hash(vec3(row, floor(time * 30.0), 9.0)) - 0.3);
    vec2 p = uv + vec2(wobble * unit / size.x, 0.0);
    // Sharp in brightness, smeared in colour.
    vec3 sharp = (near(p, vec2(-1.5, 0.0)).rgb + at(p).rgb * 2.0 + near(p, vec2(1.5, 0.0)).rgb) / 4.0;
    vec3 smear = vec3(0.0);
    for (int i = -4; i <= 4; i++) smear += near(p, vec2(float(i) * 3.0 - 6.0, 0.0)).rgb;
    smear /= 9.0;
    s = saturate(smear, 1.25) + (grey(sharp) - grey(smear));
    s = mix(vec3(0.055, 0.05, 0.07), vec3(0.97, 0.96, 0.93), s);
    s *= 0.955 + 0.045 * sin(pixel.y * 2.0944);
    s += (hash(vec3(floor(pixel / vec2(3.0, 1.5)), floor(time * 30.0))) - 0.5) * (0.055 + band * 0.4);
  }
  // Less than one 8-bit step of noise keeps dark gradients from banding.
  s += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = vec4(clamp(s, 0.0, 1.0) * c.a, c.a);
}`

export interface Accumulator {
  canvas: HTMLCanvasElement
  /** Start a new frame of `count` drawings. */
  begin: (count: number) => void
  add: (source: HTMLCanvasElement) => void
  /** Write the average to `canvas` in a picture style; `time` moves its grain and flicker. */
  finish: (style?: PictureStyle, time?: number) => void
}

export function accumulator(width: number, height: number): Accumulator {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false })
  if (!gl || !gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear')) throw new Error('This browser cannot average frames (needs WebGL 2 with float buffers)')
  const program = (fragment: string) => {
    const p = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, source)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader failed')
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, 'p')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'shader link failed')
    return p
  }
  const add = program(ADD)
  const finish = program(FINISH)
  const share = gl.getUniformLocation(add, 'share')
  const [size, unit, clock, style] = ['size', 'unit', 'time', 'style'].map((name) => gl.getUniformLocation(finish, name))
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const texture = (filter: number) => {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, filter)
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
    return t
  }
  const source = texture(gl.LINEAR)
  const sum = texture(gl.LINEAR)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height)
  const target = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0)
  gl.viewport(0, 0, width, height)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.blendFunc(gl.ONE, gl.ONE)
  let count = 1
  return {
    canvas,
    begin(n) {
      count = n
      gl.bindFramebuffer(gl.FRAMEBUFFER, target)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
    },
    add(from) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target)
      gl.bindTexture(gl.TEXTURE_2D, source)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from)
      gl.useProgram(add)
      gl.uniform1f(share, 1 / count)
      gl.enable(gl.BLEND)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    finish(look = 'natural', time = 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.disable(gl.BLEND)
      gl.bindTexture(gl.TEXTURE_2D, sum)
      gl.useProgram(finish)
      gl.uniform2f(size, width, height)
      gl.uniform1f(unit, Math.min(width, height) / 1080)
      gl.uniform1f(clock, time)
      gl.uniform1i(style, STYLES[look])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}
