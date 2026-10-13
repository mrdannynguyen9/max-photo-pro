import { FILTERS } from './filters'

// Adjustment + filter definitions. All slider values are in UI units
// (-100..100, or 0..100 for one-sided ones) and converted in the shader.

export type AdjustKey =
  | 'brightness'
  | 'exposure'
  | 'gamma'
  | 'contrast'
  | 'highlights'
  | 'shadows'
  | 'whites'
  | 'blacks'
  | 'saturation'
  | 'vibrance'
  | 'temperature'
  | 'warmth'
  | 'tint'
  | 'fade'
  | 'sharpen'
  | 'vignette'
  | 'grain'

/** The 8 colour ranges of the HSL tab, in hue order. */
export const HSL_COLORS = [
  { id: 'red', label: 'Red', css: '#e5383b' },
  { id: 'orange', label: 'Orange', css: '#f48c06' },
  { id: 'yellow', label: 'Yellow', css: '#ffd60a' },
  { id: 'green', label: 'Green', css: '#38b000' },
  { id: 'aqua', label: 'Aqua', css: '#00b4d8' },
  { id: 'blue', label: 'Blue', css: '#3a56e8' },
  { id: 'purple', label: 'Purple', css: '#8338ec' },
  { id: 'magenta', label: 'Magenta', css: '#e0399a' },
] as const

/**
 * Per-colour Hue / Saturation / Luminance, flattened:
 * [redH, redS, redL, orangeH, orangeS, orangeL, ...] (24 values, -100..100).
 */
export type HslValues = readonly number[]

export type Adjustments = Record<AdjustKey, number> & { hsl: HslValues }

export type AdjustGroup = 'light' | 'color' | 'effects'

export const ADJUST_DEFS: { key: AdjustKey; label: string; min: number; group: AdjustGroup }[] = [
  { key: 'brightness', label: 'Brightness', min: -100, group: 'light' },
  { key: 'exposure', label: 'Exposure', min: -100, group: 'light' },
  { key: 'gamma', label: 'Gamma', min: -100, group: 'light' },
  { key: 'contrast', label: 'Contrast', min: -100, group: 'light' },
  { key: 'highlights', label: 'Highlights', min: -100, group: 'light' },
  { key: 'shadows', label: 'Shadows', min: -100, group: 'light' },
  { key: 'whites', label: 'Whites', min: -100, group: 'light' },
  { key: 'blacks', label: 'Blacks', min: -100, group: 'light' },
  { key: 'saturation', label: 'Saturation', min: -100, group: 'color' },
  { key: 'vibrance', label: 'Vibrance', min: -100, group: 'color' },
  { key: 'temperature', label: 'Temperature', min: -100, group: 'color' },
  { key: 'warmth', label: 'Warmth', min: -100, group: 'color' },
  { key: 'tint', label: 'Tint', min: -100, group: 'color' },
  { key: 'fade', label: 'Fade', min: 0, group: 'effects' },
  { key: 'sharpen', label: 'Sharpen', min: 0, group: 'effects' },
  { key: 'vignette', label: 'Vignette', min: -100, group: 'effects' },
  { key: 'grain', label: 'Grain', min: 0, group: 'effects' },
]

/** Gamma is shown the classic way (1.00 = neutral) rather than as -100..100. */
export const gammaValue = (v: number) => Math.pow(2, (v / 100) * 0.8)

export const DEFAULT_HSL: HslValues = new Array(HSL_COLORS.length * 3).fill(0)

export const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 0,
  exposure: 0,
  gamma: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  warmth: 0,
  tint: 0,
  fade: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
  hsl: DEFAULT_HSL,
}

export { FILTERS, FILTER_CATEGORIES, type FilterCategory, type FilterPreset } from './filters'

export interface FilterState {
  id: string
  strength: number // 0..100
}

export const DEFAULT_FILTER: FilterState = { id: 'none', strength: 80 }

/** Everything the colour shader needs, in shader units. */
export interface ShaderParams {
  adjust: Adjustments
  shadowTone: [number, number, number]
  highlightTone: [number, number, number]
  toneAmount: number
}

/** Combine user adjustments with a filter preset at a given strength. */
export function combineParams(adjust: Adjustments, filter: FilterState): ShaderParams {
  const preset = FILTERS.find((f) => f.id === filter.id) ?? FILTERS[0]
  const k = filter.strength / 100
  const out = { ...adjust }
  for (const key of Object.keys(preset.adjust) as AdjustKey[]) {
    out[key] = Math.max(-100, Math.min(100, out[key] + (preset.adjust[key] ?? 0) * k))
  }
  return {
    adjust: out,
    shadowTone: preset.shadowTone ?? [0.5, 0.5, 0.5],
    highlightTone: preset.highlightTone ?? [0.5, 0.5, 0.5],
    toneAmount: (preset.toneAmount ?? 0) * k,
  }
}

export const IDENTITY_PARAMS: ShaderParams = combineParams(DEFAULT_ADJUSTMENTS, DEFAULT_FILTER)

export const isDefaultHsl = (h: HslValues) => h.every((v) => v === 0)

export const isDefaultAdjustments = (a: Adjustments) =>
  ADJUST_DEFS.every((d) => a[d.key] === 0) && isDefaultHsl(a.hsl)
