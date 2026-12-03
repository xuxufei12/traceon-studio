import { useMemo, useState } from 'react'
import {
  Crosshair,
  Blend,
  Aperture,
  Play,
  Clapperboard,
  Copy,
  Download,
  RotateCcw,
  RotateCw,
  Settings2,
} from 'lucide-react'
import { useCanvas } from '../store/canvasStore'
import { useApp } from '../store/appStore'
import { useSettings } from '../store/settingsStore'
import { parseSvg } from '../lib/svgStreamParser'
import {
  changeFont,
  nodeById,
  normalizeColor,
  palette,
  swapColor,
  textValue,
  updateText,
} from '../lib/svgInspector'
import { cleanSvg, optimized } from '../lib/svgPostProcess'
import { componentCode } from '../lib/svgCodegen'
import { copy, saveBlob, saveNative } from '../api/local'
import { generate, notify, report, stop } from '../lib/workflow'
import type { ExportType } from '../types'
const presets = [
  ['precise', '精准', '界面、图表与标识', Crosshair],
  ['balanced', '均衡', '图标与平面插画', Blend],
  ['artistic', '艺术', '照片与自然风景', Aperture],
] as const
export function RightInspector({ svg }: { svg: string }) {
  const [tab, setTab] = useState('生成'),
    [font, setFont] = useState('Microsoft YaHei'),
    [scale, setScale] = useState(4),
    [format, setFormat] = useState<ExportType>('svg')
  const c = useCanvas(),
    a = useApp(),
    prefs = useSettings()
  const doc = useMemo(() => (c.raw ? parseSvg(c.raw) : null), [c.raw])
  const colors = useMemo(() => (doc ? palette(doc) : []), [doc])
  const compressed = useMemo(() => (tab === '导出' && svg ? optimized(svg) : ''), [tab, svg])
  const title = (c.name || 'traceon').replace(/\.[^.]+$/, '')
  const setAttr = (id: string, key: string, value: string) =>
    c.edit((root) => {
      const n = nodeById(root, id)
      if (n) {
        n.style.removeProperty(key)
        if (value) n.setAttribute(key, value)
        else n.removeAttribute(key)
      }
    })
  async function deliver() {
    if (!svg) return
    if (format === 'react' || format === 'vue' || format === 'uri') {
      await copy(componentCode(svg, format))
      notify('已复制到剪贴板。')
    } else if (format === 'svg') {
      if (await saveBlob(title + '.svg', new Blob([compressed], { type: 'image/svg+xml' })))
        notify('SVG 已保存。')
    } else if (await saveNative(title + '.' + format, cleanSvg(svg), format, scale))
      notify(format.toUpperCase() + ' 已保存。')
  }
  return (
    <aside className="right panel">
      <nav className="tabs">
        {['生成', '文字', '配色', '导出'].map((t) => (
          <button className={t === tab ? 'active' : ''} key={t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      <div className="inspector-scroll">
        {tab === '生成' ? (
          <>
            <div className="side-heading">
              <h2>场景预设</h2>
              <Settings2 size={15} />
            </div>
            <div className="presets">
              {presets.map(([v, label, detail, I]) => (
                <button
                  className={'preset ' + (prefs.preset === v ? 'chosen' : '')}
                  key={v}
                  onClick={() => prefs.set({ preset: v })}
                >
                  <I size={18} />
                  <span>
                    <b>{label}</b>
                    <small>{detail}</small>
                  </span>
                  <i />
                </button>
              ))}
            </div>
            <section className="group">
              <h2>画布还原</h2>
              <label className="toggle-row">
                自动裁切灰边
                <input
                  type="checkbox"
                  checked={c.crop}
                  onChange={(e) => c.setFlags({ crop: e.target.checked })}
                />
              </label>
              <label className="toggle-row">
                移除纯色底板
                <input
                  type="checkbox"
                  checked={c.strip}
                  onChange={(e) => c.setFlags({ strip: e.target.checked })}
                />
              </label>
            </section>
            <button
              className="primary wide"
              disabled={!c.source}
              onClick={() => {
                if (a.busy) void stop()
                else void generate().catch(report)
              }}
            >
              <Play size={15} />
              {a.busy ? '停止绘制' : '开始本地转矢量'}
            </button>
          </>
        ) : tab === '文字' ? (
          <>
            <h2 className="inside-heading">文字校对</h2>
            <label className="field">
              全局字体
              <input list="fonts" value={font} onChange={(e) => setFont(e.target.value)} />
            </label>
            <datalist id="fonts">
              {[
                'PingFang SC',
                'Microsoft YaHei',
                'Noto Sans SC',
                'Inter',
                'Arial',
                'Times New Roman',
              ].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </datalist>
            <button
              disabled={!doc || a.busy}
              onClick={() => c.edit((root) => changeFont(root, font))}
            >
              替换全部字体
            </button>
            {doc &&
              Array.from(doc.querySelectorAll<SVGElement>('text,tspan'))
                .filter((n) => n.hasAttribute('data-node-id'))
                .map((n) => {
                  const id = n.dataset.nodeId!
                  return (
                    <div className="text-card" key={id} onFocus={() => c.select(id)}>
                      <small>
                        {n.localName} · {id}
                      </small>
                      <input
                        aria-label="文字内容"
                        value={textValue(n)}
                        onChange={(e) =>
                          c.edit((root) => updateText(nodeById(root, id)!, e.target.value))
                        }
                      />
                      <div className="attr-grid">
                        {['font-size', 'font-weight', 'x', 'y'].map((k, i) => (
                          <label key={k}>
                            {['字号', '字重', 'X', 'Y'][i]}
                            <input
                              aria-label={k}
                              value={n.style.getPropertyValue(k) || n.getAttribute(k) || ''}
                              onChange={(e) => setAttr(id, k, e.target.value)}
                            />
                          </label>
                        ))}
                      </div>
                      <label className="color-line">
                        文字颜色
                        <input
                          type="color"
                          value={
                            normalizeColor(n.style.fill || n.getAttribute('fill') || 'black') ||
                            '#000000'
                          }
                          onChange={(e) => setAttr(id, 'fill', e.target.value)}
                        />
                      </label>
                    </div>
                  )
                })}
            {!doc?.querySelector('text') && <p className="hint">当前画布没有文字图层。</p>}
          </>
        ) : tab === '配色' ? (
          <>
            <h2 className="inside-heading">全图配色</h2>
            {colors.map(([color, n]) => (
              <label className="swatch-row" key={color}>
                <input
                  aria-label={'替换颜色 ' + color}
                  type="color"
                  value={color}
                  onChange={(e) => c.edit((root) => swapColor(root, color, e.target.value))}
                />
                <span>{color.toUpperCase()}</span>
                <small>{n} 处</small>
              </label>
            ))}
            {!colors.length && <p className="hint">完成绘制后可替换填充和描边颜色。</p>}
          </>
        ) : (
          <>
            <h2 className="inside-heading">导出中心</h2>
            <label className="field">
              交付格式
              <select value={format} onChange={(e) => setFormat(e.target.value as ExportType)}>
                {[
                  ['svg', '优化 SVG'],
                  ['png', '透明 PNG'],
                  ['pdf', '矢量 PDF'],
                  ['react', 'React TSX 组件'],
                  ['vue', 'Vue 单文件组件'],
                  ['uri', 'SVG Data URI'],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {format === 'png' && (
              <label className="field">
                分辨率倍率
                <select value={scale} onChange={(e) => setScale(+e.target.value)}>
                  {[1, 2, 4, 8].map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
            )}
            {compressed && format === 'svg' && (
              <p className="hint">
                SVGO · {(new Blob([compressed]).size / 1024).toFixed(1)} KB · 节省{' '}
                {Math.max(
                  0,
                  100 * (1 - new Blob([compressed]).size / new Blob([cleanSvg(svg)]).size),
                ).toFixed(0)}
                %
              </p>
            )}
            <button
              className="primary wide"
              disabled={!svg || a.busy}
              onClick={() => deliver().catch(report)}
            >
              <Download size={15} />
              {['react', 'vue', 'uri'].includes(format) ? '复制代码' : '导出文件'}
            </button>
          </>
        )}
      </div>
      <div className="inspector-bottom">
        <div className="edit-controls">
          <span>编辑历史</span>
          <button title="撤销 Ctrl/Cmd+Z" disabled={!c.past.length || a.busy} onClick={c.undo}>
            <RotateCcw size={15} />
          </button>
          <button title="重做" disabled={!c.future.length || a.busy} onClick={c.redo}>
            <RotateCw size={15} />
          </button>
        </div>
        <button disabled={!svg || a.busy} onClick={() => a.set({ dialog: 'animation' })}>
          <Clapperboard size={16} />
          逐笔动画
        </button>
        <button
          disabled={!svg || a.busy}
          onClick={() =>
            copy(optimized(svg))
              .then(() => notify('SVG 已复制，可以粘贴到设计软件。'))
              .catch(report)
          }
        >
          <Copy size={15} />
          复制 SVG 到设计软件
        </button>
      </div>
    </aside>
  )
}
