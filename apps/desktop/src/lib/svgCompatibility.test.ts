import { describe, expect, it } from 'vitest'
import type { Meta } from '../types'
import { createAnimation } from './svgAnimator'
import { normalizeColor, palette, swapColor } from './svgInspector'
import { markBackground, postProcess } from './svgPostProcess'
import { drawingElements, NS, parseSvg, safeSvg } from './svgStreamParser'

// Rounded bounds from fitting a 1258 × 282 image into the model's 2048 × 2048 input.
const wide: Meta = {
  orig_width: 1258,
  orig_height: 282,
  canvas_size: 2048,
  content_width: 2048,
  content_height: 459,
  pad_left: 0,
  pad_top: 794,
  has_alpha: false,
}
const tall: Meta = {
  ...wide,
  orig_width: 282,
  orig_height: 1258,
  content_width: 459,
  content_height: 2048,
  pad_left: 794,
  pad_top: 0,
}

describe('模型输出的画布比例', () => {
  it.each([
    { box: '10,20,1258,282', meta: wide },
    { box: '0 0 282 1258', meta: tall },
    {
      box: '0 0 2000 1413',
      meta: { ...wide, orig_width: 2000, orig_height: 1413, content_height: 1447, pad_top: 300 },
    },
    { box: '0 0 1040 1000', meta: wide },
    {
      box: '0 0 1024 1024',
      meta: { ...wide, orig_width: 1030, orig_height: 1000, content_height: 1988, pad_top: 30 },
    },
  ])('preserves $box for a $meta.orig_width × $meta.orig_height source', ({ box, meta }) => {
    const input = `<svg xmlns="${NS}" viewBox="${box}" width="50%" height="50%"/>`
    const root = parseSvg(postProcess(input, meta, true, false))
    expect(root.getAttribute('viewBox')).toBe(box)
    expect(root.getAttribute('width')).toBe(String(meta.orig_width))
    expect(root.getAttribute('height')).toBe(String(meta.orig_height))
  })

  it.each([
    { meta: wide, expected: '10 417 1024 229.5' },
    { meta: tall, expected: '407 20 229.5 1024' },
  ])('removes padding once from a 1024 × 1024 output ($expected)', ({ meta, expected }) => {
    const input = `<svg xmlns="${NS}" viewBox="10 20 1024 1024"/>`
    const result = postProcess(input, meta, true, false)
    expect(parseSvg(result).getAttribute('viewBox')).toBe(expected)
    expect(postProcess(result, meta, true, false)).toBe(result)
    const uncropped = parseSvg(postProcess(input, meta, false, false))
    expect(uncropped.getAttribute('viewBox')).toBe('10 20 1024 1024')
  })

  it('recognizes padded output just inside the square aspect tolerance', () => {
    const input = `<svg xmlns="${NS}" viewBox="0 0 1030 1000"/>`
    const meta = { ...wide, orig_width: 600, orig_height: 300, content_height: 1024, pad_top: 512 }
    expect(parseSvg(postProcess(input, meta, true, false)).getAttribute('viewBox')).toBe('0 250 1030 500')
  })

  it('keeps dimension-only SVG coordinates when normalizing the display size', () => {
    const input = `<svg xmlns="${NS}" width="629" height="141"/>`
    const root = parseSvg(postProcess(input, wide, true, false))
    expect(root.getAttribute('viewBox')).toBe('0 0 629 141')
    expect(root.getAttribute('width')).toBe('1258')
    expect(root.getAttribute('height')).toBe('282')
  })

  it('retains a light band inside an already unpadded drawing when stripping the background', () => {
    const input = `<svg xmlns="${NS}" viewBox="0 0 1258 282">
      <rect id="band" y="100" width="1258" height="85" fill="#fff"/></svg>`
    const root = parseSvg(postProcess(markBackground(input, wide), wide, true, true))
    expect(root.getElementById('band')).toBeTruthy()
  })
})

const references = `<svg xmlns="${NS}" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 50">
  <defs><circle id="dot" r="2"/><g id="tile"><use href="#dot"/></g></defs>
  <symbol id="stamp"><use href="#tile"/></symbol>
  <marker id="tip"><path d="M0 0L2 1L0 2Z"/></marker>
  <mask id="mask"><use href="#tile"/></mask>
  <pattern id="pattern"><use href="#dot"/></pattern>
  <clipPath id="clip"><rect width="10" height="10"/></clipPath>
  <g><use id="first" href="#stamp" opacity="0.6"/><use id="last" xlink:href="#tile" x="10"/></g>
</svg>`

describe('引用图元', () => {
  it('counts placed instances in drawing order and excludes resource geometry', () => {
    const root = parseSvg(safeSvg(references)!)
    expect(drawingElements(root).map((node) => node.id)).toEqual(['first', 'last'])
  })

  it.each(['reveal', 'stroke'] as const)('animates each use instance in %s mode', (mode) => {
    const drawing = createAnimation(safeSvg(references)!, {
      mode,
      duration: 4,
      hold: false,
      loop: false,
      background: 'transparent',
    })
    expect(drawing.count).toBe(2)
    const firstFrame = parseSvg(drawing.frame(0))
    expect(firstFrame.querySelector<SVGElement>('#first')?.style.opacity).toBe('0')
    expect(firstFrame.querySelector<SVGElement>('#last')?.style.opacity).toBe('0')
    const middle = parseSvg(drawing.frame(2))
    expect(Number(middle.querySelector<SVGElement>('#first')!.style.opacity)).toBeGreaterThan(0)
    expect(Number(middle.querySelector<SVGElement>('#first')!.style.opacity)).toBeLessThan(0.6)
    const final = parseSvg(drawing.frame(drawing.total))
    expect(final.querySelector<SVGElement>('#first')?.style.opacity).toBe('0.6')
    expect(final.querySelector<SVGElement>('#last')?.style.opacity).toBe('1')
    const animated = parseSvg(drawing.animated())
    expect(animated.querySelectorAll('svg > g > use')).toHaveLength(2)
    const last = animated.querySelector('#last')!
    expect(last.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('#tile')
    expect(animated.querySelector('style')?.textContent).toContain('traceFill1')
    expect(animated.querySelector('style')?.textContent).not.toContain('tracePen')
    expect(animated.querySelector('defs [style],symbol [style],marker [style]')).toBeNull()
  })
})

it('recolors gradient stops in attributes and inline styles without changing the gradient references', () => {
  const root = parseSvg(safeSvg(`<svg xmlns="${NS}"><defs>
    <linearGradient id="linear"><stop offset="0" stop-color="#abc" stop-opacity=".4"/>
      <stop offset="1" stop-color="#123456"/></linearGradient>
    <radialGradient id="radial">
      <stop offset=".5" style="stop-color:rgb(170,187,204) !important;stop-opacity:0.7"/></radialGradient>
    </defs><rect fill="url(#linear)" stroke="url(#radial)"/></svg>`)!)
  expect(palette(root)).toContainEqual(['#aabbcc', 2])
  swapColor(root, '#aabbcc', '#2468ac')
  expect(palette(root)).toContainEqual(['#2468ac', 2])
  expect(palette(root)).not.toContainEqual(['#aabbcc', 2])
  const attr = root.querySelector('#linear stop')!
  const inline = root.querySelector<SVGElement>('#radial stop')!
  expect(attr.getAttribute('stop-color')).toBe('#2468ac')
  expect(attr.getAttribute('stop-opacity')).toBe('.4')
  expect(normalizeColor(inline.style.getPropertyValue('stop-color'))).toBe('#2468ac')
  expect(inline.style.getPropertyPriority('stop-color')).toBe('important')
  expect(inline.style.getPropertyValue('stop-opacity')).toBe('0.7')
  expect(root.querySelector('#linear stop:last-child')?.getAttribute('stop-color')).toBe('#123456')
  expect(root.querySelector('rect')?.getAttribute('fill')).toBe('url(#linear)')
  expect(root.querySelector('rect')?.getAttribute('stroke')).toBe('url(#radial)')
})

it('keeps local marker and shadow references, including SVG filter tag casing', () => {
  const root = parseSvg(safeSvg(`<svg xmlns="${NS}"><defs>
    <marker id="arrow" refX="5" markerWidth="6"><path d="M0 0L5 3L0 6Z"/></marker>
    <filter id="shadow"><feDropShadow dx="1" dy="2" stdDeviation="3"/></filter></defs>
    <polyline points="0,0 5,5 10,0" style="marker-start:url(#arrow);marker-mid:url(#arrow);marker-end:url(#arrow);filter:url(#shadow)"/>
    <line marker-end="url(#arrow)" marker-mid="url(https://example.org/markers.svg#arrow)"
      style="marker-start:url(https://example.org/markers.svg#arrow)"/></svg>`)!)
  expect(root.querySelector('marker#arrow')?.getAttribute('refX')).toBe('5')
  expect(root.querySelector('marker > path')).toBeTruthy()
  expect(root.querySelector('filter#shadow > feDropShadow')?.getAttribute('stdDeviation')).toBe('3')
  const style = root.querySelector<SVGElement>('polyline')!.style
  for (const property of ['marker-start', 'marker-mid', 'marker-end'])
    expect(style.getPropertyValue(property)).toBe('url(#arrow)')
  expect(style.getPropertyValue('filter')).toBe('url(#shadow)')
  const line = root.querySelector('line')!
  expect(line.getAttribute('marker-end')).toBe('url(#arrow)')
  expect(line.hasAttribute('marker-mid')).toBe(false)
  expect(line.hasAttribute('style')).toBe(false)
})
