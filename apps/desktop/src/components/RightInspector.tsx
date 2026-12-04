import { useMemo, useState } from 'react'
import { ChevronRight, Clapperboard, Copy, Download, Undo2, Redo2 } from 'lucide-react'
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
import { SegmentedControl } from './SegmentedControl'
const presets = [
  {
    value: 'precise',
    label: '精准',
    detail: 'UI、CAD 与 Logo，优先几何和文字精度。',
    temperature: 0,
  },
  {
    value: 'balanced',
    label: '均衡',
    detail: '适合图标与插画，兼顾轮廓和细节。',
    temperature: 0.3,
  },
  {
    value: 'artistic',
    label: '艺术',
    detail: '适合照片与风景，自由表现形状和色彩。',
    temperature: 0.7,
  },
] as const
const tabs = ['生成', '文字', '配色', '导出'].map((t) => ({ value: t, label: t }))

function AdvancedParameters({ presetTemperature }: { presetTemperature: number }) {
  const { temperature, maxTokens, set } = useSettings()
  const recommended = useApp((s) => s.hardware?.default_max_tokens ?? 30000)
  const [error, setError] = useState('')
  return (
    <details className="advanced">
      <summary>
        <ChevronRight size={13} />
        高级参数
      </summary>
      <div className="advanced-fields">
        <label className="parameter">
          <span>
            Temperature <output>{(temperature ?? presetTemperature).toFixed(2)}</output>
          </span>
          <input
            aria-label="Temperature"
            type="range"
            min="0"
            max="2"
            step="0.05"
            value={temperature ?? presetTemperature}
            onChange={(e) => set({ temperature: +e.target.value })}
          />
        </label>
        <label className="parameter">
          Max Tokens
          <input
            aria-label="Max Tokens"
            type="number"
            min="4096"
            max="30000"
            step="1"
            key={maxTokens}
            defaultValue={maxTokens || ''}
            placeholder={'自动 · ' + recommended}
            onInput={() => setError('')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={({ currentTarget: field }) => {
              if (
                !field.validity.badInput &&
                (!field.value || field.valueAsNumber === 0 || field.validity.valid)
              ) {
                set({ maxTokens: field.valueAsNumber || 0 })
                if (!field.valueAsNumber) field.value = ''
                setError('')
              } else {
                field.value = maxTokens ? String(maxTokens) : ''
                setError('可输入 4096–30000 的整数，留空使用本机推荐值。')
              }
            }}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {(temperature != null || maxTokens !== 0) && (
          <button
            className="reset-params"
            onClick={() => {
              set({ temperature: null, maxTokens: 0 })
              setError('')
            }}
          >
            恢复推荐值
          </button>
        )}
      </div>
    </details>
  )
}

function PaletteRows({ colors }: { colors: [string, number][] }) {
  const { raw, edit, endEdit } = useCanvas()
  const [session, setSession] = useState<{
    rows: typeof colors
    base: string
    after: string
    from: string
    to: string
  } | null>(null)
  const active = session?.after === raw ? session : null
  const rows = active?.rows ?? colors
  return rows.map(([color, n]) => {
    const value = active?.from === color ? active.to : color
    return (
      <label className="swatch-row" key={color}>
        <input
          type="color"
          aria-label={'替换颜色 ' + value}
          value={value}
          onChange={(e) => {
            const to = e.target.value
            const base = active?.from === color ? active.base : raw
            // Repaint the original swatch even when it passes through another existing color.
            edit((root) => swapColor(root, color, to), 'palette:' + color, base)
            setSession({ rows, base, after: useCanvas.getState().raw, from: color, to })
          }}
          onBlur={() => {
            setSession(null)
            endEdit()
          }}
        />
        <span>{value.toUpperCase()}</span>
        <small>{n} 处</small>
      </label>
    )
  })
}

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
  const preset = presets.find((option) => option.value === prefs.preset) ?? presets[0]
  const setAttr = (id: string, key: string, value: string) =>
    c.edit(
      (root) => {
        const n = nodeById(root, id)
        if (n) {
          n.style.removeProperty(key)
          if (value) n.setAttribute(key, value)
          else n.removeAttribute(key)
        }
      },
      id + ':' + key,
    )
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
    <aside className="right panel" id="right-inspector" aria-label="检查器">
      <div className="panel-tabs">
        <SegmentedControl label="检查器面板" options={tabs} value={tab} onChange={setTab} />
      </div>
      <div className="inspector-scroll">
        {tab === '生成' ? (
          <>
            <section className="inspector-section">
              <h2>场景预设</h2>
              <SegmentedControl
                label="场景预设"
                options={presets}
                value={preset.value}
                onChange={(value) => {
                  if (value !== prefs.preset) prefs.set({ preset: value, temperature: null })
                }}
              />
              <p className="preset-description">{preset.detail}</p>
              <AdvancedParameters presetTemperature={preset.temperature} />
            </section>
            <section className="inspector-section restoration">
              <h2>画布还原</h2>
              <div className="switch-group">
                <label className="toggle-row">
                  自动裁切灰边
                  <input
                    type="checkbox"
                    role="switch"
                    checked={c.crop}
                    onChange={(e) => c.setFlags({ crop: e.target.checked })}
                  />
                </label>
                <label className="toggle-row">
                  移除纯色底板
                  <input
                    type="checkbox"
                    role="switch"
                    checked={c.strip}
                    onChange={(e) => c.setFlags({ strip: e.target.checked })}
                  />
                </label>
              </div>
            </section>
            <button
              className="primary wide generate"
              disabled={!c.source}
              onClick={() => {
                if (a.busy) void stop()
                else void generate().catch(report)
              }}
            >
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
                          c.edit(
                            (root) => updateText(nodeById(root, id)!, e.target.value),
                            id + ':text',
                          )
                        }
                        onBlur={c.endEdit}
                      />
                      <div className="attr-grid">
                        {['font-size', 'font-weight', 'x', 'y'].map((k, i) => (
                          <label key={k}>
                            {['字号', '字重', 'X', 'Y'][i]}
                            <input
                              aria-label={k}
                              value={n.style.getPropertyValue(k) || n.getAttribute(k) || ''}
                              onChange={(e) => setAttr(id, k, e.target.value)}
                              onBlur={c.endEdit}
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
                          onBlur={c.endEdit}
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
            <PaletteRows colors={colors} />
            {!colors.length && <p className="hint">完成绘制后可替换填充色、描边色和渐变色标。</p>}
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
        <div className="actions-heading">
          <h2>画布操作</h2>
          <div className="edit-controls" role="group" aria-label="编辑历史">
            <button
              className="icon"
              aria-label="撤销"
              title="撤销 Ctrl/Cmd+Z"
              disabled={!c.past.length || a.busy}
              onClick={c.undo}
            >
              <Undo2 size={15} />
            </button>
            <button
              className="icon"
              aria-label="重做"
              title="重做"
              disabled={!c.future.length || a.busy}
              onClick={c.redo}
            >
              <Redo2 size={15} />
            </button>
          </div>
        </div>
        <div className="action-pair">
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
            复制 SVG
          </button>
        </div>
      </div>
    </aside>
  )
}
