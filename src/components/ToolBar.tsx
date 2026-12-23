import {
  Bandage,
  Blend,
  Crop,
  Droplets,
  Eye,
  Hand,
  Heart,
  IdCard,
  PaintBucket,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { useEditor, type ToolId } from '@/state/store'

export const TOOLS: { id: ToolId; label: string; icon: LucideIcon }[] = [
  { id: 'crop', label: 'Crop', icon: Crop },
  { id: 'adjust', label: 'Adjust', icon: SlidersHorizontal },
  { id: 'filter', label: 'Filters', icon: Blend },
  { id: 'smooth', label: 'Smooth', icon: Sparkles },
  { id: 'heal', label: 'Blemish', icon: Bandage },
  { id: 'reshape', label: 'Reshape', icon: Hand },
  { id: 'eyes', label: 'Eyes', icon: Eye },
  { id: 'whiten', label: 'Whiten', icon: Smile },
  { id: 'brighten', label: 'Brighten', icon: Sun },
  { id: 'lips', label: 'Lips', icon: Heart },
  { id: 'blur', label: 'Blur', icon: Droplets },
  { id: 'background', label: 'Backdrop', icon: PaintBucket },
  { id: 'passport', label: 'Passport', icon: IdCard },
]

export function ToolBar() {
  const setTool = useEditor((s) => s.setTool)
  return (
    <nav className="toolbar">
      {TOOLS.map(({ id, label, icon: Icon }) => (
        <button key={id} className="tool-btn" onClick={() => setTool(id)}>
          <span className="tool-icon">
            <Icon size={22} />
          </span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
