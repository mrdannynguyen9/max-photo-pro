import type { Eye } from './eyes'
import { cloneImageData } from './image'
import { ReshapeTool, type PointerTool, type ReshapeMode, type ToolPoint } from './tools'

export type EyesMode = 'tap' | Exclude<ReshapeMode, 'push'>

/** How far the warp reaches around an eye, relative to its radius. */
const REACH = 2
/** Centre magnification at the slider's ends (+100 / -100). */
const MAX_GROW = 0.32
const MAX_SHRINK = 0.22

type Undo = { kind: 'manual' } | { kind: 'eyes'; eyes: Eye[] }

/**
 * Eye resizing. The size slider applies a smooth bulge (or pinch) centred on
 * each marked eye; the Enlarge/Shrink/Restore brushes add manual tweaks on top
 * (a ReshapeTool sampling the auto-warped image). In Tap mode, tapping adds an
 * eye marker, or removes the one you tapped.
 */
export class EyesTool implements PointerTool {
  private warped: ImageData
  private manual: ReshapeTool
  private amount = 0
  private eyes: Eye[]
  private warpedRects: { x0: number; y0: number; x1: number; y1: number }[] = []
  private tap: ToolPoint | null = null
  private undos: Undo[] = []
  private frame = 0
  private eyesEdited = false
  mode: EyesMode = 'tap'
  onChange: (() => void) | null = null

  constructor(
    private src: ImageData,
    eyes: Eye[],
  ) {
    this.eyes = eyes
    this.warped = cloneImageData(src)
    this.manual = new ReshapeTool(this.warped)
  }

  get out() {
    return this.manual.out
  }

  get undoCount() {
    return this.undos.length
  }

  get changed() {
    return (this.amount !== 0 && this.eyes.length > 0) || this.manual.changed || this.eyesEdited
  }

  /** Eye markers to draw over the photo. */
  get markers(): readonly Eye[] {
    return this.eyes
  }

  /** -1..1 from the size slider. */
  setAmount(a: number) {
    this.amount = a
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.rewarp()
    })
  }

  sync() {
    if (!this.frame) return
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.rewarp()
  }

  /** Rebuild the auto-warped pixels around every eye, then re-apply manual tweaks. */
  private rewarp() {
    const { width: w, height: h } = this.src
    const s = this.src.data
    const d = this.warped.data
    const old = this.warpedRects
    for (const r of old) {
      for (let y = r.y0; y <= r.y1; y++) {
        const a = (y * w + r.x0) * 4
        d.set(s.subarray(a, a + (r.x1 - r.x0 + 1) * 4), a)
      }
    }
    const k = this.amount > 0 ? this.amount * MAX_GROW : this.amount * MAX_SHRINK
    const rects = this.eyes.map((e) => {
      const R = e.r * REACH
      return {
        x0: Math.max(0, Math.floor(e.x - R)),
        y0: Math.max(0, Math.floor(e.y - R)),
        x1: Math.min(w - 1, Math.ceil(e.x + R)),
        y1: Math.min(h - 1, Math.ceil(e.y + R)),
      }
    })
    if (k !== 0) {
      for (const r of rects) {
        for (let y = r.y0; y <= r.y1; y++) {
          for (let x = r.x0; x <= r.x1; x++) {
            // Where should this pixel sample from? Shrink distances towards
            // each eye centre (magnify) — or push them out (shrink).
            let qx = x
            let qy = y
            let moved = false
            for (const e of this.eyes) {
              const R = e.r * REACH
              const dx = x - e.x
              const dy = y - e.y
              const d2 = dx * dx + dy * dy
              if (d2 >= R * R) continue
              const t = 1 - d2 / (R * R)
              const f = 1 - k * t * t
              qx = e.x + (qx - e.x) * f
              qy = e.y + (qy - e.y) * f
              moved = true
            }
            if (!moved) continue
            sample(this.src, qx, qy, d, (y * w + x) * 4)
          }
        }
      }
    }
    this.warpedRects = rects
    for (const r of [...old, ...rects]) this.manual.rerender(r.x0, r.y0, r.x1, r.y1)
  }

  down(p: ToolPoint) {
    if (this.mode === 'tap') {
      this.tap = p
      return
    }
    this.manual.mode = this.mode
    this.manual.down(p)
  }

  move(p: ToolPoint) {
    if (this.mode === 'tap') {
      if (this.tap && Math.hypot(p.x - this.tap.x, p.y - this.tap.y) > p.radius * 0.5) this.tap = null
      return
    }
    this.manual.move(p)
  }

  up() {
    if (this.mode === 'tap') {
      const p = this.tap
      this.tap = null
      if (p) this.toggleEye(p)
      return
    }
    const before = this.manual.strokes
    this.manual.up()
    if (this.manual.strokes > before) this.push({ kind: 'manual' })
  }

  cancel() {
    this.tap = null
    this.manual.cancel()
  }

  undo() {
    const u = this.undos.pop()
    if (!u) return
    if (u.kind === 'manual') this.manual.undo()
    else {
      this.eyes = u.eyes
      this.rewarp()
    }
    this.onChange?.()
  }

  private push(u: Undo) {
    this.undos.push(u)
    if (this.undos.length > 30) this.undos.shift()
    this.onChange?.()
  }

  private toggleEye(p: ToolPoint) {
    const prev = this.eyes
    const hit = prev.findIndex((e) => Math.hypot(p.x - e.x, p.y - e.y) < Math.max(e.r, p.radius))
    this.eyes = hit >= 0 ? prev.filter((_, i) => i !== hit) : [...prev, { x: p.x, y: p.y, r: p.radius }]
    this.eyesEdited = true
    this.rewarp()
    this.push({ kind: 'eyes', eyes: prev })
  }
}

/** Bilinear sample of img at (x, y) into out[j..j+2]. */
function sample(img: ImageData, x: number, y: number, out: Uint8ClampedArray, j: number) {
  const { width: w, height: h, data } = img
  x = Math.max(0, Math.min(w - 1.001, x))
  y = Math.max(0, Math.min(h - 1.001, y))
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const a = (iy * w + ix) * 4
  const b = a + 4
  const c = a + w * 4
  const d = c + 4
  for (let ch = 0; ch < 3; ch++) {
    out[j + ch] =
      (data[a + ch] * (1 - fx) + data[b + ch] * fx) * (1 - fy) + (data[c + ch] * (1 - fx) + data[d + ch] * fx) * fy
  }
}
