import { useEditor } from '@/state/store'
import { Slider } from '../Slider'

/** Brush size in screen pixels; shows a size preview circle while dragging. */
export function BrushSizeSlider() {
  const size = useEditor((s) => s.brushSize)
  const { setBrushSize, setBrushPreview } = useEditor.getState()
  return (
    <Slider
      label="Size"
      value={size}
      min={10}
      max={140}
      onChange={setBrushSize}
      onStart={() => setBrushPreview(true)}
      onEnd={() => setBrushPreview(false)}
    />
  )
}
