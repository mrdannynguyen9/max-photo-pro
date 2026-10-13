import { GLRenderer } from './gl'
import { IDENTITY_PARAMS, type ShaderParams } from './adjust'

type Source = HTMLCanvasElement | ImageData

/**
 * The on-screen preview. Owns the visible WebGL canvas: the "main" texture is
 * the photo being edited, "alt" holds the untouched original for Compare.
 * Rendering is batched to one draw per animation frame.
 */
class Display {
  private renderer: GLRenderer | null = null
  private params: ShaderParams = IDENTITY_PARAMS
  private comparing = false
  private source: Source | null = null
  private original: Source | null = null
  private frame = 0
  /** Called when the displayed image size changes (so the layout can refit). */
  onSize: ((w: number, h: number) => void) | null = null

  attach(canvas: HTMLCanvasElement) {
    this.renderer = new GLRenderer(canvas)
    this.renderer.onRestore = () => {
      if (this.original) this.renderer!.upload(this.original, 'alt')
      if (this.source) this.renderer!.upload(this.source)
      this.schedule()
    }
    if (this.original) this.renderer.upload(this.original, 'alt')
    if (this.source) this.setImage(this.source)
  }

  detach() {
    this.renderer = null
  }

  setOriginal(src: Source) {
    this.original = src
    this.renderer?.upload(src, 'alt')
  }

  setImage(src: Source) {
    this.source = src
    this.renderer?.upload(src)
    this.schedule()
  }

  /** Push a changed rectangle of the working pixels to the GPU. */
  updateRegion(data: ImageData, x: number, y: number, w: number, h: number) {
    this.source = data
    this.renderer?.updateRegion(data, x, y, w, h)
    this.schedule()
  }

  setParams(p: ShaderParams) {
    this.params = p
    this.schedule()
  }

  setComparing(on: boolean) {
    if (this.comparing === on) return
    this.comparing = on
    this.schedule()
  }

  private schedule() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.render()
    })
  }

  private render() {
    const r = this.renderer
    if (!r) return
    const slot = this.comparing && r.hasTexture('alt') ? 'alt' : 'main'
    if (!r.hasTexture(slot)) return
    const before = { w: r.canvas.width, h: r.canvas.height }
    r.drawColor(slot === 'alt' ? IDENTITY_PARAMS : this.params, slot)
    if (r.canvas.width !== before.w || r.canvas.height !== before.h) {
      this.onSize?.(r.canvas.width, r.canvas.height)
    }
  }

  get size() {
    return this.renderer ? { w: this.renderer.canvas.width, h: this.renderer.canvas.height } : { w: 0, h: 0 }
  }
}

export const display = new Display()
