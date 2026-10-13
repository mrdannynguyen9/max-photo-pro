import { Check, X } from 'lucide-react'

interface Props {
  title: string
  onCancel: () => void
  onApply: () => void
}

/** Cancel ✕ · tool name · Apply ✓ — the bottom row of every tool. */
export function PanelFooter({ title, onCancel, onApply }: Props) {
  return (
    <div className="panel-footer">
      <button className="icon-btn" onClick={onCancel} aria-label="Cancel">
        <X size={24} />
      </button>
      <span className="panel-title">{title}</span>
      <button className="icon-btn accent" onClick={onApply} aria-label="Apply">
        <Check size={24} />
      </button>
    </div>
  )
}
