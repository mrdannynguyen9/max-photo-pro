import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'
import {
  COUNTRIES,
  jpegToPdf,
  jpegWithDpi,
  mmToPx,
  renderPassportPhoto,
  renderSheet,
  type PassportSize,
  type Placement,
  type SheetKind,
} from '@/engine/passport'
import { releaseCanvas } from '@/engine/image'

interface Output {
  key: string
  title: string
  detail: string
  file: File
  url: string
}

const PRINT_DPI = 300
const DIGITAL_DPI = 600

async function build(src: HTMLCanvasElement, size: PassportSize, place: Placement): Promise<Output[]> {
  const cc = size.country.toUpperCase()
  const dims = `${size.w === 50.8 ? '2x2in' : `${size.w}x${size.h}mm`}`
  const out: Output[] = []
  const add = (key: string, title: string, detail: string, name: string, data: Uint8Array | Blob, type: string) => {
    const file = new File([data as BlobPart], name, { type })
    out.push({ key, title, detail, file, url: URL.createObjectURL(file) })
  }

  const printPhoto = renderPassportPhoto(src, size, place, PRINT_DPI)
  const sheets: SheetKind[] = ['4x6', size.country === 'us' ? 'letter' : 'a4']
  for (const kind of sheets) {
    const { canvas, copies, pageMm } = renderSheet(printPhoto, size, kind, PRINT_DPI)
    const jpeg = await jpegWithDpi(canvas, PRINT_DPI)
    if (kind === '4x6') {
      add(
        kind,
        'Photo print 10×15 cm (4×6 in)',
        `${copies} copies — for a photo lab or kiosk. Choose 10×15 / 4×6, no cropping.`,
        `passport-${cc}-${dims}-4x6in.jpg`,
        jpeg,
        'image/jpeg',
      )
    } else {
      add(
        kind,
        kind === 'a4' ? 'A4 page (PDF)' : 'US Letter page (PDF)',
        `${copies} copies — print at home at 100% / “Actual size”.`,
        `passport-${cc}-${dims}-${kind}.pdf`,
        jpegToPdf(jpeg, canvas.width, canvas.height, pageMm.w, pageMm.h),
        'application/pdf',
      )
    }
    releaseCanvas(canvas)
  }
  releaseCanvas(printPhoto)

  const single = renderPassportPhoto(src, size, place, DIGITAL_DPI)
  add(
    'single',
    'Single photo (digital)',
    `${single.width}×${single.height} px at ${DIGITAL_DPI} dpi — for online applications.`,
    `passport-${cc}-${dims}.jpg`,
    await jpegWithDpi(single, DIGITAL_DPI, 0.92),
    'image/jpeg',
  )
  releaseCanvas(single)
  return out
}

export function PassportExport({
  src,
  size,
  place,
  onReady,
  onClose,
}: {
  src: HTMLCanvasElement
  size: PassportSize
  place: Placement
  onReady: () => void
  onClose: () => void
}) {
  const [outputs, setOutputs] = useState<Output[] | null>(null)

  useEffect(() => {
    let cancelled = false
    let made: Output[] = []
    build(src, size, place)
      .then((o) => {
        made = o
        if (cancelled) o.forEach((x) => URL.revokeObjectURL(x.url))
        else setOutputs(o)
      })
      .catch((err) => {
        console.error(err)
        alert('Sorry, the passport prints could not be made.')
        onClose()
      })
      .finally(onReady)
    return () => {
      cancelled = true
      made.forEach((x) => URL.revokeObjectURL(x.url))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!outputs) return null
  const canShare = (f: File) => typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })
  const share = async (f: File) => {
    try {
      await navigator.share({ files: [f] })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') console.error(err)
    }
  }
  const country = COUNTRIES.find((c) => c.id === size.country)!
  const preview = outputs[0]

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <span>
            {country.flag} {size.label}
          </span>
          <button className="icon-btn small" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <img className="export-preview" src={preview.url} alt="Passport print sheet" />
        <p className="hint">
          {`Printed at 100%, each photo is exactly ${size.w === 50.8 ? '2 × 2 in (51 × 51 mm)' : `${size.w} × ${size.h} mm`} `}
          {`(${mmToPx(size.w, PRINT_DPI)}×${mmToPx(size.h, PRINT_DPI)} px at ${PRINT_DPI} dpi). `}
          Check with a ruler: the bar on the print must measure exactly 50 mm.
        </p>
        <div className="passport-outputs">
          {outputs.map((o) => (
            <div key={o.key} className="passport-output">
              <div className="passport-output-text">
                <strong>{o.title}</strong>
                <span>{o.detail}</span>
              </div>
              {canShare(o.file) && (
                <button className="icon-btn small" onClick={() => share(o.file)} aria-label={`Share ${o.title}`}>
                  <Share size={18} />
                </button>
              )}
              <a className="icon-btn small" href={o.url} download={o.file.name} aria-label={`Download ${o.title}`}>
                <Download size={18} />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
