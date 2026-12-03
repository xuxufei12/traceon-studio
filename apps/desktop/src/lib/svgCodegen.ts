import { parseSvg } from './svgStreamParser'
import { cleanSvg } from './svgPostProcess'
const aliases: Record<string, string> = {
  class: 'className',
  'xlink:href': 'xlinkHref',
  'xml:space': 'xmlSpace',
  'xmlns:xlink': 'xmlnsXlink',
  tabindex: 'tabIndex',
}
const camel = (s: string) => aliases[s] || s.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())
function jsx(node: Node): string {
  if (node.nodeType === 3)
    return node.textContent ? '{' + JSON.stringify(node.textContent) + '}' : ''
  if (node.nodeType !== 1) return ''
  const el = node as Element
  const attrs =
    Array.from(el.attributes)
      .map((a) => {
        if (a.name === 'style') {
          const style = Object.fromEntries(
            a.value
              .split(';')
              .filter((v) => v.includes(':'))
              .map((pair) => {
                const i = pair.indexOf(':')
                return [camel(pair.slice(0, i).trim()), pair.slice(i + 1).trim()]
              }),
          )
          return ' style={' + JSON.stringify(style) + '}'
        }
        return ' ' + camel(a.name) + '={' + JSON.stringify(a.value) + '}'
      })
      .join('') + (el.localName === 'svg' ? ' {...props}' : '')
  const children = Array.from(el.childNodes).map(jsx).join('')
  return (
    '<' + el.localName + attrs + (children ? '>' + children + '</' + el.localName + '>' : ' />')
  )
}
export function componentCode(svg: string, type: 'react' | 'vue' | 'uri') {
  const clean = cleanSvg(svg)
  if (type === 'uri') return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clean)
  if (type === 'vue') {
    // v-pre makes model-generated text containing moustaches or directives literal.
    return '<template>\n  ' + clean.replace(/^<svg\b/, '<svg v-pre') + '\n</template>\n'
  }
  return (
    'import type { SVGProps } from "react"\n\nexport default function TraceOnGraphic(props: SVGProps<SVGSVGElement>) {\n  return (' +
    jsx(parseSvg(clean)) +
    ')\n}\n'
  )
}
