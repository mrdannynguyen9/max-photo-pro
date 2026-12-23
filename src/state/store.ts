import { create } from 'zustand'
import {
  combineParams,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_FILTER,
  type Adjustments,
  type FilterState,
} from '@/engine/adjust'
import { display } from '@/engine/display'
import { createCanvas, ctx2d, loadImageFile, readPixels } from '@/engine/image'
import { toolBridge } from '@/engine/tools'

export type ToolId =
  | 'crop'
  | 'adjust'
  | 'filter'
  | 'smooth'
  | 'heal'
  | 'reshape'
  | 'eyes'
  | 'whiten'
  | 'brighten'
  | 'lips'
  | 'blur'
  | 'background'
  | 'passport'

interface Snapshot {
  pixels: ImageData
  adjustments: Adjustments
  filter: FilterState
}

/** Undo depth. Each pixel-changing step holds a full copy of the image. */
const MAX_HISTORY = 15

/** The committed photo pixels live here, outside React. */
export const doc = {
  base: createCanvas(1, 1),
  original: createCanvas(1, 1),
}

interface EditorState {
  screen: 'start' | 'editor'
  busy: string | null
  width: number
  height: number
  /** Live values (may be a draft while the Adjust/Filter tool is open). */
  adjustments: Adjustments
  filter: FilterState
  history: Snapshot[]
  index: number
  tool: ToolId | null
  /** Bumped when the active brush tool's stroke history changes. */
  toolUndoCount: number
  /** Bumped when the active tool's on-photo markers change (e.g. eye circles). */
  overlayTick: number
  /** Brush diameter in screen pixels (shared by all brush tools). */
  brushSize: number
  /** Briefly show the brush size circle in the middle of the photo. */
  brushPreview: boolean
  comparing: boolean

  open(file: File): Promise<void>
  close(): void
  setBusy(msg: string | null): void
  setTool(tool: ToolId | null): void
  /** Leave the current tool, discarding its unapplied changes. */
  cancelTool(): void
  /** Leave the current tool, saving its changes as one undo step. */
  applyTool(change: { pixels?: ImageData }): void
  setAdjustments(a: Adjustments): void
  setFilter(f: FilterState): void
  undo(): void
  redo(): void
  setToolUndoCount(n: number): void
  bumpOverlay(): void
  setBrushSize(n: number): void
  setBrushPreview(on: boolean): void
  setComparing(on: boolean): void
}

function writeBase(pixels: ImageData) {
  if (doc.base.width !== pixels.width || doc.base.height !== pixels.height) {
    doc.base.width = pixels.width
    doc.base.height = pixels.height
  }
  ctx2d(doc.base).putImageData(pixels, 0, 0)
  display.setImage(doc.base)
}

export const useEditor = create<EditorState>()((set, get) => ({
  screen: 'start',
  busy: null,
  width: 0,
  height: 0,
  adjustments: DEFAULT_ADJUSTMENTS,
  filter: DEFAULT_FILTER,
  history: [],
  index: -1,
  tool: null,
  toolUndoCount: 0,
  overlayTick: 0,
  brushSize: 44,
  brushPreview: false,
  comparing: false,

  async open(file) {
    set({ busy: 'Opening photo…' })
    try {
      const canvas = await loadImageFile(file)
      const pixels = readPixels(canvas)
      doc.original = canvas
      display.setOriginal(canvas)
      writeBase(pixels)
      set({
        screen: 'editor',
        width: pixels.width,
        height: pixels.height,
        adjustments: DEFAULT_ADJUSTMENTS,
        filter: DEFAULT_FILTER,
        history: [{ pixels, adjustments: DEFAULT_ADJUSTMENTS, filter: DEFAULT_FILTER }],
        index: 0,
        tool: null,
      })
    } catch (err) {
      console.error(err)
      alert("Sorry, that photo couldn't be opened.")
    } finally {
      set({ busy: null })
    }
  },

  close() {
    toolBridge.current = null
    set({ screen: 'start', history: [], index: -1, tool: null, comparing: false })
  },

  setBusy(busy) {
    set({ busy })
  },

  setTool(tool) {
    set({ tool, toolUndoCount: 0 })
  },

  cancelTool() {
    const { history, index } = get()
    const snap = history[index]
    toolBridge.current = null
    display.setImage(doc.base)
    set({ tool: null, adjustments: snap.adjustments, filter: snap.filter, toolUndoCount: 0 })
  },

  applyTool({ pixels }) {
    const { history, index, adjustments, filter } = get()
    toolBridge.current = null
    const prev = history[index]
    const changed = pixels || adjustments !== prev.adjustments || filter !== prev.filter
    if (!changed) {
      set({ tool: null, toolUndoCount: 0 })
      return
    }
    if (pixels) writeBase(pixels)
    const next = history.slice(0, index + 1)
    next.push({ pixels: pixels ?? prev.pixels, adjustments, filter })
    while (next.length > MAX_HISTORY) next.shift()
    set({
      tool: null,
      toolUndoCount: 0,
      history: next,
      index: next.length - 1,
      width: doc.base.width,
      height: doc.base.height,
    })
  },

  setAdjustments(adjustments) {
    set({ adjustments })
  },

  setFilter(filter) {
    set({ filter })
  },

  undo() {
    const { index } = get()
    if (index > 0) restore(index - 1)
  },

  redo() {
    const { index, history } = get()
    if (index < history.length - 1) restore(index + 1)
  },

  setToolUndoCount(toolUndoCount) {
    set({ toolUndoCount })
  },

  bumpOverlay() {
    set((s) => ({ overlayTick: s.overlayTick + 1 }))
  },

  setBrushSize(brushSize) {
    set({ brushSize })
  },

  setBrushPreview(brushPreview) {
    set({ brushPreview })
  },

  setComparing(comparing) {
    display.setComparing(comparing)
    set({ comparing })
  },
}))

function restore(i: number) {
  const { history, index } = useEditor.getState()
  const snap = history[i]
  if (snap.pixels !== history[index].pixels) writeBase(snap.pixels)
  useEditor.setState({
    index: i,
    adjustments: snap.adjustments,
    filter: snap.filter,
    width: snap.pixels.width,
    height: snap.pixels.height,
  })
}

/** Keep the preview's colour params in sync with the live adjustments/filter. */
useEditor.subscribe((s, prev) => {
  if (s.adjustments !== prev.adjustments || s.filter !== prev.filter) {
    display.setParams(combineParams(s.adjustments, s.filter))
  }
})

/** The pixels of the current history step (what tools start from). */
export function currentPixels(): ImageData {
  const { history, index } = useEditor.getState()
  return history[index].pixels
}
