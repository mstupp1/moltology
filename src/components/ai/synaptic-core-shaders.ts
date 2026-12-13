// The materials render directly into the transparent canvas. Palette values and
// light intensities below are in display space. Each light has its own falloff,
// so no full-frame blur, intermediate HDR buffers or final color pass is needed.
const light = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uBurst;
  uniform float uAlign;
  uniform float uGreeting;
  uniform vec3 uTouch;
  uniform float uTension;
  uniform vec3 uColor;
  uniform vec3 uCompColor;
  const vec3 pearl = vec3(0.82, 0.98, 1.0);
  const vec3 gold = vec3(1.0, 0.77, 0.44);

  vec4 lightColor(vec3 c) {
    return vec4(c, max(c.r, max(c.g, c.b)));
  }
  float bell(float x) { return exp2(-x*x); }
  float lineAt(float distanceToLine, float width) {
    float pixel = max(fwidth(distanceToLine), 0.0001);
    return bell(distanceToLine / max(width, pixel * 0.65)) * min(1.0, width / pixel * 1.6);
  }
`

export const coreVertex = /* glsl */ `
  uniform float uTime;
  uniform float uAlign;
  uniform float uBurst;
  varying vec3 vNormal;
  varying vec3 vSurface;
  varying vec3 vPosition;
  varying vec3 vView;
  void main() {
    // A few smooth swells give the sphere a moving silhouette. The gradient
    // tilts its reflections without displacing the light inside the glass.
    vec3 n = normalize(position);
    float t = uTime * 0.46;
    vec3 q = n * 4.6 + vec3(t, -t * 0.76, t * 0.63);
    vec3 s = sin(q);
    vec3 c = cos(q);
    float swell = dot(s, c.yzx);
    vec3 slope = 4.6 * (c * c.yzx - s * s.zxy);
    float depth = 0.025 - 0.009 * uAlign + 0.012 * uBurst;
    vec3 displaced = n * (1.0 + depth * swell);
    vec3 surface = n - depth * (slope - n * dot(n, slope));
    vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
    vPosition = displaced;
    vNormal = normalMatrix * n;
    vSurface = normalMatrix * surface;
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`

export const coreFragment = /* glsl */ `
  ${light}
  uniform vec2 uFocus;
  uniform vec3 uWaves;
  varying vec3 vNormal;
  varying vec3 vSurface;
  varying vec3 vPosition;
  varying vec3 vView;

  // Two scales of folded currents. The coordinates turn with the glass,
  // independently of the light suspended inside it.
  vec2 current(vec3 p, float time) {
    vec3 q = p + 0.63 * sin(p.yzx * 1.76 + time) + 0.34 * cos(p.zxy * 2.35 - time);
    q += 0.24 * sin(q.zxy * 3.1 + time);
    float flow = q.x + sin(q.y + cos(q.z)) + 0.3 * sin(q.z * 2.2 + q.y);
    float fold = abs(sin(flow * 2.15));
    float vein = 0.018 / (0.018 + fold * fold);
    float threads = 0.5 + 0.5 * cos(flow * 48.0);
    return vec2(vein + 0.22 * threads * (1.0 - fold), sin(flow));
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 surface = normalize(vSurface);
    vec3 view = normalize(vView);
    float facing = max(0.0, dot(n, view));
    vec2 uv = n.xy * (1.0 + 0.245 * facing);
    vec2 p = uv - uFocus * facing;
    float r = length(p);
    float a = atan(p.y, p.x);
    float t = uTime * 0.16;
    float breath = sin(t * 4.0);
    vec2 sea = current(vPosition * 2.05, t);
    vec2 silk = current(vPosition.zxy * 3.25 + 2.6, -t * 0.73);

    // A spiral of fine refracted rays opens around the central pearl.
    float twist = a + (1.24 - 0.86 * uAlign) * r + 0.32 * uBurst + 0.12 * sin(a * 5.0 - t + r * 6.0) + t * 0.32;
    float flute = sin(twist * 12.0 + 0.6 * sin(7.0 * a + t));
    float ray = 0.5 + 0.5 * sin(56.0 * twist + 3.0 * flute + 1.4 * sin(19.0 * a - t));
    float ribs = bell(flute * 5.0);
    float veil = bell((r - 0.49) * 3.1);
    // Broad blue reflections move beneath the finer refracted filaments.
    float fold = sin(dot(surface, vec3(5.0, 8.0, 3.0)) + sea.y * 1.8 + t);
    float light = sea.x * 0.32 + silk.x * 0.17 + 0.09 * sea.y + 0.06 * silk.y;
    vec3 deep = mix(uCompColor, uColor, 0.22 + sea.y * 0.15);
    vec3 col = deep * (0.23 + 0.105 * facing + 0.12 * fold);
    col += mix(uCompColor, uColor, 0.46 + silk.y * 0.29) * (0.155 + light);
    col += uColor * veil * (0.10 + 0.08 * ray + 0.08 * ribs + 0.05 * flute);
    col += pearl * (sea.x * silk.x * 0.30 + ribs * veil * ray * 0.09);
    float shade = 0.70 + 0.30 * dot(surface, normalize(vec3(-0.44, 0.68, 0.52)));
    col *= shade;
    col += uColor * (0.15 + 0.10 * silk.y) * bell(r * 1.7);

    // The lens contracts while listening, then sends rings through the
    // currents as text arrives. Keep the brightest point clear of the shell.
    float lens = 0.32 + 0.019 * breath - 0.04 * uTension + 0.025 * uEnergy
               - 0.12 * uAlign + 0.085 * uBurst;
    float edge = r - lens - 0.015 * flute - 0.012 * sea.y;
    col *= 0.61 + 0.39 * smoothstep(-0.16, 0.08, edge);
    col += uColor * (0.10 * bell(edge * 12.0) + 0.15 * lineAt(edge, 0.009));
    col += mix(pearl, gold, 0.65) * lineAt(r - lens * 0.83, 0.005) * (0.21 + 0.26 * uAlign + 0.13 * sin(a * 4.0 + t));
    for (int i = 0; i < 3; i++) {
      float age = uWaves[i];
      col += pearl * bell((r - age) * 22.0) * (1.0 - smoothstep(0.35, 1.0, age)) * 0.33;
    }

    float power = 0.71 + 0.08 * breath + uEnergy * 0.44;
    float star = 0.006 / (0.006 + r * r);
    float crossLight = bell(p.x * 78.0) * bell(p.y * 3.6) + bell(p.y * 96.0) * bell(p.x * 5.0);
    col += power * (uColor * bell(r * 4.2) * 0.56 + pearl * star + pearl * (crossLight * 0.38 + bell(r * 12.0)));

    // Light travels from the fingertip across the lens, then through its rim.
    if (uBurst > 0.0) {
      float front = length(uv - uTouch.xy) - uTouch.z;
      vec3 fire = mix(mix(uColor, pearl, 0.4), gold, 0.5 + 0.5 * uTouch.x);
      col += uBurst * (fire * (0.28 * bell(front * 9.0) + 0.82 * bell(front * 61.0) + 0.32 * bell((front + 0.095) * 78.0))
           + pearl * (0.66 * bell(p.y * 110.0) + 0.20 * bell(p.y * 21.0)) * bell(p.x * 1.7)
           + uColor * (0.24 * ray + 0.26 * ribs) * veil);
    }
    col += uAlign * (gold * (ribs * 0.48 + 0.25 * ray) * veil + pearl * bell(r * 6.0) * 0.42);

    // A fine electric seam rides the folds and lights up as the core responds.
    float arc = fold + 0.24 * silk.y + 0.12 * sin(23.0 * vPosition.y + t * 3.0);
    float arcMask = smoothstep(0.56, 0.96, sea.y) * smoothstep(0.35, 0.7, r);
    col += pearl * lineAt(arc, 0.052) * arcMask * (0.37 + 0.53 * uEnergy);

    float rim = clamp(1.0 - dot(surface, view), 0.0, 1.0);
    float key = max(0.0, dot(surface, normalize(vec3(-0.39, 0.68, 0.66))));
    float back = max(0.0, dot(surface, normalize(vec3(0.68, -0.50, 0.52))));
    col += pearl * (0.25 * pow(key, 28.0) + 0.39 * pow(key, 115.0));
    col += uCompColor * (0.35 * pow(back, 18.0) + 0.12 * bell((facing - 0.32) * 10.0));
    col += mix(uCompColor, uColor, 0.55 + n.y * 0.35) * 0.42 * rim * rim;
    col += pearl * (0.36 * pow(rim, 7.0) + 0.17 * bell((facing - 0.17) * 30.0));
    gl_FragColor = vec4(col, 1.0);
  }
`

export const haloVertex = /* glsl */ `
  varying vec2 vPoint;
  varying vec2 vScreenPoint;
  void main() {
    vPoint = position.xy;
    // The engraving turns, but the touch wave stays in the core's screen space.
    vScreenPoint = (modelViewMatrix * vec4(position, 0.0)).xy / length(modelViewMatrix[0].xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const haloFragment = /* glsl */ `
  ${light}
  varying vec2 vPoint;
  varying vec2 vScreenPoint;
  uniform float uHaloRadius;

  void main() {
    vec2 p = vPoint;
    float r = length(p);
    float a = atan(p.y, p.x);
    float t = uTime * 0.05;
    float h = uHaloRadius;
    float d = r - h;
    vec3 hue = mix(uCompColor, uColor, 0.55 + 0.4 * sin(a * 2.0 - t));
    float shafts = sin(57.0*a + t) * sin(81.0*a - t) + 0.6 * cos(22.0*a - t);
    float haze = bell((r - 1.0) * 2.8) * (0.14 + 0.038 * shafts)
               + bell((r - 1.0) * 10.0) * 0.28 + bell((r - 1.0) * 1.4) * 0.06;
    vec3 col = hue * haze * (1.0 + uEnergy * 0.65);

    // A finely engraved circle with a much slower, counter-turning inner lace.
    float arc = 0.54 + 0.46 * cos(a * 4.0 + t);
    float etch = 0.38 * lineAt(d, 0.0045) + 0.18 * lineAt(d - 0.034, 0.003);
    float marks = pow(0.5 + 0.5 * cos(144.0 * (a + t * 0.42)), 4.0);
    etch += 0.32 * marks * bell((d + 0.038) * 85.0);
    float lace = (r - 1.0) / (h - 1.0) - 0.44;
    float curve = 0.28 * sin(6.0*a - t * 2.0);
    float activity = max(uAlign, uBurst);
    vec3 accent = mix(mix(uColor, uCompColor, 0.48), gold, 0.30 + 0.70 * activity);
    col += hue * 0.35 * (lineAt(lace - curve, 0.014) + lineAt(lace + curve, 0.014));
    col += accent * etch * (0.35 + 0.45 * arc);
    vec2 pole = vec2(p.x, abs(p.y) - h);
    col += accent * (0.47 + 0.53 * activity) * (0.52 * bell(p.x * 170.0) * bell(pole.y * 5.0)
                  + 0.65 * bell(pole.y * 140.0) * bell(p.x * 16.0)
                  + 0.55 * bell(length(pole) * 22.0));
    // The fine gold filaments only unfold during a greeting, release or
    // alignment. The same annulus carries the outward pulse and lens flare.
    float crown = max(smoothstep(0.39, 1.0, uBurst), uAlign);
    if (uBurst + uAlign > 0.001) {
      float phase = 6.0 * a - t * 4.0 + uAlign * 0.38;
      float fan = abs(sin(phase));
      float span = (h - 1.0) * 1.75;
      float petal = (r - 1.0) / span - 0.12 - (1.0 - fan) * 0.87 * (0.46 + 0.54 * crown);
      float threads = bell(petal * 43.0) + 0.46 * bell((petal + 0.11) * 54.0);
      float rays = bell(fan * 14.0) * bell((r - h) * 4.7);
      vec3 gilding = mix(gold, pearl, 0.30 + 0.22 * cos(phase));
      col += gilding * crown * (0.56 * threads + 0.18 * bell(petal * 5.5) + 0.42 * rays);
      float front = length(vScreenPoint - uTouch.xy) - uTouch.z;
      vec3 fire = mix(hue, gold, 0.5 + 0.5 * uTouch.x);
      col += uBurst * (pearl * (0.67 * bell(front * 56.0) + 0.32 * bell(vScreenPoint.y * 95.0))
           + fire * (0.44 * bell(front * 8.0) + 0.14 * bell(vScreenPoint.y * 18.0)));
    }
    col *= 1.0 - uGreeting * 0.85;
    gl_FragColor = lightColor(col * (1.0 - smoothstep(1.9, 2.19, r)));
  }
`

export const orbitVertex = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  uniform float uGreeting;
  uniform float uAlign;
  uniform float uBurst;
  varying vec3 vOrbit;
  void main() {
    // Each strip is parameterised by angle, signed width and orbit index.
    float a = position.x;
    float id = position.z;
    // Paired planes mirror one another about a continuously turning axis.
    float tilt = mix(1.07 + 0.12 * sin(uTime * 0.34), 1.36, uAlign) - uBurst * 0.33;
    float spread = mix(0.56 + 0.10 * cos(uTime * 0.26), 0.10, uAlign);
    float roll = id * (spread + 1.10 * uGreeting + 0.24 * uBurst);
    vec3 axis = vec3(cos(roll), sin(roll), 0.0);
    vec3 up = vec3(-axis.y * cos(tilt), axis.x * cos(tilt), id * sin(tilt));
    vec3 orbit = axis * cos(a) + up * sin(a);
    vec3 tangent = up * cos(a) - axis * sin(a);
    vec4 mv = modelViewMatrix * vec4(orbit * mix(uRadius, 0.85, uGreeting), 1.0);
    vec2 dir = normalize((normalMatrix * tangent).xy);
    mv.xy += vec2(-dir.y, dir.x) * position.y * 0.065;
    // Keep the real depth for occlusion, but project both halves at the
    // center's scale so the ellipse never drifts toward the camera.
    mv.xy *= mv.z / modelViewMatrix[3].z;
    gl_Position = projectionMatrix * mv;
    vOrbit = vec3(a, position.y, id);
  }
`

export const orbitFragment = /* glsl */ `
  ${light}
  varying vec3 vOrbit;
  void main() {
    float id = vOrbit.z;
    float along = vOrbit.x - uTime * 0.61 * id - id * 1.2 + id * (uGreeting * 3.7 + uAlign * 1.85);
    float side = vOrbit.y;
    float hot = pow(0.5 + 0.5 * cos(2.0 * along), 16.0);
    float shine = 0.37 + 0.16 * cos(along * 4.0) + hot * 0.75;
    vec3 hue = mix(uCompColor, uColor, 0.36 + hot * 0.38);
    hue = mix(hue, gold, 0.16 * hot + max(uAlign, uBurst) * 0.58);
    float stroke = 0.70 * lineAt(side, 0.16) + 0.27 * lineAt(side - 0.46, 0.055);
    vec3 col = hue * (stroke * (0.23 + shine) + bell(side * 2.1) * (0.11 + hot * 0.34));
    col += pearl * bell(side * 3.6) * bell(sin(along) * 50.0) * 0.86;
    gl_FragColor = lightColor(col * (0.84 + uEnergy * 0.28 + 0.52 * uAlign));
  }
`

export const moteVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBurst;
  uniform float uGreeting;
  uniform float uAlign;
  uniform vec3 uTouch;
  attribute float seed;
  varying vec2 vLight;
  void main() {
    float cycle = uTime * (0.19 + 0.16 * seed) + seed * 93.0;
    vec3 p = position * (1.0 + 0.06 * sin(cycle));
    // Different seeds ride the expanding front at different speeds.
    float sweep = smoothstep(0.0, 1.0, uTouch.z * (0.48 + seed * 0.52));
    p *= (1.0 - 0.73 * uGreeting) * (1.0 + 0.58 * sweep * uBurst);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (2.0 + 6.0 * seed * seed) * uPixelRatio;
    gl_PointSize *= 1.0 + uBurst * seed + 0.35 * uAlign;
    vLight = vec2(seed, (0.56 + 0.42 * sin(2.0 * cycle)) * smoothstep(-5.8, -3.4, mv.z) * (1.0 + uBurst + uAlign));
  }
`

export const moteFragment = /* glsl */ `
  ${light}
  varying vec2 vLight;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    vec3 hue = mix(uCompColor, uColor, vLight.x);
    if (vLight.x > 0.86) hue = mix(pearl, gold, 0.46 + 0.54 * max(uAlign, uBurst));
    gl_FragColor = lightColor(hue * vLight.y * (bell(d * 8.0) + 0.24 * bell(d * 3.6)));
  }
`
