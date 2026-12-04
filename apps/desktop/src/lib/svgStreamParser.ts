import DOMPurify from 'dompurify'
export const NS = 'http://www.w3.org/2000/svg'
export const geometry = 'path,rect,circle,ellipse,line,polygon,polyline,text,use'
const resources = 'defs,clipPath,mask,pattern,marker,symbol,filter,linearGradient,radialGradient'

export function drawingElements(root: Element, selector = geometry) {
  return Array.from(root.querySelectorAll<SVGElement>(selector)).filter((n) => !n.closest(resources))
}

export type ViewBox = [number, number, number, number]
export function readViewBox(root: Element): ViewBox | null {
  const values = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  return values?.length === 4 && values.every(Number.isFinite) && values[2] > 0 && values[3] > 0
    ? (values as ViewBox)
    : null
}

const tag =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)(?:[^>"'<]|"[^"]*"|'[^']*')*>/g
const localReference = /^url\(\s*['"]?#[\w.:-]+['"]?\s*\)$/i
const cssKeys = new Set(
  'fill stroke color fill-opacity stroke-opacity opacity fill-rule clip-rule stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit font-family font-size font-style font-weight text-anchor dominant-baseline display visibility stop-color stop-opacity clip-path mask filter marker-start marker-mid marker-end paint-order vector-effect'.split(
    ' ',
  ),
)

function safeValue(value: string) {
  if (
    /[\\@{}<>]|(?:javascript|data|https?|file)\s*:|(?:expression|var|image-set)\s*\(/i.test(value)
  )
    return false
  return !/url\s*\(/i.test(value) || localReference.test(value)
}

export function parseSvg(svg: string): SVGSVGElement {
  const xml = new DOMParser().parseFromString(svg, 'image/svg+xml')
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'svg')
    throw new Error('SVG 结构不完整')
  return xml.documentElement as unknown as SVGSVGElement
}
export const serialize = (node: Element) => new XMLSerializer().serializeToString(node)
export function safeSvg(svg: string): string | null {
  try {
    const input = parseSvg(svg)
    input.setAttribute('xmlns', NS)
    const clean = DOMPurify.sanitize(serialize(input), {
      // Parse in the SVG namespace to preserve case-sensitive names such as feDropShadow.
      NAMESPACE: NS,
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ['use', 'feDropShadow', 'marker'],
      ADD_ATTR: ['data-node-id', 'data-name', 'data-traceon-bg'],
      FORBID_TAGS: [
        'style',
        'script',
        'foreignObject',
        'iframe',
        'a',
        'image',
        'animate',
        'set',
        'animateTransform',
        'animateMotion',
        'discard',
        'feImage',
      ],
    })
    const root = parseSvg(clean)
    for (const node of [root, ...root.querySelectorAll('*')]) {
      for (const attr of Array.from(node.attributes)) {
        const key = attr.localName.toLowerCase(),
          value = attr.value.trim()
        if (attr.name === 'xmlns' || attr.name === 'xmlns:xlink') continue
        if (key === 'style') {
          const cleanStyles = value.split(';').filter((pair) => {
            const i = pair.indexOf(':')
            return (
              i > 0 &&
              cssKeys.has(pair.slice(0, i).trim().toLowerCase()) &&
              safeValue(pair.slice(i + 1).trim())
            )
          })
          if (cleanStyles.length) node.setAttribute('style', cleanStyles.join(';'))
          else node.removeAttribute('style')
        } else if (
          key.startsWith('on') ||
          key === 'base' ||
          (key === 'href' && !/^#[\w.:-]+$/.test(value)) ||
          !safeValue(value)
        ) {
          node.removeAttributeNode(attr)
        }
      }
    }
    return serialize(root)
  } catch {
    return null
  }
}

export function buildRenderablePartialSvg(rawBuffer: string): string | null {
  const start = rawBuffer.search(/<svg\b/i)
  if (start < 0) return null
  const source = rawBuffer.slice(start)
  const stack: string[] = []
  let end = 0
  for (const m of source.matchAll(tag)) {
    if (source.slice(end, m.index).includes('<')) break
    const name = m[2]
    if (name && m[1]) {
      if (stack.at(-1) !== name) break
      stack.pop()
    } else if (name && !m[0].endsWith('/>')) stack.push(name)
    end = (m.index ?? 0) + m[0].length
    if (stack.length === 0) break
  }
  if (!end) return null
  return safeSvg(
    source.slice(0, end) +
      stack
        .reverse()
        .map((n) => '</' + n + '>')
        .join(''),
  )
}
