import { ycc, type Box } from './lips'
import { boxBlur, smoothstep } from './skin'

export interface TeethResult {
  mask: Uint8Array
  found: number
}

/** 0..1: bright and close to white / ivory (teeth), relative to the mouth's brightness. */
function teethScore(y: number, cb: number, cr: number, meanY: number) {
  const bright = smoothstep(Math.max(75, meanY * 0.95), Math.max(105, meanY * 1.25), y)
  // Teeth sit near neutral, leaning slightly yellow (lower Cb, a touch higher Cr).
  const d = Math.hypot((cb - 120) / 13, (cr - 133) / 10)
  return bright * (1 - smoothstep(0.9, 1.5, d))
}

/** Group lip blobs that belong to the same mouth (upper + lower lip). */
function mouths(boxes: Box[]): { box: Box; parts: number }[] {
  const groups: { box: Box; parts: number }[] = []
  for (const b of boxes) {
    const g = groups.find(({ box: a }) => {
      const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
      const narrower = Math.min(a.x1 - a.x0, b.x1 - b.x0)
      const gap = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1)
      const tall = Math.max(a.y1 - a.y0, b.y1 - b.y0)
      return overlap > narrower * 0.3 && gap < tall * 2.5
    })
    if (g) {
      g.box = {
        x0: Math.min(g.box.x0, b.x0),
        y0: Math.min(g.box.y0, b.y0),
        x1: Math.max(g.box.x1, b.x1),
        y1: Math.max(g.box.y1, b.y1),
      }
      g.parts++
    } else groups.push({ box: { ...b }, parts: 1 })
  }
  return groups
}

/**
 * Find teeth: inside each mouth (found via the lips), keep bright, near-white
 * pixels that aren't lip-coloured. A closed mouth simply finds nothing.
 */
export function detectTeeth(img: ImageData, lipMask: Uint8Array, lipBoxes: Box[]): TeethResult {
  const { width: w, height: h, data } = img
  const mask = new Uint8Array(w * h)
  let found = 0

  for (const { box, parts } of mouths(lipBoxes)) {
    const bw = box.x1 - box.x0 + 1
    const bh = box.y1 - box.y0 + 1
    // Two lips: teeth are between them. One lip: teeth may be just above/below.
    const padY = parts > 1 ? bh * 0.2 : bh * 0.9
    const x0 = Math.max(0, Math.round(box.x0 + bw * 0.04))
    const x1 = Math.min(w - 1, Math.round(box.x1 - bw * 0.04))
    const y0 = Math.max(0, Math.round(box.y0 - padY))
    const y1 = Math.min(h - 1, Math.round(box.y1 + padY))
    const rw = x1 - x0 + 1
    const rh = y1 - y0 + 1
    if (rw < 4 || rh < 4) continue

    let sumY = 0
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sumY += ycc(data, (y * w + x) * 4).y
    const meanY = sumY / (rw * rh)

    const score = new Float32Array(rw * rh)
    const bin = new Uint8Array(rw * rh)
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x
        const c = ycc(data, i * 4)
        const v = teethScore(c.y, c.cb, c.cr, meanY) * (1 - lipMask[i] / 255)
        const li = (y - y0) * rw + (x - x0)
        score[li] = v
        bin[li] = v > 0.5 ? 1 : 0
      }
    }

    // Keep the substantial blobs (tooth rows), drop specks like lip shine.
    const label = new Int32Array(rw * rh)
    const queue = new Int32Array(rw * rh)
    const areas: number[] = [0]
    for (let s = 0; s < bin.length; s++) {
      if (!bin[s] || label[s]) continue
      const id = areas.length
      let head = 0
      let tail = 0
      queue[tail++] = s
      label[s] = id
      while (head < tail) {
        const i = queue[head++]
        const x = i % rw
        if (x > 0 && bin[i - 1] && !label[i - 1]) (label[i - 1] = id), (queue[tail++] = i - 1)
        if (x < rw - 1 && bin[i + 1] && !label[i + 1]) (label[i + 1] = id), (queue[tail++] = i + 1)
        if (i >= rw && bin[i - rw] && !label[i - rw]) (label[i - rw] = id), (queue[tail++] = i - rw)
        if (i + rw < bin.length && bin[i + rw] && !label[i + rw]) (label[i + rw] = id), (queue[tail++] = i + rw)
      }
      areas.push(tail)
    }
    const largest = Math.max(0, ...areas)
    const minArea = Math.max(30, largest * 0.15, rw * rh * 0.004)
    const keep = areas.map((a) => a >= minArea)
    if (!keep.some(Boolean)) continue
    found++

    // Soft mask: the score inside kept blobs (slightly grown), lightly blurred.
    const gate = new Float32Array(rw * rh)
    for (let i = 0; i < gate.length; i++) if (keep[label[i]]) gate[i] = 1
    boxBlur(gate, rw, rh, 2)
    const local = new Float32Array(rw * rh)
    for (let i = 0; i < local.length; i++) local[i] = gate[i] > 0.01 ? score[i] * Math.min(1, gate[i] * 3) : 0
    boxBlur(local, rw, rh, 1)
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const v = smoothstep(0.15, 0.6, local[y * rw + x]) * 255
        const i = (y + y0) * w + x + x0
        if (v > mask[i]) mask[i] = v
      }
    }
  }
  return { mask, found }
}
