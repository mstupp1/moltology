/**
 * Shaders for the homepage hero. All motion is worked out here from the clock, so the page's
 * main thread only sets a few uniforms per frame. Colours are premultiplied; light that should
 * add to the page is written with zero alpha.
 */

/** Distance from the camera to the shell's centre, in shell radii. */
export const CAMERA = 3.6

/** Vertex attribute names by location, shared by every program. */
export const ATTRIBUTES = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'] as const

const NOISE = `
float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
`

const POSE = `
uniform mat3 uRot;
uniform vec2 uExtent;   // half size of the drawn box, in shell radii
uniform float uTime;
const float CAMERA = ${CAMERA.toFixed(2)};
// Living movement: thin parts sway in the current, and the tail curls and relaxes.
vec3 sway(vec3 p, float flex, float along) {
  float t = uTime * 0.8;
  p += flex * vec3(0.022 * sin(t + p.x * 2.1 + p.z * 4.0), 0.034 * sin(t * 1.15 + p.x * 2.6 + p.z * 1.7), 0.03 * cos(t * 0.9 + p.y * 3.0 + p.z));
  float tail = smoothstep(0.42, 1.0, along);
  p.xy += tail * tail * sin(t * 0.7) * vec2(-0.05, -0.022);
  return p;
}
vec4 project(vec3 v) {
  float w = CAMERA - v.z;
  // Near and far planes sit 1.8 radii either side of the shell.
  const float n = CAMERA - 1.8;
  const float f = CAMERA + 1.8;
  return vec4(v.xy * CAMERA / uExtent, ((f + n) * w - 2.0 * f * n) / (f - n), w);
}
`

export const SHELL_VERTEX = `
in vec3 a0;  // position
in vec3 a1;  // normal
in vec4 a2;  // order, along, rim, open
in vec2 a3;  // flex, material
${POSE}
uniform float uLift;     // husk only: 0..1 as it leaves
out vec3 vObj;
out vec3 vPos;
out vec3 vNormal;
out vec4 vInfo;
out float vMat;
void main() {
  vec3 p = sway(a0, a3.x, a2.y);
  p += a1 * 0.005 * smoothstep(0.0, 0.25, uLift);
  vec3 v = uRot * p;
  v += uLift * vec3(-0.12, 0.52, 0.12);
  vObj = a0;
  vPos = v;
  vNormal = uRot * a1;
  vInfo = a2;
  vMat = a3.y;
  gl_Position = project(v);
}
`

export const SHELL_FRAGMENT = `
in vec3 vObj;
in vec3 vPos;
in vec3 vNormal;
in vec4 vInfo;
in float vMat;
uniform float uFront;    // growth front, 0 none .. 1 whole
uniform float uFresh;    // 1 just molted and soft, 0 hardened
uniform float uFlash;
uniform float uSweep;    // position of the warm light running head to tail
uniform float uTime;
uniform float uMode;     // 0 solid, 1 husk, 2 outline of what is still to grow
uniform float uGone;     // how much has dissolved, head first
uniform float uDetail;
out vec4 outColor;
${NOISE}
// The hero's night, as the shell sees it: dark sea below, a lit horizon, sky and the moon above.
vec3 night(vec3 r) {
  vec3 sky = mix(vec3(0.05, 0.13, 0.2), vec3(0.012, 0.022, 0.05), smoothstep(0.0, 0.75, r.y));
  vec3 sea = mix(vec3(0.02, 0.1, 0.14), vec3(0.004, 0.014, 0.024), smoothstep(0.0, 0.8, -r.y));
  vec3 c = mix(sea, sky, smoothstep(-0.06, 0.06, r.y));
  c += vec3(0.09, 0.36, 0.48) * exp(-abs(r.y + 0.03) * 8.0);
  float m = max(dot(r, normalize(vec3(0.5, 0.66, 0.56))), 0.0);
  c += vec3(0.75, 0.88, 1.0) * (pow(m, 9.0) * 0.22 + pow(m, 260.0) * 5.0);
  return c;
}
void main() {
  float order = vInfo.x;
  float rim = vInfo.z;
  float open = vInfo.w;
  vec3 V = normalize(vec3(0.0, 0.0, ${CAMERA.toFixed(2)}) - vPos);
  vec3 N = normalize(vNormal);
  bool inside = dot(N, V) < 0.0;
  if (inside) N = -N;
  float grain = noise3(vObj * 26.0);
  float facing = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - facing, 3.0);

  if (uMode > 1.5) {
    // Still to grow: a faint glass outline.
    if (order + (grain - 0.5) * 0.07 < uFront) discard;
    outColor = vec4(vec3(0.3, 0.55, 0.65) * (fresnel * 0.5 + rim * 0.14), 0.0);
    return;
  }
  if (uMode > 0.5) {
    // The husk: dry, thin and see-through, crumbling from the head.
    float left = order * 0.6 + grain * 0.4 - uGone * 1.1;
    if (left < 0.0) discard;
    float ember = exp(-left * 26.0) * step(0.01, uGone);
    float thin = 0.045 + 0.42 * fresnel + 0.24 * rim;
    vec3 c = mix(vec3(0.42, 0.6, 0.68), vec3(1.0, 0.62, 0.42), ember) * (thin + ember * 0.7);
    outColor = vec4(c * 0.8, thin * 0.28) * (1.0 - smoothstep(0.7, 1.0, uGone));
    return;
  }

  // Growth: the plate edge is ragged and hot, then cools behind the front.
  float grown = uFront - order - (grain - 0.5) * 0.09;
  if (grown < 0.0) discard;
  float heat = exp(-grown * 24.0) * step(uFront, 1.3);
  if (uGone > 0.0) {
    // Giving way to the other shape: the same ragged ember edge, eating it from the head back.
    float left = order * 0.8 + grain * 0.2 - uGone * 1.05;
    if (left < 0.0) discard;
    heat = max(heat, exp(-left * 26.0));
  }

  bool eye = vMat > 1.5;
  float soft = step(0.5, vMat) * (1.0 - step(1.5, vMat));
  float pores = noise3(vObj * 62.0);
  if (uDetail > 0.5 && !eye) {
    // Fine pits and bumps across the plates.
    vec3 q = vObj * 62.0;
    vec3 g = vec3(noise3(q + vec3(0.35, 0, 0)), noise3(q + vec3(0, 0.35, 0)), noise3(q + vec3(0, 0, 0.35))) - pores;
    N = normalize(N - g * 0.34 * (1.0 - rim));
  }

  // Living lobsters are deep blue; the coral shows where the shell is thin, at edges and joints.
  float mottle = noise3(vObj * 7.0);
  vec3 blue = mix(vec3(0.003, 0.016, 0.03), vec3(0.012, 0.085, 0.115), smoothstep(0.25, 0.8, mottle) * (0.65 + 0.5 * pores));
  // Pale flecks along the back, like a real carapace.
  blue += vec3(0.05, 0.12, 0.13) * smoothstep(0.74, 0.88, noise3(vObj * 52.0)) * smoothstep(-0.1, 0.7, vNormal.y);
  vec3 coral = vec3(0.5, 0.075, 0.035);
  vec3 base = mix(blue, coral, clamp(rim * 0.7 + soft * 0.35, 0.0, 0.9));
  // Just molted, it is soft and pearly before it darkens and sets.
  base = mix(base, vec3(0.04, 0.16, 0.21) + vec3(0.1, 0.02, 0.0) * rim, uFresh * (1.0 - rim * 0.6) * (1.0 - soft));
  if (inside) base *= 0.25;
  if (eye) base = vec3(0.004);
  float gloss = eye ? 0.12 : mix(0.26, 0.46, pores) + 0.1 * uFresh;

  // Moon as the key light, its light from behind along the back, and the sea's glow from below.
  vec3 moon = normalize(vec3(0.5, 0.66, 0.56));
  vec3 H = normalize(moon + V);
  float a = gloss * gloss;
  float nh = max(dot(N, H), 0.0);
  float d = nh * nh * (a * a - 1.0) + 1.0;
  float spec = a * a / (3.1416 * d * d) * 0.25 / max(0.25, facing);
  float diffuse = max(dot(N, moon), 0.0);
  float back = max(dot(N, normalize(vec3(0.62, 0.45, -0.64))), 0.0);
  float below = max(-N.y * 0.8 + N.z * 0.2, 0.0);
  float shade = inside ? open * 0.3 : open;
  vec3 c = base * (diffuse * diffuse * vec3(3.0, 3.3, 3.6) + below * vec3(0.15, 1.3, 1.7) + vec3(0.16, 0.26, 0.34)) * shade;
  c += vec3(0.8, 0.92, 1.0) * min(spec, 5.0) * diffuse * 0.42 * shade;
  c += vec3(0.4, 0.72, 0.95) * back * (0.03 + 1.5 * fresnel) * shade;
  c += vec3(0.02, 0.3, 0.4) * below * fresnel * 1.5 * shade;
  vec3 R = reflect(-V, N);
  float f0 = eye ? 0.1 : 0.05;
  c += night(R) * (f0 + (1.0 - f0) * fresnel) * mix(1.1, 0.6, gloss) * (1.0 + 0.6 * uFresh) * shade;

  // Warmth under the shell, glowing through the seams with a slow pulse.
  float beat = 0.72 + 0.28 * sin(uTime * 1.1 - vInfo.y * 5.0);
  float seam = (1.0 - smoothstep(0.25, 0.75, open)) * (1.0 - step(0.5, vMat)) * (inside ? 0.25 : 1.0);
  c += vec3(1.0, 0.3, 0.14) * (seam * 0.3 * beat + soft * 0.045 * beat + rim * 0.05 * beat) * (1.0 + 1.6 * uFresh);
  float sweep = exp(-pow((vInfo.y - uSweep) / 0.07, 2.0));
  c += vec3(1.0, 0.55, 0.32) * (sweep * (0.05 + 0.5 * rim + 0.25 * fresnel) + uFlash * (0.05 + 0.55 * rim + 0.3 * seam));
  c += vec3(1.0, 0.25, 0.09) * heat * 0.95 + vec3(1.0, 0.6, 0.3) * pow(heat, 5.0) * 1.1;

  // A soft shoulder for the highlights, then display gamma with a little contrast.
  c = 1.0 - exp(-c * 1.7);
  outColor = vec4(pow(c, vec3(0.82)), 1.0);
}
`

/**
 * The static that calcifies: each point flickers in a cloud, then curls in onto its plate. When
 * one shell becomes the other, the same points lift off the old one, swarm, and settle on the new.
 */
export const DUST_VERTEX = `
in vec3 a0;  // position on the shell
in vec3 a1;  // normal
in vec3 a2;  // order, along, rim
in vec3 a3;  // flex, two seeds
in vec3 a4;  // position on the other shell, which this point leaves during a change
in vec4 a5;  // there: order, along, rim, flex
${POSE}
uniform float uGrow;      // seconds since growth began, negative while the static holds
uniform float uSpan;
uniform float uMolt;      // seconds since the last molt began
uniform float uMorph;     // seconds since the last change of shape began
uniform float uFlash;
uniform float uSweep;
uniform float uPoint;     // device pixels per CSS pixel, times the shell's own size
uniform vec3 uPulse;      // x, y in shell radii, radius
out vec4 vColor;
out float vDash;
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float s1 = a3.y;
  float s2 = a3.z;
  vec3 home = uRot * (sway(a0, a3.x, a2.y) + a1 * (0.004 + 0.05 * step(0.86, s2) * (0.5 + 0.5 * sin(uTime * 0.6 + s1 * 40.0))));

  // Loose static: a cloud around where the shell will be, jumping a few times a second.
  float swarm = step(uMorph, 20.0);
  float angle = s1 * 6.2832 + uTime * (0.08 + 0.1 * s2) + swarm * uMorph * (0.5 + 0.7 * s2);
  float r = sqrt(h1(s1 * 13.0 + s2)) * 0.98;
  vec3 cloud = vec3(cos(angle) * r * 1.2, sin(angle) * r * 0.9, (h1(s2 * 7.0 + 2.0) - 0.5) * 1.4);
  float tick = floor(uTime * 22.0 + s1 * 9.0);
  vec2 jump = vec2(h1(tick + s2 * 17.0) - 0.5, h1(tick + s1 * 31.0) - 0.5);

  float since = uGrow - a2.x * uSpan - s2 * 0.4;
  float k = smoothstep(0.0, 1.0, since / (0.7 + 0.35 * s1));
  // Curl in rather than fly straight.
  float leave = smoothstep(0.0, 0.8, uMorph - a5.x * 1.15 - s2 * 0.3);
  vec3 origin = mix(uRot * sway(a4, a5.w, a5.y), cloud * mix(1.0, 0.72, swarm), leave);
  vec3 off = origin - home;
  float turn = (1.0 - k) * k * (3.4 + 2.0 * s1);
  off.xy = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * off.xy;
  vec3 v = home + off * (1.0 - k);
  v.xy += jump * 0.045 * (1.0 - k) * (1.0 - swarm);
  float static01 = (1.0 - smoothstep(0.35, 0.85, k)) * (1.0 - swarm);

  // Molting: a share of the points ride the husk up, then crumble off it and drift away.
  float shed = step(0.45, s2) * step(uMolt, 6.0);
  float lift = smoothstep(0.0, 1.0, uMolt / 3.4);
  float crumble = clamp((uMolt - 1.3 - a2.x * 1.5) / 2.1, 0.0, 1.0);
  vec3 drift = vec3(0.35 * (s1 - 0.62), 0.24 + 0.36 * s1, 0.35 * (h1(s1 * 5.0) - 0.5));
  vec3 gone = home + lift * vec3(-0.12, 0.52, 0.12) + drift * crumble * crumble;
  gone.x += 0.05 * sin(crumble * 6.0 + s1 * 20.0) * crumble;
  v = mix(v, gone, shed * step(0.02, uMolt));

  // A tap sends a ring out; points it crosses are knocked outward for a moment.
  vec2 away = v.xy - uPulse.xy;
  float dist = length(away);
  float ring = exp(-pow((dist - uPulse.z) / 0.09, 2.0)) * step(uPulse.z, 4.0);
  v.xy += away / max(dist, 0.05) * ring * 0.05;
  gl_Position = project(v);

  float near = clamp(0.5 + v.z * 0.5, 0.0, 1.0);
  float twinkle = pow(0.5 + 0.5 * sin(uTime * (0.7 + s1) + s2 * 60.0), 6.0);
  float glint = exp(-pow((a2.y - uSweep) / 0.05, 2.0));
  float flicker = 0.35 + 0.65 * h1(tick * 1.7 + s1);
  vec3 noiseColor = h1(s1 * 3.7 + s2 * 11.0) < 0.24 ? vec3(1.0, 0.36, 0.28) : vec3(0.82, 0.87, 0.92);
  vec3 loose = mix(noiseColor, mix(vec3(1.0, 0.56, 0.32), vec3(0.4, 0.8, 0.95), smoothstep(0.3, 0.7, s1)) * 0.75, swarm);
  vec3 arriving = mix(loose, vec3(1.0, 0.62, 0.38), smoothstep(0.1, 0.8, k));
  // Settled points become the shell's sheen: mostly quiet, brighter along the rims.
  float settled = smoothstep(0.7, 1.0, k) * smoothstep(1.0, 2.1, since);
  settled = max(settled, 1.0 - leave);
  float quiet = 0.03 + a2.z * 0.2 + twinkle * (0.18 + 0.5 * a2.z) + step(0.86, s2) * 0.24;
  vec3 calm = mix(vec3(0.3, 0.82, 1.0), vec3(1.0, 0.6, 0.36), clamp(glint + uFlash * a2.z, 0.0, 1.0));
  vec3 color = mix(arriving * flicker, calm * (quiet + (glint + uFlash) * a2.z * 0.6), settled);
  float husk = shed * step(0.02, uMolt);
  color = mix(color, mix(vec3(0.55, 0.75, 0.85), vec3(1.0, 0.56, 0.32), smoothstep(0.0, 0.5, crumble)) * (0.05 + 0.6 * sin(3.1416 * sqrt(crumble))), husk);
  color += vec3(0.5, 0.85, 1.0) * ring * 0.6;
  vColor = vec4(color * (0.45 + 0.75 * near), 0.0);

  float size = mix(1.35 + 1.0 * near + 0.5 * a2.z, 4.6, static01 * (1.0 - husk));
  vDash = static01 * (1.0 - husk);
  gl_PointSize = max(1.0, size * uPoint * CAMERA / (CAMERA - v.z));
}
`

export const DUST_FRAGMENT = `
in vec4 vColor;
in float vDash;
out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  // Static is a short flat dash, everything else a soft round grain.
  float grain = smoothstep(1.0, 0.25, dot(p, p));
  float dash = smoothstep(0.34, 0.2, abs(p.y)) * smoothstep(1.0, 0.85, abs(p.x));
  outColor = vColor * mix(grain, dash, step(0.5, vDash));
}
`

/** Drifting motes and fireflies across the whole hero, placed purely from the clock. */
export const MOTE_VERTEX = `
in vec4 a0;  // x, y, depth, seed
in float a1; // 0 mote, 1 sea-green firefly, 2 amber firefly
uniform vec2 uSize;      // canvas in CSS px
uniform float uTime;
uniform float uRatio;
uniform vec3 uShell;     // centre and radius, CSS px
uniform vec3 uPointer;   // x, y, strength
uniform vec3 uPulse;     // x, y, radius, CSS px
uniform vec4 uCopy;      // the text's box
uniform float uHorizon;
uniform float uScroll;
out vec4 vColor;
out float vFly;
void main() {
  float seed = a0.w * 6.2832;
  float depth = a0.z;
  float t = uTime;
  vec2 span = vec2(uSize.x + 60.0, uHorizon + 60.0);
  vec2 p = a0.xy * span;
  p.x += t * (5.0 + 13.0 * depth) * (a1 > 0.5 ? 0.45 : 1.0);
  p.y -= uScroll * depth * 90.0;
  p += vec2(sin(t * 0.21 + seed) + 0.5 * sin(t * 0.47 + seed * 3.0), cos(t * 0.26 + seed * 2.0) + 0.5 * cos(t * 0.53 + seed)) * (10.0 + 20.0 * depth);
  p = mod(p, span) - 30.0;

  // Part around the shell, the pointer and the ring a tap sends out.
  vec2 e = (p - uShell.xy) / (uShell.z * vec2(1.15, 0.85));
  float l = max(length(e), 0.001);
  p += e / l * uShell.z * 0.42 * exp(-l * l * 1.6);
  vec2 q = p - uPointer.xy;
  float dq = max(length(q), 1.0);
  p += q / dq * 34.0 * exp(-dq * dq / 5200.0) * uPointer.z;
  vec2 w = p - uPulse.xy;
  float dw = max(length(w), 1.0);
  float ring = exp(-pow((dw - uPulse.z) / 40.0, 2.0));
  p += w / dw * ring * 16.0;

  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
  // Quieter behind the words, and gone at the waterline.
  vec2 box = max(max(uCopy.xy - p, p - uCopy.zw), 0.0);
  float clear = mix(0.22, 1.0, smoothstep(0.0, 70.0, length(box)));
  float air = 1.0 - smoothstep(uHorizon - 70.0, uHorizon - 4.0, p.y);
  float edge = smoothstep(-30.0, 10.0, p.x) * (1.0 - smoothstep(uSize.x - 10.0, uSize.x + 30.0, p.x));
  float light = clear * air * edge;
  if (a1 > 0.5) {
    float blink = pow(max(0.0, sin(t * (0.45 + a0.w * 0.8) + seed * 3.0)), 6.0);
    vColor = vec4((a1 > 1.5 ? vec3(1.0, 0.76, 0.42) : vec3(0.5, 1.0, 0.86)) * (0.06 + 0.94 * blink) * light, 0.0);
    gl_PointSize = (14.0 + 16.0 * depth) * uRatio;
    vFly = 1.0;
  } else {
    float shimmer = 0.6 + 0.4 * sin(t * 0.9 + seed * 5.0);
    vColor = vec4(vec3(0.47, 0.72, 0.84) * (0.16 + 0.34 * depth) * shimmer * light + vec3(0.4, 0.7, 0.8) * ring * 0.4 * light, 0.0);
    gl_PointSize = max(1.0, (1.1 + 1.5 * depth) * uRatio);
    vFly = 0.0;
  }
}
`

export const MOTE_FRAGMENT = `
in vec4 vColor;
in float vFly;
out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float grain = smoothstep(1.0, 0.2, d);
  float glow = pow(1.0 - d, 3.0) * 0.34 + smoothstep(0.03, 0.008, d);
  outColor = vColor * mix(grain, glow, vFly);
}
`

/** A textured box placed in CSS pixels: the shell layer, the water layer and the alert badges. */
export const QUAD_VERTEX = `
in vec2 a0;
uniform vec4 uRect;   // left, top, width, height in CSS px
uniform vec2 uSize;
uniform float uFlip;
out vec2 vUv;
void main() {
  vec2 p = uRect.xy + a0 * uRect.zw;
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
  vUv = vec2(a0.x, mix(a0.y, 1.0 - a0.y, uFlip));
}
`

export const QUAD_FRAGMENT = `
in vec2 vUv;
uniform sampler2D uTex;
uniform float uAlpha;
uniform float uFeather;  // fades the shell layer's edges, so nothing is cut off square
out vec4 outColor;
void main() {
  vec2 e = min(vUv, 1.0 - vUv);
  float soft = mix(1.0, smoothstep(0.0, 0.06, min(e.x, e.y)), uFeather);
  outColor = texture(uTex, vUv) * uAlpha * soft;
}
`

/** Most rings on the water at once. */
export const RIPPLES = 6
/** Sizes the water in its own units: across is x * SPREAD / depth, away from the viewer REACH / depth. */
export const WATER_SPREAD = 0.6
export const WATER_REACH = 275
/** Rows of the sea's surface, drawn from the horizon toward the viewer. */
export const SEA_ROWS = 320

/**
 * The swell: long waves with real height, rolling in toward the viewer. Both water shaders work it
 * out from the same resting point, so the lighting matches the shape exactly.
 */
const SWELL = `
const float EYE = ${WATER_SPREAD.toFixed(2)};     // how high the viewer is above still water
const float FOCAL = ${(WATER_REACH / WATER_SPREAD).toFixed(2)};
// Wave number, heading (0 is straight at the viewer) and height.
const vec3 SWELLS[6] = vec3[6](
  vec3(0.62, 0.14, 0.105), vec3(1.25, -0.32, 0.088), vec3(2.05, 0.44, 0.058),
  vec3(3.20, -0.14, 0.038), vec3(4.70, 0.78, 0.023), vec3(6.60, -0.62, 0.016));
// Moves a resting point (across, away) to where the swell carries it: across, up, away.
vec3 swell(vec2 p, float cover, float time, out vec3 normal, out float pinch) {
  vec3 at = vec3(p.x, 0.0, p.y);
  normal = vec3(0.0, 1.0, 0.0);
  pinch = 0.0;
  // Waves come in sets: some stretches heave while others rest.
  float set = 0.8 + 0.34 * sin(p.x * 0.31 + p.y * 0.23 + time * 0.16) * sin(p.y * 0.17 - p.x * 0.13 + time * 0.11 + 1.3);
  // Lower right under the viewer, so nothing sweeps over the camera.
  set *= smoothstep(0.25, 2.2, p.y);
  for (int i = 0; i < 6; i++) {
    float k = SWELLS[i].x;
    vec2 dir = vec2(sin(SWELLS[i].y), cos(SWELLS[i].y));
    // A wave shorter than a couple of rows fades out rather than flicker.
    float high = SWELLS[i].z * set * (1.0 - smoothstep(0.5, 2.8, k * cover));
    // Long waves outrun short ones, as they do at sea. The bend keeps crests from ruling straight lines.
    float phase = dot(dir, p) * k + 0.55 * sin(p.x * 0.37 * k + float(i) * 2.1) + time * 1.02 * sqrt(k) + float(i) * 1.7;
    float c = cos(phase);
    float s = sin(phase);
    at += vec3(dir.x * c * 1.25, s, dir.y * c * 1.25) * high;
    normal -= vec3(dir.x * c, 1.25 * s, dir.y * c) * high * k;
    pinch += s * high * k;
  }
  return at;
}
`

/**
 * The sea as rows of a sheet spaced evenly on screen. There is no vertex data: each row is one
 * instance, and since they are drawn far to near, a wave covers the trough behind it without a
 * depth buffer.
 */
export const WATER_VERTEX = `
uniform vec2 uWater;     // water strip in CSS px
uniform float uColumns;
uniform float uTime;
out vec2 vRest;          // where this bit of sea rests on screen, in CSS px
out vec2 vScreen;        // where the swell has moved it
${SWELL}
void main() {
  float row = (float(gl_InstanceID) + float(gl_VertexID & 1)) / ${SEA_ROWS.toFixed(1)};
  float column = float(gl_VertexID >> 1) / uColumns;
  float deep = uWater.y * 1.5;
  float dn = 0.4 + deep * pow(row, 1.8);
  // Wider than the screen, as the swell also pushes sideways.
  float x = (column - 0.5) * uWater.x * 1.3;
  vec2 p = vec2(x * EYE, EYE * FOCAL) / dn;
  vec3 normal;
  float pinch;
  vec3 at = swell(p, EYE * FOCAL / (dn * dn), uTime, normal, pinch);
  float away = max(at.z, 0.2);
  vRest = vec2(x, dn);
  vScreen = vec2(uWater.x * 0.5 + at.x * FOCAL / away, (EYE - at.y) * FOCAL / away);
  // The farthest row closes the gap to the horizon.
  if (row == 0.0) vScreen.y = -1.0;
  gl_Position = vec4(vScreen / uWater * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
`

/**
 * Lights the sea. On top of the swell's own slope come up to twelve smaller waves, each shorter
 * than the last and fanned around the wind. That slope decides what every patch reflects: the dark
 * sky, the haze at the horizon, the moon, the shell's own light, and the shell itself, sampled from
 * the layer it was just drawn into. Waves too small to see from here fade out instead of flickering.
 */
export const WATER_FRAGMENT = `
in vec2 vRest;
in vec2 vScreen;
uniform vec2 uWater;     // water strip in CSS px
uniform float uTime;
uniform vec4 uShellBox;  // the shell layer: left, bottom edge above the horizon, width, height
uniform vec4 uGlow;      // shell x, warmth, flash, how much shell there is to shine
uniform vec2 uMoon;      // moon x, strength
uniform float uWaves;    // how many of the small waves to draw
uniform vec4 uRipples[${RIPPLES}]; // x, away, age, strength
uniform sampler2D uTex;
out vec4 outColor;
${SWELL}
float grain(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + mod(dot(i, vec2(1.0, 57.0)), 4096.0)) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
vec3 mirror(vec2 at) {
  vec2 uv = vec2((at.x - uShellBox.x) / uShellBox.z, (at.y - uShellBox.y) / uShellBox.w);
  vec2 e = min(uv, 1.0 - uv);
  return texture(uTex, uv).rgb * smoothstep(0.0, 0.05, min(e.x, e.y));
}
void main() {
  float dn = vScreen.y;
  float x = vScreen.x;
  float alpha = smoothstep(-0.5, 0.8, dn) * (1.0 - smoothstep(uWater.y * 0.6, uWater.y, dn));
  float depth = vRest.y;
  vec2 p = vec2(vRest.x * EYE, EYE * FOCAL) / depth;
  vec2 across = dFdx(p);
  vec2 down = dFdy(p);
  if (alpha <= 0.0) discard;
  // How much water one pixel covers, across and away.
  vec2 pixel = vec2(EYE, EYE * FOCAL / depth) / depth;
  vec3 big;
  float pinch;
  float lift = swell(p, pixel.y, uTime, big, pinch).y;
  // Where a wave is seen edge-on, a pixel covers far more of it than of flat sea.
  pixel = max(pixel, (abs(across) + abs(down)) * 0.8);
  // The side of a wave turned to the viewer is seen squarely, so its ripples show; its back isn't.
  float facing = big.z / big.y;

  vec2 slope = vec2(0.0);
  float lost = 0.0;
  float freq = 5.2;
  float steep = 0.15;
  float turn = 0.0;
  vec2 q = p;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= uWaves) break;
    // Fanned around the wind, never against it.
    turn = 0.12 + 1.05 * sin(float(i) * 2.399 + 0.8);
    vec2 dir = vec2(sin(turn), cos(turn));
    float phase = dot(dir, q) * freq + uTime * 0.95 * sqrt(freq) + float(i) * 4.1;
    // Sharp crests and wide troughs, like water rather than a sine.
    float e = exp(sin(phase) - 1.0);
    float d = e * cos(phase);
    float seen = 1.0 - smoothstep(0.2, 1.1, freq * dot(abs(dir), pixel));
    slope += dir * d * steep * seen;
    lost += steep * (1.0 - seen);
    // Each wave pushes the smaller ones along with it.
    q -= dir * d * steep / freq * 0.6;
    freq *= 1.27;
    steep *= 0.985;
  }
  // Wind roughens some patches, and the tops of the swell more than the troughs.
  float gust = 0.75 + 0.35 * sin(p.x * 0.7 + uTime * 0.12 + sin(p.y * 0.33 - uTime * 0.09) * 1.7);
  slope *= gust * (1.0 + 1.1 * clamp(pinch, -0.4, 0.6));
  float ringLight = 0.0;
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    vec2 away = p - r.xy;
    float l = max(length(away), 0.001);
    float front = l - r.z * 0.34;
    float ring = exp(-front * front * 130.0) * exp(-r.z * 1.25) * r.w * smoothstep(0.0, 0.12, r.z);
    float wave = cos(front * 74.0) * ring;
    slope += away / l * wave * 0.62;
    ringLight += max(wave, 0.0);
  }

  vec3 N = normalize(big + vec3(-slope.x, 0.0, -slope.y));
  vec3 V = normalize(vec3(-(x - uWater.x * 0.5) / 760.0, 0.05 + dn / 760.0, -1.0));
  // Seen edge-on, a crest has no steady slope to light, so its highlights ease off before the rim.
  float square = smoothstep(0.0, 0.1, dot(normalize(big), V));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  // Water mirrors at a glancing angle and lets you see into it from above.
  float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(N, V), 0.0), 3.6) * (0.35 + 0.65 * square);
  vec3 sky = mix(vec3(0.1, 0.25, 0.33), vec3(0.018, 0.045, 0.09), smoothstep(0.02, 0.62, R.y));
  vec3 col = mix(vec3(0.006, 0.036, 0.056), sky, fresnel);
  // Light scattered back out of the water: faces turned up to the sky are a shade lighter.
  col += vec3(0.004, 0.034, 0.046) * smoothstep(0.7, 1.0, N.y) * (0.6 + 0.8 * smoothstep(-0.2, 0.2, lift));
  // Moonlight passing through the thin tops of the waves.
  float top = smoothstep(0.05, 0.42, pinch) * smoothstep(-0.02, 0.16, lift);
  col += vec3(0.008, 0.12, 0.14) * top * (0.45 + 0.55 * clamp(-facing * 2.0 + 0.4, 0.0, 1.0));
  // The moon is high and off to the side, so it grazes every ridge, not only the path under it.
  float ridge = max(dot(N, normalize(vec3(0.34, 0.62, 0.7))), 0.0);
  col += vec3(0.16, 0.32, 0.4) * pow(ridge, 10.0) * 0.5;

  // The shell, upside down. A tilted patch looks somewhere else along it, mostly up and down.
  vec3 flatR = reflect(-V, vec3(0.0, 1.0, 0.0));
  // Mostly the small waves break it up: a whole swell acting as a mirror would stretch it into blobs.
  vec3 rough = reflect(-V, normalize(vec3(big.x * 0.3 - slope.x, 1.0, big.z * 0.3 - slope.y)));
  vec2 bend = (rough.xy - flatR.xy) * (34.0 + dn * 0.75);
  // Pulled up toward the horizon, so it lands on the open water above the device preview.
  vec2 at = vec2(x + bend.x * 2.2, dn * 1.85 + bend.y * 1.5);
  float smear = 1.5 + dn * 0.03 + lost * 4.0;
  vec3 refl = mirror(at) * 0.4 + (mirror(at + vec2(0.0, smear)) + mirror(at - vec2(0.0, smear))) * 0.2 + (mirror(at + vec2(0.0, smear * 2.3)) + mirror(at - vec2(0.0, smear * 2.3))) * 0.1;
  col += refl * (0.3 + 0.5 * fresnel);

  // Glitter: patches that happen to tilt a light into view. Far off they merge into a sheen.
  vec3 warm = mix(vec3(0.24, 0.78, 1.0), vec3(1.0, 0.48, 0.26), uGlow.y);
  vec2 aim = R.xy / max(R.z, 0.05);
  vec2 spread = vec2(0.055, 0.05) + lost * vec2(0.012, 0.07);
  vec2 toShell = (aim - vec2((uGlow.x - uWater.x * 0.5) / 760.0, 0.24)) / (spread * vec2(2.6, 1.6));
  vec2 toMoon = (aim - vec2((uMoon.x - uWater.x * 0.5) / 760.0, 0.25)) / spread;
  float shellHit = exp(-dot(toShell, toShell)) * square;
  float moonHit = exp(-dot(toMoon, toMoon)) * square;
  col += warm * shellHit * (0.1 + 0.4 * uGlow.z) * uGlow.w;
  col += vec3(0.86, 0.93, 1.0) * moonHit * 0.9 * uMoon.y;
  col += mix(vec3(0.3, 0.6, 0.7), warm, 0.5) * ringLight * 0.16;
  // A soft pool of the shell's light on the water under it.
  float pool = (x - uGlow.x) / (170.0 + dn * 0.8);
  col += warm * exp(-pool * pool) * (0.018 + 0.05 * uGlow.z) * (0.4 + 3.0 * fresnel) * uGlow.w;

  // Whitecaps: where the swell bunches up, its crest tears into streaks of foam.
  float torn = grain(q * vec2(9.0, 15.0) + vec2(0.0, uTime * 0.5)) * 0.6 + grain(q * vec2(27.0, 40.0)) * 0.4;
  float foam = smoothstep(0.24, 0.5, pinch + (torn - 0.5) * 0.4) * smoothstep(0.35, 0.75, torn);
  col += vec3(0.3, 0.44, 0.5) * foam * 0.8;

  // Haze takes the far water into the sky, so the horizon is a soft edge.
  float glow = exp(-pow((x - uGlow.x) / 460.0, 2.0));
  col = mix(col, mix(vec3(0.045, 0.125, 0.18), vec3(0.075, 0.25, 0.33), glow), exp(-dn / 7.0) * 0.96);
  outColor = vec4(col * alpha, alpha);
}
`
