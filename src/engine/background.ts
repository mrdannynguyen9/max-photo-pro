import type { RegionResult } from './lips'
import { boxBlur, smoothstep } from './skin'

/**
 * Background finding without AI. In most portraits the background is what
 * touches the photo's edges, so: sample the colours along the border, then
 * flood inward from the border through pixels that match those colours (or
 * change only gradually, like a sky or a lit wall). Skin is never taken.
 *
 * Works well on plain or simple backgrounds; busy scenes need the tap and
 * brush tools in the Background panel.
 */

type RGB = [number, number, number]

const dist = (a: RGB, r: number, g: number, b: number) => Math.hypot(a[0] - r, a[1] - g, a[2] - b)

/** Representative border colours (simple k-means), dropping rare ones. */
function palette(samples: RGB[], k: number, minShare: number): RGB[] {
  const centers: RGB[] = []
  for (let i = 0; i < k; i++) centers.push([...samples[Math.floor(((i + 0.5) / k) * samples.length)]])
  for (let iter = 0; iter < 8; iter++) {
    const sum = centers.map(() => [0, 0, 0, 0])
    for (const s of samples) {
      let best = 0
      let bd = Infinity
      centers.forEach((c, i) => {
        const d = dist(c, s[0], s[1], s[2])
        if (d < bd) (bd = d), (best = i)
      })
      const t = sum[best]
      t[0] += s[0]
      t[1] += s[1]
      t[2] += s[2]
      t[3]++
    }
    sum.forEach((t, i) => {
      if (t[3]) centers[i] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]
    })
    if (iter === 7) {
      // Colours that cover only a little of the border (a shoulder or arm
      // touching the side) are the subject, not the background.
      const kept = centers.filter((_, i) => sum[i][3] >= samples.length * minShare)
      if (kept.length) return kept
    }
  }
  return centers
}

export interface BackgroundResult {
  /** 0..255 per pixel: how much is background. */
  mask: Uint8Array
  /** Whether a plausible background was found. */
  found: boolean
}

export function detectBackground(img: ImageData, skin: Uint8Array): BackgroundResult {
  const { width: w, height: h, data } = img
  const empty = { mask: new Uint8Array(w * h), found: false }

  // Work on a small, lightly smoothed copy (noise would break the flood).
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 400))
  const lw = Math.floor(w / step)
  const lh = Math.floor(h / step)
  const ln = lw * lh
  const R = new Float32Array(ln)
  const G = new Float32Array(ln)
  const B = new Float32Array(ln)
  const S = new Float32Array(ln)
  for (let ly = 0; ly < lh; ly++) {
    for (let lx = 0; lx < lw; lx++) {
      const i = ly * lw + lx
      const fi = (ly * step + (step >> 1)) * w + lx * step + (step >> 1)
      R[i] = data[fi * 4]
      G[i] = data[fi * 4 + 1]
      B[i] = data[fi * 4 + 2]
      S[i] = skin[fi] / 255
    }
  }
  boxBlur(R, lw, lh, 1)
  boxBlur(G, lw, lh, 1)
  boxBlur(B, lw, lh, 1)

  // Learn the background colours from the top edge and the upper part of the
  // sides only: the subject's shirt and shoulders usually run off the bottom
  // and lower sides. The flood may still start anywhere on the border.
  const border: number[] = []
  for (let x = 0; x < lw; x++) border.push(x, (lh - 1) * lw + x)
  for (let y = 1; y < lh - 1; y++) border.push(y * lw, y * lw + lw - 1)
  const learnFrom = border.filter((i) => i < lw || ((i / lw) | 0) < lh * 0.6)
  const samples: RGB[] = learnFrom.map((i) => [R[i], G[i], B[i]])
  const pal = palette(samples, 4, 0.12)
  const palDist = (i: number) => Math.min(...pal.map((c) => dist(c, R[i], G[i], B[i])))

  // Flood from the border.
  const T = 32 // close to a border colour
  const STEP = 10 // or only a gentle change from the neighbouring background
  const bg = new Uint8Array(ln)
  const queue = new Int32Array(ln)
  let head = 0
  let tail = 0
  for (const i of border) {
    if (!bg[i] && S[i] < 0.5 && palDist(i) < T * 1.6) {
      bg[i] = 1
      queue[tail++] = i
    }
  }
  while (head < tail) {
    const i = queue[head++]
    const x = i % lw
    const y = (i / lw) | 0
    const nb = [x > 0 ? i - 1 : -1, x < lw - 1 ? i + 1 : -1, y > 0 ? i - lw : -1, y < lh - 1 ? i + lw : -1]
    for (const j of nb) {
      if (j < 0 || bg[j] || S[j] >= 0.5) continue
      const local = Math.hypot(R[j] - R[i], G[j] - G[i], B[j] - B[i])
      const pd = palDist(j)
      if (pd < T || (local < STEP && pd < T * 2.2)) {
        bg[j] = 1
        queue[tail++] = j
      }
    }
  }

  const share = tail / ln
  if (share < 0.05 || share > 0.95) return empty
  // A real backdrop wraps most of the photo's edge. Scattered matches on a
  // busy scene don't, and a patchy result is worse than none.
  const borderCover = border.filter((i) => bg[i]).length / border.length
  if (borderCover < 0.5) return empty

  // Swallow small leftover specks inside the background.
  const fgLabel = new Int32Array(ln)
  for (let s = 0; s < ln; s++) {
    if (bg[s] || fgLabel[s]) continue
    head = 0
    tail = 0
    queue[tail++] = s
    fgLabel[s] = 1
    while (head < tail) {
      const i = queue[head++]
      const x = i % lw
      const nb = [x > 0 ? i - 1 : -1, x < lw - 1 ? i + 1 : -1, i - lw, i + lw]
      for (const j of nb) {
        if (j < 0 || j >= ln || bg[j] || fgLabel[j]) continue
        fgLabel[j] = 1
        queue[tail++] = j
      }
    }
    if (tail < ln * 0.002) for (let k = 0; k < tail; k++) bg[queue[k]] = 1
  }

  // Up to full resolution, sharpening the edge band with the real colours.
  const soft = new Float32Array(ln)
  for (let i = 0; i < ln; i++) soft[i] = bg[i]
  boxBlur(soft, lw, lh, 1)
  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(lh - 1.001, Math.max(0, y / step - 0.5))
    const y0 = Math.floor(fy)
    const ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(lw - 1.001, Math.max(0, x / step - 0.5))
      const x0 = Math.floor(fx)
      const tx = fx - x0
      const a = y0 * lw + x0
      let m =
        (soft[a] * (1 - tx) + soft[a + 1] * tx) * (1 - ty) + (soft[a + lw] * (1 - tx) + soft[a + lw + 1] * tx) * ty
      const i = y * w + x
      if (m > 0.02 && m < 0.98) {
        // In the edge band: decide by how close this pixel is to the background colours.
        const j = i * 4
        const pd = Math.min(...pal.map((c) => dist(c, data[j], data[j + 1], data[j + 2])))
        const byColour = 1 - smoothstep(T * 0.6, T * 1.6, pd)
        m = smoothstep(0.25, 0.75, (m + byColour) / 2)
      }
      if (skin[i] > 128) m *= 1 - (skin[i] - 128) / 127
      mask[i] = m * 255
    }
  }
  return { mask, found: true }
}

/**
 * Tap-to-remove ("magic wand"): select every connected pixel similar in
 * colour to the tapped spot, across the whole photo.
 */
export function wandRegion(img: ImageData, sx: number, sy: number, tolerance = 30): RegionResult | null {
  const { width: w, height: h, data } = img
  sx = Math.round(sx)
  sy = Math.round(sy)
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null
  let r0 = 0, g0 = 0, b0 = 0, n = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = Math.min(w - 1, Math.max(0, sx + dx))
      const y = Math.min(h - 1, Math.max(0, sy + dy))
      const j = (y * w + x) * 4
      r0 += data[j]
      g0 += data[j + 1]
      b0 += data[j + 2]
      n++
    }
  }
  const seed: RGB = [r0 / n, g0 / n, b0 / n]
  const seen = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  let head = 0
  let tail = 0
  const s0 = sy * w + sx
  seen[s0] = 1
  queue[tail++] = s0
  let minX = sx, minY = sy, maxX = sx, maxY = sy
  while (head < tail) {
    const i = queue[head++]
    const x = i % w
    const y = (i / w) | 0
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]
    for (const j of nb) {
      if (j < 0 || seen[j]) continue
      seen[j] = 2
      const k = j * 4
      if (dist(seed, data[k], data[k + 1], data[k + 2]) < tolerance) {
        seen[j] = 1
        queue[tail++] = j
      }
    }
  }
  if (tail < 20) return null

  const m = 2
  const rx0 = Math.max(0, minX - m)
  const ry0 = Math.max(0, minY - m)
  const rx1 = Math.min(w - 1, maxX + m)
  const ry1 = Math.min(h - 1, maxY + m)
  const rw = rx1 - rx0 + 1
  const rh = ry1 - ry0 + 1
  const local = new Float32Array(rw * rh)
  for (let y = ry0; y <= ry1; y++)
    for (let x = rx0; x <= rx1; x++) if (seen[y * w + x] === 1) local[(y - ry0) * rw + (x - rx0)] = 1
  boxBlur(local, rw, rh, 1)
  const out = new Uint8Array(rw * rh)
  for (let i = 0; i < out.length; i++) out[i] = smoothstep(0.15, 0.65, local[i]) * 255
  return { x0: rx0, y0: ry0, w: rw, h: rh, data: out }
}

/** A flat colour image, used as the "effect" the background mask reveals. */
export function solidImage(w: number, h: number, [r, g, b]: RGB): ImageData {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < d.length; i += 4) {
    d[i] = r
    d[i + 1] = g
    d[i + 2] = b
    d[i + 3] = 255
  }
  return new ImageData(d, w, h)
}
