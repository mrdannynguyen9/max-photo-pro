import { useState } from 'react'
import { combineParams } from '@/engine/adjust'
import { canvasToBlob, releaseCanvas, renderFinal } from '@/engine/image'
import { doc, useEditor } from '@/state/store'
import { ExportSheet } from './ExportSheet'
import { ToolBar } from './ToolBar'
import { TopBar } from './TopBar'
import { Viewport } from './Viewport'
import { AdjustPanel } from './panels/AdjustPanel'
import { BackgroundPanel } from './panels/BackgroundPanel'
import { BrushPanel } from './panels/BrushPanel'
import { CropTool } from './panels/CropTool'
import { EyesPanel } from './panels/EyesPanel'
import { FilterPanel } from './panels/FilterPanel'
import { PassportTool } from './panels/PassportTool'
import { HealPanel } from './panels/HealPanel'
import { ReshapePanel } from './panels/ReshapePanel'

export function Editor() {
  const tool = useEditor((s) => s.tool)
  const [exported, setExported] = useState<Blob | null>(null)

  const save = async () => {
    const { adjustments, filter, setBusy } = useEditor.getState()
    setBusy('Saving…')
    try {
      await new Promise((r) => setTimeout(r, 30))
      const out = renderFinal(doc.base, combineParams(adjustments, filter))
      const blob = await canvasToBlob(out)
      releaseCanvas(out)
      setExported(blob)
    } catch (err) {
      console.error(err)
      alert('Sorry, the photo could not be saved.')
    } finally {
      setBusy(null)
    }
  }

  const panel = (() => {
    switch (tool) {
      case null:
        return <ToolBar />
      case 'adjust':
        return <AdjustPanel />
      case 'filter':
        return <FilterPanel />
      case 'heal':
        return <HealPanel />
      case 'reshape':
        return <ReshapePanel />
      case 'eyes':
        return <EyesPanel />
      case 'background':
        return <BackgroundPanel />
      case 'crop':
      case 'passport':
        return null
      default:
        return <BrushPanel key={tool} id={tool} />
    }
  })()

  return (
    <div className="editor">
      <TopBar onSave={save} />
      {tool === 'crop' ? (
        <CropTool />
      ) : tool === 'passport' ? (
        <PassportTool />
      ) : (
        <>
          <Viewport />
          {panel}
        </>
      )}
      {exported && <ExportSheet blob={exported} onClose={() => setExported(null)} />}
    </div>
  )
}
