import { describe, it, expect, vi } from 'vitest'
import { thumbnail } from '../api/local'
import { buildRenderablePartialSvg as partial, parseSvg, safeSvg } from './svgStreamParser'
import { markBackground, postProcess, optimized } from './svgPostProcess'
import {
  identify,
  layers,
  moveLayer,
  nodeById,
  normalizeColor,
  palette,
  swapColor,
  updateText,
  textValue,
  changeFont,
} from './svgInspector'
import { componentCode } from './svgCodegen'
import { createAnimation } from './svgAnimator'
import { useCanvas } from '../store/canvasStore'
import type { Meta } from '../types'
const meta: Meta = {
  orig_width: 600,
  orig_height: 300,
  canvas_size: 2048,
  pad_left: 0,
  pad_top: 512,
  content_width: 2048,
  content_height: 1024,
  has_alpha: true,
}
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 20 1024 1024"><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><g id="base"><path fill="#fff" d="M10 20h1024v1024h-1024z"/></g><g transform="translate(2,4)"><path fill="#abc" d="M1 2h30v4z"/><text style="fill:rgb(170,187,204)">Hi<tspan>SVG</tspan></text></g></svg>'

describe('连续编辑与历史缩略图', () => {
  it('groups continuous edits, separates pauses and preserves redo', () => {
    const clock = vi.spyOn(performance, 'now')
    try {
      const s = useCanvas.getState()
      s.open({
        id: 'drawing',
        name: 'drawing',
        source: '',
        raw: svg,
        crop: true,
        strip: false,
        meta,
      })
      const edit = (i: number, group: string) =>
        s.edit((root) => root.setAttribute('data-test', String(i)), group)
      for (let i = 0; i < 100; i++) {
        clock.mockReturnValue(i * 20)
        edit(i, 'fill:1')
      }
      expect(useCanvas.getState().past).toEqual([svg])
      const last = useCanvas.getState().raw
      s.undo()
      expect(useCanvas.getState().raw).toBe(svg)
      s.redo()
      expect(useCanvas.getState().raw).toBe(last)
      edit(100, 'text:1')
      edit(101, 'text:1')
      clock.mockReturnValue(2900)
      edit(102, 'text:1')
      edit(103, 'text:2')
      s.endEdit()
      edit(104, 'text:2')
      expect(useCanvas.getState().past).toHaveLength(5)
    } finally {
      clock.mockRestore()
    }
  })
  it('shares in-flight and completed thumbnails, and retries failed decodes', async () => {
    const decode = vi.fn().mockResolvedValue(undefined)
    const drawImage = vi.fn()
    vi.stubGlobal(
      'Image',
      class {
        width = 32
        height = 32
        decode = decode
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('thumbnail')
    try {
      const first = thumbnail('test:one')
      expect(thumbnail('test:one')).toBe(first)
      await first
      expect(await thumbnail('test:one')).toBe('thumbnail')
      expect(decode).toHaveBeenCalledTimes(1)
      decode.mockRejectedValueOnce(new Error('decode failed'))
      await expect(thumbnail('test:two')).rejects.toThrow('decode failed')
      expect(await thumbnail('test:two')).toBe('thumbnail')
      expect(drawImage).toHaveBeenCalledTimes(2)
    } finally {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  })
})
describe('流式 SVG', () => {
  it('closes complete tags and ignores quoted > and partial attributes', () => {
    expect(partial('pending')).toBeNull()
    const out = partial('prose <svg><g><path d="M1 2" data-name="a>b"/><path d="M5')
    expect(parseSvg(out!).querySelectorAll('path')).toHaveLength(1)
    expect(out).toContain('</g></svg>')
  })
  it('sanitizes scripts, handlers, external resources and hostile styles', () => {
    const output = safeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>x()</script><foreignObject/><image href="https://invalid"/><path style="fill:url(https://invalid);stroke:#abc"/><use href="javascript:foo"/><use href="#safe"/></svg>',
    )!
    expect(output).not.toMatch(/script|foreignObject|onload|https:\/\/invalid|javascript:/i)
    expect(output).toContain('#safe')
    expect(output).toContain('#abc')
  })
})
it('crops offset viewBoxes and reversibly removes rectangular background paths', () => {
  const marked = markBackground(svg, meta)
  expect(parseSvg(marked).querySelector('[data-traceon-bg]')).toBeTruthy()
  const root = parseSvg(postProcess(marked, meta, true, true))
  expect(root.getAttribute('viewBox')).toBe('10 276 1024 512')
  expect(root.getAttribute('width')).toBe('600')
  expect(root.querySelector('[data-traceon-bg]')).toBeNull()
  expect(parseSvg(postProcess(marked, meta, false, false)).getAttribute('viewBox')).toBe(
    '10 20 1024 1024',
  )
  expect(optimized(marked)).not.toContain('data-traceon')
})
it('preserves node identities, tspan structure, transforms and accurately swaps inline paints', () => {
  const doc = parseSvg(identify(svg)),
    all = layers(doc),
    id = all.find((n) => n.tag === 'text')!.id,
    n = nodeById(doc, id)!
  expect(normalizeColor('rgb(170,187,204)')).toBe('#aabbcc')
  expect(palette(doc)).toContainEqual(['#aabbcc', 2])
  swapColor(doc, '#aabbcc', '#456789')
  expect(palette(doc)).toContainEqual(['#456789', 2])
  updateText(n, '校对')
  expect(textValue(n)).toBe('校对')
  expect(n.querySelector('tspan')?.textContent).toBe('SVG')
  changeFont(doc, 'Arial')
  expect(n.getAttribute('font-family')).toBe('Arial')
  const group = all.find((n) => n.name === 'base')!
  moveLayer(doc, id, group.id, 'inside')
  expect(n.parentElement?.id).toBe('base')
  moveLayer(doc, group.id, id, 'after')
  expect(n.isConnected).toBe(true)
})
it('exports JSX literals, Vue literal text, data URIs and scoped ordered animation', () => {
  const jsx = componentCode(svg, 'react')
  expect(jsx).toContain('SVGProps')
  expect(jsx).toContain('style={{')
  expect(componentCode(svg, 'vue')).toContain('v-pre')
  expect(decodeURIComponent(componentCode(svg, 'uri'))).toContain('<svg')
  const a = createAnimation(svg, {
    mode: 'stroke',
    duration: 3,
    hold: true,
    background: 'white',
    loop: true,
  })
  expect(a.total).toBe(4.5)
  expect(a.count).toBe(3)
  expect(a.animated()).toContain('@keyframes')
  expect(a.animated()).toContain('tracePen')
  expect(a.frame(0)).toContain('opacity: 0')
  expect(a.frame(4.5)).toContain('translate(2,4)')
  expect(a.frame(4.5)).toContain('linearGradient')
})
it('undoes at least 30 edits and discards redo after branching', () => {
  useCanvas
    .getState()
    .open({ id: 'a', source: '', name: 'sample', raw: svg, meta, crop: true, strip: false })
  for (let i = 0; i < 35; i++)
    useCanvas.getState().edit((root) => root.setAttribute('data-name', String(i)))
  for (let i = 0; i < 30; i++) useCanvas.getState().undo()
  expect(parseSvg(useCanvas.getState().raw).getAttribute('data-name')).toBe('4')
  useCanvas.getState().redo()
  useCanvas.getState().edit((root) => root.setAttribute('data-name', 'new'))
  expect(useCanvas.getState().future).toHaveLength(0)
})
