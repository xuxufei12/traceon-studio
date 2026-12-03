import { useEffect, useMemo, useRef, useState } from 'react'
import { Play, Download } from 'lucide-react'
import { useApp } from '../store/appStore'
import type { AnimationOptions } from '../types'
import { createAnimation, exportAnimation, svgUri, videoMime } from '../lib/svgAnimator'
import { saveBlob, errorText, transcodeVideo } from '../api/local'
import { Modal } from './Modal'
export function AnimationModal({ svg, name }: { svg: string; name: string }) {
  const localCodec = useApp((s) => !!s.health?.local_video)
  const canEncode = (f: 'mp4' | 'webm') =>
    videoMime(f) || (localCodec && videoMime(f === 'mp4' ? 'webm' : 'mp4'))
  const set = useApp((s) => s.set),
    [opt, setOpt] = useState<AnimationOptions>({
      mode: 'reveal',
      duration: 5,
      loop: true,
      hold: true,
      background: 'transparent',
    })
  const [format, setFormat] = useState<'svg' | 'gif' | 'mp4' | 'webm'>('svg'),
    [progress, setProgress] = useState(-1),
    [error, setError] = useState(''),
    [key, setKey] = useState(0)
  const ctrl = useRef<AbortController | null>(null),
    animated = useMemo(() => createAnimation(svg, opt).animated(), [svg, opt])
  useEffect(() => () => ctrl.current?.abort(), [])
  const change = (p: Partial<AnimationOptions>) => setOpt((o) => ({ ...o, ...p }))
  async function deliver() {
    setError('')
    setProgress(0)
    ctrl.current = new AbortController()
    try {
      const blob =
        format === 'svg'
          ? new Blob([animated], { type: 'image/svg+xml' })
          : await exportAnimation(
              svg,
              opt,
              format,
              setProgress,
              ctrl.current.signal,
              localCodec ? transcodeVideo : undefined,
            )
      await saveBlob(name.replace(/\.[^.]+$/, '') + '-逐笔.' + format, blob)
    } catch (e) {
      if (!ctrl.current.signal.aborted) setError(errorText(e))
    } finally {
      setProgress(-1)
    }
  }
  return (
    <Modal title="逐笔动画" close={() => set({ dialog: null })} wide locked={progress >= 0}>
      <div className="animation-preview">
        <img key={key} src={svgUri(animated) + '#' + key} alt="逐笔生长动画预览" />
        <button title="重新播放" onClick={() => setKey((k) => k + 1)}>
          <Play size={15} />
        </button>
      </div>
      <fieldset disabled={progress >= 0}>
        <div className="settings-grid">
          <label className="field">
            绘制方式
            <select
              value={opt.mode}
              onChange={(e) => change({ mode: e.target.value as AnimationOptions['mode'] })}
            >
              <option value="reveal">图层渐显</option>
              <option value="stroke">路径描边生长</option>
            </select>
          </label>
          <label className="field">
            绘制时长
            <select value={opt.duration} onChange={(e) => change({ duration: +e.target.value })}>
              {[3, 5, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} 秒
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            背景
            <select
              value={opt.background}
              onChange={(e) =>
                change({ background: e.target.value as AnimationOptions['background'] })
              }
            >
              {[
                ['transparent', '透明'],
                ['white', '白色'],
                ['black', '黑色'],
                ['checker', '棋盘格'],
              ].map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            文件格式
            <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
              <option value="svg">动态 SVG</option>
              <option value="gif">GIF · 15 fps</option>
              {(['webm', 'mp4'] as const).map((f) => (
                <option key={f} value={f} disabled={!canEncode(f)}>
                  {f.toUpperCase()} · {canEncode(f) ? '30 fps' : '编码器不可用'}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="button-row">
          <label>
            <input
              type="checkbox"
              role="switch"
              checked={opt.loop}
              onChange={(e) => change({ loop: e.target.checked })}
            />
            循环播放
          </label>
          <label>
            <input
              type="checkbox"
              role="switch"
              checked={opt.hold}
              onChange={(e) => change({ hold: e.target.checked })}
            />
            结尾停顿 1.5 秒
          </label>
        </div>
      </fieldset>
      {error && <p className="error">{error}</p>}
      {progress >= 0 && <progress value={progress} max={1} />}
      <div className="modal-actions">
        {progress >= 0 ? (
          <button onClick={() => ctrl.current?.abort()}>取消导出</button>
        ) : (
          <button className="primary" onClick={deliver}>
            <Download size={16} />
            导出动画
          </button>
        )}
      </div>
    </Modal>
  )
}
