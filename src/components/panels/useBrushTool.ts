import { useEffect, useState } from 'react'
import { toolBridge, type PointerTool } from '@/engine/tools'
import { useEditor } from '@/state/store'

/**
 * Creates a pointer tool when the panel opens (showing a "Preparing…" overlay
 * while heavy setup runs) and wires it to the Viewport and the top-bar undo.
 */
export function useBrushTool<T extends PointerTool & { onChange: (() => void) | null }>(
  create: () => T,
  busyLabel = 'Preparing…',
): T | null {
  const [tool, setTool] = useState<T | null>(null)

  useEffect(() => {
    let cancelled = false
    const { setBusy, setToolUndoCount } = useEditor.getState()
    setBusy(busyLabel)
    // Let the overlay paint before blocking the main thread.
    const id = setTimeout(() => {
      if (cancelled) return
      try {
        const t = create()
        t.onChange = () => {
          setToolUndoCount(t.undoCount)
          useEditor.getState().bumpOverlay()
        }
        toolBridge.current = t
        setTool(t)
        useEditor.getState().bumpOverlay()
      } catch (err) {
        console.error(err)
        alert('This tool could not start on this device.')
        useEditor.getState().cancelTool()
      } finally {
        setBusy(null)
      }
    }, 30)
    return () => {
      cancelled = true
      clearTimeout(id)
      toolBridge.current = null
      useEditor.getState().setBusy(null)
      useEditor.getState().bumpOverlay()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return tool
}

/** Apply a pointer tool's pixels (only if something was actually done). */
export function applyPointerTool(tool: PointerTool | null) {
  const { applyTool } = useEditor.getState()
  tool?.sync?.()
  applyTool(tool?.changed ? { pixels: tool.out } : {})
}
