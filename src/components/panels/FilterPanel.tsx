import { useEffect, useRef, useState } from 'react'
import {
  combineParams,
  DEFAULT_ADJUSTMENTS,
  FILTER_CATEGORIES,
  FILTERS,
  type FilterCategory,
  type FilterPreset,
} from '@/engine/adjust'
import { getProcessor } from '@/engine/gl'
import { releaseCanvas, scaleToFit } from '@/engine/image'
import { doc, useEditor } from '@/state/store'
import { PanelFooter } from '../PanelFooter'
import { Slider } from '../Slider'

const ORIGINAL = FILTERS[0]

/** Render a small preview of the photo through each given filter. */
function makeThumbs(source: HTMLCanvasElement, filters: FilterPreset[]): Record<string, string> {
  const p = getProcessor()
  p.upload(source)
  const out: Record<string, string> = {}
  for (const f of filters) {
    p.drawColor(combineParams(DEFAULT_ADJUSTMENTS, { id: f.id, strength: 100 }))
    out[f.id] = p.canvas.toDataURL('image/jpeg', 0.8)
  }
  return out
}

export function FilterPanel() {
  const filter = useEditor((s) => s.filter)
  const { setFilter, cancelTool, applyTool } = useEditor.getState()
  const [category, setCategory] = useState<FilterCategory>(
    () => FILTERS.find((f) => f.id === filter.id)?.category ?? 'natural',
  )
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const small = useRef<HTMLCanvasElement | null>(null)
  const stripRef = useRef<HTMLDivElement>(null)

  const inCategory = FILTERS.filter((f) => f.category === category)

  // Thumbnails are rendered per category, the first time it's shown.
  useEffect(() => {
    if (!small.current) small.current = scaleToFit(doc.base, doc.base.width, doc.base.height, 180)
    const missing = [ORIGINAL, ...inCategory].filter((f) => !thumbs[f.id])
    if (missing.length) setThumbs((t) => ({ ...t, ...makeThumbs(small.current!, missing) }))
    stripRef.current?.scrollTo({ left: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category])

  useEffect(
    () => () => {
      if (small.current) releaseCanvas(small.current)
      small.current = null
    },
    [],
  )

  const pick = (f: FilterPreset) =>
    setFilter({ id: f.id, strength: filter.id === f.id ? filter.strength : 80 })

  return (
    <div className="panel">
      <div className="panel-row">
        {filter.id !== 'none' ? (
          <Slider
            label={FILTERS.find((f) => f.id === filter.id)?.name}
            value={filter.strength}
            min={0}
            max={100}
            onChange={(strength) => setFilter({ ...filter, strength })}
          />
        ) : (
          <p className="hint">Pick a look</p>
        )}
      </div>
      <div className="chips categories">
        {FILTER_CATEGORIES.map((c) => (
          <button
            key={c.id}
            className={`chip ${c.id === category ? 'active' : ''} ${
              FILTERS.find((f) => f.id === filter.id)?.category === c.id ? 'has-pick' : ''
            }`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="filters" ref={stripRef}>
        {[ORIGINAL, ...inCategory].map((f) => (
          <button key={f.id} className={`filter-btn ${filter.id === f.id ? 'active' : ''}`} onClick={() => pick(f)}>
            <span className="filter-thumb">{thumbs[f.id] && <img src={thumbs[f.id]} alt="" />}</span>
            <span>{f.name}</span>
          </button>
        ))}
      </div>
      <PanelFooter title="Filters" onCancel={cancelTool} onApply={() => applyTool({})} />
    </div>
  )
}
