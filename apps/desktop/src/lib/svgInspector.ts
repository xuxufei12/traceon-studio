import { geometry, parseSvg, serialize } from './svgStreamParser'
import type { Layer } from '../types'
const visible = geometry + ',g,tspan,use'
const resources = 'defs,clipPath,mask,pattern,marker,symbol'
export function nodes(root: Element) {
  return Array.from(root.querySelectorAll<SVGElement>(visible)).filter((n) => !n.closest(resources))
}
export function identify(svg: string) {
  const root = parseSvg(svg)
  const items = nodes(root),
    reserved = new Set(items.map((n) => n.getAttribute('data-node-id')))
  const used = new Set<string>()
  let seq = 0
  for (const n of items) {
    const id = n.getAttribute('data-node-id')
    if (id && /^[\w-]+$/.test(id) && !used.has(id)) {
      used.add(id)
      continue
    }
    let next: string
    do {
      next = 'n' + ++seq
    } while (used.has(next) || reserved.has(next))
    n.setAttribute('data-node-id', next)
    used.add(next)
  }
  return serialize(root)
}
export function nodeById(root: Element, id: string) {
  return /^[\w-]+$/.test(id) ? root.querySelector<SVGElement>('[data-node-id="' + id + '"]') : null
}
export function layers(root: Element): Layer[] {
  return nodes(root).map((n) => {
    const p = n.parentElement?.closest('[data-node-id]')
    let depth = 0
    let a = p
    while (a) {
      depth++
      a = a.parentElement?.closest('[data-node-id]') ?? null
    }
    return {
      id: n.dataset.nodeId!,
      tag: n.localName,
      name:
        n.dataset.name ||
        n.id ||
        (n.localName === 'text' || n.localName === 'tspan' ? n.textContent?.slice(0, 36) : '') ||
        n.localName,
      depth,
      parent: p?.getAttribute('data-node-id') ?? null,
      hidden: n.style.display === 'none' || n.getAttribute('display') === 'none',
      background: n.hasAttribute('data-traceon-bg'),
    }
  })
}
export function moveLayer(
  root: Element,
  id: string,
  targetId: string,
  place: 'before' | 'after' | 'inside',
) {
  const n = nodeById(root, id),
    dest = nodeById(root, targetId)
  if (!n || !dest || n === dest || n.contains(dest)) return
  if (place === 'inside' && dest.localName === 'g') dest.appendChild(n)
  else dest.parentNode?.insertBefore(n, place === 'after' ? dest.nextSibling : dest)
}
export function toggleLayer(n: SVGElement) {
  if (n.style.display === 'none' || n.getAttribute('display') === 'none') {
    n.style.removeProperty('display')
    n.removeAttribute('display')
  } else n.style.display = 'none'
}
export const textValue = (n: Element) =>
  Array.from(n.childNodes)
    .filter((k) => k.nodeType === 3)
    .map((k) => k.textContent || '')
    .join('')
export function updateText(n: Element, value: string) {
  const text = Array.from(n.childNodes).filter((k) => k.nodeType === 3)
  if (text.length) {
    text[0].textContent = value
    for (const k of text.slice(1)) k.remove()
  } else n.insertBefore(n.ownerDocument.createTextNode(value), n.firstChild)
}
const colors = new Map<string, string | null>()
export function normalizeColor(value: string): string | null {
  const v = value.trim().toLowerCase()
  if (!v || /^(none|transparent|currentcolor|inherit|url|var)/.test(v)) return null
  if (/^#[\da-f]{6}$/.test(v)) return v
  if (/^#[\da-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map((c) => c + c).join('')
  if (colors.has(v)) return colors.get(v)!
  const probe = document.createElement('span')
  probe.style.color = v
  if (!probe.style.color) return null
  document.body.appendChild(probe)
  const rgb = getComputedStyle(probe).color.match(
    /^rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)(?:\s*,\s*([.\d]+))?\s*\)$/i,
  )
  probe.remove()
  const hex =
    rgb && (!rgb[4] || Number(rgb[4]) === 1)
      ? '#' +
        rgb
          .slice(1, 4)
          .map((x) => Number(x).toString(16).padStart(2, '0'))
          .join('')
      : null
  colors.set(v, hex)
  return hex
}
function paint(root: Element, visit: (hex: string, replace: (color: string) => void) => void) {
  for (const n of [root, ...root.querySelectorAll('*')] as SVGElement[]) {
    for (const prop of ['fill', 'stroke']) {
      const attr = n.getAttribute(prop),
        inline = n.style?.getPropertyValue(prop)
      if (attr) {
        const hex = normalizeColor(attr)
        if (hex) visit(hex, (c) => n.setAttribute(prop, c))
      }
      if (inline) {
        const hex = normalizeColor(inline)
        if (hex) visit(hex, (c) => n.style.setProperty(prop, c))
      }
    }
  }
}
export function palette(root: Element) {
  const freq = new Map<string, number>()
  paint(root, (c) => freq.set(c, (freq.get(c) || 0) + 1))
  return [...freq.entries()].sort((a, b) => b[1] - a[1])
}
export function swapColor(root: Element, from: string, to: string) {
  paint(root, (hex, set) => {
    if (hex === from) set(to)
  })
}
export function changeFont(root: Element, font: string) {
  root.querySelectorAll<SVGElement>('text,tspan').forEach((n) => {
    n.style.removeProperty('font-family')
    n.setAttribute('font-family', font)
  })
}
