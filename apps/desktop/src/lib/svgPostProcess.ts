import type { Meta } from '../types'
import { parseSvg, readViewBox, serialize, type ViewBox } from './svgStreamParser'
import { normalizeColor } from './svgInspector'
import { optimize } from 'svgo/dist/svgo.browser.js'
function sizeBox(root: Element): ViewBox {
  return [
    0,
    0,
    parseFloat(root.getAttribute('width') || '') || 2048,
    parseFloat(root.getAttribute('height') || '') || 2048,
  ]
}
export function hasModelPadding(width: number, height: number, meta: Meta) {
  const svgAspect = width / height
  const origAspect = meta.orig_width / meta.orig_height
  return Math.abs(svgAspect - 1) < 0.04 && Math.abs(origAspect - 1) >= 0.04
}
function content(b: ViewBox, m: Meta): ViewBox {
  return [
    b[0] + (b[2] * m.pad_left) / m.canvas_size,
    b[1] + (b[3] * m.pad_top) / m.canvas_size,
    (b[2] * m.content_width) / m.canvas_size,
    (b[3] * m.content_height) / m.canvas_size,
  ]
}
// Rectangle paths may use a relative moveto followed by implicit lineto coordinates.
function pathRect(d: string): ViewBox | null {
  if (/[^\s,\d.+\-eEMmLlHhVvZz]/.test(d)) return null
  const t = d.match(/[MLHVZmlhvz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g) || []
  let cmd = '',
    x = 0,
    y = 0,
    i = 0
  const pts: number[][] = []
  while (i < t.length) {
    if (/^[a-z]$/i.test(t[i])) cmd = t[i++]
    const c = cmd.toUpperCase(),
      rel = cmd !== c
    if (c === 'Z') break
    const n = Number(t[i++])
    if (!Number.isFinite(n)) return null
    if (c === 'H') x = rel ? x + n : n
    else if (c === 'V') y = rel ? y + n : n
    else if (c === 'M' || c === 'L') {
      const m = Number(t[i++])
      if (!Number.isFinite(m)) return null
      x = rel ? x + n : n
      y = rel ? y + m : m
      cmd = rel ? 'l' : 'L'
    } else return null
    pts.push([x, y])
  }
  if (i < t.length || pts.length < 4 || pts.length > 5) return null
  const xs = [...new Set(pts.map((p) => p[0]))].sort((a, b) => a - b),
    ys = [...new Set(pts.map((p) => p[1]))].sort((a, b) => a - b)
  if (xs.length !== 2 || ys.length !== 2 || new Set(pts.map((p) => p.join(','))).size !== 4)
    return null
  if (
    pts.some((p, i) => {
      const q = pts[(i + 1) % pts.length]
      return p[0] !== q[0] && p[1] !== q[1]
    })
  )
    return null
  return [xs[0], ys[0], xs[1] - xs[0], ys[1] - ys[0]]
}
function background(n: SVGElement, full: ViewBox, crop: ViewBox) {
  if (n.hasAttribute('transform') || n.hasAttribute('clip-path') || n.hasAttribute('mask'))
    return false
  const color = normalizeColor(n.style.fill || n.getAttribute('fill') || '')
  if (!color) return false
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  if (!rgb.every((v) => Math.abs(v - 127) <= 18) && !rgb.every((v) => v >= 245)) return false
  let rect: ViewBox | null = null
  if (n.localName === 'rect') {
    if (parseFloat(n.getAttribute('rx') || '0') || parseFloat(n.getAttribute('ry') || '0'))
      return false
    rect = ['x', 'y', 'width', 'height'].map((k, i) => {
      const v = n.getAttribute(k) || '0'
      return v.endsWith('%')
        ? (parseFloat(v) / 100) * full[2 + (i % 2)] + (i < 2 ? full[i] : 0)
        : Number(v)
    }) as ViewBox
  } else if (n.localName === 'path') rect = pathRect(n.getAttribute('d') || '')
  if (!rect) return false
  const [x, y, w, h] = rect
  return [full, crop].some(
    ([a, b, c, d]) =>
      Math.max(0, Math.min(x + w, a + c) - Math.max(x, a)) *
        Math.max(0, Math.min(y + h, b + d) - Math.max(y, b)) >=
      0.95 * c * d,
  )
}
export function markBackground(svg: string, meta: Meta | null) {
  const root = parseSvg(svg),
    b = readViewBox(root) ?? sizeBox(root),
    c = meta && hasModelPadding(b[2], b[3], meta) ? content(b, meta) : b
  Array.from(root.children)
    .filter((n) => !['defs', 'title', 'desc', 'metadata'].includes(n.localName))
    .slice(0, 3)
    .forEach((n) => {
      let candidate = n
      while (
        candidate.localName === 'g' &&
        candidate.children.length === 1 &&
        !candidate.hasAttribute('transform') &&
        !candidate.hasAttribute('clip-path') &&
        !candidate.hasAttribute('mask')
      )
        candidate = candidate.children[0]
      if (background(candidate as SVGElement, b, c))
        candidate.setAttribute('data-traceon-bg', 'true')
    })
  return serialize(root)
}
export function postProcess(svg: string, meta: Meta | null, crop: boolean, strip: boolean) {
  if (!svg) return ''
  const root = parseSvg(svg)
  if (meta && crop) {
    const original = readViewBox(root)
    const box = original ?? sizeBox(root)
    if (hasModelPadding(box[2], box[3], meta)) {
      root.setAttribute('viewBox', content(box, meta).join(' '))
    } else if (!original) {
      // Keep width/height-only SVGs in their existing coordinate system when resizing.
      root.setAttribute('viewBox', box.join(' '))
    }
    root.setAttribute('width', String(meta.orig_width))
    root.setAttribute('height', String(meta.orig_height))
  }
  if (strip) root.querySelectorAll('[data-traceon-bg]').forEach((n) => n.remove())
  return serialize(root)
}
export function cleanSvg(svg: string) {
  const root = parseSvg(svg)
  for (const el of [root, ...root.querySelectorAll('*')])
    for (const a of [...el.attributes]) if (a.name.startsWith('data-')) el.removeAttribute(a.name)
  return serialize(root)
}
export function optimized(svg: string) {
  const source = cleanSvg(svg)
  return optimize(source, {
    multipass: true,
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            removeViewBox: false,
            mergePaths: false,
            collapseGroups: false,
            cleanupIds: false,
            convertShapeToPath: false,
          },
        },
      },
    ],
  }).data
}
