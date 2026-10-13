import { VERT, COLOR_FRAG } from './shaders'
import type { ShaderParams } from './adjust'

export type Uniforms = Record<string, number | readonly number[]>
type Slot = 'main' | 'alt'

interface Program {
  prog: WebGLProgram
  locs: Map<string, WebGLUniformLocation | null>
}

interface Tex {
  tex: WebGLTexture
  w: number
  h: number
}

/**
 * Small WebGL1 helper: holds up to two textures and runs full-screen fragment
 * shaders over them. Used both for the on-screen preview and (as an offscreen
 * instance) for computing effect layers and the final export.
 */
export class GLRenderer {
  readonly canvas: HTMLCanvasElement
  private gl!: WebGLRenderingContext
  private programs = new Map<string, Program>()
  private textures = new Map<Slot, Tex>()
  onRestore: (() => void) | null = null

  constructor(canvas: HTMLCanvasElement = document.createElement('canvas')) {
    this.canvas = canvas
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => {
      this.init()
      this.onRestore?.()
    })
    this.init()
  }

  private init() {
    const gl = this.canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    })
    if (!gl) throw new Error('WebGL is not available on this device')
    this.gl = gl
    this.programs.clear()
    this.textures.clear()
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  }

  private program(frag: string): Program {
    const cached = this.programs.get(frag)
    if (cached) return cached
    const gl = this.gl
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh))
      }
      return sh
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag))
    gl.bindAttribLocation(prog, 0, 'a_pos')
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(prog))
    }
    const p = { prog, locs: new Map() }
    this.programs.set(frag, p)
    return p
  }

  private texture(slot: Slot, w: number, h: number): Tex {
    const gl = this.gl
    let t = this.textures.get(slot)
    if (!t) {
      const tex = gl.createTexture()!
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      t = { tex, w, h }
      this.textures.set(slot, t)
    }
    t.w = w
    t.h = h
    gl.bindTexture(gl.TEXTURE_2D, t.tex)
    return t
  }

  hasTexture(slot: Slot = 'main') {
    return this.textures.has(slot)
  }

  textureSize(slot: Slot = 'main') {
    const t = this.textures.get(slot)
    return t ? { w: t.w, h: t.h } : { w: 0, h: 0 }
  }

  upload(source: HTMLCanvasElement | HTMLImageElement | ImageData, slot: Slot = 'main') {
    const gl = this.gl
    this.texture(slot, source.width, source.height)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }

  /** Re-upload a rectangle of a full-size ImageData into the main texture. */
  updateRegion(data: ImageData, x: number, y: number, w: number, h: number) {
    x = Math.max(0, Math.floor(x))
    y = Math.max(0, Math.floor(y))
    w = Math.min(data.width - x, Math.ceil(w))
    h = Math.min(data.height - y, Math.ceil(h))
    if (w <= 0 || h <= 0) return
    const t = this.textures.get('main')
    if (!t || t.w !== data.width || t.h !== data.height) {
      this.upload(data)
      return
    }
    const gl = this.gl
    const sub = new Uint8Array(w * h * 4)
    const src = data.data
    for (let row = 0; row < h; row++) {
      const start = ((y + row) * data.width + x) * 4
      sub.set(src.subarray(start, start + w * 4), row * w * 4)
    }
    gl.bindTexture(gl.TEXTURE_2D, t.tex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, sub)
  }

  /** Run a fragment shader over a texture slot into this canvas. */
  draw(frag: string, uniforms: Uniforms = {}, slot: Slot = 'main', outW?: number, outH?: number) {
    const gl = this.gl
    const t = this.textures.get(slot)
    if (!t) return
    const w = outW ?? t.w
    const h = outH ?? t.h
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    gl.viewport(0, 0, w, h)
    const p = this.program(frag)
    gl.useProgram(p.prog)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, t.tex)
    const all: Uniforms = { u_tex: 0, u_texel: [1 / t.w, 1 / t.h], ...uniforms }
    for (const [name, value] of Object.entries(all)) {
      let loc = p.locs.get(name)
      if (loc === undefined) {
        loc = gl.getUniformLocation(p.prog, name)
        p.locs.set(name, loc)
      }
      if (!loc) continue
      if (name === 'u_tex') gl.uniform1i(loc, value as number)
      else if (typeof value === 'number') gl.uniform1f(loc, value)
      else if (value.length > 4) gl.uniform1fv(loc, value as number[])
      else if (value.length === 2) gl.uniform2f(loc, value[0], value[1])
      else if (value.length === 3) gl.uniform3f(loc, value[0], value[1], value[2])
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  drawColor(params: ShaderParams, slot: Slot = 'main', outW?: number, outH?: number) {
    const t = this.textureSize(slot)
    this.draw(COLOR_FRAG, colorUniforms(params, outW ?? t.w, outH ?? t.h), slot, outW, outH)
  }
}

export function colorUniforms(p: ShaderParams, w: number, h: number): Uniforms {
  const a = p.adjust
  return {
    u_exposure: a.exposure / 100,
    u_brightness: a.brightness / 100,
    u_gamma: a.gamma / 100,
    u_contrast: a.contrast / 100,
    u_highlights: a.highlights / 100,
    u_shadows: a.shadows / 100,
    u_whites: a.whites / 100,
    u_blacks: a.blacks / 100,
    u_temperature: a.temperature / 100,
    u_hsl: a.hsl.map((v) => v / 100),
    u_hslOn: a.hsl.some((v) => v !== 0) ? 1 : 0,
    u_saturation: a.saturation / 100,
    u_vibrance: a.vibrance / 100,
    u_warmth: a.warmth / 100,
    u_tint: a.tint / 100,
    u_fade: a.fade / 100,
    u_sharpen: a.sharpen / 100,
    u_vignette: a.vignette / 100,
    u_grain: a.grain / 100,
    u_shadowTone: p.shadowTone,
    u_highlightTone: p.highlightTone,
    u_toneAmount: p.toneAmount,
    u_size: [w, h],
  }
}

let processor: GLRenderer | null = null
/** Shared offscreen renderer (iOS limits how many WebGL contexts can exist). */
export function getProcessor(): GLRenderer {
  if (!processor) processor = new GLRenderer()
  return processor
}

/** Copy the processor's current output into a fresh 2D canvas. */
export function snapshotCanvas(gl: GLRenderer): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = gl.canvas.width
  c.height = gl.canvas.height
  c.getContext('2d')!.drawImage(gl.canvas, 0, 0)
  return c
}
