import type { AdjustKey } from './adjust'

type FilterAdjust = Partial<Record<AdjustKey, number>>

type RGB = [number, number, number]

export type FilterCategory =
  | 'natural'
  | 'beauty'
  | 'fresh'
  | 'warm'
  | 'cool'
  | 'modern'
  | 'classic'
  | 'moody'
  | 'food'
  | 'scenery'

export const FILTER_CATEGORIES: { id: FilterCategory; label: string }[] = [
  { id: 'natural', label: 'Natural' },
  { id: 'beauty', label: 'Beauty' },
  { id: 'fresh', label: 'Fresh' },
  { id: 'warm', label: 'Warm' },
  { id: 'cool', label: 'Cool' },
  { id: 'modern', label: 'Modern' },
  { id: 'classic', label: 'Classic' },
  { id: 'moody', label: 'Moody' },
  { id: 'food', label: 'Food' },
  { id: 'scenery', label: 'Scenery' },
]

export interface FilterPreset {
  id: string
  name: string
  category?: FilterCategory
  adjust: FilterAdjust
  /** Split toning: colours pushed into shadows / highlights (0..1 rgb, 0.5 = none). */
  shadowTone?: RGB
  highlightTone?: RGB
  toneAmount?: number
}

/**
 * Presets were tuned when Brightness was a midtone curve. That curve is now
 * the Gamma slider, so move it across to keep every filter looking the same.
 */
function brightnessToGamma({ brightness, ...rest }: FilterAdjust): FilterAdjust {
  return brightness === undefined ? rest : { ...rest, gamma: brightness }
}

const f = (
  category: FilterCategory,
  name: string,
  adjust: FilterAdjust,
  tone?: { s?: RGB; h?: RGB; a: number },
): FilterPreset => ({
  id: `${category}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  name,
  category,
  adjust: brightnessToGamma(adjust),
  shadowTone: tone?.s,
  highlightTone: tone?.h,
  toneAmount: tone?.a,
})

// No black & white looks on purpose — every filter keeps colour.
export const FILTERS: FilterPreset[] = [
  { id: 'none', name: 'Original', adjust: {} },

  // Natural: gentle, true-to-life polish
  f('natural', 'Natural', { brightness: 8, contrast: 6, vibrance: 15, highlights: -10 }),
  f('natural', 'Clear', { contrast: 10, sharpen: 20, vibrance: 10, highlights: -12, shadows: 8 }),
  f('natural', 'Daylight', { exposure: 6, brightness: 6, warmth: 8, vibrance: 12 }),
  f('natural', 'Soft', { contrast: -10, highlights: -15, shadows: 12, fade: 8 }),
  f('natural', 'True', { contrast: 4, vibrance: 8, sharpen: 10 }),
  f('natural', 'Balanced', { highlights: -20, shadows: 18, vibrance: 10 }),
  f('natural', 'Honey', { warmth: 12, brightness: 6, vibrance: 8 }, { h: [1, 0.9, 0.7], a: 0.08 }),
  f('natural', 'Mist', { brightness: 10, contrast: -14, fade: 14, saturation: -8 }),

  // Beauty: bright, rosy, flattering for faces
  f('beauty', 'Rosy', { brightness: 12, tint: 18, warmth: 6, fade: 10, shadows: 10 }, { h: [1, 0.85, 0.9], a: 0.18 }),
  f('beauty', 'Peach', { brightness: 10, warmth: 22, tint: 10, saturation: -5, fade: 12 }, { h: [1, 0.8, 0.65], a: 0.15 }),
  f('beauty', 'Milk', { brightness: 22, exposure: 8, contrast: -18, saturation: -18, fade: 25, highlights: -15 }),
  f('beauty', 'Glow', { brightness: 18, exposure: 6, contrast: -8, highlights: -10, warmth: 6, fade: 6 }, { h: [1, 0.9, 0.85], a: 0.12 }),
  f('beauty', 'Blush', { brightness: 12, tint: 22, saturation: 5 }, { h: [1, 0.8, 0.85], a: 0.15 }),
  f('beauty', 'Porcelain', { brightness: 20, warmth: -10, saturation: -15, contrast: -6 }, { h: [0.95, 0.95, 1], a: 0.1 }),
  f('beauty', 'Sakura', { brightness: 14, tint: 14, warmth: -4, fade: 10 }, { s: [0.6, 0.45, 0.6], h: [1, 0.85, 0.92], a: 0.2 }),
  f('beauty', 'Cream', { brightness: 16, warmth: 10, saturation: -10, fade: 16, contrast: -10 }),
  f('beauty', 'Sweet', { brightness: 12, tint: 10, vibrance: 18, warmth: 6 }, { h: [1, 0.85, 0.8], a: 0.14 }),
  f('beauty', 'Petal', { brightness: 10, tint: 16, highlights: -10, shadows: 10, fade: 8 }, { s: [0.55, 0.45, 0.55], a: 0.12 }),
  f('beauty', 'Radiant', { exposure: 10, brightness: 10, vibrance: 15, highlights: -20, sharpen: 10 }),
  f('beauty', 'Angel', { exposure: 12, brightness: 18, contrast: -14, saturation: -12, fade: 12 }, { h: [1, 0.95, 0.95], a: 0.1 }),

  // Fresh: light and airy
  f('fresh', 'Fresh', { brightness: 14, exposure: 6, vibrance: 20, warmth: -8, shadows: 15 }, { h: [0.85, 1, 0.95], a: 0.12 }),
  f('fresh', 'Airy', { exposure: 12, brightness: 14, contrast: -12, saturation: -6, highlights: -20, fade: 8 }),
  f('fresh', 'Mint', { warmth: -12, tint: -10, brightness: 10 }, { h: [0.85, 1, 0.92], a: 0.15 }),
  f('fresh', 'Spring', { vibrance: 25, brightness: 10, warmth: 4, tint: -4 }),
  f('fresh', 'Breeze', { warmth: -16, brightness: 12, contrast: -6 }, { h: [0.85, 0.95, 1], a: 0.12 }),
  f('fresh', 'Lemonade', { brightness: 12, warmth: 14, tint: -8, vibrance: 15 }, { h: [1, 1, 0.7], a: 0.12 }),
  f('fresh', 'Picnic', { vibrance: 22, contrast: 8, warmth: 10, brightness: 6 }),
  f('fresh', 'Clean', { brightness: 14, highlights: -15, saturation: -5, sharpen: 15 }),

  // Warm: golden and sunny
  f('warm', 'Warm', { warmth: 30, vibrance: 10, contrast: 5 }),
  f('warm', 'Golden', { warmth: 30, vibrance: 12, contrast: 6 }, { h: [1, 0.85, 0.5], a: 0.2 }),
  f('warm', 'Sunset', { warmth: 25, tint: 12, contrast: 10 }, { s: [0.5, 0.35, 0.55], h: [1, 0.7, 0.45], a: 0.25 }),
  f('warm', 'Amber', { warmth: 35, saturation: -8, fade: 10 }, { h: [1, 0.8, 0.5], a: 0.15 }),
  f('warm', 'Toast', { warmth: 20, contrast: 14, shadows: -10, vignette: 20 }, { h: [1, 0.85, 0.6], a: 0.12 }),
  f('warm', 'Autumn', { warmth: 22, vibrance: 18, tint: 6, contrast: 8 }, { s: [0.5, 0.35, 0.25], a: 0.15 }),
  f('warm', 'Cocoa', { warmth: 18, saturation: -15, contrast: 12, fade: 12 }, { s: [0.45, 0.35, 0.3], a: 0.18 }),
  f('warm', 'Sunkissed', { exposure: 8, warmth: 22, tint: 6, highlights: -15 }, { h: [1, 0.85, 0.6], a: 0.15 }),

  // Cool: blue and crisp
  f('cool', 'Cool', { warmth: -28, tint: -5, contrast: 6 }, { s: [0.4, 0.55, 0.8], a: 0.12 }),
  f('cool', 'Ocean', { warmth: -25, tint: -6, vibrance: 15 }, { s: [0.3, 0.5, 0.6], a: 0.18 }),
  f('cool', 'Frost', { warmth: -20, brightness: 12, saturation: -18 }, { h: [0.85, 0.92, 1], a: 0.15 }),
  f('cool', 'Arctic', { warmth: -30, brightness: 18, contrast: -6, fade: 10 }),
  f('cool', 'Lagoon', { warmth: -10, tint: -14, vibrance: 20 }, { h: [0.7, 1, 0.95], a: 0.15 }),
  f('cool', 'Denim', { warmth: -18, saturation: -12, contrast: 10 }, { s: [0.35, 0.45, 0.65], a: 0.2 }),
  f('cool', 'Moonlight', { warmth: -22, brightness: -4, contrast: 8, vignette: 25 }, { s: [0.3, 0.4, 0.6], a: 0.2 }),
  f('cool', 'Ice', { warmth: -14, exposure: 10, highlights: -20, saturation: -10 }),

  // Modern: punchy, graded looks
  f('modern', 'Vivid', { contrast: 18, saturation: 22, vibrance: 25, sharpen: 15 }),
  f('modern', 'Pop', { saturation: 25, vibrance: 20, contrast: 20, sharpen: 10 }),
  f('modern', 'Cinema', { contrast: 14, saturation: 5 }, { s: [0.3, 0.55, 0.6], h: [1, 0.75, 0.5], a: 0.3 }),
  f('modern', 'Neon', { contrast: 22, saturation: 18, tint: 12 }, { s: [0.45, 0.3, 0.7], h: [1, 0.6, 0.8], a: 0.25 }),
  f('modern', 'Urban', { contrast: 18, saturation: -20, sharpen: 20, shadows: -8, warmth: -6 }),
  f('modern', 'Crisp', { contrast: 16, sharpen: 30, vibrance: 12, highlights: -10 }),
  f('modern', 'Matte', { fade: 30, contrast: -4, saturation: -10 }),
  f('modern', 'Pastel', { brightness: 14, contrast: -18, saturation: -12, fade: 20, tint: 6 }, { h: [1, 0.9, 0.95], a: 0.1 }),
  f('modern', 'Chrome', { contrast: 18, saturation: 10, highlights: -15, shadows: 10 }, { s: [0.4, 0.5, 0.55], a: 0.15 }),

  // Classic: film and vintage
  f('classic', 'Film', { contrast: 10, fade: 30, saturation: -12, grain: 25, warmth: 6 }, { s: [0.3, 0.5, 0.55], h: [1, 0.85, 0.65], a: 0.22 }),
  f('classic', 'Portra', { warmth: 10, contrast: 4, fade: 12, saturation: -5 }, { s: [0.45, 0.5, 0.5], h: [1, 0.88, 0.7], a: 0.15 }),
  f('classic', 'Instant', { fade: 25, contrast: -6, warmth: 8, tint: -6, vignette: 15 }, { s: [0.35, 0.5, 0.55], h: [1, 0.95, 0.75], a: 0.2 }),
  f('classic', 'Retro', { contrast: -6, fade: 35, saturation: -25, warmth: 25, vignette: 30, grain: 30 }, { h: [1, 0.85, 0.55], a: 0.2 }),
  f('classic', 'Vintage', { saturation: -25, fade: 28, warmth: 18, tint: 6, grain: 20, vignette: 25 }),
  f('classic', '70s', { warmth: 28, tint: 8, saturation: -10, fade: 22, grain: 15 }, { h: [1, 0.8, 0.45], a: 0.25 }),
  f('classic', 'Faded', { fade: 40, contrast: -12, saturation: -20 }),
  f('classic', 'Slide', { contrast: 22, saturation: 15, warmth: 6, shadows: -10, vignette: 10 }),
  f('classic', 'Lomo', { contrast: 25, saturation: 20, vignette: 50 }, { s: [0.35, 0.45, 0.6], a: 0.15 }),

  // Moody: dark, rich and dramatic
  f('moody', 'Dusk', { contrast: 12, saturation: -8, highlights: -15, vignette: 20 }, { s: [0.45, 0.3, 0.65], h: [1, 0.7, 0.55], a: 0.25 }),
  f('moody', 'Moody', { contrast: 15, saturation: -18, shadows: -12, highlights: -10, vignette: 25 }, { s: [0.35, 0.42, 0.5], a: 0.15 }),
  f('moody', 'Forest', { warmth: -6, tint: -12, saturation: -10, contrast: 12 }, { s: [0.35, 0.5, 0.4], a: 0.2 }),
  f('moody', 'Drama', { contrast: 30, saturation: -10, vignette: 35, highlights: -20, shadows: -15 }),
  f('moody', 'Rainy', { warmth: -15, saturation: -25, fade: 15, contrast: 6 }, { s: [0.4, 0.45, 0.55], a: 0.15 }),
  f('moody', 'Velvet', { tint: 14, contrast: 14, saturation: -6, vignette: 20 }, { s: [0.5, 0.3, 0.45], h: [1, 0.75, 0.8], a: 0.2 }),
  f('moody', 'Smoke', { saturation: -35, fade: 18, contrast: 10, warmth: -4 }),
  f('moody', 'Midnight', { exposure: -10, warmth: -20, contrast: 14, vignette: 40 }, { s: [0.3, 0.35, 0.6], a: 0.25 }),
  f('moody', 'Wine', { warmth: 10, tint: 18, contrast: 16, saturation: -8 }, { s: [0.5, 0.25, 0.35], a: 0.2 }),

  // Food: appetising colour and warmth
  f('food', 'Tasty', { vibrance: 25, warmth: 10, contrast: 10, sharpen: 15 }),
  f('food', 'Bakery', { warmth: 20, brightness: 10, contrast: 4 }, { h: [1, 0.85, 0.6], a: 0.12 }),
  f('food', 'Brunch', { brightness: 14, warmth: 8, vibrance: 15, highlights: -10 }),
  f('food', 'Juicy', { saturation: 20, vibrance: 20, contrast: 12 }),
  f('food', 'Dessert', { brightness: 16, tint: 10, fade: 8, saturation: 5 }, { h: [1, 0.9, 0.92], a: 0.1 }),
  f('food', 'Coffee', { warmth: 18, contrast: 14, saturation: -10, vignette: 20 }, { s: [0.45, 0.35, 0.3], a: 0.15 }),

  // Scenery: skies, greenery and travel
  f('scenery', 'Sky', { warmth: -10, vibrance: 25, highlights: -25, contrast: 8 }),
  f('scenery', 'Green', { tint: -10, vibrance: 20, contrast: 8 }),
  f('scenery', 'HDR', { highlights: -40, shadows: 35, contrast: 10, sharpen: 20, vibrance: 15 }),
  f('scenery', 'Vista', { contrast: 12, vibrance: 18, highlights: -20, sharpen: 15, warmth: 4 }),
  f('scenery', 'Desert', { warmth: 25, contrast: 10, saturation: -5 }, { h: [1, 0.8, 0.55], a: 0.18 }),
  f('scenery', 'Tropical', { vibrance: 30, warmth: -6, tint: -8, contrast: 10 }, { h: [0.8, 1, 0.9], a: 0.12 }),
]
