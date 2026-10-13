import { Columns2, Redo2, Undo2, X } from 'lucide-react'
import { toolBridge } from '@/engine/tools'
import { useEditor } from '@/state/store'

export function TopBar({ onSave }: { onSave: () => void }) {
  const tool = useEditor((s) => s.tool)
  const index = useEditor((s) => s.index)
  const historyLen = useEditor((s) => s.history.length)
  const toolUndoCount = useEditor((s) => s.toolUndoCount)
  const { undo, redo, close, setComparing } = useEditor.getState()

  const startCompare = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setComparing(true)
  }
  const endCompare = () => setComparing(false)

  const compare = (
    <button
      className="icon-btn compare"
      aria-label="Hold to compare with original"
      onPointerDown={startCompare}
      onPointerUp={endCompare}
      onPointerCancel={endCompare}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Columns2 size={22} />
    </button>
  )

  if (tool) {
    // Inside a tool: undo walks back individual strokes.
    return (
      <header className="topbar">
        <span className="spacer" />
        <div className="topbar-mid">
          {tool !== 'adjust' && tool !== 'filter' && tool !== 'crop' && (
            <button
              className="icon-btn"
              disabled={toolUndoCount === 0}
              onClick={() => toolBridge.current?.undo()}
              aria-label="Undo stroke"
            >
              <Undo2 size={22} />
            </button>
          )}
        </div>
        {tool !== 'crop' ? compare : <span className="spacer" />}
      </header>
    )
  }

  return (
    <header className="topbar">
      <button
        className="icon-btn"
        aria-label="Close photo"
        onClick={() => {
          if (historyLen <= 1 || confirm('Discard this photo and start over?')) close()
        }}
      >
        <X size={24} />
      </button>
      <div className="topbar-mid">
        <button className="icon-btn" disabled={index <= 0} onClick={undo} aria-label="Undo">
          <Undo2 size={22} />
        </button>
        <button className="icon-btn" disabled={index >= historyLen - 1} onClick={redo} aria-label="Redo">
          <Redo2 size={22} />
        </button>
        {compare}
      </div>
      <button className="save-btn" onClick={onSave}>
        Save
      </button>
    </header>
  )
}
