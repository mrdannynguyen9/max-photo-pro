import { useEffect, useRef } from 'react'
import { Minus, Plus } from 'lucide-react'

interface Props {
  label: string
  /** Angle in degrees. */
  value: number
  /** Largest angle either way, e.g. 45 for -45°..+45°. */
  max: number
  onChange: (deg: number) => void
}

const STEPS = 1000 // resolution of the underlying range input
const NUDGE = 0.1 // degrees per tap of − / +

const round1 = (v: number) => Math.round(v * 10) / 10

/**
 * Fine angle control for straightening. The slider is non-linear — slow near
 * zero, faster towards the ends — so small corrections are easy on a phone
 * while large ones stay possible. − / + nudge by 0.1° (hold to repeat).
 */
export function AngleSlider({ label, value, max, onChange }: Props) {
  const toPos = (deg: number) => Math.sign(deg) * Math.sqrt(Math.min(1, Math.abs(deg) / max)) * STEPS
  const toDeg = (pos: number) => round1(Math.sign(pos) * (pos / STEPS) ** 2 * max)

  // Hold-to-repeat for the nudge buttons. Latest value via ref so repeats compound.
  const valueRef = useRef(value)
  valueRef.current = value
  const timers = useRef<{ delay?: number; repeat?: number }>({})
  const stop = () => {
    clearTimeout(timers.current.delay)
    clearInterval(timers.current.repeat)
  }
  useEffect(() => stop, [])
  const nudge = (dir: 1 | -1) => {
    const next = round1(Math.max(-max, Math.min(max, valueRef.current + dir * NUDGE)))
    valueRef.current = next
    onChange(next)
  }
  const startNudge = (dir: 1 | -1) => (e: React.PointerEvent) => {
    e.preventDefault()
    stop()
    nudge(dir)
    timers.current.delay = window.setTimeout(() => {
      timers.current.repeat = window.setInterval(() => nudge(dir), 70)
    }, 400)
  }

  const pos = toPos(value)
  const pct = ((pos + STEPS) / (2 * STEPS)) * 100
  const style = {
    '--from': `${Math.min(50, pct)}%`,
    '--to': `${Math.max(50, pct)}%`,
  } as React.CSSProperties

  return (
    <div className="slider angle-slider">
      <span className="slider-label">{label}</span>
      <button
        className="nudge-btn"
        aria-label={`Rotate ${NUDGE}° left`}
        onPointerDown={startNudge(-1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Minus size={16} />
      </button>
      <div className="slider-track">
        <input
          type="range"
          min={-STEPS}
          max={STEPS}
          step={1}
          value={Math.round(pos)}
          style={style}
          onChange={(e) => onChange(toDeg(Number(e.target.value)))}
          onDoubleClick={() => onChange(0)}
        />
        <span className="slider-bubble" style={{ left: `${pct}%` }}>
          {value > 0 ? '+' : ''}
          {value.toFixed(1)}°
        </span>
      </div>
      <button
        className="nudge-btn"
        aria-label={`Rotate ${NUDGE}° right`}
        onPointerDown={startNudge(1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Plus size={16} />
      </button>
    </div>
  )
}
