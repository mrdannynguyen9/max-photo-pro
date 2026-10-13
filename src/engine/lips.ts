import { boxBlur, smoothstep } from './skin'

/**
 * Lip finding without AI: lips are noticeably redder (higher Cr) than the
 * surrounding skin, sit inside a skin region, and are wider than they are tall.
 * Plus a tap-to-select fallback that grows a region of lip-coloured pixels.
 */

export interface SkinTone {
  cb: number
  cr: number
  ok: boolean
}

export function ycc(d: Uint8ClampedArray, j: number) {
  const r = d[j]
  const g = d[j + 1]
  const b = d[j + 2]
  return {
    y: 0.299 * r + 0.587 * g + 0.114 * b,
    cb: 128 - 0.168736 * r - 0.331264 * g + 0.5 * b,
    cr: 128 + 0.5 * r - 0.418688 * g - 0.081312 * b,
  }
}

/** Average chroma of confidently-detected skin. */
export function skinTone(img: ImageData, skin: Uint8Array): SkinTone {
  let cb = 0
  let cr = 0
  let n = 0
  for (let i = 0; i < skin.length; i += 3) {
    if (skin[i] < 220) continue
    const c = ycc(img.data, i * 4)
    cb += c.cb
    cr += c.cr
    n++
  }
  const ok = n > skin.length / 3 / 400
  return ok ? { cb: cb / n, cr: cr / n, ok } : { cb: 104, cr: 150, ok }
}

/** 0..1: how lip-like a pixel is compared with this person's skin. */
function lipScore(y: number, cb: number, cr: number, tone: SkinTone) {
  return (
    smoothstep(6, 14, cr - tone.cr) *
    (1 - smoothstep(12, 24, cb - tone.cb)) *
    smoothstep(25, 50, y) *
    (1 - smoothstep(205, 240, y))
  )
}

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface LipResult {
  mask: Uint8Array
  found: number
  /** Full-resolution bounding box of each detected lip blob. */
  boxes: Box[]
}

export function detectLips(img: ImageData, skin: Uint8Array, tone: SkinTone): LipResult {
  const { width: w, height: h, data } = img
  const mask = new Uint8Array(w * h)
  const boxes: Box[] = []
  if (!tone.ok) return { mask, found: 0, boxes }

  // --- 1. Find lip-shaped candidate blobs on a small copy ---
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 400))
  const lw = Math.floor(w / step)
  const lh = Math.floor(h / step)
  const ln = lw * lh
  const density = new Float32Array(ln)
  const cand = new Uint8Array(ln)
  const scoreLow = new Float32Array(ln)
  for (let ly = 0; ly < lh; ly++) {
    for (let lx = 0; lx < lw; lx++) {
      const i = ly * lw + lx
      const fi = (ly * step + (step >> 1)) * w + lx * step + (step >> 1)
      const c = ycc(data, fi * 4)
      scoreLow[i] = lipScore(c.y, c.cb, c.cr, tone)
      density[i] = skin[fi] / 255
    }
  }
  // Lips must be surrounded by skin (inside a face).
  const R = Math.max(3, Math.round(Math.max(lw, lh) / 25))
  boxBlur(density, lw, lh, R)
  boxBlur(density, lw, lh, R)
  for (let i = 0; i < ln; i++) cand[i] = scoreLow[i] > 0.5 && density[i] > 0.3 ? 1 : 0

  // --- 2. Connected components, keep the lip-shaped ones ---
  const label = new Int32Array(ln)
  const queue = new Int32Array(ln)
  const comps: { id: number; area: number; x0: number; y0: number; x1: number; y1: number }[] = []
  let next = 1
  for (let s = 0; s < ln; s++) {
    if (!cand[s] || label[s]) continue
    const id = next++
    let head = 0
    let tail = 0
    queue[tail++] = s
    label[s] = id
    let x0 = lw, y0 = lh, x1 = 0, y1 = 0
    while (head < tail) {
      const i = queue[head++]
      const x = i % lw
      const y = (i / lw) | 0
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (x > 0 && cand[i - 1] && !label[i - 1]) (label[i - 1] = id), (queue[tail++] = i - 1)
      if (x < lw - 1 && cand[i + 1] && !label[i + 1]) (label[i + 1] = id), (queue[tail++] = i + 1)
      if (y > 0 && cand[i - lw] && !label[i - lw]) (label[i - lw] = id), (queue[tail++] = i - lw)
      if (y < lh - 1 && cand[i + lw] && !label[i + lw]) (label[i + lw] = id), (queue[tail++] = i + lw)
    }
    comps.push({ id, area: tail, x0, y0, x1, y1 })
  }
  const minArea = Math.max(12, ln * 0.0003)
  const good = comps.filter((c) => {
    const bw = c.x1 - c.x0 + 1
    const bh = c.y1 - c.y0 + 1
    const aspect = bw / bh
    return c.area >= minArea && aspect >= 1.25 && aspect <= 7 && c.area / (bw * bh) >= 0.3 && bw <= lw * 0.6
  })
  if (!good.length) return { mask, found: 0, boxes }
  good.sort((a, b) => b.area - a.area)
  const kept = good.filter((c) => c.area >= good[0].area * 0.25).slice(0, 6)

  // Slightly grown low-res gate around the kept blobs.
  const keepIds = new Set(kept.map((c) => c.id))
  const gate = new Float32Array(ln)
  for (let i = 0; i < ln; i++) if (keepIds.has(label[i])) gate[i] = 1
  boxBlur(gate, lw, lh, 2)

  // --- 3. Full-resolution, soft-edged mask inside each blob's box ---
  for (const c of kept) {
    boxes.push({
      x0: c.x0 * step,
      y0: c.y0 * step,
      x1: Math.min(w - 1, (c.x1 + 1) * step),
      y1: Math.min(h - 1, (c.y1 + 1) * step),
    })
    const padX = Math.ceil((c.x1 - c.x0 + 1) * 0.15) + 2
    const padY = Math.ceil((c.y1 - c.y0 + 1) * 0.25) + 2
    const fx0 = Math.max(0, (c.x0 - padX) * step)
    const fy0 = Math.max(0, (c.y0 - padY) * step)
    const fx1 = Math.min(w - 1, (c.x1 + padX + 1) * step)
    const fy1 = Math.min(h - 1, (c.y1 + padY + 1) * step)
    const rw = fx1 - fx0 + 1
    const rh = fy1 - fy0 + 1
    const local = new Float32Array(rw * rh)
    for (let y = fy0; y <= fy1; y++) {
      const ly = Math.min(lh - 1, (y / step) | 0)
      for (let x = fx0; x <= fx1; x++) {
        const g = gate[ly * lw + Math.min(lw - 1, (x / step) | 0)]
        if (g <= 0.01) continue
        const cc = ycc(data, (y * w + x) * 4)
        local[(y - fy0) * rw + (x - fx0)] = lipScore(cc.y, cc.cb, cc.cr, tone) * Math.min(1, g * 3)
      }
    }
    boxBlur(local, rw, rh, Math.max(1, Math.round(step * 0.75)))
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const v = smoothstep(0.15, 0.6, local[y * rw + x]) * 255
        const i = (y + fy0) * w + x + fx0
        if (v > mask[i]) mask[i] = v
      }
    }
  }
  return { mask, found: kept.length, boxes }
}

export interface RegionResult {
  x0: number
  y0: number
  w: number
  h: number
  data: Uint8Array
}

/**
 * Tap-to-select: flood out from the tapped pixel over similar-coloured pixels
 * (within maxR), stopping where the colour turns back into skin.
 */
export function growRegion(img: ImageData, sx: number, sy: number, tone: SkinTone, maxR: number): RegionResult | null {
  const { width: w, height: h, data } = img
  sx = Math.round(sx)
  sy = Math.round(sy)
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null

  let y0 = 0, cb0 = 0, cr0 = 0, n = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = Math.min(w - 1, Math.max(0, sx + dx))
      const y = Math.min(h - 1, Math.max(0, sy + dy))
      const c = ycc(data, (y * w + x) * 4)
      y0 += c.y
      cb0 += c.cb
      cr0 += c.cr
      n++
    }
  }
  y0 /= n
  cb0 /= n
  cr0 /= n
  // Stop roughly halfway between the lip colour and the skin colour.
  const tol = tone.ok ? Math.max(5, Math.min(12, Math.hypot(cr0 - tone.cr, cb0 - tone.cb) * 0.55)) : 9

  const bx0 = Math.max(0, Math.floor(sx - maxR))
  const by0 = Math.max(0, Math.floor(sy - maxR))
  const bx1 = Math.min(w - 1, Math.ceil(sx + maxR))
  const by1 = Math.min(h - 1, Math.ceil(sy + maxR))
  const bw = bx1 - bx0 + 1
  const bh = by1 - by0 + 1
  const seen = new Uint8Array(bw * bh)
  const queue = new Int32Array(bw * bh)
  const R2 = maxR * maxR
  let head = 0
  let tail = 0
  const s = (sy - by0) * bw + (sx - bx0)
  seen[s] = 1
  queue[tail++] = s
  let minX = sx, minY = sy, maxX = sx, maxY = sy
  const ok = (lx: number, ly: number) => {
    const x = lx + bx0
    const y = ly + by0
    if ((x - sx) ** 2 + (y - sy) ** 2 > R2) return false
    const c = ycc(data, (y * w + x) * 4)
    return Math.abs(c.y - y0) < 70 && Math.hypot(c.cb - cb0, c.cr - cr0) < tol
  }
  while (head < tail) {
    const i = queue[head++]
    const lx = i % bw
    const ly = (i / bw) | 0
    const x = lx + bx0
    const y = ly + by0
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    const nb = [
      [lx - 1, ly],
      [lx + 1, ly],
      [lx, ly - 1],
      [lx, ly + 1],
    ]
    for (const [nx, ny] of nb) {
      if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
      const j = ny * bw + nx
      if (seen[j]) continue
      seen[j] = 1
      if (ok(nx, ny)) queue[tail++] = j
      else seen[j] = 2
    }
  }
  if (tail < 20) return null

  // Soft edges: blur the selection a touch.
  const m = 3
  const rx0 = Math.max(0, minX - m)
  const ry0 = Math.max(0, minY - m)
  const rx1 = Math.min(w - 1, maxX + m)
  const ry1 = Math.min(h - 1, maxY + m)
  const rw = rx1 - rx0 + 1
  const rh = ry1 - ry0 + 1
  const local = new Float32Array(rw * rh)
  for (let y = ry0; y <= ry1; y++) {
    for (let x = rx0; x <= rx1; x++) {
      const lx = x - bx0
      const ly = y - by0
      if (lx >= 0 && ly >= 0 && lx < bw && ly < bh && seen[ly * bw + lx] === 1) local[(y - ry0) * rw + (x - rx0)] = 1
    }
  }
  boxBlur(local, rw, rh, 2)
  const out = new Uint8Array(rw * rh)
  for (let i = 0; i < out.length; i++) out[i] = smoothstep(0.1, 0.7, local[i]) * 255
  return { x0: rx0, y0: ry0, w: rw, h: rh, data: out }
}
