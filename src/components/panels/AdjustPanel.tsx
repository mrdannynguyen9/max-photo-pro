import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  ADJUST_DEFS,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_HSL,
  gammaValue,
  HSL_COLORS,
  isDefaultAdjustments,
  isDefaultHsl,
  type AdjustGroup,
  type AdjustKey,
} from '@/engine/adjust'
import { useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { Slider } from '../Slider'

type Tab = AdjustGroup | 'hsl'

const TABS: { id: Tab; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'color', label: 'Color' },
  { id: 'hsl', label: 'HSL' },
  { id: 'effects', label: 'Effects' },
]

const HSL_PARTS = ['Hue', 'Saturation', 'Luminance'] as const

const formatFor = (key: AdjustKey) => (key === 'gamma' ? (v: number) => gammaValue(v).toFixed(2) : undefined)

export function AdjustPanel() {
  const adjustments = useEditor((s) => s.adjustments)
  const { setAdjustments, cancelTool, applyTool } = useEditor.getState()
  const [tab, setTab] = useState<Tab>('light')
  const [key, setKey] = useState<AdjustKey>('brightness')
  const [band, setBand] = useState(0)

  const tabHasEdits = (t: Tab) =>
    t === 'hsl' ? !isDefaultHsl(adjustments.hsl) : ADJUST_DEFS.some((d) => d.group === t && adjustments[d.key] !== 0)

  const pickTab = (t: Tab) => {
    setTab(t)
    if (t !== 'hsl') setKey(ADJUST_DEFS.find((d) => d.group === t)!.key)
  }

  const setHsl = (part: number, v: number) => {
    const hsl = [...adjustments.hsl]
    hsl[band * 3 + part] = v
    setAdjustments({ ...adjustments, hsl })
  }

  const def = ADJUST_DEFS.find((d) => d.key === key)!
  const bandEdited = (i: number) => [0, 1, 2].some((p) => adjustments.hsl[i * 3 + p] !== 0)

  return (
    <div className="panel">
      {tab === 'hsl' ? (
        <>
          <div className="swatches">
            {HSL_COLORS.map((c, i) => (
              <button
                key={c.id}
                className={`swatch ${i === band ? 'active' : ''} ${bandEdited(i) ? 'edited' : ''}`}
                style={{ background: c.css }}
                aria-label={c.label}
                onClick={() => setBand(i)}
              />
            ))}
          </div>
          <div className="panel-row">
            <div className="sliders">
              {HSL_PARTS.map((label, part) => (
                <Slider
                  key={label}
                  label={label}
                  value={adjustments.hsl[band * 3 + part]}
                  min={-100}
                  max={100}
                  bipolar
                  onChange={(v) => setHsl(part, v)}
                />
              ))}
            </div>
            <button
              className="icon-btn small"
              aria-label="Reset all colours"
              disabled={isDefaultHsl(adjustments.hsl)}
              onClick={() => setAdjustments({ ...adjustments, hsl: DEFAULT_HSL })}
            >
              <RotateCcw size={18} />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="panel-row">
            <Slider
              value={adjustments[key]}
              min={def.min}
              max={100}
              bipolar={def.min < 0}
              format={formatFor(key)}
              onChange={(v) => setAdjustments({ ...adjustments, [key]: v })}
            />
            <button
              className="icon-btn small"
              aria-label="Reset all adjustments"
              disabled={isDefaultAdjustments(adjustments)}
              onClick={() => setAdjustments(DEFAULT_ADJUSTMENTS)}
            >
              <RotateCcw size={18} />
            </button>
          </div>
          <div className="chips">
            {ADJUST_DEFS.filter((d) => d.group === tab).map((d) => {
              const v = adjustments[d.key]
              const fmt = formatFor(d.key)
              return (
                <button
                  key={d.key}
                  className={`chip-round ${d.key === key ? 'active' : ''}`}
                  onClick={() => setKey(d.key)}
                >
                  <span className="chip-dial">
                    {v === 0 ? '·' : fmt ? fmt(v) : v > 0 && d.min < 0 ? `+${v}` : v}
                  </span>
                  <span>{d.label}</span>
                </button>
              )
            })}
          </div>
        </>
      )}
      <div className="chips categories">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`chip ${t.id === tab ? 'active' : ''} ${tabHasEdits(t.id) ? 'has-pick' : ''}`}
            onClick={() => pickTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <PanelFooter title="Adjust" onCancel={cancelTool} onApply={() => applyTool({})} />
    </div>
  )
}
