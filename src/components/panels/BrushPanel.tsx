import { useState } from 'react'
import { Brush, Eraser, WandSparkles } from 'lucide-react'
import { computeEffect, type EffectKind } from '@/engine/effects'
import { detectLips, growRegion, skinTone } from '@/engine/lips'
import { detectSkin } from '@/engine/skin'
import { detectTeeth } from '@/engine/teeth'
import { MaskBrushTool } from '@/engine/tools'
import { currentPixels, doc, useEditor, type ToolId } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { Slider } from '../Slider'
import { applyPointerTool, useBrushTool } from './useBrushTool'
import { BrushSizeSlider } from './BrushSizeSlider'

type MaskToolId = Extract<ToolId, 'smooth' | 'whiten' | 'brighten' | 'lips' | 'blur'>

const CONFIG: Record<MaskToolId, { title: string; effect: EffectKind; strength: number; hint: string }> = {
  smooth: {
    title: 'Smooth',
    effect: 'smooth',
    strength: 70,
    hint: 'Slide Auto to smooth all skin. Brush to add more, eraser to remove.',
  },
  whiten: { title: 'Whiten', effect: 'whiten', strength: 60, hint: 'Paint over teeth or eye whites' },
  brighten: { title: 'Brighten', effect: 'brighten', strength: 50, hint: 'Paint over eyes or dark areas' },
  lips: { title: 'Lips', effect: 'tint', strength: 45, hint: 'Paint over the lips' },
  blur: { title: 'Blur', effect: 'blur', strength: 100, hint: 'Paint over the background' },
}

export const LIP_COLORS: { name: string; rgb: [number, number, number] }[] = [
  { name: 'Rose', rgb: [0.85, 0.3, 0.42] },
  { name: 'Coral', rgb: [0.95, 0.42, 0.36] },
  { name: 'Red', rgb: [0.8, 0.1, 0.15] },
  { name: 'Berry', rgb: [0.6, 0.12, 0.35] },
  { name: 'Nude', rgb: [0.78, 0.5, 0.42] },
  { name: 'Plum', rgb: [0.45, 0.15, 0.3] },
]

const css = ([r, g, b]: [number, number, number]) => `rgb(${r * 255}, ${g * 255}, ${b * 255})`

type Mode = 'pick' | 'brush' | 'erase'

export function BrushPanel({ id }: { id: MaskToolId }) {
  const cfg = CONFIG[id]
  const { cancelTool } = useEditor.getState()
  const [strength, setStrength] = useState(cfg.strength)
  // Lips and Whiten find their area automatically, with tap-to-select as backup.
  const autoFind = id === 'lips' || id === 'whiten'
  const [mode, setModeState] = useState<Mode>(autoFind ? 'pick' : 'brush')
  const [color, setColor] = useState(0)
  const [auto, setAuto] = useState(0)
  const [autoFound, setAutoFound] = useState<number | null>(null)

  const tool = useBrushTool(() => {
    const effect = computeEffect(cfg.effect, doc.base, LIP_COLORS[0].rgb)
    const pixels = currentPixels()
    const t = new MaskBrushTool(pixels, effect)
    t.setStrength(cfg.strength / 100)
    if (id === 'smooth') t.setAutoMask(detectSkin(pixels))
    if (autoFind) {
      // Find the lips (or the teeth inside them) automatically; tapping
      // selects more if it missed any.
      const skin = detectSkin(pixels)
      const tone = skinTone(pixels, skin)
      const lips = detectLips(pixels, skin, tone)
      const found = id === 'lips' ? lips : detectTeeth(pixels, lips.mask, lips.boxes)
      t.setAutoMask(found.mask)
      t.setAutoLevel(cfg.strength / 100)
      const maxR = Math.min(pixels.width, pixels.height) / 5
      t.picker = (p) => growRegion(pixels, p.x, p.y, tone, maxR)
      t.picking = true
      setAutoFound(found.found)
    }
    return t
  })

  const setMode = (m: Mode) => {
    setModeState(m)
    if (!tool) return
    tool.picking = m === 'pick'
    tool.erase = m === 'erase'
  }

  const pickColor = (i: number) => {
    setColor(i)
    tool?.setEffect(computeEffect('tint', doc.base, LIP_COLORS[i].rgb))
  }

  let hint = cfg.hint
  if (autoFind) {
    const what = id === 'lips' ? 'lips' : 'teeth'
    if (mode === 'pick') {
      hint =
        autoFound === null
          ? `Finding ${what}…`
          : autoFound > 0
            ? `${what === 'lips' ? 'Lips' : 'Teeth'} found! Tap any part it missed, or use brush/eraser to fine-tune.`
            : `Couldn't find ${what} automatically. Tap on the ${what} to select them.`
    } else if (mode === 'erase') hint = 'Erase where it spilled over'
  }

  return (
    <div className="panel">
      <p className="hint">{hint}</p>
      {id === 'lips' && (
        <div className="swatches">
          {LIP_COLORS.map((c, i) => (
            <button
              key={c.name}
              className={`swatch ${i === color ? 'active' : ''}`}
              style={{ background: css(c.rgb) }}
              aria-label={c.name}
              onClick={() => pickColor(i)}
            />
          ))}
        </div>
      )}
      {id === 'smooth' && (
        <div className="panel-row">
          <Slider
            label="Auto"
            value={auto}
            min={0}
            max={100}
            onChange={(v) => {
              setAuto(v)
              tool?.setAutoLevel(v / 100)
            }}
          />
        </div>
      )}
      <div className="panel-row">
        <div className="seg">
          {autoFind && (
            <button className={mode === 'pick' ? 'active' : ''} onClick={() => setMode('pick')} aria-label="Tap to select">
              <WandSparkles size={18} />
            </button>
          )}
          <button className={mode === 'brush' ? 'active' : ''} onClick={() => setMode('brush')} aria-label="Brush">
            <Brush size={18} />
          </button>
          <button className={mode === 'erase' ? 'active' : ''} onClick={() => setMode('erase')} aria-label="Eraser">
            <Eraser size={18} />
          </button>
        </div>
        <div className="sliders">
          <BrushSizeSlider />
          <Slider
            label="Strength"
            value={strength}
            min={0}
            max={100}
            onChange={(v) => {
              setStrength(v)
              tool?.setStrength(v / 100)
              if (autoFind) tool?.setAutoLevel(v / 100)
            }}
          />
        </div>
      </div>
      <PanelFooter title={cfg.title} onCancel={cancelTool} onApply={() => applyPointerTool(tool)} />
    </div>
  )
}
