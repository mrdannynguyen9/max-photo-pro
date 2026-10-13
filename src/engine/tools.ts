import { display } from './display'
import { cloneImageData } from './image'
import type { RegionResult } from './lips'

/** A pointer position in image pixels, plus the brush radius in image pixels. */
export interface ToolPoint {
  x: number
  y: number
  radius: number
}

/** Interface the Viewport drives with one-finger gestures. */
export interface PointerTool {
  down(p: ToolPoint): void
  move(p: ToolPoint): void
  up(): void
  /** Abort the stroke in progress (e.g. a second finger turned it into a pinch). */
  cancel(): void
  undo(): void
  readonly undoCount: number
  /** True once any stroke has been made (even if later undone). */
  readonly changed: boolean
  /** Finish any deferred work so `out` is up to date (call before reading it). */
  sync?(): void
  /** Circles to draw over the photo (image pixels), e.g. detected eyes. */
  readonly markers?: readonly { x: number; y: number; r: number }[]
  /** The edited pixels, committed to history when the tool is applied. */
  readonly out: ImageData
}

/** The tool currently receiving pointer input (set by the active panel). */
export const toolBridge: { current: PointerTool | null } = { current: null }

const MAX_UNDO = 30

interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

const emptyRect = (): Rect => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity })
const isEmpty = (r: Rect) => r.x1 < r.x0
function grow(r: Rect, x0: number, y0: number, x1: number, y1: number) {
  r.x0 = Math.min(r.x0, x0)
  r.y0 = Math.min(r.y0, y0)
  r.x1 = Math.max(r.x1, x1)
  r.y1 = Math.max(r.y1, y1)
}

function clipCircle(cx: number, cy: number, r: number, w: number, h: number): Rect {
  return {
    x0: Math.max(0, Math.floor(cx - r)),
    y0: Math.max(0, Math.floor(cy - r)),
    x1: Math.min(w - 1, Math.ceil(cx + r)),
    y1: Math.min(h - 1, Math.ceil(cy + r)),
  }
}

/** Copy a rectangle out of a per-pixel array (any channel count). */
function cropArray<T extends Uint8Array | Float32Array | Uint8ClampedArray>(
  arr: T,
  w: number,
  r: Rect,
  ch = 1,
): T {
  const rw = r.x1 - r.x0 + 1
  const rh = r.y1 - r.y0 + 1
  const out = new (arr.constructor as new (n: number) => T)(rw * rh * ch)
  for (let y = 0; y < rh; y++) {
    const s = ((r.y0 + y) * w + r.x0) * ch
    out.set(arr.subarray(s, s + rw * ch) as never, y * rw * ch)
  }
  return out
}

function pasteArray<T extends Uint8Array | Float32Array | Uint8ClampedArray>(
  arr: T,
  w: number,
  r: Rect,
  part: T,
  ch = 1,
) {
  const rw = r.x1 - r.x0 + 1
  const rh = r.y1 - r.y0 + 1
  for (let y = 0; y < rh; y++) {
    arr.set(part.subarray(y * rw * ch, (y + 1) * rw * ch) as never, ((r.y0 + y) * w + r.x0) * ch)
  }
}

function pushDisplay(out: ImageData, r: Rect) {
  if (!isEmpty(r)) display.updateRegion(out, r.x0, r.y0, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1)
}

// ---------------------------------------------------------------------------
// Mask brush: paint to reveal a precomputed effect layer (smooth, whiten, ...)
// ---------------------------------------------------------------------------

export class MaskBrushTool implements PointerTool {
  readonly out: ImageData
  /** Painted-in amount (brush). */
  private mask: Uint8Array
  /** Painted-out amount (eraser) — also removes the auto mask. */
  private erased: Uint8Array
  /** Optional automatic mask (e.g. detected skin) and how much of it to apply. */
  private auto: Uint8Array | null = null
  private autoLevel = 0
  private strength = 0.7
  erase = false
  private last: ToolPoint | null = null
  private strokeSnap: { mask: Uint8Array; erased: Uint8Array } | null = null
  private strokeRect = emptyRect()
  private undos: { r: Rect; mask: Uint8Array; erased: Uint8Array; auto?: Uint8Array }[] = []
  private stroked = false
  /** Tap-to-select mode: a tap calls `picker` and adds its region to the auto mask. */
  picking = false
  picker: ((p: ToolPoint) => RegionResult | null) | null = null
  private pickPoint: ToolPoint | null = null
  private frame = 0
  onChange: (() => void) | null = null

  constructor(
    private src: ImageData,
    private effect: ImageData,
  ) {
    this.out = cloneImageData(src)
    this.mask = new Uint8Array(src.width * src.height)
    this.erased = new Uint8Array(src.width * src.height)
  }

  get undoCount() {
    return this.undos.length
  }

  get changed() {
    return this.stroked || (this.auto !== null && this.autoLevel > 0)
  }

  setEffect(effect: ImageData) {
    this.effect = effect
    this.compositeAll()
  }

  setStrength(s: number) {
    this.strength = s
    this.compositeAll()
  }

  setAutoMask(auto: Uint8Array) {
    this.auto = auto
    this.compositeAll()
  }

  setAutoLevel(level: number) {
    this.autoLevel = level
    this.compositeAll()
  }

  sync() {
    if (!this.frame) return
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.composite({ x0: 0, y0: 0, x1: this.src.width - 1, y1: this.src.height - 1 })
  }

  /** Recomposite the whole image, at most once per frame (sliders fire fast). */
  private compositeAll() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      const r = { x0: 0, y0: 0, x1: this.src.width - 1, y1: this.src.height - 1 }
      this.composite(r)
      pushDisplay(this.out, r)
    })
  }

  private composite(r: Rect) {
    const w = this.src.width
    const s = this.src.data
    const e = this.effect.data
    const o = this.out.data
    const m = this.mask
    const er = this.erased
    const au = this.auto
    const k = this.strength / 255
    const ak = this.autoLevel / 255
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * w + x
        const j = i * 4
        let a = m[i] * k
        if (au) a = Math.max(a, au[i] * ak)
        a *= 1 - er[i] / 255
        if (a === 0) {
          o[j] = s[j]
          o[j + 1] = s[j + 1]
          o[j + 2] = s[j + 2]
        } else {
          o[j] = s[j] + (e[j] - s[j]) * a
          o[j + 1] = s[j + 1] + (e[j + 1] - s[j + 1]) * a
          o[j + 2] = s[j + 2] + (e[j + 2] - s[j + 2]) * a
        }
      }
    }
  }

  private stamp(cx: number, cy: number, radius: number, dirty: Rect) {
    const { width: w, height: h } = this.src
    const r = clipCircle(cx, cy, radius, w, h)
    const m = this.mask
    const er = this.erased
    const inv = 1 / radius
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const d = Math.hypot(x - cx, y - cy) * inv
        if (d >= 1) continue
        // Soft brush: solid core, smooth falloff over the outer half.
        const t = d < 0.5 ? 1 : 1 - smooth01((d - 0.5) * 2)
        const v = t * 255
        const i = y * w + x
        if (this.erase) {
          m[i] = Math.min(m[i], 255 - v)
          er[i] = Math.max(er[i], v)
        } else {
          m[i] = Math.max(m[i], v)
          er[i] = Math.min(er[i], 255 - v)
        }
      }
    }
    grow(dirty, r.x0, r.y0, r.x1, r.y1)
  }

  /** Add a selected region (e.g. tapped lips) to the auto mask, undoably. */
  private addRegion(reg: RegionResult) {
    const w = this.src.width
    if (!this.auto) this.auto = new Uint8Array(w * this.src.height)
    const r = { x0: reg.x0, y0: reg.y0, x1: reg.x0 + reg.w - 1, y1: reg.y0 + reg.h - 1 }
    this.undos.push({
      r,
      mask: cropArray(this.mask, w, r),
      erased: cropArray(this.erased, w, r),
      auto: cropArray(this.auto, w, r),
    })
    if (this.undos.length > MAX_UNDO) this.undos.shift()
    for (let y = 0; y < reg.h; y++) {
      for (let x = 0; x < reg.w; x++) {
        const v = reg.data[y * reg.w + x]
        if (!v) continue
        const i = (y + reg.y0) * w + x + reg.x0
        if (v > this.auto[i]) this.auto[i] = v
        this.erased[i] = Math.min(this.erased[i], 255 - v)
      }
    }
    this.stroked = true
    this.composite(r)
    pushDisplay(this.out, r)
    this.onChange?.()
  }

  down(p: ToolPoint) {
    if (this.picking) {
      this.pickPoint = p
      return
    }
    this.strokeSnap = { mask: this.mask.slice(), erased: this.erased.slice() }
    this.strokeRect = emptyRect()
    this.last = p
    const dirty = emptyRect()
    this.stamp(p.x, p.y, p.radius, dirty)
    this.flush(dirty)
  }

  move(p: ToolPoint) {
    if (this.pickPoint) {
      // A drag isn't a tap — ignore it.
      if (Math.hypot(p.x - this.pickPoint.x, p.y - this.pickPoint.y) > p.radius * 0.5) this.pickPoint = null
      return
    }
    if (!this.last) return
    const dirty = emptyRect()
    const dist = Math.hypot(p.x - this.last.x, p.y - this.last.y)
    const spacing = Math.max(1, p.radius * 0.2)
    const steps = Math.ceil(dist / spacing)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      this.stamp(this.last.x + (p.x - this.last.x) * t, this.last.y + (p.y - this.last.y) * t, p.radius, dirty)
    }
    this.last = p
    this.flush(dirty)
  }

  private flush(dirty: Rect) {
    if (isEmpty(dirty)) return
    grow(this.strokeRect, dirty.x0, dirty.y0, dirty.x1, dirty.y1)
    this.composite(dirty)
    pushDisplay(this.out, dirty)
  }

  up() {
    const pick = this.pickPoint
    this.pickPoint = null
    if (pick && this.picker) {
      const reg = this.picker(pick)
      if (reg) this.addRegion(reg)
      return
    }
    const snap = this.strokeSnap
    if (snap && !isEmpty(this.strokeRect)) {
      const w = this.src.width
      this.undos.push({
        r: this.strokeRect,
        mask: cropArray(snap.mask, w, this.strokeRect),
        erased: cropArray(snap.erased, w, this.strokeRect),
      })
      if (this.undos.length > MAX_UNDO) this.undos.shift()
      this.stroked = true
      this.onChange?.()
    }
    this.strokeSnap = null
    this.last = null
  }

  cancel() {
    this.pickPoint = null
    const snap = this.strokeSnap
    if (snap && !isEmpty(this.strokeRect)) {
      this.mask.set(snap.mask)
      this.erased.set(snap.erased)
      this.composite(this.strokeRect)
      pushDisplay(this.out, this.strokeRect)
    }
    this.strokeSnap = null
    this.last = null
  }

  undo() {
    const u = this.undos.pop()
    if (!u) return
    pasteArray(this.mask, this.src.width, u.r, u.mask)
    pasteArray(this.erased, this.src.width, u.r, u.erased)
    if (u.auto && this.auto) pasteArray(this.auto, this.src.width, u.r, u.auto)
    this.composite(u.r)
    pushDisplay(this.out, u.r)
    this.onChange?.()
  }
}

const smooth01 = (t: number) => t * t * (3 - 2 * t)

// ---------------------------------------------------------------------------
// Blemish remover: tap a spot, it gets filled from its surroundings.
// ---------------------------------------------------------------------------

export class HealTool implements PointerTool {
  readonly out: ImageData
  private pending: ToolPoint | null = null
  private undos: { r: Rect; data: Uint8ClampedArray }[] = []
  onChange: (() => void) | null = null
  changed = false

  constructor(src: ImageData) {
    this.out = cloneImageData(src)
  }

  get undoCount() {
    return this.undos.length
  }

  down(p: ToolPoint) {
    this.pending = p
  }

  move(p: ToolPoint) {
    if (this.pending) this.pending = p
  }

  cancel() {
    this.pending = null
  }

  up() {
    const p = this.pending
    this.pending = null
    if (!p) return
    const { width: w, height: h } = this.out
    const r = clipCircle(p.x, p.y, p.radius + 2, w, h)
    if (isEmpty(r)) return
    this.undos.push({ r, data: cropArray(this.out.data, w, r, 4) })
    if (this.undos.length > MAX_UNDO) this.undos.shift()
      this.changed = true
    healSpot(this.out, p.x, p.y, p.radius)
    pushDisplay(this.out, r)
    this.onChange?.()
  }

  undo() {
    const u = this.undos.pop()
    if (!u) return
    pasteArray(this.out.data, this.out.width, u.r, u.data, 4)
    pushDisplay(this.out, u.r)
    this.onChange?.()
  }
}

/**
 * Fill a disc by interpolating colours sampled on a ring just outside it
 * (inverse-distance weighting), then add a little noise so the patch keeps
 * the skin's texture instead of looking airbrushed.
 */
function healSpot(img: ImageData, cx: number, cy: number, r: number) {
  const { width: w, height: h, data } = img
  const clampX = (x: number) => Math.max(0, Math.min(w - 1, Math.round(x)))
  const clampY = (y: number) => Math.max(0, Math.min(h - 1, Math.round(y)))
  const N = 40
  const ringR = r * 1.2
  const sx = new Float32Array(N)
  const sy = new Float32Array(N)
  const sc = new Float32Array(N * 3)
  let texture = 0
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    sx[i] = cx + Math.cos(a) * ringR
    sy[i] = cy + Math.sin(a) * ringR
    // Average a small neighbourhood so one noisy pixel doesn't dominate.
    let rr = 0, gg = 0, bb = 0, n = 0
    const k = Math.max(1, Math.round(r * 0.08))
    for (let dy = -k; dy <= k; dy++) {
      for (let dx = -k; dx <= k; dx++) {
        const j = (clampY(sy[i] + dy) * w + clampX(sx[i] + dx)) * 4
        rr += data[j]
        gg += data[j + 1]
        bb += data[j + 2]
        n++
      }
    }
    sc[i * 3] = rr / n
    sc[i * 3 + 1] = gg / n
    sc[i * 3 + 2] = bb / n
    const j = (clampY(sy[i]) * w + clampX(sx[i])) * 4
    texture += Math.abs(data[j + 1] - sc[i * 3 + 1])
  }
  const noise = (texture / N) * 1.6

  const rect = clipCircle(cx, cy, r, w, h)
  for (let y = rect.y0; y <= rect.y1; y++) {
    for (let x = rect.x0; x <= rect.x1; x++) {
      const d = Math.hypot(x - cx, y - cy)
      if (d >= r) continue
      let rr = 0, gg = 0, bb = 0, ws = 0
      for (let i = 0; i < N; i++) {
        const dd = (x - sx[i]) ** 2 + (y - sy[i]) ** 2 + 1
        const wt = 1 / (dd * dd)
        rr += sc[i * 3] * wt
        gg += sc[i * 3 + 1] * wt
        bb += sc[i * 3 + 2] * wt
        ws += wt
      }
      const n = (Math.random() - 0.5) * noise
      const a = d < r * 0.7 ? 1 : 1 - smooth01((d - r * 0.7) / (r * 0.3))
      const j = (y * w + x) * 4
      data[j] += (rr / ws + n - data[j]) * a
      data[j + 1] += (gg / ws + n - data[j + 1]) * a
      data[j + 2] += (bb / ws + n - data[j + 2]) * a
    }
  }
}

// ---------------------------------------------------------------------------
// Reshape (liquify): push, enlarge, shrink, restore.
// Keeps a displacement field and always resamples from the untouched source,
// so repeated edits don't get progressively blurrier.
// ---------------------------------------------------------------------------

export type ReshapeMode = 'push' | 'enlarge' | 'shrink' | 'restore'

export class ReshapeTool implements PointerTool {
  readonly out: ImageData
  private ox: Float32Array
  private oy: Float32Array
  mode: ReshapeMode = 'push'
  strength = 0.6
  private last: ToolPoint | null = null
  private snapX: Float32Array | null = null
  private snapY: Float32Array | null = null
  private strokeRect = emptyRect()
  private holdFrame = 0
  private undos: { r: Rect; x: Float32Array; y: Float32Array }[] = []
  onChange: (() => void) | null = null
  changed = false
  /** Total strokes ever recorded (keeps counting when old undos are dropped). */
  strokes = 0

  /** `src` is sampled by reference, so a caller may update it and call rerender(). */
  constructor(private src: ImageData) {
    this.out = cloneImageData(src)
    this.ox = new Float32Array(src.width * src.height)
    this.oy = new Float32Array(src.width * src.height)
  }

  get undoCount() {
    return this.undos.length
  }

  down(p: ToolPoint) {
    this.snapX = this.ox.slice()
    this.snapY = this.oy.slice()
    this.strokeRect = emptyRect()
    this.last = p
    if (this.mode === 'enlarge' || this.mode === 'shrink') {
      // Keep growing/shrinking while the finger is held down. Time-based so
      // 60Hz and 120Hz (ProMotion) iPhones feel the same.
      let prev = performance.now()
      const tick = (now: number) => {
        if (!this.last) return
        const dt = Math.min(0.1, Math.max(0, (now - prev) / 1000))
        prev = now
        if (dt > 0) this.bulge(this.last, dt)
        this.holdFrame = requestAnimationFrame(tick)
      }
      this.bulge(p, 1 / 30)
      this.holdFrame = requestAnimationFrame(tick)
    } else if (this.mode === 'restore') {
      this.restore(p)
    }
  }

  move(p: ToolPoint) {
    const last = this.last
    if (!last) return
    if (this.mode === 'push') {
      const dist = Math.hypot(p.x - last.x, p.y - last.y)
      const steps = Math.max(1, Math.ceil(dist / (p.radius * 0.25)))
      let px = last.x
      let py = last.y
      for (let i = 1; i <= steps; i++) {
        const nx = last.x + ((p.x - last.x) * i) / steps
        const ny = last.y + ((p.y - last.y) * i) / steps
        this.push(px, py, nx - px, ny - py, p.radius)
        px = nx
        py = ny
      }
    } else if (this.mode === 'restore') {
      this.restore(p)
    }
    this.last = p
  }

  up() {
    cancelAnimationFrame(this.holdFrame)
    if (this.snapX && this.snapY && !isEmpty(this.strokeRect)) {
      const w = this.src.width
      this.undos.push({
        r: this.strokeRect,
        x: cropArray(this.snapX, w, this.strokeRect),
        y: cropArray(this.snapY, w, this.strokeRect),
      })
      if (this.undos.length > MAX_UNDO) this.undos.shift()
      this.changed = true
      this.strokes++
      this.onChange?.()
    }
    this.snapX = this.snapY = null
    this.last = null
  }

  cancel() {
    cancelAnimationFrame(this.holdFrame)
    if (this.snapX && this.snapY && !isEmpty(this.strokeRect)) {
      this.ox.set(this.snapX)
      this.oy.set(this.snapY)
      this.render(this.strokeRect)
    }
    this.snapX = this.snapY = null
    this.last = null
  }

  undo() {
    const u = this.undos.pop()
    if (!u) return
    pasteArray(this.ox, this.src.width, u.r, u.x)
    pasteArray(this.oy, this.src.width, u.r, u.y)
    this.render(u.r)
    this.onChange?.()
  }

  private push(cx: number, cy: number, dx: number, dy: number, R: number) {
    const k = this.strength
    this.remap(cx, cy, R, Math.ceil(Math.hypot(dx, dy)) + 2, (x, y, f) => [x - dx * f * k, y - dy * f * k])
  }

  private bulge(p: ToolPoint, dt: number) {
    const a = 0.6 * dt * this.strength * (this.mode === 'enlarge' ? 1 : -1)
    this.remap(p.x, p.y, p.radius, Math.ceil(p.radius * 0.05) + 2, (x, y, f) => {
      const s = 1 - a * f
      return [p.x + (x - p.x) * s, p.y + (y - p.y) * s]
    })
  }

  private restore(p: ToolPoint) {
    const { width: w, height: h } = this.src
    const r = clipCircle(p.x, p.y, p.radius, w, h)
    const R2 = p.radius * p.radius
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const d2 = (x - p.x) ** 2 + (y - p.y) ** 2
        if (d2 >= R2) continue
        const t = 1 - d2 / R2
        const keep = 1 - t * t * 0.25 * this.strength
        const i = y * w + x
        this.ox[i] *= keep
        this.oy[i] *= keep
      }
    }
    this.render(r)
  }

  /**
   * Compose a new mapping: for each pixel p in the brush, look up where the
   * existing field sends q = map(p) and add (q - p).
   */
  private remap(cx: number, cy: number, R: number, margin: number, map: (x: number, y: number, f: number) => [number, number]) {
    const { width: w, height: h } = this.src
    const r = clipCircle(cx, cy, R, w, h)
    if (isEmpty(r)) return
    const e = clipCircle(cx, cy, R + margin, w, h)
    const oldX = cropArray(this.ox, w, e)
    const oldY = cropArray(this.oy, w, e)
    const ew = e.x1 - e.x0 + 1
    const eh = e.y1 - e.y0 + 1
    const R2 = R * R
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2
        if (d2 >= R2) continue
        const t = 1 - d2 / R2
        const [qx, qy] = map(x, y, t * t)
        // bilinear sample of the old field at q (local coords)
        const lx = Math.max(0, Math.min(ew - 1.001, qx - e.x0))
        const ly = Math.max(0, Math.min(eh - 1.001, qy - e.y0))
        const ix = Math.floor(lx)
        const iy = Math.floor(ly)
        const fx = lx - ix
        const fy = ly - iy
        const i00 = iy * ew + ix
        const i10 = i00 + 1
        const i01 = i00 + ew
        const i11 = i01 + 1
        const sxv = (oldX[i00] * (1 - fx) + oldX[i10] * fx) * (1 - fy) + (oldX[i01] * (1 - fx) + oldX[i11] * fx) * fy
        const syv = (oldY[i00] * (1 - fx) + oldY[i10] * fx) * (1 - fy) + (oldY[i01] * (1 - fx) + oldY[i11] * fx) * fy
        const i = y * w + x
        this.ox[i] = sxv + (qx - x)
        this.oy[i] = syv + (qy - y)
      }
    }
    this.render(r)
  }

  /** Re-sample a region (after the caller changed the source pixels there). */
  rerender(x0: number, y0: number, x1: number, y1: number) {
    const { width: w, height: h } = this.src
    this.render({ x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(w - 1, x1), y1: Math.min(h - 1, y1) })
  }

  private render(r: Rect) {
    const { width: w, height: h } = this.src
    const s = this.src.data
    const o = this.out.data
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * w + x
        const sx = Math.max(0, Math.min(w - 1.001, x + this.ox[i]))
        const sy = Math.max(0, Math.min(h - 1.001, y + this.oy[i]))
        const ix = Math.floor(sx)
        const iy = Math.floor(sy)
        const fx = sx - ix
        const fy = sy - iy
        const j00 = (iy * w + ix) * 4
        const j10 = j00 + 4
        const j01 = j00 + w * 4
        const j11 = j01 + 4
        const j = i * 4
        for (let c = 0; c < 3; c++) {
          o[j + c] = (s[j00 + c] * (1 - fx) + s[j10 + c] * fx) * (1 - fy) + (s[j01 + c] * (1 - fx) + s[j11 + c] * fx) * fy
        }
      }
    }
    grow(this.strokeRect, r.x0, r.y0, r.x1, r.y1)
    pushDisplay(this.out, r)
  }
}
