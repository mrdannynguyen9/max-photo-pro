import { createCanvas, ctx2d } from './image'

/**
 * Passport / ID photo sizes and exact-size print output.
 *
 * Everything here is in millimetres and converted to pixels at a known DPI,
 * so a printed photo comes out at its real size as long as it is printed at
 * 100% ("actual size"). Every print sheet carries a ruler to check that.
 */

export type Country = 'vn' | 'au' | 'us'

export interface PassportSize {
  id: string
  country: Country
  label: string
  /** Print size in millimetres. */
  w: number
  h: number
  /** Head height (chin to top of head) in mm: [min, max]. */
  head: [number, number]
  /** True when no official head-size figure exists and this is a guide. */
  approx?: boolean
  note: string
}

export const COUNTRIES: { id: Country; label: string; flag: string }[] = [
  { id: 'vn', label: 'Vietnam', flag: '🇻🇳' },
  { id: 'au', label: 'Australia', flag: '🇦🇺' },
  { id: 'us', label: 'USA', flag: '🇺🇸' },
]

export const PASSPORT_SIZES: PassportSize[] = [
  {
    id: 'vn-4x6',
    country: 'vn',
    label: 'Passport / Visa 4×6 cm',
    w: 40,
    h: 60,
    head: [36, 44],
    approx: true,
    note: 'White background. Head size guide only — no official figure found.',
  },
  {
    id: 'vn-3x4',
    country: 'vn',
    label: 'Documents 3×4 cm',
    w: 30,
    h: 40,
    head: [24, 30],
    approx: true,
    note: 'Common size for Vietnamese forms. Head size guide only.',
  },
  {
    id: 'au-35x45',
    country: 'au',
    label: 'Passport 35×45 mm',
    w: 35,
    h: 45,
    head: [32, 36],
    note: 'Plain light background. Head 32–36 mm, chin to top of head (not hair).',
  },
  {
    id: 'au-40x50',
    country: 'au',
    label: 'Passport 40×50 mm',
    w: 40,
    h: 50,
    head: [32, 36],
    note: 'Upper end of the older 35–40 × 45–50 mm range. 35×45 mm is the usual size.',
  },
  {
    id: 'us-2x2',
    country: 'us',
    label: 'Passport / Visa 2×2 in',
    w: 50.8,
    h: 50.8,
    head: [25, 35],
    note: 'White or off-white background. Head 25–35 mm (1–1⅜ in), chin to top of head.',
  },
]

export const mmToPx = (mm: number, dpi: number) => Math.round((mm / 25.4) * dpi)

/** Where the target head sits inside the frame, in mm from the frame top. */
export function headGuide(size: PassportSize) {
  const mid = (size.head[0] + size.head[1]) / 2
  const top = (size.h - mid) * 0.35 // a little more room below, for shoulders
  return { mid, centerY: top + mid / 2, eyeY: top + mid * 0.48 }
}

/**
 * How the photo sits in the frame, independent of resolution:
 * centre in frame units (0..1), height relative to the frame height, angle.
 */
export interface Placement {
  cx: number
  cy: number
  scale: number
  angle: number
}

/** Draw the source into a frame of fw×fh pixels using a placement. */
export function drawPlaced(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  fw: number,
  fh: number,
  p: Placement,
) {
  const ih = p.scale * fh
  const iw = ih * (src.width / src.height)
  ctx.save()
  ctx.translate(p.cx * fw, p.cy * fh)
  ctx.rotate((p.angle * Math.PI) / 180)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, -iw / 2, -ih / 2, iw, ih)
  ctx.restore()
}

/** The passport photo itself, at the exact pixel size for `dpi`. */
export function renderPassportPhoto(src: HTMLCanvasElement, size: PassportSize, p: Placement, dpi: number) {
  const c = createCanvas(mmToPx(size.w, dpi), mmToPx(size.h, dpi))
  const ctx = ctx2d(c)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  drawPlaced(ctx, src, c.width, c.height, p)
  return c
}

export type SheetKind = '4x6' | 'a4' | 'letter'

export const SHEETS: Record<SheetKind, { label: string; w: number; h: number }> = {
  '4x6': { label: '10×15 cm (4×6 in) photo print', w: 101.6, h: 152.4 },
  a4: { label: 'A4 page', w: 210, h: 297 },
  letter: { label: 'US Letter page', w: 215.9, h: 279.4 },
}

const GAP = 3 // mm between photos (room to cut)
const RULER = 14 // mm strip at the bottom for the check ruler and caption

/**
 * A print sheet: as many copies as fit, cut marks, and a ruler for checking
 * the printed scale. Drawn at `dpi` with every position computed in mm.
 */
export function renderSheet(photo: HTMLCanvasElement, size: PassportSize, kind: SheetKind, dpi = 300) {
  const sheet = SHEETS[kind]
  const margin = kind === '4x6' ? 5 : 10
  // Pick the orientation that fits the most copies.
  const fit = (W: number, H: number) => {
    const cols = Math.max(0, Math.floor((W - 2 * margin + GAP) / (size.w + GAP)))
    const rows = Math.max(0, Math.floor((H - 2 * margin - RULER + GAP) / (size.h + GAP)))
    return { cols, rows, W, H }
  }
  const a = fit(sheet.w, sheet.h)
  const b = fit(sheet.h, sheet.w)
  const L = kind === '4x6' && b.cols * b.rows > a.cols * a.rows ? b : a
  const cols = Math.max(1, L.cols)
  const rows = Math.max(1, L.rows)

  const px = (mm: number) => mmToPx(mm, dpi)
  const c = createCanvas(px(L.W), px(L.H))
  const ctx = ctx2d(c)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)

  const gridW = cols * size.w + (cols - 1) * GAP
  const gridH = rows * size.h + (rows - 1) * GAP
  const x0 = (L.W - gridW) / 2
  const y0 = margin + (L.H - 2 * margin - RULER - gridH) / 2
  ctx.strokeStyle = '#9a9a9a'
  ctx.lineWidth = Math.max(1, px(0.15))
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = x0 + col * (size.w + GAP)
      const y = y0 + r * (size.h + GAP)
      // The photo is already exactly size.w × size.h at this dpi: no scaling.
      ctx.drawImage(photo, px(x), px(y))
      cropMarks(ctx, px(x), px(y), photo.width, photo.height, px(1.2))
    }
  }

  // Check ruler: 50 mm (plus 2 inches for US sizes) with millimetre ticks.
  const ry = L.H - margin - RULER + 4
  drawRuler(ctx, px(x0), px(ry), dpi, 50, 'mm')
  if (size.country === 'us') drawRuler(ctx, px(x0 + 62), px(ry), dpi, 50.8, 'in')
  ctx.fillStyle = '#444'
  ctx.font = `${px(2.6)}px -apple-system, Segoe UI, sans-serif`
  ctx.textBaseline = 'top'
  const country = COUNTRIES.find((k) => k.id === size.country)!.label
  ctx.fillText(
    `${country} · ${size.label} · print at 100% (actual size) — the ruler must measure exactly 50 mm`,
    px(x0),
    px(ry + 5.5),
  )
  return { canvas: c, copies: cols * rows, pageMm: { w: L.W, h: L.H } }
}

/** Short corner marks just outside a photo, to cut along. */
function cropMarks(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, len: number) {
  const g = len * 0.4
  ctx.beginPath()
  for (const [cx, cy, dx, dy] of [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ]) {
    ctx.moveTo(cx + dx * g, cy)
    ctx.lineTo(cx + dx * (g + len), cy)
    ctx.moveTo(cx, cy + dy * g)
    ctx.lineTo(cx, cy + dy * (g + len))
  }
  ctx.stroke()
}

function drawRuler(ctx: CanvasRenderingContext2D, x: number, y: number, dpi: number, lengthMm: number, unit: 'mm' | 'in') {
  const p = (mm: number) => (mm / 25.4) * dpi
  ctx.save()
  ctx.strokeStyle = '#000'
  ctx.lineWidth = Math.max(1, p(0.15))
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + p(lengthMm), y)
  if (unit === 'mm') {
    for (let mm = 0; mm <= lengthMm; mm++) {
      const t = mm % 10 === 0 ? 3 : mm % 5 === 0 ? 2 : 1.2
      ctx.moveTo(x + p(mm), y)
      ctx.lineTo(x + p(mm), y + p(t))
    }
  } else {
    for (let i = 0; i <= 16; i++) {
      const mm = (i / 8) * 25.4
      const t = i % 8 === 0 ? 3 : i % 4 === 0 ? 2 : 1.2
      ctx.moveTo(x + p(mm), y)
      ctx.lineTo(x + p(mm), y + p(t))
    }
  }
  ctx.stroke()
  ctx.fillStyle = '#000'
  ctx.font = `${p(2.2)}px -apple-system, Segoe UI, sans-serif`
  ctx.textBaseline = 'bottom'
  ctx.fillText(unit === 'mm' ? '50 mm' : '2 in', x + p(lengthMm) + p(1), y + p(3))
  ctx.restore()
}

/**
 * Encode as JPEG and record the print resolution (DPI) in the JFIF header,
 * so apps that honour it size the print correctly.
 */
export async function jpegWithDpi(canvas: HTMLCanvasElement, dpi: number, quality = 0.95): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode JPEG'))), 'image/jpeg', quality),
  )
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const isJfif =
    bytes[2] === 0xff && bytes[3] === 0xe0 && String.fromCharCode(...bytes.subarray(6, 10)) === 'JFIF'
  if (isJfif) {
    bytes[13] = 1 // units: dots per inch
    bytes[14] = dpi >> 8
    bytes[15] = dpi & 0xff
    bytes[16] = dpi >> 8
    bytes[17] = dpi & 0xff
    return bytes
  }
  // No JFIF header: insert one right after the start-of-image marker.
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01,
    dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff, 0x00, 0x00,
  ])
  const out = new Uint8Array(bytes.length + app0.length)
  out.set(bytes.subarray(0, 2), 0)
  out.set(app0, 2)
  out.set(bytes.subarray(2), 2 + app0.length)
  return out
}

/**
 * A one-page PDF whose page is exactly pageWmm × pageHmm with the JPEG
 * filling it, so every millimetre on the image is a millimetre on paper.
 * Asks viewers not to scale it when printing.
 */
export function jpegToPdf(jpeg: Uint8Array, pxW: number, pxH: number, pageWmm: number, pageHmm: number): Blob {
  const W = ((pageWmm / 25.4) * 72).toFixed(3)
  const H = ((pageHmm / 25.4) * 72).toFixed(3)
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (p: Uint8Array | string) => {
    const b = typeof p === 'string' ? enc.encode(p) : p
    parts.push(b)
    length += b.length
  }
  const obj = (n: number, body: (string | Uint8Array)[]) => {
    offsets[n] = length
    push(`${n} 0 obj\n`)
    body.forEach(push)
    push('\nendobj\n')
  }
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  obj(1, ['<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>'])
  obj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'])
  obj(3, [
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  ])
  obj(4, [
    `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  ])
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`
  obj(5, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`])
  const xref = length
  push(`xref\n0 6\n0000000000 65535 f \n`)
  for (let n = 1; n <= 5; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}
