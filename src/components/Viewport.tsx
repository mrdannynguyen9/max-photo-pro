import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { display } from '@/engine/display'
import { toolBridge } from '@/engine/tools'
import { useEditor } from '@/state/store'

const MAX_ZOOM = 8
const PAD = 12

interface View {
  z: number
  tx: number
  ty: number
}

type Gesture =
  | { kind: 'none' }
  | { kind: 'draw' }
  | { kind: 'pan'; sx: number; sy: number; v: View }
  | { kind: 'pinch'; d0: number; ux: number; uy: number; v: View }

/**
 * The photo preview. One finger paints with the active brush tool (or pans
 * when zoomed in); two fingers always pinch-zoom and pan.
 */
export function Viewport() {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const storeW = useEditor((s) => s.width)
  const storeH = useEditor((s) => s.height)
  const tool = useEditor((s) => s.tool)
  const brushSize = useEditor((s) => s.brushSize)
  const brushPreview = useEditor((s) => s.brushPreview)
  const comparing = useEditor((s) => s.comparing)
  useEditor((s) => s.overlayTick) // re-render when tool markers change
  const [dims, setDims] = useState({ w: storeW, h: storeH })
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View>({ z: 1, tx: 0, ty: 0 })
  const viewRef = useRef(view)
  viewRef.current = view
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<Gesture>({ kind: 'none' })
  const lastTap = useRef(0)

  useEffect(() => setDims({ w: storeW, h: storeH }), [storeW, storeH])

  // Reset zoom whenever the image size changes (crop) or a tool opens/closes.
  useEffect(() => setView({ z: 1, tx: 0, ty: 0 }), [storeW, storeH])

  useLayoutEffect(() => {
    display.attach(canvasRef.current!)
    display.onSize = (w, h) => setDims({ w, h })
    return () => {
      display.onSize = null
      display.detach()
    }
  }, [])

  useLayoutEffect(() => {
    const el = boxRef.current!
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setBox({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const fit = dims.w && box.w ? Math.min((box.w - PAD * 2) / dims.w, (box.h - PAD * 2) / dims.h) : 0
  const dw = dims.w * fit
  const dh = dims.h * fit

  const clampView = (v: View): View => {
    const z = Math.max(1, Math.min(MAX_ZOOM, v.z))
    const mx = Math.max(0, (dw * z - box.w) / 2 + PAD * 4)
    const my = Math.max(0, (dh * z - box.h) / 2 + PAD * 4)
    return { z, tx: Math.max(-mx, Math.min(mx, v.tx)), ty: Math.max(-my, Math.min(my, v.ty)) }
  }

  const local = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const toolPoint = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    const scale = dims.w / r.width
    return {
      x: (e.clientX - r.left) * scale,
      y: (e.clientY - r.top) * scale,
      radius: (useEditor.getState().brushSize / 2) * scale,
    }
  }

  const moveCursor = (p: { x: number; y: number } | null) => {
    const c = cursorRef.current
    if (!c) return
    if (!p) {
      c.style.display = 'none'
      return
    }
    c.style.display = 'block'
    c.style.transform = `translate(${p.x}px, ${p.y}px)`
  }

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()]
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const v = viewRef.current
    gesture.current = {
      kind: 'pinch',
      d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
      ux: (mid.x - box.w / 2 - v.tx) / v.z,
      uy: (mid.y - box.h / 2 - v.ty) / v.z,
      v,
    }
  }

  const onDown = (e: React.PointerEvent) => {
    boxRef.current!.setPointerCapture(e.pointerId)
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    const t = toolBridge.current
    if (pointers.current.size === 1) {
      if (t) {
        gesture.current = { kind: 'draw' }
        t.down(toolPoint(e))
        moveCursor(p)
      } else {
        const now = performance.now()
        if (now - lastTap.current < 300) setView({ z: 1, tx: 0, ty: 0 })
        lastTap.current = now
        gesture.current = { kind: 'pan', sx: p.x, sy: p.y, v: viewRef.current }
      }
    } else if (pointers.current.size === 2) {
      if (gesture.current.kind === 'draw') t?.cancel()
      moveCursor(null)
      startPinch()
    }
  }

  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    const g = gesture.current
    if (g.kind === 'draw') {
      toolBridge.current?.move(toolPoint(e))
      moveCursor(p)
    } else if (g.kind === 'pan') {
      if (g.v.z > 1) setView(clampView({ z: g.v.z, tx: g.v.tx + p.x - g.sx, ty: g.v.ty + p.y - g.sy }))
    } else if (g.kind === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const z = Math.max(1, Math.min(MAX_ZOOM, (g.v.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0))
      setView(clampView({ z, tx: mid.x - box.w / 2 - g.ux * z, ty: mid.y - box.h / 2 - g.uy * z }))
    }
  }

  const onUp = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return
    const g = gesture.current
    if (g.kind === 'draw') {
      toolBridge.current?.up()
      moveCursor(null)
      gesture.current = { kind: 'none' }
    } else if (pointers.current.size === 0) {
      gesture.current = { kind: 'none' }
    } else if (g.kind === 'pinch' && pointers.current.size < 2) {
      // Wait for all fingers to lift before painting again.
      gesture.current = { kind: 'none' }
    }
  }

  const brushTool = tool !== null && tool !== 'adjust' && tool !== 'filter' && tool !== 'crop'
  const markers = (!comparing && toolBridge.current?.markers) || []
  // Image px -> position inside the viewport box (matches the canvas CSS transform).
  const toBox = (x: number, y: number) => ({
    x: box.w / 2 + view.tx + (x * fit - dw / 2) * view.z,
    y: box.h / 2 + view.ty + (y * fit - dh / 2) * view.z,
  })

  return (
    <div
      ref={boxRef}
      className="viewport"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <canvas
        ref={canvasRef}
        className="photo"
        style={{
          width: dw,
          height: dh,
          left: (box.w - dw) / 2,
          top: (box.h - dh) / 2,
          transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.z})`,
        }}
      />
      {markers.map((m, i) => {
        const c = toBox(m.x, m.y)
        const d = m.r * 2 * fit * view.z
        return <div key={i} className="marker" style={{ left: c.x - d / 2, top: c.y - d / 2, width: d, height: d }} />
      })}
      {brushTool && (
        <div
          ref={cursorRef}
          className="brush-cursor"
          style={{ width: brushSize, height: brushSize, margin: -brushSize / 2, display: 'none' }}
        />
      )}
      {brushTool && brushPreview && (
        <div
          className="brush-cursor preview"
          style={{
            width: brushSize,
            height: brushSize,
            left: box.w / 2 - brushSize / 2,
            top: box.h / 2 - brushSize / 2,
          }}
        />
      )}
    </div>
  )
}
