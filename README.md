# MaxPhotoPro

A mobile-first, Meitu/BeautyPlus-style photo editor that runs entirely in the
browser. Photos never leave the device. Built for iPhone Safari.

## Tools

| Tool | What it does |
| --- | --- |
| Crop | Free / fixed aspect crop, rotate 90°, flip, straighten ±45° |
| Adjust | **Light:** brightness, exposure, gamma, contrast, highlights, shadows, whites, blacks. **Color:** saturation, vibrance, temperature, warmth, tint. **HSL:** hue / saturation / luminance for 8 colours. **Effects:** fade, sharpen, vignette, grain |
| Filters | 83 looks in 10 categories (Natural, Beauty, Fresh, Warm, Cool, Modern, Classic, Moody, Food, Scenery) with strength. No black & white. Defined in `src/engine/filters.ts` |
| Smooth | Auto slider smooths all detected skin; brush / eraser to refine |
| Blemish | Tap a spot to remove it |
| Reshape | Push (slim face/waist), Enlarge, Shrink (nose), Restore |
| Eyes | Eyes found automatically; Eye size slider enlarges/shrinks both. Tap to add/remove an eye, Enlarge/Shrink/Restore brushes for manual tweaks |
| Whiten | Teeth found automatically (or tap them), brush for eye whites, eraser to refine |
| Brighten | Paint over eyes / dark areas |
| Lips | Lips found automatically (or tap them), 6 shades, brush / eraser to refine |
| Blur | Paint background blur |
| Backdrop | Background found automatically (plain/simple backgrounds) and replaced with white, a preset colour or any colour. Tap an area to remove it, Remove / Keep brushes for edges |
| Passport | Exact-size passport photos: Vietnam (4×6 cm, 3×4 cm), Australia (35×45, 40×50 mm), USA (2×2 in). Move/zoom the photo in the frame with head-size guides, then save a 10×15 cm (4×6 in) print sheet, an A4/Letter PDF, or a single digital photo. Every print has a 50 mm check ruler; print at 100% |

Every brush tool has a size slider, strength slider, eraser and per-stroke undo.
Two fingers pinch-zoom/pan the photo, and holding the compare button shows the
original. Undo/redo covers each applied tool.

## Run it

```bash
npm install
npm run dev
```

Open the "Network" URL that Vite prints (e.g. `http://192.168.x.x:5174`) on the
iPhone (same wifi). Windows may ask to allow Node through the firewall.

**Saving to Photos.** Over plain `http`, long-press the photo in the Save
sheet and choose "Save to Photos". To get the one-tap share sheet, run
`npm run dev:https` and accept the self-signed certificate warning on the
phone. Safari only allows sharing files from secure pages.

**Add to Home Screen.** In Safari, tap Share, then Add to Home Screen, to open
it full-screen like an app.

## How it works

- `src/engine/gl.ts` and `shaders.ts`: WebGL renderer. All colour adjustments
  and filters are one shader, so sliders update live.
- `src/engine/display.ts`: the on-screen preview (photo texture + original
  texture for compare).
- `src/engine/effects.ts`: precomputes an "effect layer" (smoothed, whitened,
  blurred…) for each brush tool.
- `src/engine/tools.ts`: the pointer tools. `MaskBrushTool` paints a mask that
  reveals the effect layer, `HealTool` does blemish fill, and `ReshapeTool` is
  a liquify warp backed by a displacement field.
- `src/state/store.ts`: Zustand store and history. Each applied tool is one
  undo step.

Photos are scaled to a 2048px long edge (`MAX_EDGE` in `src/engine/image.ts`)
to stay within iPhone Safari's memory limits.
