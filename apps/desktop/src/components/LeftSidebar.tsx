import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Layers,
  FolderTree,
  History,
  Eye,
  EyeOff,
  ChevronRight,
  ChevronDown,
  Trash2,
  Type,
  PenTool,
  Folder,
  Square,
  Play,
  Download,
  RotateCw,
  ListFilter,
} from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { useCanvas } from '../store/canvasStore'
import { useApp } from '../store/appStore'
import { useBatch } from '../store/batchStore'
import { layers, moveLayer, nodeById, toggleLayer } from '../lib/svgInspector'
import { parseSvg } from '../lib/svgStreamParser'
import { optimized } from '../lib/svgPostProcess'
import { clearHistory, chooseFolder, listHistory } from '../api/local'
import { notify, openHistory, pauseBatch, report, runBatch } from '../lib/workflow'
import type { HistoryRow } from '../types'
import { SegmentedControl } from './SegmentedControl'
const tabs = [
  { value: 'layers', label: '图层' },
  { value: 'batch', label: '批量' },
  { value: 'history', label: '历史' },
] as const
const states = {
  waiting: '等待',
  running: '绘制中',
  done: '已完成',
  error: '失败',
  cancelled: '已停止',
}
export function LeftSidebar({ onImport }: { onImport: () => void }) {
  const { raw, selected, select, edit } = useCanvas(),
    { left, set, busy } = useApp(),
    batch = useBatch()
  const [filter, setFilter] = useState('all'),
    [closed, setClosed] = useState<Set<string>>(new Set()),
    [rename, setRename] = useState('')
  const [history, setHistory] = useState<HistoryRow[]>([]),
    list = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => (raw ? layers(parseSvg(raw)) : []), [raw])
  useEffect(() => {
    if (left === 'history') void listHistory().then(setHistory).catch(report)
  }, [left])
  useEffect(() => {
    if (!selected) return
    const lookup = new Map(rows.map((n) => [n.id, n]))
    setClosed((prev) => {
      const next = new Set(prev)
      let p = lookup.get(selected)?.parent
      while (p) {
        next.delete(p)
        p = lookup.get(p)?.parent
      }
      return next
    })
    const t = requestAnimationFrame(() =>
      list.current
        ?.querySelector('[data-layer="' + selected + '"]')
        ?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(t)
  }, [selected, rows])
  const hidden = new Set<string>()
  const shown = rows.filter((n) => {
    if (n.parent && (closed.has(n.parent) || hidden.has(n.parent))) hidden.add(n.id)
    return filter === 'all'
      ? !hidden.has(n.id)
      : filter === 'bg'
        ? n.background
        : filter === 'text'
          ? ['text', 'tspan'].includes(n.tag)
          : n.tag === 'path'
  })
  async function saveBatch() {
    const dir = await chooseFolder()
    if (!dir) return
    let count = 0
    for (const i of batch.items)
      if (i.svg) {
        await invoke('save_batch_item', { directory: dir, name: i.name, svg: optimized(i.svg) })
        count++
      }
    notify('已导出 ' + count + ' 个 SVG 文件。')
  }
  return (
    <aside className="left panel" id="left-sidebar" aria-label="资源侧栏">
      <div className="panel-tabs">
        <SegmentedControl
          label="资源面板"
          options={tabs}
          value={left}
          onChange={(left) => set({ left })}
        />
      </div>
      {left === 'layers' ? (
        <>
          {rows.length > 0 && (
            <>
              <div className="side-heading">
                <h2>图层树</h2>
                <span className="counter">{rows.length}</span>
              </div>
              <label className="filter">
                <ListFilter size={14} />
                <select
                  aria-label="筛选图层"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">全部图元</option>
                  <option value="text">仅看文字</option>
                  <option value="path">仅看路径</option>
                  <option value="bg">仅看底板</option>
                </select>
              </label>
            </>
          )}
          <div className={'layer-list' + (rows.length ? '' : ' empty-list')} ref={list}>
            {!rows.length ? (
              <div className="panel-empty">
                <Layers size={23} aria-hidden="true" />
                <span>暂无图层</span>
              </div>
            ) : (
              shown.map((n) => {
                const I =
                  n.tag === 'g'
                    ? Folder
                    : n.tag === 'text' || n.tag === 'tspan'
                      ? Type
                      : n.tag === 'path'
                        ? PenTool
                        : Square
                return (
                  <div
                    key={n.id}
                    data-layer={n.id}
                    className={
                      'layer-row ' +
                      (selected === n.id ? 'selected ' : '') +
                      (n.hidden ? 'muted' : '')
                    }
                    style={{ paddingLeft: 8 + Math.min(n.depth, 6) * 10 }}
                    draggable={!busy}
                    onDragStart={(e) => e.dataTransfer.setData('application/x-traceon-layer', n.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('application/x-traceon-layer')
                      if (id) {
                        e.preventDefault()
                        e.stopPropagation()
                        const r = e.currentTarget.getBoundingClientRect(),
                          y = (e.clientY - r.top) / r.height
                        edit((root) =>
                          moveLayer(
                            root,
                            id,
                            n.id,
                            n.tag === 'g' && y > 0.25 && y < 0.75
                              ? 'inside'
                              : y < 0.5
                                ? 'before'
                                : 'after',
                          ),
                        )
                      }
                    }}
                  >
                    {n.tag === 'g' ? (
                      <button
                        className="disclosure"
                        title="展开或收起"
                        onClick={() =>
                          setClosed((prev) => {
                            const next = new Set(prev)
                            if (next.has(n.id)) next.delete(n.id)
                            else next.add(n.id)
                            return next
                          })
                        }
                      >
                        {closed.has(n.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      </button>
                    ) : (
                      <span className="indent" />
                    )}
                    <button
                      className="layer-name"
                      onClick={() => select(n.id)}
                      onDoubleClick={() => setRename(n.id)}
                      title={n.name}
                    >
                      <I size={13} />
                      <span>{n.name}</span>
                    </button>
                    {rename === n.id && (
                      <input
                        autoFocus
                        defaultValue={n.name}
                        aria-label="图层名称"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') setRename('')
                        }}
                        onBlur={(e) => {
                          const value = e.target.value
                          edit((root) => nodeById(root, n.id)?.setAttribute('data-name', value))
                          setRename('')
                        }}
                      />
                    )}
                    <button
                      className="eye"
                      title={n.hidden ? '显示图层' : '隐藏图层'}
                      disabled={busy}
                      onClick={() =>
                        edit((root) => {
                          const el = nodeById(root, n.id)
                          if (el) toggleLayer(el)
                        })
                      }
                    >
                      {n.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>
                )
              })
            )}
          </div>
          {selected && (
            <button
              className="side-bottom"
              disabled={busy}
              onClick={() => {
                edit((root) => nodeById(root, selected)?.remove())
                select('')
              }}
            >
              <Trash2 size={14} />
              删除选中图层
            </button>
          )}
        </>
      ) : left === 'batch' ? (
        <>
          <div className="side-heading">
            <h2>批量队列</h2>
            <button onClick={onImport}>添加图片</button>
          </div>
          <div className={'list-scroll' + (batch.items.length ? '' : ' empty-list')}>
            {batch.items.map((i) => (
              <div className="queue-row" key={i.id}>
                <div>
                  <strong>{i.name}</strong>
                  <small>{i.error || states[i.status]}</small>
                </div>
                {['error', 'cancelled'].includes(i.status) && (
                  <button
                    title="重新排队"
                    onClick={() => batch.update(i.id, { status: 'waiting', error: undefined })}
                  >
                    <RotateCw size={14} />
                  </button>
                )}
              </div>
            ))}
            {!batch.items.length && (
              <div className="panel-empty">
                <FolderTree />
                <span>多选图片，依次在本机绘制</span>
              </div>
            )}
          </div>
          <div className="stack side-bottom">
            <button
              disabled={!batch.items.length}
              onClick={() => void (busy ? pauseBatch() : runBatch()).catch(report)}
            >
              <Play size={14} />
              {busy ? '暂停队列' : '开始队列'}
            </button>
            <button
              disabled={!batch.items.some((i) => i.svg)}
              onClick={() => saveBatch().catch(report)}
            >
              <Download size={14} />
              导出到文件夹
            </button>
            <button disabled={busy} onClick={() => batch.clear()}>
              清空队列
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="side-heading">
            <h2>本地历史</h2>
            <button
              disabled={!history.length || busy}
              title="清空历史"
              onClick={() => {
                if (window.confirm('清空本地转换历史和缩略图？'))
                  clearHistory()
                    .then(() => setHistory([]))
                    .catch(report)
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
          <div className={'list-scroll' + (history.length ? '' : ' empty-list')}>
            {history.map((h) => (
              <button
                key={h.id}
                className="history-row"
                disabled={busy}
                onClick={() => openHistory(h.id).catch(report)}
              >
                {h.thumbnail && <img src={h.thumbnail} alt="" />}
                <span>
                  {h.name}
                  <small>{new Date(h.date).toLocaleString('zh-CN')}</small>
                </span>
              </button>
            ))}
            {!history.length && (
              <div className="panel-empty">
                <History />
                <span>尚无转换记录</span>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  )
}
