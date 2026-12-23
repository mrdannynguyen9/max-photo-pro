import { useRef, useState } from 'react'
import { Brush, Eraser, WandSparkles } from 'lucide-react'
import { detectBackground, solidImage, wandRegion } from '@/engine/background'
import { detectSkin } from '@/engine/skin'
import { MaskBrushTool } from '@/engine/tools'
import { currentPixels, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { applyPointerTool, useBrushTool } from './useBrushTool'
import { BrushSizeSlider } from './BrushSizeSlider'

type RGB = [number, number, number]
type Mode = 'tap' | 'remove' | 'keep'

const COLORS: { name: string; rgb: RGB }[] = [
  { name: 'White', rgb: [255, 255, 255] },
  { name: 'Light grey', rgb: [228, 228, 232] },
  { name: 'Cream', rgb: [246, 238, 222] },
  { name: 'Pink', rgb: [255, 214, 228] },
  { name: 'Sky blue', rgb: [200, 226, 255] },
  { name: 'Mint', rgb: [206, 240, 224] },
  { name: 'Black', rgb: [0, 0, 0] },
]

const toCss = ([r, g, b]: RGB) => `rgb(${r}, ${g}, ${b})`
const fromHex = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const toHex = (rgb: RGB) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')

export function BackgroundPanel() {
  const { cancelTool } = useEditor.getState()
  const [mode, setModeState] = useState<Mode>('tap')
  const [color, setColor] = useState<RGB>(COLORS[0].rgb)
  const [found, setFound] = useState<boolean | null>(null)
  const pickerRef = useRef<HTMLInputElement>(null)

  const tool = useBrushTool(() => {
    const pixels = currentPixels()
    const t = new MaskBrushTool(pixels, solidImage(pixels.width, pixels.height, COLORS[0].rgb))
    t.setStrength(1)
    const bg = detectBackground(pixels, detectSkin(pixels))
    if (bg.found) {
      t.setAutoMask(bg.mask)
      t.setAutoLevel(1)
    }
    t.picker = (p) => wandRegion(pixels, p.x, p.y)
    t.picking = true
    setFound(bg.found)
    return t
  }, 'Finding background…')

  const setMode = (m: Mode) => {
    setModeState(m)
    if (!tool) return
    tool.picking = m === 'tap'
    tool.erase = m === 'keep'
  }

  const pickColor = (rgb: RGB) => {
    setColor(rgb)
    if (tool) {
      const { width, height } = tool.out
      tool.setEffect(solidImage(width, height, rgb))
    }
  }

  const isPreset = COLORS.some((c) => toHex(c.rgb) === toHex(color))
  const hint =
    mode === 'remove'
      ? 'Paint over background it missed'
      : mode === 'keep'
        ? 'Paint over anything that should stay (hair, edges)'
        : found === null
          ? 'Finding background…'
          : found
            ? 'Background replaced! Tap any area it missed, or use Remove / Keep to fine-tune.'
            : "Couldn't find the background automatically. Tap the background to remove it."

  return (
    <div className="panel">
      <p className="hint">{hint}</p>
      <div className="swatches">
        {COLORS.map((c) => (
          <button
            key={c.name}
            className={`swatch bg-swatch ${toHex(c.rgb) === toHex(color) ? 'active' : ''}`}
            style={{ background: toCss(c.rgb) }}
            aria-label={c.name}
            onClick={() => pickColor(c.rgb)}
          />
        ))}
        <button
          className={`swatch bg-swatch custom ${!isPreset ? 'active' : ''}`}
          style={!isPreset ? { background: toCss(color) } : undefined}
          aria-label="Pick any colour"
          onClick={() => pickerRef.current?.click()}
        />
        <input
          ref={pickerRef}
          type="color"
          className="hidden-input"
          value={toHex(color)}
          onChange={(e) => pickColor(fromHex(e.target.value))}
        />
      </div>
      <div className="panel-row">
        <div className="seg">
          <button className={mode === 'tap' ? 'active' : ''} onClick={() => setMode('tap')} aria-label="Tap to remove">
            <WandSparkles size={18} />
          </button>
          <button className={mode === 'remove' ? 'active' : ''} onClick={() => setMode('remove')} aria-label="Remove brush">
            <Brush size={18} />
          </button>
          <button className={mode === 'keep' ? 'active' : ''} onClick={() => setMode('keep')} aria-label="Keep brush">
            <Eraser size={18} />
          </button>
        </div>
        <div className="sliders">
          <BrushSizeSlider />
        </div>
      </div>
      <PanelFooter title="Background" onCancel={cancelTool} onApply={() => applyPointerTool(tool)} />
    </div>
  )
}
