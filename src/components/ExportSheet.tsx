import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'

interface Props {
  blob: Blob
  onClose: () => void
}

function fileName() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `MaxPhoto-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`
}

/**
 * Save sheet. On iPhone the Share button opens the system sheet, where
 * "Save Image" puts it in Photos (needs HTTPS). Long-pressing the preview
 * works everywhere as a fallback.
 */
export function ExportSheet({ blob, onClose }: Props) {
  const [url, setUrl] = useState('')
  const [file] = useState(() => new File([blob], fileName(), { type: 'image/jpeg' }))
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])

  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })

  const share = async () => {
    try {
      await navigator.share({ files: [file] })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') console.error(err)
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <span>Your photo</span>
          <button className="icon-btn small" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {url && <img className="export-preview" src={url} alt="Edited photo" />}
        <p className="hint">
          {canShare ? 'Tap Save to Photos, or ' : ''}Long-press the photo and choose “Save to Photos”.
        </p>
        <div className="sheet-actions">
          {canShare && (
            <button className="primary-btn" onClick={share}>
              <Share size={18} /> Save to Photos
            </button>
          )}
          <a className={canShare ? 'secondary-btn' : 'primary-btn'} href={url} download={file.name}>
            <Download size={18} /> Download
          </a>
        </div>
      </div>
    </div>
  )
}
