// GLSL ES 1.0 shaders. Textures are uploaded without Y-flip, so v_uv.y = 0 is
// the top row of the image; the vertex shader maps clip-space top to v = 0.

export const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

const HEADER = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`

/** The main colour pipeline: all adjustments + filter split-toning. */
export const COLOR_FRAG = `${HEADER}
uniform float u_exposure, u_brightness, u_gamma, u_contrast, u_highlights, u_shadows, u_whites, u_blacks;
uniform float u_saturation, u_vibrance, u_temperature, u_warmth, u_tint, u_fade, u_sharpen, u_vignette, u_grain;
uniform float u_hsl[24];
uniform float u_hslOn;
uniform vec3 u_shadowTone, u_highlightTone;
uniform float u_toneAmount;
uniform vec2 u_size;

vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  float h = 0.0;
  float s = 0.0;
  if (d > 1e-5) {
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 h) {
  if (h.y <= 0.0) return vec3(h.z);
  float q = h.z < 0.5 ? h.z * (1.0 + h.y) : h.z + h.y - h.z * h.y;
  float p = 2.0 * h.z - q;
  return vec3(hue2rgb(p, q, h.x + 1.0 / 3.0), hue2rgb(p, q, h.x), hue2rgb(p, q, h.x - 1.0 / 3.0));
}

// Hue (degrees) at the centre of each HSL colour range: red, orange, yellow,
// green, aqua, blue, purple, magenta.
float bandCenter(int i) {
  if (i == 0) return 0.0;
  if (i == 1) return 30.0;
  if (i == 2) return 60.0;
  if (i == 3) return 120.0;
  if (i == 4) return 180.0;
  if (i == 5) return 240.0;
  if (i == 6) return 270.0;
  return 300.0;
}

/** Per-colour hue / saturation / luminance, blending smoothly between ranges. */
vec3 applyHsl(vec3 c) {
  vec3 hsl = rgb2hsl(clamp(c, 0.0, 1.0));
  float hd = hsl.x * 360.0;
  float dh = 0.0;
  float ds = 0.0;
  float dl = 0.0;
  for (int i = 0; i < 8; i++) {
    float ci = bandCenter(i);
    float cp = i == 0 ? -60.0 : bandCenter(i - 1);
    float cn = i == 7 ? 360.0 : bandCenter(i + 1);
    float hh = (i == 0 && hd > 180.0) ? hd - 360.0 : hd;
    float w = 0.0;
    if (hh >= ci && hh < cn) w = 1.0 - (hh - ci) / (cn - ci);
    else if (hh < ci && hh >= cp) w = (hh - cp) / (ci - cp);
    dh += w * u_hsl[i * 3];
    ds += w * u_hsl[i * 3 + 1];
    dl += w * u_hsl[i * 3 + 2];
  }
  // Greys have no colour, so leave them alone.
  float amt = smoothstep(0.03, 0.2, hsl.y);
  hsl.x = fract(hsl.x + dh * amt * (30.0 / 360.0));
  hsl.y = clamp(hsl.y * (1.0 + ds * amt), 0.0, 1.0);
  hsl.z = clamp(hsl.z + dl * amt * 0.25 * (1.0 - abs(hsl.z - 0.5)), 0.0, 1.0);
  return hsl2rgb(hsl);
}

float hash(vec2 p) {
  p = mod(p, 1024.0);
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;

  if (u_sharpen > 0.0) {
    vec3 n = texture2D(u_tex, v_uv + vec2(u_texel.x, 0.0)).rgb
           + texture2D(u_tex, v_uv - vec2(u_texel.x, 0.0)).rgb
           + texture2D(u_tex, v_uv + vec2(0.0, u_texel.y)).rgb
           + texture2D(u_tex, v_uv - vec2(0.0, u_texel.y)).rgb;
    c += (c - n * 0.25) * u_sharpen * 2.0;
  }

  c *= exp2(u_exposure * 1.5);
  // Temperature: white balance, scales the channels (blue <-> amber).
  c *= vec3(1.0 + u_temperature * 0.22, 1.0 + u_temperature * 0.04, 1.0 - u_temperature * 0.22);
  // Gamma: midtone curve, leaves pure black and white in place.
  c = pow(max(c, 0.0), vec3(exp2(-u_gamma * 0.8)));
  // Brightness: lifts or lowers everything evenly.
  c += u_brightness * 0.18;

  float k = u_contrast > 0.0 ? 1.0 + u_contrast : 1.0 + u_contrast * 0.7;
  c = (c - 0.5) * k + 0.5;

  float l = luma(c);
  c += u_shadows * 0.3 * (1.0 - smoothstep(0.0, 0.55, l));
  c += u_highlights * 0.3 * smoothstep(0.45, 1.0, l);
  // Whites / Blacks: only the very brightest / darkest tones.
  c += u_whites * 0.2 * smoothstep(0.65, 1.0, l);
  c += u_blacks * 0.15 * (1.0 - smoothstep(0.0, 0.3, l));

  c.r += u_warmth * 0.08;
  c.b -= u_warmth * 0.08;
  c.g -= u_tint * 0.06;

  l = luma(c);
  c = mix(vec3(l), c, 1.0 + u_saturation);
  float sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
  c = mix(vec3(l), c, 1.0 + u_vibrance * (1.0 - clamp(sat, 0.0, 1.0)));

  if (u_hslOn > 0.5) c = applyHsl(c);

  if (u_toneAmount > 0.0) {
    l = clamp(luma(c), 0.0, 1.0);
    c += (u_shadowTone - 0.5) * u_toneAmount * (1.0 - l);
    c += (u_highlightTone - 0.5) * u_toneAmount * l;
  }

  c = c * (1.0 - u_fade * 0.22) + u_fade * 0.1;

  if (u_vignette != 0.0) {
    float aspect = u_size.x / u_size.y;
    vec2 d = (v_uv - 0.5) * (aspect > 1.0 ? vec2(1.0, 1.0 / aspect) : vec2(aspect, 1.0));
    float f = smoothstep(0.2, 0.75, length(d) * 1.2);
    if (u_vignette > 0.0) c *= 1.0 - f * u_vignette * 0.75;
    else c = mix(c, vec3(1.0), f * -u_vignette * 0.6);
  }

  if (u_grain > 0.0) {
    c += (hash(v_uv * u_size) - 0.5) * u_grain * 0.18;
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

/** Edge-preserving (bilateral) smoothing used by the skin Smooth brush. */
export const SMOOTH_FRAG = `${HEADER}
uniform float u_step;
uniform float u_sigmaColor;
void main() {
  vec3 c0 = texture2D(u_tex, v_uv).rgb;
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  float inv = 1.0 / (2.0 * u_sigmaColor * u_sigmaColor);
  for (int y = -5; y <= 5; y++) {
    for (int x = -5; x <= 5; x++) {
      vec2 off = vec2(float(x), float(y));
      vec3 c = texture2D(u_tex, v_uv + off * u_step * u_texel).rgb;
      vec3 dc = c - c0;
      float w = exp(-dot(off, off) / 24.5 - dot(dc, dc) * inv);
      sum += c * w;
      wsum += w;
    }
  }
  gl_FragColor = vec4(sum / wsum, 1.0);
}`

/** Gaussian blur (run on a downscaled copy for big, cheap blurs). */
export const BLUR_FRAG = `${HEADER}
uniform float u_step;
void main() {
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int y = -6; y <= 6; y++) {
    for (int x = -6; x <= 6; x++) {
      vec2 off = vec2(float(x), float(y));
      float w = exp(-dot(off, off) / 18.0);
      sum += texture2D(u_tex, v_uv + off * u_step * u_texel).rgb * w;
      wsum += w;
    }
  }
  gl_FragColor = vec4(sum / wsum, 1.0);
}`

/** Teeth / eye whitening: pull yellow towards neutral and lift. */
export const WHITEN_FRAG = `${HEADER}
void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;
  float l = luma(c);
  float yellow = clamp(((c.r + c.g) * 0.5 - c.b) * 3.0, 0.0, 1.0);
  c = mix(c, vec3(l), 0.35 + yellow * 0.55);
  c += (1.0 - c) * 0.28;
  c.b += 0.015;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

/** Brighten (eyes, under-eye, face): soft screen with a bit of clarity. */
export const BRIGHTEN_FRAG = `${HEADER}
void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;
  vec3 n = (texture2D(u_tex, v_uv + vec2(u_texel.x * 2.0, 0.0)).rgb
          + texture2D(u_tex, v_uv - vec2(u_texel.x * 2.0, 0.0)).rgb
          + texture2D(u_tex, v_uv + vec2(0.0, u_texel.y * 2.0)).rgb
          + texture2D(u_tex, v_uv - vec2(0.0, u_texel.y * 2.0)).rgb) * 0.25;
  c += (c - n) * 0.6;
  c = 1.0 - (1.0 - c) * (1.0 - c * 0.5);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

/** "Color" blend mode: hue/saturation from u_color, luminance from the photo. */
export const TINT_FRAG = `${HEADER}
uniform vec3 u_color;
vec3 setLum(vec3 c, float l) {
  c += l - luma(c);
  float L = luma(c);
  float n = min(min(c.r, c.g), c.b);
  float x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = L + (c - L) * L / (L - n);
  if (x > 1.0) c = L + (c - L) * (1.0 - L) / (x - L);
  return c;
}
void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;
  vec3 t = setLum(u_color, luma(c));
  gl_FragColor = vec4(clamp(mix(c, t, 0.85), 0.0, 1.0), 1.0);
}`
