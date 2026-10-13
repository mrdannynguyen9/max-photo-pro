import { HealTool } from '@/engine/tools'
import { currentPixels, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { applyPointerTool, useBrushTool } from './useBrushTool'
import { BrushSizeSlider } from './BrushSizeSlider'

export function HealPanel() {
  const { cancelTool } = useEditor.getState()
  const tool = useBrushTool(() => new HealTool(currentPixels()))
  return (
    <div className="panel">
      <p className="hint">Tap a spot or blemish to remove it. Zoom in for small spots.</p>
      <div className="panel-row">
        <div className="sliders">
          <BrushSizeSlider />
        </div>
      </div>
      <PanelFooter title="Blemish" onCancel={cancelTool} onApply={() => applyPointerTool(tool)} />
    </div>
  )
}
