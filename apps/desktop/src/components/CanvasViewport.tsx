import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Columns2,
  Code2,
  Frame,
  Layers2,
  Minus,
  Plus,
  Scan,
  FolderOpen,
  Image as ImageIcon,
} from 'lucide-react'
import { EditorState } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language'
import { xml } from '@codemirror/lang-xml'
import { useCanvas } from '../store/canvasStore'
import { useApp } from '../store/appStore'
import { samples, loadSample } from '../lib/samples'
import { importFiles, report } from '../lib/workflow'
import { cleanSvg } from '../lib/svgPostProcess'
import { StreamingBar } from './StreamingBar'
import type { ViewMode } from '../types'

function Source({ svg }: { svg: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!host.current) return
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: svg ? cleanSvg(svg).replace(/></g, '>\n<') : '',
        extensions: [
          xml(),
          lineNumbers(),
          EditorView.lineWrapping,
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          EditorView.theme({
            '&': { height: '100%', backgroundColor: 'var(--panel)', color: 'var(--text)' },
            '.cm-gutters': {
              backgroundColor: 'var(--raised)',
              color: 'var(--muted)',
              border: 'none',
            },
          }),
        ],
      }),
    })
    return () => view.destroy()
  }, [svg])
  return <div className="sourceview" ref={host} />
}
const modes = [
  ['vector', '矢量', Frame],
  ['split', '拉帘', Columns2],
  ['onion', '叠底', Layers2],
  ['source', '源码', Code2],
] as const
export function CanvasViewport({
  svg,
  onImport,
  count,
}: {
  svg: string
  onImport: () => void
  count: number
}) {
  const { name, source, selected, mode, select, view, id, meta, crop } = useCanvas()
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
  }, [mode, source, svg === ''])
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
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom((v) => Math.max(0.1, Math.min(16, v * Math.exp(-e.deltaY * 0.002))))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [mode, source, svg === ''])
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
  const content = !!(source || svg)
  const svgEl = svg ? new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement : null
  const vb = svgEl?.getAttribute('viewBox')?.split(/[ ,]+/).map(Number)
  const w = svgEl
    ? parseFloat(svgEl.getAttribute('width') || '') || vb?.[2] || 640
    : meta?.orig_width || natural[0]
  const h = svgEl
    ? parseFloat(svgEl.getAttribute('height') || '') || vb?.[3] || 420
    : meta?.orig_height || natural[1]
  const fit = Math.min(Math.max(50, area[0] - 90) / w, Math.max(50, area[1] - 90) / h)
  const originalOnly = !svg
  const sample = (id: string, name: string) =>
    loadSample(id, name)
      .then((f) => importFiles([f]))
      .catch(report)
  return (
    <section className="canvas-pane">
      <div className="canvas-toolbar">
        <div className="view-tabs">
          {modes.map(([v, l, I]) => (
            <button
              key={v}
              aria-pressed={v === mode}
              className={v === mode ? 'active' : ''}
              onClick={() => view(v as ViewMode)}
            >
              <I size={15} />
              <span>{l}</span>
            </button>
          ))}
        </div>
        <div className="zoom">
          <button title="缩小" onClick={() => setZoom((v) => Math.max(0.1, v / 1.25))}>
            <Minus size={14} />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button title="放大" onClick={() => setZoom((v) => Math.min(16, v * 1.25))}>
            <Plus size={14} />
          </button>
          <button
            title="适应画布"
            onClick={() => {
              setZoom(1)
              setOffset({ x: 0, y: 0 })
            }}
          >
            <Scan size={15} />
          </button>
        </div>
      </div>
      {mode === 'source' ? (
        <Source svg={svg} />
      ) : (
        <div
          className={'viewport checker ' + (space ? 'panning' : '')}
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
              style={{
                width: w * fit,
                height: h * fit,
                transform: 'translate(' + offset.x + 'px,' + offset.y + 'px) scale(' + zoom + ')',
              }}
            >
              {source && (mode !== 'vector' || originalOnly) && (
                <div
                  className="reference"
                  style={{ background: meta && !crop ? '#7f7f7f' : undefined }}
                >
                  <img
                    className="original"
                    style={
                      meta && !crop
                        ? {
                            left: (100 * meta.pad_left) / meta.canvas_size + '%',
                            top: (100 * meta.pad_top) / meta.canvas_size + '%',
                            width: (100 * meta.content_width) / meta.canvas_size + '%',
                            height: (100 * meta.content_height) / meta.canvas_size + '%',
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
                    ↔
                  </button>
                </div>
              )}
              {selected && <div className="selection" style={box} />}
            </div>
          ) : (
            <div className="empty-art">
              <div className="empty-symbol">
                <Frame size={28} />
              </div>
              <h1>位图转矢量</h1>
              <p>拖入图片，或从本地示例开始。</p>
              <button className="primary" onClick={onImport}>
                <FolderOpen size={16} />
                选择图片
              </button>
              <div className="sample-list">
                {samples.map((s) => (
                  <button key={s.id} onClick={() => sample(s.id, s.name)}>
                    <img src={'/samples/' + s.id + '.png'} alt="" />
                    <b>{s.name}</b>
                    <small>{s.kind}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          {content && (mode === 'split' || mode === 'onion') && (
            <label className="compare">
              <span>{mode === 'split' ? '原图 / 矢量' : '矢量不透明度'}</span>
              <input
                aria-label="对比比例"
                type="range"
                value={mix}
                onChange={(e) => setMix(+e.target.value)}
              />
              {mix}%
            </label>
          )}
          <StreamingBar count={count} />
        </div>
      )}
      <footer className="canvas-status">
        <span>
          <ImageIcon size={13} />
          {name || '未打开图像'}
        </span>
        <span>{content ? Math.round(w) + ' × ' + Math.round(h) + ' px' : '本地工作区'}</span>
      </footer>
    </section>
  )
}
