import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Camera, FolderOpen, ImagePlus, Minus, Plus } from 'lucide-react'
import { EditorState } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { xml } from '@codemirror/lang-xml'
import { useCanvas } from '../store/canvasStore'
import { useApp } from '../store/appStore'
import { samples, loadSample } from '../lib/samples'
import { beginSnip, importFiles, report } from '../lib/workflow'
import { cleanSvg, hasModelPadding } from '../lib/svgPostProcess'
import { readViewBox } from '../lib/svgStreamParser'
import { StreamingBar } from './StreamingBar'

const xmlColors = HighlightStyle.define([
  { tag: tags.tagName, color: 'var(--code-tag)' },
  { tag: tags.attributeName, color: 'var(--text)' },
  { tag: tags.string, color: 'var(--code-value)' },
  { tag: [tags.angleBracket, tags.punctuation, tags.comment], color: 'var(--muted)' },
])
function Source({ svg }: { svg: string }) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  useEffect(() => {
    if (!host.current) return
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        extensions: [
          xml(),
          lineNumbers(),
          EditorView.lineWrapping,
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          syntaxHighlighting(xmlColors),
        ],
      }),
    })
    editor.current = view
    return () => {
      view.destroy()
      editor.current = null
    }
  }, [])
  useEffect(() => {
    const view = editor.current
    if (view)
      view.dispatch({
        changes: {
          from: 0,
          to: view.state.doc.length,
          insert: svg ? cleanSvg(svg).replace(/></g, '>\n<') : '',
        },
      })
  }, [svg])
  return <div className="sourceview" aria-label="SVG 源码" ref={host} />
}
export function CanvasViewport({
  svg,
  onImport,
  count,
}: {
  svg: string
  onImport: () => void
  count: number
}) {
  const { name, source, selected, mode, select, id, meta, crop } = useCanvas()
  const content = !!(source || svg)
  const { busy } = useApp()
  const [zoom, setZoom] = useState(1),
    [offset, setOffset] = useState({ x: 0, y: 0 }),
    [mix, setMix] = useState(50),
    [box, setBox] = useState<React.CSSProperties>({})
  const [natural, setNatural] = useState([640, 420]),
    [space, setSpace] = useState(false)
  const viewport = useRef<HTMLDivElement>(null),
    board = useRef<HTMLDivElement>(null),
    ink = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const [area, setArea] = useState([600, 400])
  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const observer = new ResizeObserver(() => setArea([el.clientWidth, el.clientHeight]))
    observer.observe(el)
    return () => observer.disconnect()
  }, [mode, content])
  useEffect(() => {
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    setMix(50)
  }, [id])
  useEffect(() => {
    if (!source) return
    let live = true
    const img = new Image()
    img.onload = () => {
      if (live) setNatural([img.naturalWidth, img.naturalHeight])
    }
    img.src = source
    return () => {
      live = false
    }
  }, [source])
  useEffect(() => {
    const el = viewport.current
    if (!el || !content) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom((v) => Math.max(0.1, Math.min(16, v * Math.exp(-e.deltaY * 0.002))))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [mode, content])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(e.target as Element).closest('input,textarea,button,select,[contenteditable]')
      ) {
        e.preventDefault()
        setSpace(e.type === 'keydown')
      }
    }
    const blur = () => setSpace(false)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('blur', blur)
    }
  }, [])
  useLayoutEffect(() => {
    const target = selected ? ink.current?.querySelector('[data-node-id="' + selected + '"]') : null
    if (!target || !board.current) {
      setBox({ display: 'none' })
      return
    }
    const a = target.getBoundingClientRect(),
      b = board.current.getBoundingClientRect()
    setBox(
      a.width || a.height
        ? {
            left: (a.left - b.left) / zoom,
            top: (a.top - b.top) / zoom,
            width: a.width / zoom,
            height: a.height / zoom,
          }
        : { display: 'none' },
    )
  }, [svg, selected, zoom, mode, area, natural])
  const svgEl = svg ? new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement : null
  const vb = svgEl && readViewBox(svgEl)
  const w = svgEl
    ? parseFloat(svgEl.getAttribute('width') || '') || vb?.[2] || 640
    : meta?.orig_width || natural[0]
  const h = svgEl
    ? parseFloat(svgEl.getAttribute('height') || '') || vb?.[3] || 420
    : meta?.orig_height || natural[1]
  const padding =
    svgEl && !crop && meta && hasModelPadding(vb?.[2] ?? w, vb?.[3] ?? h, meta) ? meta : null
  const fit = Math.min(Math.max(50, area[0] - 90) / w, Math.max(50, area[1] - 90) / h)
  const originalOnly = !svg
  const sample = (id: string, name: string) =>
    loadSample(id, name)
      .then((f) => importFiles([f]))
      .catch(report)
  return (
    <section className="canvas-pane" aria-label="画布工作区">
      {content && mode === 'source' ? (
        svg ? (
          <div className="source-surface" style={{ fontSize: 13 * zoom }}>
            <Source svg={svg} />
          </div>
        ) : (
          <p className="source-empty">绘制开始后，可在此查看 SVG 源码。</p>
        )
      ) : (
        <div
          className={'viewport' + (content ? '' : ' empty-viewport') + (space ? ' panning' : '')}
          ref={viewport}
          onPointerDown={(e) => {
            if (space || e.button === 1) {
              pan.current = { x: e.clientX, y: e.clientY, left: offset.x, top: offset.y }
              e.currentTarget.setPointerCapture(e.pointerId)
              e.preventDefault()
            }
          }}
          onPointerMove={(e) => {
            if (pan.current)
              setOffset({
                x: pan.current.left + e.clientX - pan.current.x,
                y: pan.current.top + e.clientY - pan.current.y,
              })
          }}
          onPointerUp={() => {
            pan.current = null
          }}
        >
          {content ? (
            <div
              ref={board}
              className="artboard"
              role="group"
              aria-label={name || '画板'}
              title={(name || '画板') + ' · ' + Math.round(w) + ' × ' + Math.round(h) + ' px'}
              style={{
                width: w * fit,
                height: h * fit,
                transform: 'translate(' + offset.x + 'px,' + offset.y + 'px) scale(' + zoom + ')',
              }}
            >
              {source && (mode !== 'vector' || originalOnly) && (
                <div
                  className="reference"
                  style={{ background: padding ? '#7f7f7f' : undefined }}
                >
                  <img
                    className="original"
                    style={
                      padding
                        ? {
                            left: (100 * padding.pad_left) / padding.canvas_size + '%',
                            top: (100 * padding.pad_top) / padding.canvas_size + '%',
                            width: (100 * padding.content_width) / padding.canvas_size + '%',
                            height: (100 * padding.content_height) / padding.canvas_size + '%',
                          }
                        : {}
                    }
                    draggable={false}
                    src={source}
                    alt="导入的原图"
                  />
                </div>
              )}
              {svg && (
                <div
                  ref={ink}
                  className="ink"
                  style={{
                    clipPath: mode === 'split' ? 'inset(0 0 0 ' + mix + '%)' : undefined,
                    opacity: mode === 'onion' ? mix / 100 : 1,
                  }}
                  onClick={(e) => {
                    if (!space && !busy)
                      select(
                        (e.target as Element)
                          .closest('[data-node-id]')
                          ?.getAttribute('data-node-id') || '',
                      )
                  }}
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              )}
              {mode === 'split' && svg && (
                <div className="curtain" style={{ left: mix + '%' }}>
                  <button
                    aria-label="拖动对比拉帘"
                    onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId) && board.current) {
                        const b = board.current.getBoundingClientRect()
                        setMix(
                          Math.round(
                            Math.max(0, Math.min(100, ((e.clientX - b.left) / b.width) * 100)),
                          ),
                        )
                      }
                    }}
                  >
                    <ArrowLeftRight size={13} />
                  </button>
                </div>
              )}
              {selected && <div className="selection" style={box} />}
            </div>
          ) : (
            <div className="empty-art">
              <div className="empty-symbol">
                <ImagePlus size={25} aria-hidden="true" />
              </div>
              <h1>拖入图片，或截图开始</h1>
              <p>支持 PNG、JPG、WebP · 100% 本机离线转矢量</p>
              <div className="empty-actions">
                <button className="primary" onClick={onImport}>
                  <FolderOpen size={15} />
                  选择图片
                </button>
                <button onClick={beginSnip}>
                  <Camera size={15} />
                  截图转矢量
                </button>
              </div>
              <section className="samples" aria-labelledby="samples-title">
                <h2 id="samples-title">内置示例</h2>
                <div className="sample-list">
                  {samples.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => sample(s.id, s.name)}
                      title={s.name + ' · ' + s.kind}
                    >
                      <span className="sample-image">
                        <img src={'/samples/' + s.id + '.png'} alt="" />
                      </span>
                      <span>{s.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
      <StreamingBar count={count} />
      {content && (
        <div className="canvas-controls">
          {(mode === 'split' || mode === 'onion') && (
            <label className="compare glass">
              <span>{mode === 'split' ? '原图 / 矢量' : '矢量不透明度'}</span>
              <input
                aria-label="对比比例"
                type="range"
                value={mix}
                onChange={(e) => setMix(+e.target.value)}
              />
              <output>{mix}%</output>
            </label>
          )}
          <div className="zoom glass" role="group" aria-label="缩放控制">
            <button
              aria-label="缩小"
              title="缩小"
              onClick={() => setZoom((v) => Math.max(0.1, v / 1.25))}
            >
              <Minus size={14} />
            </button>
            <output>{Math.round(zoom * 100)}%</output>
            <button
              aria-label="放大"
              title="放大"
              onClick={() => setZoom((v) => Math.min(16, v * 1.25))}
            >
              <Plus size={14} />
            </button>
            <button
              className="fit"
              title="适应画布"
              onClick={() => {
                setZoom(1)
                setOffset({ x: 0, y: 0 })
              }}
            >
              适应
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
