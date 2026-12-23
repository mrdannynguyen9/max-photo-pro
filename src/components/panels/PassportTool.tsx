import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ScanFace, Wand2 } from 'lucide-react'
import { combineParams } from '@/engine/adjust'
import { detectEyes } from '@/engine/eyes'
import { renderFinal } from '@/engine/image'
import {
  COUNTRIES,
  drawPlaced,
  headGuide,
  PASSPORT_SIZES,
  type Country,
  type PassportSize,
  type Placement,
} from '@/engine/passport'
import { detectSkin } from '@/engine/skin'
import { currentPixels, doc, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { AngleSlider } from '../AngleSlider'
import { Slider } from '../Slider'
import { PassportExport } from '../PassportExport'

/**
 * A plain line-drawing "sample face" (no real person): head, ears, eyebrows,
 * eyes, nose, a closed neutral mouth, neck and shoulders. Sized so the head
 * (chin to top of head) is `H` px tall, with the eyes on `eyeY`.
 */
function drawFaceGuide(
  ctx: CanvasRenderingContext2D,
  frame: { x: number; y: number; w: number; h: number },
  cx: number,
  top: number,
  H: number,
  eyeY: number,
) {
  const rx = 0.37 * H
  const chin = top + H
  const path = new Path2D()
  // Head: wide at the temples, tapering to the chin.
  path.moveTo(cx, top)
  path.bezierCurveTo(cx + rx * 0.9, top, cx + rx, top + H * 0.2, cx + rx, top + H * 0.45)
  path.bezierCurveTo(cx + rx, top + H * 0.72, cx + rx * 0.55, top + H * 0.97, cx, chin)
  path.bezierCurveTo(cx - rx * 0.55, top + H * 0.97, cx - rx, top + H * 0.72, cx - rx, top + H * 0.45)
  path.bezierCurveTo(cx - rx, top + H * 0.2, cx - rx * 0.9, top, cx, top)
  // Ears (outer halves).
  for (const side of [1, -1]) {
    const ex = cx + side * rx * 0.98
    const ey = eyeY + H * 0.09
    path.moveTo(ex, ey - H * 0.11)
    path.ellipse(ex, ey, H * 0.06, H * 0.11, 0, -Math.PI / 2, Math.PI / 2, side < 0)
  }
  // Eyebrows, eyes (almond + iris).
  const eyes = new Path2D()
  const irises = new Path2D()
  for (const side of [1, -1]) {
    const ex = cx + side * H * 0.19
    const ew = H * 0.075
    path.moveTo(ex - H * 0.09, eyeY - H * 0.075)
    path.quadraticCurveTo(ex, eyeY - H * 0.115, ex + H * 0.09, eyeY - H * 0.08)
    eyes.moveTo(ex - ew, eyeY)
    eyes.quadraticCurveTo(ex, eyeY - H * 0.05, ex + ew, eyeY)
    eyes.quadraticCurveTo(ex, eyeY + H * 0.045, ex - ew, eyeY)
    irises.moveTo(ex + H * 0.028, eyeY)
    irises.arc(ex, eyeY, H * 0.028, 0, Math.PI * 2)
  }
  // Nose and a closed, neutral mouth.
  path.moveTo(cx - H * 0.008, eyeY + H * 0.06)
  path.quadraticCurveTo(cx - H * 0.03, eyeY + H * 0.15, cx - H * 0.045, eyeY + H * 0.2)
  path.moveTo(cx - H * 0.05, eyeY + H * 0.205)
  path.quadraticCurveTo(cx, eyeY + H * 0.24, cx + H * 0.05, eyeY + H * 0.205)
  path.moveTo(cx - H * 0.11, eyeY + H * 0.33)
  path.quadraticCurveTo(cx, eyeY + H * 0.345, cx + H * 0.11, eyeY + H * 0.33)
  // Neck and shoulders, running off the bottom of the frame.
  const body = new Path2D()
  for (const side of [1, -1]) {
    body.moveTo(cx + side * H * 0.17, top + H * 0.86)
    body.lineTo(cx + side * H * 0.19, chin + H * 0.17)
    body.bezierCurveTo(
      cx + side * H * 0.45,
      chin + H * 0.22,
      cx + side * H * 0.78,
      chin + H * 0.28,
      cx + side * H * 0.98,
      chin + H * 0.62,
    )
    body.lineTo(cx + side * H * 1.1, frame.y + frame.h + H)
  }

  ctx.save()
  ctx.beginPath()
  ctx.rect(frame.x, frame.y, frame.w, frame.h)
  ctx.clip()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.fill(path)
  // Dark halo under white lines, so the guide shows on light and dark photos.
  for (const [style, width] of [
    ['rgba(0,0,0,0.45)', 3.2],
    ['rgba(255,255,255,0.95)', 1.5],
  ] as const) {
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.stroke(path)
    ctx.stroke(eyes)
    ctx.stroke(body)
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fill(irises)
  ctx.restore()
}

const GUIDE_KEY = 'passport.faceGuide'
const loadGuidePref = () => {
  try {
    return localStorage.getItem(GUIDE_KEY) !== 'off'
  } catch {
    return true
  }
}

// Room around the frame (CSS px): small, so the frame is as big as possible on a phone.
const PAD_X = 20
const PAD_Y = 30

/** Starting placement: fit the face to the head guide if eyes are found, else cover the frame. */
function initialPlacement(src: HTMLCanvasElement, size: PassportSize, eyes: { x: number; y: number }[]): Placement {
  const aspect = src.width / src.height
  const frameAspect = size.w / size.h
  const cover = Math.max(1, frameAspect / aspect)
  if (eyes.length !== 2) return { cx: 0.5, cy: 0.5, scale: cover, angle: 0 }
  const [a, b] = [...eyes].sort((p, q) => p.x - q.x) // left eye first
  const d = Math.hypot(a.x - b.x, a.y - b.y) // eye distance, source px
  const g = headGuide(size)
  // A head (chin to crown) is roughly 3.5× the distance between the eyes.
  const headPx = d * 3.5
  const scale = (g.mid / size.h) * (src.height / headPx)
  // Put the midpoint between the eyes on the guide's eye line.
  const mx = (a.x + b.x) / 2 / src.width - 0.5
  const my = (a.y + b.y) / 2 / src.height - 0.5
  const ih = scale // image height in frame-height units
  const iw = (ih * aspect) / frameAspect // image width in frame-width units
  // Level the eyes (only small tilts; bigger ones are probably a misdetection).
  const angle = (-Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  const level = Math.abs(angle) < 10 ? angle : 0
  return { cx: 0.5 - mx * iw, cy: g.eyeY / size.h - my * ih, scale, angle: Math.round(level) }
}

export function PassportTool() {
  const { cancelTool, setBusy } = useEditor.getState()
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [country, setCountry] = useState<Country>('au')
  const [sizeId, setSizeId] = useState('au-35x45')
  const size = PASSPORT_SIZES.find((s) => s.id === sizeId)!
  const [place, setPlace] = useState<Placement>({ cx: 0.5, cy: 0.5, scale: 1, angle: 0 })
  const [exporting, setExporting] = useState(false)
  const [showFace, setShowFace] = useState(loadGuidePref)
  const toggleFace = () => {
    setShowFace((on) => {
      try {
        localStorage.setItem(GUIDE_KEY, on ? 'off' : 'on')
      } catch {
        // private browsing: just don't remember
      }
      return !on
    })
  }
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ start: Placement; pts: { x: number; y: number }[] } | null>(null)

  // The photo with every edit applied, plus the eyes (for a good starting
  // position), prepared once behind the busy overlay.
  const [prep, setPrep] = useState<{ src: HTMLCanvasElement; eyes: { x: number; y: number }[] } | null>(null)
  useEffect(() => {
    let cancelled = false
    setBusy('Preparing…')
    const id = setTimeout(() => {
      if (cancelled) return
      try {
        const { adjustments, filter } = useEditor.getState()
        const src = renderFinal(doc.base, combineParams(adjustments, filter))
        const px = currentPixels()
        const found = detectEyes(px, detectSkin(px))
        setPrep({ src, eyes: found.length === 2 ? found : [] })
      } finally {
        setBusy(null)
      }
    }, 30)
    return () => {
      cancelled = true
      clearTimeout(id)
      setBusy(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (prep) setPlace(initialPlacement(prep.src, size, prep.eyes))
  }, [prep, size])

  useLayoutEffect(() => {
    const el = boxRef.current!
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setBox({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // Frame on screen (CSS px), as large as fits.
  const k = box.w ? Math.min((box.w - PAD_X * 2) / size.w, (box.h - PAD_Y * 2) / size.h) : 0
  const fw = size.w * k
  const fh = size.h * k
  const fx = (box.w - fw) / 2
  const fy = (box.h - fh) / 2

  useEffect(() => {
    const c = canvasRef.current
    if (!c || !box.w || !prep) return
    const src = prep.src
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(box.w * dpr)
    c.height = Math.round(box.h * dpr)
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#0a0a0b'
    ctx.fillRect(0, 0, box.w, box.h)
    // Photo (also visible, dimmed, outside the frame).
    ctx.save()
    ctx.translate(fx, fy)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, fw, fh)
    drawPlaced(ctx, src, fw, fh, place)
    ctx.restore()
    ctx.fillStyle = 'rgba(0,0,0,0.62)'
    ctx.beginPath()
    ctx.rect(0, 0, box.w, box.h)
    ctx.rect(fx, fy, fw, fh)
    ctx.fill('evenodd')
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.strokeRect(fx, fy, fw, fh)

    // Head guides: the head (chin to top of head) should sit between the two ovals.
    const g = headGuide(size)
    const cx = fx + fw / 2
    const cy = fy + g.centerY * k
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1.5
    for (const [hmm, color] of [
      [size.head[0], 'rgba(255,79,139,0.95)'],
      [size.head[1], 'rgba(255,79,139,0.95)'],
    ] as const) {
      const rh = (hmm * k) / 2
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.ellipse(cx, cy, rh * 0.74, rh, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.beginPath()
    ctx.moveTo(cx, fy)
    ctx.lineTo(cx, fy + fh)
    ctx.moveTo(fx, fy + g.eyeY * k)
    ctx.lineTo(fx + fw, fy + g.eyeY * k)
    ctx.stroke()
    ctx.setLineDash([])

    if (showFace) {
      const top = fy + (g.centerY - g.mid / 2) * k
      drawFaceGuide(ctx, { x: fx, y: fy, w: fw, h: fh }, cx, top, g.mid * k, fy + g.eyeY * k)
    }

    // Size label above the frame.
    ctx.fillStyle = '#fff'
    ctx.font = '600 13px -apple-system, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    const dims = size.country === 'us' ? '2 × 2 in (51 × 51 mm)' : `${size.w} × ${size.h} mm`
    ctx.fillText(dims, box.w / 2, fy - 8)
  }, [box, place, size, prep, fx, fy, fw, fh, k, showFace])

  // --- gestures: one finger moves, two fingers zoom (and move) ---
  const local = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const restart = () => {
    gesture.current = { start: place, pts: [...pointers.current.values()] }
  }
  const lastTap = useRef(0)
  const autoFit = () => {
    if (prep) setPlace(initialPlacement(prep.src, size, prep.eyes))
  }
  const onDown = (e: React.PointerEvent) => {
    if (pointers.current.size === 0) {
      const now = performance.now()
      if (now - lastTap.current < 300) autoFit()
      lastTap.current = now
    }
    boxRef.current!.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, local(e))
    restart()
  }
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, local(e))
    const { start, pts } = gesture.current
    const now = [...pointers.current.values()]
    if (now.length === 1 && pts.length === 1) {
      setPlace({ ...start, cx: start.cx + (now[0].x - pts[0].x) / fw, cy: start.cy + (now[0].y - pts[0].y) / fh })
    } else if (now.length >= 2 && pts.length >= 2) {
      const d0 = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y))
      const d1 = Math.hypot(now[0].x - now[1].x, now[0].y - now[1].y)
      const f = d1 / d0
      const m0 = { x: (pts[0].x + pts[1].x) / 2 - fx, y: (pts[0].y + pts[1].y) / 2 - fy }
      const m1 = { x: (now[0].x + now[1].x) / 2 - fx, y: (now[0].y + now[1].y) / 2 - fy }
      // Keep the point under the fingers under the fingers.
      const c0 = { x: start.cx * fw, y: start.cy * fh }
      setPlace({
        ...start,
        scale: Math.max(0.2, Math.min(20, start.scale * f)),
        cx: (m1.x - (m0.x - c0.x) * f) / fw,
        cy: (m1.y - (m0.y - c0.y) * f) / fh,
      })
    }
  }
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size) restart()
    else gesture.current = null
  }

  const pickCountry = (c: Country) => {
    setCountry(c)
    setSizeId(PASSPORT_SIZES.find((s) => s.country === c)!.id)
  }

  const coverScale = prep ? initialPlacement(prep.src, size, []).scale : 1
  const zoomTo = (pct: number) => {
    const scale = Math.max(0.2, (pct / 100) * coverScale)
    // Zoom around the frame centre.
    const f = scale / place.scale
    setPlace({ ...place, scale, cx: 0.5 + (place.cx - 0.5) * f, cy: 0.5 + (place.cy - 0.5) * f })
  }
  const zoomPct = Math.round((place.scale / coverScale) * 100)

  return (
    <>
      <div
        className="viewport crop-stage"
        ref={boxRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <canvas ref={canvasRef} style={{ width: box.w, height: box.h, display: 'block' }} />
        <div className="stage-buttons left" onPointerDown={(e) => e.stopPropagation()}>
          <button
            className={`stage-btn ${showFace ? 'on' : ''}`}
            onClick={toggleFace}
            aria-label={showFace ? 'Hide face guide' : 'Show face guide'}
            aria-pressed={showFace}
          >
            <ScanFace size={20} />
            <span>Guide</span>
          </button>
        </div>
        <div className="stage-buttons right" onPointerDown={(e) => e.stopPropagation()}>
          <button className="stage-btn" onClick={autoFit} aria-label="Auto-fit the photo">
            <Wand2 size={20} />
            <span>Auto-fit</span>
          </button>
        </div>
      </div>
      <div className="panel">
        <div className="chips categories">
          {COUNTRIES.map((c) => (
            <button key={c.id} className={`chip ${c.id === country ? 'active' : ''}`} onClick={() => pickCountry(c.id)}>
              {c.flag} {c.label}
            </button>
          ))}
        </div>
        <div className="chips">
          {PASSPORT_SIZES.filter((s) => s.country === country).map((s) => (
            <button key={s.id} className={`chip ${s.id === sizeId ? 'active' : ''}`} onClick={() => setSizeId(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="hint passport-hint">
          Drag &amp; pinch: head inside the guide, eyes on the line.
          <small>{size.note}</small>
        </p>
        <div className="panel-row">
          <div className="sliders">
            <Slider label="Zoom" value={Math.min(400, zoomPct)} min={50} max={400} onChange={zoomTo} format={(v) => `${v}%`} />
            <AngleSlider label="Straighten" value={place.angle} max={15} onChange={(angle) => setPlace({ ...place, angle })} />
          </div>
        </div>
        <PanelFooter
          title="Passport"
          onCancel={cancelTool}
          onApply={() => {
            if (!prep) return
            setBusy('Preparing prints…')
            setTimeout(() => setExporting(true), 30)
          }}
        />
      </div>
      {exporting && prep && (
        <PassportExport
          src={prep.src}
          size={size}
          place={place}
          onReady={() => setBusy(null)}
          onClose={() => setExporting(false)}
        />
      )}
    </>
  )
}
