/**
 * Colour-based skin detection (no AI). Skin of every tone sits in a compact
 * region of the YCbCr chroma plane, while hair, eyes, lips, teeth, clothes
 * and most backgrounds fall outside it. Returns a soft 0..255 mask.
 *
 * It can be fooled by skin-coloured things (wood, sand, beige walls) — the
 * eraser in the Smooth tool is there to clean those up.
 */
export function detectSkin(img: ImageData): Uint8Array {
  const { width: w, height: h, data } = img
  const n = w * h
  const raw = new Float32Array(n)

  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = data[j]
    const g = data[j + 1]
    const b = data[j + 2]
    const y = 0.299 * r + 0.587 * g + 0.114 * b
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    // Normalised distance from the centre of the skin chroma ellipse.
    const u = (cb - 104) / 26
    const v2 = (cr - 153) / 21
    const d = Math.sqrt(u * u + v2 * v2)
    if (d >= 1.15) continue
    let v = 1 - smoothstep(0.75, 1.15, d)
    // Very dark pixels have unreliable chroma (shadows, hair, pupils).
    v *= smoothstep(30, 65, y)
    raw[i] = v
  }

  // Blur, then re-sharpen the edge: fills pores/blemishes inside the face and
  // drops isolated specks, while keeping a soft transition at the boundary.
  const radius = Math.max(2, Math.round(Math.min(w, h) / 220))
  boxBlur(raw, w, h, radius)
  boxBlur(raw, w, h, radius)

  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = smoothstep(0.3, 0.7, raw[i]) * 255
  return out
}

export function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** In-place separable box blur using running sums (O(n) per pass). */
export function boxBlur(a: Float32Array, w: number, h: number, r: number) {
  const size = r * 2 + 1
  const tmp = new Float32Array(w)
  // Horizontal pass.
  for (let y = 0; y < h; y++) {
    const row = y * w
    let sum = 0
    for (let x = -r; x <= r; x++) sum += a[row + (x < 0 ? 0 : x >= w ? w - 1 : x)]
    for (let x = 0; x < w; x++) {
      tmp[x] = sum / size
      const add = x + r + 1
      const sub = x - r
      sum += a[row + (add >= w ? w - 1 : add)] - a[row + (sub < 0 ? 0 : sub)]
    }
    a.set(tmp, row)
  }
  // Vertical pass, row by row with per-column running sums (cache friendly).
  const src = a.slice()
  const sums = new Float32Array(w)
  for (let y = -r; y <= r; y++) {
    const row = (y < 0 ? 0 : y >= h ? h - 1 : y) * w
    for (let x = 0; x < w; x++) sums[x] += src[row + x]
  }
  for (let y = 0; y < h; y++) {
    const row = y * w
    const add = Math.min(h - 1, y + r + 1) * w
    const sub = Math.max(0, y - r) * w
    for (let x = 0; x < w; x++) {
      a[row + x] = sums[x] / size
      sums[x] += src[add + x] - src[sub + x]
    }
  }
}
