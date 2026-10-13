interface Props {
  label?: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  onStart?: () => void
  onEnd?: () => void
  /** Show the value as a signed number with the fill starting from zero. */
  bipolar?: boolean
  /** Custom text for the value bubble (e.g. gamma as 1.25). */
  format?: (v: number) => string
}

export function Slider({ label, value, min, max, onChange, onStart, onEnd, bipolar, format }: Props) {
  const pct = ((value - min) / (max - min)) * 100
  const zero = bipolar ? ((0 - min) / (max - min)) * 100 : 0
  const from = Math.min(zero, pct)
  const to = Math.max(zero, pct)
  const style = {
    '--from': `${from}%`,
    '--to': `${to}%`,
  } as React.CSSProperties
  return (
    <div className="slider">
      {label && <span className="slider-label">{label}</span>}
      <div className="slider-track">
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          style={style}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerDown={onStart}
          onPointerUp={onEnd}
          onPointerCancel={onEnd}
          onTouchEnd={onEnd}
        />
        <span className="slider-bubble" style={{ left: `${pct}%` }}>
          {format ? format(value) : bipolar && value > 0 ? `+${value}` : value}
        </span>
      </div>
    </div>
  )
}
