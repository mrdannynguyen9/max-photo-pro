// Generates every app icon (iPhone home screen, Android/PWA, favicon) from
// one design, without image libraries. The same design lives in
// public/icon.svg — keep them in sync.
//
// Design (in a 64×64 grid): pink→orange gradient, a white lens ring, and a
// four-point "beauty" sparkle with a smaller one beside it.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

// ---- PNG encoding ---------------------------------------------------------
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- Shapes (64-unit grid) ------------------------------------------------
const RING = { x: 29, y: 35, r: 14.5, w: 5.5 }
const SPARKLES = [
  { x: 47.5, y: 16.5, s: 9 },
  { x: 55, y: 28.5, s: 3.6 },
]

/** Four-point sparkle: √|dx| + √|dy| ≤ √s (concave sides, same as the SVG's quadratic curves). */
const inSparkle = (x, y, sp) => Math.sqrt(Math.abs(x - sp.x)) + Math.sqrt(Math.abs(y - sp.y)) <= Math.sqrt(sp.s)
const inRing = (x, y) => Math.abs(Math.hypot(x - RING.x, y - RING.y) - RING.r) <= RING.w / 2
const inRoundRect = (x, y, r) => {
  const dx = Math.max(r - x, 0, x - (64 - r))
  const dy = Math.max(r - y, 0, y - (64 - r))
  return dx * dx + dy * dy <= r * r
}

/**
 * Render at `size` px. `corner`: rounded-corner radius in grid units (0 =
 * full-bleed square). `glyph`: scale of the artwork around the centre (the
 * maskable icon shrinks it into Android's safe zone).
 */
function render(size, { corner = 0, glyph = 1 } = {}) {
  const out = Buffer.alloc(size * size * 4)
  const SS = 4 // 4×4 supersampling for clean edges
  const unit = 64 / size
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let cover = 0
      let white = 0
      let r = 0
      let g = 0
      let b = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) * unit
          const y = (py + (sy + 0.5) / SS) * unit
          if (corner && !inRoundRect(x, y, corner)) continue
          cover++
          // Background gradient, top-left pink → bottom-right orange.
          const t = Math.min(1, Math.max(0, (x + y) / 128))
          r += 255
          g += 79 + (150 - 79) * t
          b += 139 + (88 - 139) * t
          // Artwork, scaled around the centre.
          const gx = 32 + (x - 32) / glyph
          const gy = 32 + (y - 32) / glyph
          if (inRing(gx, gy) || SPARKLES.some((s) => inSparkle(gx, gy, s))) white++
        }
      }
      const i = (py * size + px) * 4
      if (!cover) continue
      const w = white / cover
      out[i] = (r / cover) * (1 - w) + 255 * w
      out[i + 1] = (g / cover) * (1 - w) + 255 * w
      out[i + 2] = (b / cover) * (1 - w) + 255 * w
      out[i + 3] = (cover / (SS * SS)) * 255
    }
  }
  return png(size, out)
}

const files = {
  // iOS rounds the corners itself, so its icon must be a full square.
  'public/apple-touch-icon.png': render(180),
  // Android/desktop "any" icons: our own rounded corners.
  'public/icon-192.png': render(192, { corner: 14 }),
  'public/icon-512.png': render(512, { corner: 14 }),
  // Android "maskable": full-bleed, artwork inside the central safe zone.
  'public/icon-maskable-512.png': render(512, { glyph: 0.78 }),
  // Browser tab fallback where SVG favicons aren't supported.
  'public/favicon-32.png': render(32, { corner: 12 }),
}
for (const [path, data] of Object.entries(files)) writeFileSync(path, data)
console.log('icons written:', Object.keys(files).join(', '))
