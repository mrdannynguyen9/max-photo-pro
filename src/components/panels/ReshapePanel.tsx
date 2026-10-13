import { useState } from 'react'
import { ReshapeTool, type ReshapeMode } from '@/engine/tools'
import { currentPixels, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { Slider } from '../Slider'
import { applyPointerTool, useBrushTool } from './useBrushTool'
import { BrushSizeSlider } from './BrushSizeSlider'

const MODES: { id: ReshapeMode; label: string; hint: string }[] = [
  { id: 'push', label: 'Push', hint: 'Drag to slim a face, jaw or waist' },
  { id: 'enlarge', label: 'Enlarge', hint: 'Hold on the eyes to make them bigger' },
  { id: 'shrink', label: 'Shrink', hint: 'Hold on the nose or face to make it smaller' },
  { id: 'restore', label: 'Restore', hint: 'Paint to undo reshaping in that spot' },
]

export function ReshapePanel() {
  const { cancelTool } = useEditor.getState()
  const [mode, setMode] = useState<ReshapeMode>('push')
  const [strength, setStrength] = useState(60)
  const tool = useBrushTool(() => new ReshapeTool(currentPixels()))

  return (
    <div className="panel">
      <p className="hint">{MODES.find((m) => m.id === mode)!.hint}</p>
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
          <Slider
            label="Strength"
            value={strength}
            min={5}
            max={100}
            onChange={(v) => {
              setStrength(v)
              if (tool) tool.strength = v / 100
            }}
          />
        </div>
      </div>
      <PanelFooter title="Reshape" onCancel={cancelTool} onApply={() => applyPointerTool(tool)} />
    </div>
  )
}
