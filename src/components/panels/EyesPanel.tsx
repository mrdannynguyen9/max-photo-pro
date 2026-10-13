import { useState } from 'react'
import { detectEyes } from '@/engine/eyes'
import { EyesTool, type EyesMode } from '@/engine/eyesTool'
import { detectSkin } from '@/engine/skin'
import { currentPixels, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { Slider } from '../Slider'
import { applyPointerTool, useBrushTool } from './useBrushTool'
import { BrushSizeSlider } from './BrushSizeSlider'

const MODES: { id: EyesMode; label: string }[] = [
  { id: 'tap', label: 'Auto' },
  { id: 'enlarge', label: 'Enlarge' },
  { id: 'shrink', label: 'Shrink' },
  { id: 'restore', label: 'Restore' },
]

export function EyesPanel() {
  const { cancelTool } = useEditor.getState()
  useEditor((s) => s.overlayTick) // refresh the eye count
  const [size, setSize] = useState(0)
  const [mode, setMode] = useState<EyesMode>('tap')

  const tool = useBrushTool(() => {
    const pixels = currentPixels()
    return new EyesTool(pixels, detectEyes(pixels, detectSkin(pixels)))
  }, 'Finding eyes…')

  const count = tool?.markers.length ?? 0
  const hint =
    mode === 'tap'
      ? count === 0
        ? "Couldn't find eyes automatically. Tap each eye to mark it (set Size first)."
        : `${count} eye${count > 1 ? 's' : ''} found. Drag Eye size, tap a circle to remove it, or tap an eye to add one.`
      : mode === 'restore'
        ? 'Paint to undo manual changes'
        : `Hold on an eye to ${mode} it`

  return (
    <div className="panel">
      <p className="hint">{hint}</p>
      <div className="panel-row">
        <Slider
          label="Eye size"
          value={size}
          min={-100}
          max={100}
          bipolar
          onChange={(v) => {
            setSize(v)
            tool?.setAmount(v / 100)
          }}
        />
      </div>
      <div className="seg wide">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={mode === m.id ? 'active' : ''}
            onClick={() => {
              setMode(m.id)
              if (tool) tool.mode = m.id
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="panel-row">
        <div className="sliders">
          <BrushSizeSlider />
        </div>
      </div>
      <PanelFooter title="Eyes" onCancel={cancelTool} onApply={() => applyPointerTool(tool)} />
    </div>
  )
}
