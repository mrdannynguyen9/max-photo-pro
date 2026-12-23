import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCcwSquare } from 'lucide-react'
import { combineParams } from '@/engine/adjust'
import { getProcessor, snapshotCanvas } from '@/engine/gl'
import { createCanvas, ctx2d, releaseCanvas, scaleToFit } from '@/engine/image'
import { doc, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { AngleSlider } from '../AngleSlider'

interface Transform {
  rot: number // quarter turns, 0..3 (counter-clockwise)
  flipH: boolean
  flipV: boolean
  angle: number // straighten, degrees
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const ASPECTS: { label: string; value: number | 'original' | null }[] = [
  { label: 'Free', value: null },
  { label: 'Original', value: 'original' },
  { label: '1:1', value: 1 },
  { label: '4:5', value: 4 / 5 },
  { label: '3:4', value: 3 / 4 },
  { label: '2:3', value: 2 / 3 },
  { label: '9:16', value: 9 / 16 },
  { label: '4:3', value: 4 / 3 },
  { label: '16:9', value: 16 / 9 },
]

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 }
const MIN_PX = 48
const PAD = 28

/** Size of the output frame (before cropping) in source pixels. */
const frameSize = (w: number, h: number, t: Transform) => (t.rot % 2 ? { w: h, h: w } : { w, h })

/**
 * Draws src rotated/flipped/straightened into a frame of fw×fh (source units).
 * Straightening scales up just enough that no empty corners show.
 */
function drawTransformed(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, t: Transform) {
  const { w: fw, h: fh } = frameSize(sw, sh, t)
  const th = (Math.abs(t.angle) * Math.PI) / 180
  const k = Math.cos(th) + Math.max(fw / fh, fh / fw) * Math.sin(th)
  ctx.translate(fw / 2, fh / 2)
  ctx.scale(t.flipH ? -1 : 1, t.flipV ? -1 : 1)
  ctx.rotate((t.angle * Math.PI) / 180)
  ctx.scale(k, k)
  ctx.rotate((-t.rot * Math.PI) / 2)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, -sw / 2, -sh / 2, sw, sh)
}

/** Largest centred rect of a given aspect (w/h in pixels) inside the frame. */
function aspectRect(aspect: number | null, fw: number, fh: number): Rect {
  if (!aspect) return FULL
  let w = fw
  let h = fw / aspect
  if (h > fh) {
    h = fh
    w = fh * aspect
  }
  return { x: (1 - w / fw) / 2, y: (1 - h / fh) / 2, w: w / fw, h: h / fh }
}

type Drag = { handle: string; sx: number; sy: number; r: Rect } | null

export function CropTool() {
  const { cancelTool, applyTool } = useEditor.getState()
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [t, setT] = useState<Transform>({ rot: 0, flipH: false, flipV: false, angle: 0 })
  const [aspectIdx, setAspectIdx] = useState(0)
  const [rect, setRect] = useState<Rect>(FULL)
  const drag = useRef<Drag>(null)

  const W = doc.base.width
  const H = doc.base.height
  const frame = frameSize(W, H, t)

  // A downscaled, colour-adjusted copy so the crop preview looks like the edit.
  const preview = useMemo(() => {
    const { adjustments, filter } = useEditor.getState()
    const small = scaleToFit(doc.base, W, H, 1400)
    const p = getProcessor()
    p.upload(small)
    p.drawColor(combineParams(adjustments, filter))
    releaseCanvas(small)
    return snapshotCanvas(p)
  }, [W, H])

  useLayoutEffect(() => {
    const el = boxRef.current!
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setBox({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const ds = box.w ? Math.min((box.w - PAD * 2) / frame.w, (box.h - PAD * 2) / frame.h) : 0
  const cw = frame.w * ds
  const ch = frame.h * ds

  useEffect(() => {
    const c = canvasRef.current
    if (!c || !cw) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(cw * dpr)
    c.height = Math.round(ch * dpr)
    const ctx = c.getContext('2d')!
    const s = (cw * dpr) / frame.w // screen px per source px
    const ps = preview.width / W // preview px per source px
    ctx.setTransform(s / ps, 0, 0, s / ps, 0, 0)
    drawTransformed(ctx, preview, preview.width, preview.height, t)
  }, [t, cw, ch, preview, W, frame.w])

  const aspectValue = (idx: number, tr: Transform): number | null => {
    const v = ASPECTS[idx].value
    if (v === 'original') {
      const f = frameSize(W, H, tr)
      return f.w / f.h
    }
    return v
  }

  const pickAspect = (idx: number) => {
    setAspectIdx(idx)
    setRect(aspectRect(aspectValue(idx, t), frame.w, frame.h))
  }

  const rotate = () => {
    const next = { ...t, rot: (t.rot + 1) % 4 }
    setT(next)
    const f = frameSize(W, H, next)
    setRect(aspectRect(aspectValue(aspectIdx, next), f.w, f.h))
  }

  const reset = () => {
    setT({ rot: 0, flipH: false, flipV: false, angle: 0 })
    setAspectIdx(0)
    setRect(FULL)
  }

  // --- crop box dragging (in CSS px of the preview canvas) ---
  const toPx = (r: Rect) => ({ x: r.x * cw, y: r.y * ch, w: r.w * cw, h: r.h * ch })
  const toNorm = (r: Rect) => ({ x: r.x / cw, y: r.y / ch, w: r.w / cw, h: r.h / ch })

  const localPt = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const onDown = (e: React.PointerEvent) => {
    if (drag.current) return
    const p = localPt(e)
    const r = toPx(rect)
    const near = (a: number, b: number, tol: number) => Math.abs(a - b) < tol
    const C = 32
    let handle = ''
    const L = near(p.x, r.x, C)
    const R = near(p.x, r.x + r.w, C)
    const T = near(p.y, r.y, C)
    const B = near(p.y, r.y + r.h, C)
    if (T && L) handle = 'nw'
    else if (T && R) handle = 'ne'
    else if (B && L) handle = 'sw'
    else if (B && R) handle = 'se'
    else if (!aspectValue(aspectIdx, t) && (L || R || T || B)) {
      const inX = p.x > r.x && p.x < r.x + r.w
      const inY = p.y > r.y && p.y < r.y + r.h
      if (L && inY) handle = 'w'
      else if (R && inY) handle = 'e'
      else if (T && inX) handle = 'n'
      else if (B && inX) handle = 's'
    }
    if (!handle && p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) handle = 'move'
    if (!handle) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { handle, sx: p.x, sy: p.y, r }
  }

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = localPt(e)
    const dx = p.x - d.sx
    const dy = p.y - d.sy
    const s = d.r
    let { x, y, w, h } = s
    if (d.handle === 'move') {
      x = Math.max(0, Math.min(cw - w, s.x + dx))
      y = Math.max(0, Math.min(ch - h, s.y + dy))
      setRect(toNorm({ x, y, w, h }))
      return
    }
    let left = s.x
    let top = s.y
    let right = s.x + s.w
    let bottom = s.y + s.h
    if (d.handle.includes('w')) left = Math.max(0, Math.min(right - MIN_PX, s.x + dx))
    if (d.handle.includes('e')) right = Math.min(cw, Math.max(left + MIN_PX, s.x + s.w + dx))
    if (d.handle.includes('n')) top = Math.max(0, Math.min(bottom - MIN_PX, s.y + dy))
    if (d.handle.includes('s')) bottom = Math.min(ch, Math.max(top + MIN_PX, s.y + s.h + dy))
    const aspect = aspectValue(aspectIdx, t)
    if (aspect && d.handle.length === 2) {
      // Keep the opposite corner fixed and fit the aspect inside the bounds.
      const ax = d.handle.includes('w') ? s.x + s.w : s.x
      const ay = d.handle.includes('n') ? s.y + s.h : s.y
      const maxW = d.handle.includes('w') ? ax : cw - ax
      const maxH = d.handle.includes('n') ? ay : ch - ay
      let nw = Math.max(MIN_PX, right - left)
      let nh = nw / aspect
      if (nh < bottom - top) {
        nh = Math.max(MIN_PX, bottom - top)
        nw = nh * aspect
      }
      if (nw > maxW) {
        nw = maxW
        nh = nw / aspect
      }
      if (nh > maxH) {
        nh = maxH
        nw = nh * aspect
      }
      left = d.handle.includes('w') ? ax - nw : ax
      right = left + nw
      top = d.handle.includes('n') ? ay - nh : ay
      bottom = top + nh
    }
    setRect(toNorm({ x: left, y: top, w: right - left, h: bottom - top }))
  }

  const onUp = () => {
    drag.current = null
  }

  const apply = () => {
    const unchanged =
      t.rot === 0 && !t.flipH && !t.flipV && t.angle === 0 && rect.x === 0 && rect.y === 0 && rect.w === 1 && rect.h === 1
    if (unchanged) {
      applyTool({})
      return
    }
    const full = createCanvas(frame.w, frame.h)
    const fctx = ctx2d(full)
    drawTransformed(fctx, doc.base, W, H, t)
    const x = Math.round(rect.x * frame.w)
    const y = Math.round(rect.y * frame.h)
    const w = Math.max(1, Math.min(frame.w - x, Math.round(rect.w * frame.w)))
    const h = Math.max(1, Math.min(frame.h - y, Math.round(rect.h * frame.h)))
    const pixels = fctx.getImageData(x, y, w, h)
    releaseCanvas(full)
    applyTool({ pixels })
  }

  const r = toPx(rect)

  return (
    <>
      <div className="viewport crop-stage" ref={boxRef}>
        <div
          className="crop-canvas-wrap"
          style={{ width: cw, height: ch, left: (box.w - cw) / 2, top: (box.h - ch) / 2 }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <canvas ref={canvasRef} style={{ width: cw, height: ch }} />
          <div className="crop-box" style={{ left: r.x, top: r.y, width: r.w, height: r.h }}>
            <i className="grid v1" />
            <i className="grid v2" />
            <i className="grid h1" />
            <i className="grid h2" />
            <i className="corner nw" />
            <i className="corner ne" />
            <i className="corner sw" />
            <i className="corner se" />
          </div>
        </div>
      </div>
      <div className="panel">
        <div className="panel-row">
          <button className="icon-btn small" onClick={rotate} aria-label="Rotate 90°">
            <RotateCcwSquare size={20} />
          </button>
          <button className="icon-btn small" onClick={() => setT({ ...t, flipH: !t.flipH })} aria-label="Flip horizontal">
            <FlipHorizontal2 size={20} />
          </button>
          <button className="icon-btn small" onClick={() => setT({ ...t, flipV: !t.flipV })} aria-label="Flip vertical">
            <FlipVertical2 size={20} />
          </button>
          <span className="spacer-flex" />
          <button className="icon-btn small" onClick={reset} aria-label="Reset crop">
            <RotateCcw size={18} />
          </button>
        </div>
        <div className="panel-row">
          <AngleSlider label="Straighten" value={t.angle} max={45} onChange={(angle) => setT({ ...t, angle })} />
        </div>
        <div className="chips">
          {ASPECTS.map((a, i) => (
            <button key={a.label} className={`chip ${i === aspectIdx ? 'active' : ''}`} onClick={() => pickAspect(i)}>
              {a.label}
            </button>
          ))}
        </div>
        <PanelFooter title="Crop" onCancel={cancelTool} onApply={apply} />
      </div>
    </>
  )
}
