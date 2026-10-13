import { getProcessor, snapshotCanvas } from './gl'
import { BLUR_FRAG, BRIGHTEN_FRAG, SMOOTH_FRAG, TINT_FRAG, WHITEN_FRAG } from './shaders'
import { createCanvas, ctx2d, readPixels, releaseCanvas, scaleToFit } from './image'

export type EffectKind = 'smooth' | 'whiten' | 'brighten' | 'blur' | 'tint'

/**
 * Builds the fully-applied "effect layer" for a brush tool. The brush then
 * paints a mask that reveals this layer over the photo.
 */
export function computeEffect(
  kind: EffectKind,
  base: HTMLCanvasElement,
  color: [number, number, number] = [1, 0, 0],
): ImageData {
  const p = getProcessor()
  const { width: w, height: h } = base

  if (kind === 'blur') {
    // Blur a small copy, then scale back up: big soft blur for little cost.
    const small = scaleToFit(base, w, h, 480)
    p.upload(small)
    p.draw(BLUR_FRAG, { u_step: 1.4 })
    const pass1 = snapshotCanvas(p)
    p.upload(pass1)
    p.draw(BLUR_FRAG, { u_step: 1.4 })
    const blurred = snapshotCanvas(p)
    const out = createCanvas(w, h)
    const oc = ctx2d(out)
    oc.imageSmoothingQuality = 'high'
    oc.drawImage(blurred, 0, 0, w, h)
    const data = readPixels(out)
    ;[small, pass1, blurred, out].forEach(releaseCanvas)
    return data
  }

  p.upload(base)
  if (kind === 'smooth') {
    const step = Math.max(1, Math.min(w, h) / 900)
    p.draw(SMOOTH_FRAG, { u_step: step, u_sigmaColor: 0.09 })
    const pass1 = snapshotCanvas(p)
    p.upload(pass1)
    p.draw(SMOOTH_FRAG, { u_step: step * 0.6, u_sigmaColor: 0.07 })
    releaseCanvas(pass1)
  } else if (kind === 'whiten') {
    p.draw(WHITEN_FRAG)
  } else if (kind === 'brighten') {
    p.draw(BRIGHTEN_FRAG)
  } else {
    p.draw(TINT_FRAG, { u_color: color })
  }
  const snap = snapshotCanvas(p)
  const data = readPixels(snap)
  releaseCanvas(snap)
  return data
}
