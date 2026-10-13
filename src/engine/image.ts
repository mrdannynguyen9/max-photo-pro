import { getProcessor, snapshotCanvas } from './gl'
import type { ShaderParams } from './adjust'

/**
 * Longest edge we edit at. iPhone Safari caps canvas memory, and every undo
 * step keeps a full copy of the pixels, so 2048 is a safe sweet spot
 * (~3MP for a 4:3 photo). Raise carefully.
 */
export const MAX_EDGE = 2048

export function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext('2d', { willReadFrequently: true })!
}

export function readPixels(c: HTMLCanvasElement): ImageData {
  return ctx2d(c).getImageData(0, 0, c.width, c.height)
}

export function canvasFromImageData(data: ImageData): HTMLCanvasElement {
  const c = createCanvas(data.width, data.height)
  ctx2d(c).putImageData(data, 0, 0)
  return c
}

export function cloneImageData(d: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(d.data), d.width, d.height)
}

/** Free the backing store early — iOS is slow to GC canvas memory. */
export function releaseCanvas(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

/** Decode a picked file (EXIF orientation applied by the browser) and fit to MAX_EDGE. */
export async function loadImageFile(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    // onload rather than img.decode(): decode() can stall until the page next
    // paints, which never happens while the tab is in the background.
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not decode image'))
      img.src = url
    })
    return scaleToFit(img, img.naturalWidth, img.naturalHeight, MAX_EDGE)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** High-quality downscale by repeated halving, then a final exact step. */
export function scaleToFit(
  src: CanvasImageSource,
  sw: number,
  sh: number,
  maxEdge: number,
): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(sw, sh))
  const tw = Math.max(1, Math.round(sw * scale))
  const th = Math.max(1, Math.round(sh * scale))
  let cur: CanvasImageSource = src
  let cw = sw
  let ch = sh
  while (cw / 2 >= tw && ch / 2 >= th) {
    const half = createCanvas(Math.round(cw / 2), Math.round(ch / 2))
    const hc = half.getContext('2d')!
    hc.imageSmoothingQuality = 'high'
    hc.drawImage(cur, 0, 0, half.width, half.height)
    if (cur instanceof HTMLCanvasElement && cur !== src) releaseCanvas(cur)
    cur = half
    cw = half.width
    ch = half.height
  }
  const out = createCanvas(tw, th)
  const oc = ctx2d(out)
  oc.imageSmoothingQuality = 'high'
  oc.drawImage(cur, 0, 0, tw, th)
  if (cur instanceof HTMLCanvasElement && cur !== src) releaseCanvas(cur)
  return out
}

/** Render the final image (pixels + colour adjustments) at full resolution. */
export function renderFinal(base: HTMLCanvasElement, params: ShaderParams): HTMLCanvasElement {
  const p = getProcessor()
  p.upload(base)
  p.drawColor(params)
  return snapshotCanvas(p)
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/jpeg', quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality),
  )
}
