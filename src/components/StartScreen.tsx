import { useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { useEditor } from '@/state/store'
import { TOOLS } from './ToolBar'

export function StartScreen() {
  const open = useEditor((s) => s.open)
  const [dragging, setDragging] = useState(false)

  const pick = (files: FileList | null) => {
    const f = files?.[0]
    if (f && f.type.startsWith('image/')) open(f)
  }

  return (
    <main
      className={`start ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        pick(e.dataTransfer.files)
      }}
    >
      <div className="start-logo">
        <img src="/icon.svg" alt="" />
      </div>
      <h1>MaxPhotoPro</h1>
      <p className="start-tag">Beautify your photos right on your phone. Nothing gets uploaded.</p>
      <label className="primary-btn big">
        <ImagePlus size={22} /> Open a photo
        <input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files)} />
      </label>
      <ul className="start-tools">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <li key={id}>
            <Icon size={18} />
            {label}
          </li>
        ))}
      </ul>
    </main>
  )
}
