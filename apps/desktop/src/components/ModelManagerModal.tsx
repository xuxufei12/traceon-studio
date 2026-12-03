import { useState } from 'react'
import { Database, FolderOpen, Download, CheckCircle2 } from 'lucide-react'
import { api, chooseFolder, errorText, events } from '../api/local'
import { useApp } from '../store/appStore'
import { refresh, release } from '../lib/workflow'
import type { DownloadProgress } from '../types'
import { Modal } from './Modal'
export function ModelControls({ onBusy }: { onBusy: (v: boolean) => void }) {
  const { model } = useApp(),
    [source, setSource] = useState('modelscope'),
    [target, setTarget] = useState(model?.default_path || '')
  const [progress, setProgress] = useState<DownloadProgress | null>(null),
    [work, setWork] = useState(''),
    [error, setError] = useState('')
  async function act(kind: 'download' | 'import' | 'migrate') {
    setError('')
    try {
      let dir = ''
      if (kind !== 'download') {
        dir = (await chooseFolder()) || ''
        if (!dir) return
      }
      setWork(kind)
      onBusy(true)
      if (kind === 'download') {
        for await (const msg of events(
          '/models/download',
          JSON.stringify({ source, target_dir: target }),
        )) {
          if (msg.event === 'progress') setProgress(msg.data)
          if (msg.event === 'error') throw new Error(msg.data.message + ' ' + msg.data.suggestion)
          if (msg.event === 'cancelled') setError('下载已暂停，再次下载会从断点继续。')
        }
      } else
        await api(kind === 'import' ? '/models/import-local' : '/models/migrate', {
          local_dir: dir,
        })
      await refresh()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setWork('')
      onBusy(false)
    }
  }
  return (
    <div className="model-controls">
      <div className="model-line">
        <Database size={20} />
        <span>
          <b>Unlimited-SVG</b>
          <small>baidu / Unlimited-SVG · 6.7 GB</small>
        </span>
        {model?.ready && <CheckCircle2 size={18} />}
      </div>
      {model?.ready && <p className="path">{model.path}</p>}
      <div className="field-pair">
        <label className="field">
          下载来源
          <select disabled={!!work} value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="modelscope">ModelScope · 国内</option>
            <option value="huggingface">Hugging Face</option>
          </select>
        </label>
      </div>
      <label className="field">
        保存目录
        <div className="path-input">
          <input
            value={target}
            placeholder={model?.default_path || '应用默认模型目录'}
            onChange={(e) => setTarget(e.target.value)}
            disabled={!!work}
          />
          <button
            title="选择保存目录"
            disabled={!!work}
            onClick={() =>
              chooseFolder()
                .then((d) => {
                  if (d) setTarget(d)
                })
                .catch((e) => setError(errorText(e)))
            }
          >
            <FolderOpen size={16} />
          </button>
        </div>
      </label>
      <div className="button-row">
        <button className="primary" disabled={!!work} onClick={() => act('download')}>
          <Download size={14} />
          下载权重
        </button>
        <button disabled={!!work} onClick={() => act('import')}>
          <FolderOpen size={14} />
          导入本地目录
        </button>
        {model?.ready && (
          <button disabled={!!work} onClick={() => act('migrate')}>
            迁移副本
          </button>
        )}
      </div>
      {work === 'download' && (
        <>
          <progress max={100} value={progress?.percent || 0} />
          <small>
            {progress?.file || '正在连接'} · {progress?.percent || 0}% ·{' '}
            {((progress?.speed_bps || 0) / 1048576).toFixed(1)} MB/s
          </small>
          <button
            onClick={() => api('/models/cancel-download', {}).catch((e) => setError(errorText(e)))}
          >
            暂停下载
          </button>
        </>
      )}
      {work && work !== 'download' && <p role="status">正在读取并校验本机文件…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
export function ModelManagerModal() {
  const { health, model, set, busy: generating } = useApp(),
    [busy, setBusy] = useState(false)
  const [releasing, setReleasing] = useState(false)
  const [feedback, setFeedback] = useState('')
  async function unload() {
    setReleasing(true)
    try {
      await release()
      setFeedback('已释放模型内存，下次绘制时会自动载入。')
    } catch (error) {
      setFeedback(errorText(error))
    } finally {
      setReleasing(false)
    }
  }
  return (
    <Modal title="模型管理" close={() => set({ dialog: null })} locked={busy || releasing}>
      <ModelControls onBusy={setBusy} />
      {health && (
        <div className="runtime-row">
          <span>
            {health.device === 'mock'
              ? '测试模式'
              : [
                  health.device.toUpperCase(),
                  health.precision.toUpperCase(),
                  health.cpu_vision && 'CPU 视觉',
                ]
                  .filter(Boolean)
                  .join(' · ')}
            <small>已用内存 {Math.round(health.memory_used_mb)} MB</small>
          </span>
          <button title="释放内存" disabled={busy || generating || releasing} onClick={unload}>
            释放内存
          </button>
        </div>
      )}
      {feedback && (
        <p className="hint" role="status">
          {feedback}
        </p>
      )}
      {model && (
        <div className="runtime-row">
          <span title={model.cache_dir}>
            旧版量化缓存 · {(model.quant_cache_bytes / 2 ** 30).toFixed(2)} GiB
            <small className="path">{model.cache_dir}</small>
          </span>
          <button
            disabled={!model.quant_cache_bytes || busy || generating || releasing}
            onClick={async () => {
              setReleasing(true)
              try {
                const result = await api<{ freed_bytes: number }>('/models/clear-cache', {})
                await refresh()
                setFeedback(
                  '已清理 ' + (result.freed_bytes / 2 ** 30).toFixed(2) + ' GiB 量化缓存。',
                )
              } catch (e) {
                setFeedback(errorText(e))
              } finally {
                setReleasing(false)
              }
            }}
          >
            清理缓存
          </button>
        </div>
      )}
    </Modal>
  )
}
