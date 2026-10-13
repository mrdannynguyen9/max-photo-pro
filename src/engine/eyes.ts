import { ycc } from './lips'
import { boxBlur } from './skin'

export interface Eye {
  x: number
  y: number
  /** Roughly half the eye's width, in image pixels. */
  r: number
}

interface Blob {
  area: number
  x0: number
  y0: number
  x1: number
  y1: number
  cx: number
  cy: number
  score: number
}

/** 4-connected components of a binary mask, restricted to a box. */
function components(bin: Uint8Array, w: number, box: { x0: number; y0: number; x1: number; y1: number }) {
  const label = new Int32Array(bin.length)
  const queue = new Int32Array(bin.length)
  const out: { pixels: Int32Array; x0: number; y0: number; x1: number; y1: number }[] = []
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const s = y * w + x
      if (!bin[s] || label[s]) continue
      let head = 0
      let tail = 0
      queue[tail++] = s
      label[s] = 1
      let bx0 = x, by0 = y, bx1 = x, by1 = y
      while (head < tail) {
        const i = queue[head++]
        const px = i % w
        const py = (i / w) | 0
        if (px < bx0) bx0 = px
        if (px > bx1) bx1 = px
        if (py < by0) by0 = py
        if (py > by1) by1 = py
        const nb = [px > box.x0 ? i - 1 : -1, px < box.x1 ? i + 1 : -1, py > box.y0 ? i - w : -1, py < box.y1 ? i + w : -1]
        for (const j of nb) {
          if (j >= 0 && bin[j] && !label[j]) {
            label[j] = 1
            queue[tail++] = j
          }
        }
      }
      out.push({ pixels: queue.slice(0, tail), x0: bx0, y0: by0, x1: bx1, y1: by1 })
    }
  }
  return out
}

/**
 * Find eyes without AI. Within each face (a big skin region), eyes are holes
 * in the skin that contain both bright, near-white pixels (the whites) and
 * dark pixels (iris/lashes) — which tells them apart from eyebrows, nostrils
 * and the mouth. Eyes are then paired by size and height.
 */
export function detectEyes(img: ImageData, skin: Uint8Array): Eye[] {
  const { width: w, height: h, data } = img
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 400))
  const lw = Math.floor(w / step)
  const lh = Math.floor(h / step)
  const ln = lw * lh
  const skinLow = new Float32Array(ln)
  const Y = new Float32Array(ln)
  const neutral = new Uint8Array(ln)
  for (let ly = 0; ly < lh; ly++) {
    for (let lx = 0; lx < lw; lx++) {
      const i = ly * lw + lx
      const fi = (ly * step + (step >> 1)) * w + lx * step + (step >> 1)
      const c = ycc(data, fi * 4)
      skinLow[i] = skin[fi] / 255
      Y[i] = c.y
      neutral[i] = Math.abs(c.cb - 128) < 14 && Math.abs(c.cr - 130) < 14 ? 1 : 0
    }
  }

  // Faces: large connected skin regions.
  const skinBin = new Uint8Array(ln)
  for (let i = 0; i < ln; i++) skinBin[i] = skinLow[i] > 0.5 ? 1 : 0
  const faces = components(skinBin, lw, { x0: 0, y0: 0, x1: lw - 1, y1: lh - 1 })
    .filter((f) => f.pixels.length >= ln * 0.01)
    .sort((a, b) => b.pixels.length - a.pixels.length)
    .slice(0, 4)

  const eyes: Eye[] = []
  for (const face of faces) {
    let meanY = 0
    for (const i of face.pixels) meanY += Y[i]
    meanY /= face.pixels.length

    // Skin density around each pixel: high inside the face, including its holes.
    const R = Math.max(4, Math.round(Math.sqrt(face.pixels.length) / 8))
    const fw = face.x1 - face.x0 + 1
    const fh = face.y1 - face.y0 + 1
    const dens = new Float32Array(fw * fh)
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) dens[y * fw + x] = skinBin[(y + face.y0) * lw + x + face.x0]
    boxBlur(dens, fw, fh, R)

    // Holes in the face: non-skin, or much darker than the face. (A brown
    // iris has the same colour as darker skin, so colour alone splits eyes.)
    const raw = new Float32Array(fw * fh)
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const i = (y + face.y0) * lw + x + face.x0
        if (dens[y * fw + x] > 0.45 && (!skinBin[i] || Y[i] < meanY * 0.6)) raw[y * fw + x] = 1
      }
    }
    // Close small gaps so each eye stays one piece.
    boxBlur(raw, fw, fh, 1)
    const holes = new Uint8Array(ln)
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) if (raw[y * fw + x] > 0.3) holes[(y + face.y0) * lw + x + face.x0] = 1

    const blobs: Blob[] = []
    for (const c of components(holes, lw, face)) {
      const bw = c.x1 - c.x0 + 1
      const bh = c.y1 - c.y0 + 1
      const area = c.pixels.length
      if (area < 6 || bw < 3) continue
      const aspect = bw / bh
      if (aspect < 0.9 || aspect > 5) continue
      if (bw > fw * 0.4) continue
      let bright = 0
      let dark = 0
      for (const i of c.pixels) {
        if (neutral[i] && Y[i] > Math.max(90, meanY * 0.85)) bright++
        if (Y[i] < meanY * 0.55) dark++
      }
      // An eye shows both its white and its iris.
      if (bright < area * 0.04 || dark < area * 0.04) continue
      blobs.push({
        area,
        x0: c.x0,
        y0: c.y0,
        x1: c.x1,
        y1: c.y1,
        cx: (c.x0 + c.x1 + 1) / 2,
        cy: (c.y0 + c.y1 + 1) / 2,
        score: area * Math.min(bright, dark),
      })
    }
    if (!blobs.length) continue

    // Best pair: similar size, similar height, sensible spacing.
    let best: [Blob, Blob] | null = null
    let bestScore = 0
    for (let a = 0; a < blobs.length; a++) {
      for (let b = a + 1; b < blobs.length; b++) {
        const A = blobs[a]
        const B = blobs[b]
        const wa = A.x1 - A.x0 + 1
        const wb = B.x1 - B.x0 + 1
        const avgW = (wa + wb) / 2
        const dx = Math.abs(A.cx - B.cx)
        const dy = Math.abs(A.cy - B.cy)
        if (Math.max(wa, wb) / Math.min(wa, wb) > 2.2) continue
        if (dy > avgW * 0.6 || dx < avgW * 1.3 || dx > avgW * 5) continue
        const sc = A.score + B.score
        if (sc > bestScore) {
          bestScore = sc
          best = [A, B]
        }
      }
    }
    const chosen = best ?? (blobs.length === 1 ? [blobs[0]] : [])
    for (const b of chosen) {
      eyes.push({
        x: b.cx * step,
        y: b.cy * step,
        r: Math.max(6, ((b.x1 - b.x0 + 1) * step) / 2),
      })
    }
  }
  return eyes
}
