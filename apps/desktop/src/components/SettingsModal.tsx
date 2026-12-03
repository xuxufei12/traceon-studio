import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useSettings, type Preferences } from '../store/settingsStore'
import { useApp } from '../store/appStore'
import { api, desktop, errorText } from '../api/local'
import { Modal } from './Modal'
export function SettingsModal() {
  const s = useSettings(),
    a = useApp(),
    [v, setV] = useState<Preferences>({ ...s }),
    [error, setError] = useState('')
  const change = (p: Partial<Preferences>) => setV((prev) => ({ ...prev, ...p }))
  async function save() {
    try {
      if (
        v.maxTokens !== 0 &&
        (!Number.isInteger(v.maxTokens) || v.maxTokens < 4096 || v.maxTokens > 30000)
      )
        throw new Error('Token 上限须为 4096–30000，或填 0 使用推荐值。')
      if (a.health) await api('/settings', { idle_minutes: v.idle })
      if (desktop && v.shortcut !== s.shortcut)
        await invoke('set_shortcut', { shortcut: v.shortcut })
      if (desktop) await invoke('set_close_to_tray', { enabled: v.closeToTray })
      s.set(v)
      a.set({ dialog: null })
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <Modal title="工作台设置" close={() => a.set({ dialog: null })}>
      <div className="settings-grid">
        <label className="field">
          外观
          <select
            value={v.theme}
            onChange={(e) => change({ theme: e.target.value as Preferences['theme'] })}
          >
            <option value="dark">深色</option>
            <option value="light">浅色</option>
          </select>
        </label>
        <label className="field">
          空闲后释放模型
          <select
            value={v.idle}
            onChange={(e) => change({ idle: +e.target.value as Preferences['idle'] })}
          >
            {[5, 10, 30, 0].map((n) => (
              <option key={n} value={n}>
                {n ? n + ' 分钟' : '永不'}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          推理设备
          <select
            value={v.device}
            onChange={(e) => change({ device: e.target.value as Preferences['device'] })}
          >
            {['auto', 'cuda', 'mps', 'cpu'].map((d) => (
              <option key={d} value={d}>
                {d === 'auto' ? '自动推荐' : d.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          精度 / 量化
          <select
            value={v.precision}
            onChange={(e) => change({ precision: e.target.value as Preferences['precision'] })}
          >
            {['auto', 'bf16', 'fp16', 'fp32', 'int4', 'int8'].map((d) => (
              <option key={d} value={d}>
                {d === 'auto' ? '自动推荐' : d.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        显存策略
        <select
          value={v.offload}
          onChange={(e) => change({ offload: e.target.value as Preferences['offload'] })}
        >
          <option value="auto">GPU 优先，显存不足时启用 CPU</option>
          <option value="vision-cpu">CPU 编码图像 + GPU 4-bit 解码</option>
          <option value="off">仅使用选定设备</option>
        </select>
      </label>
      <label className="field">
        生成 Token 上限（0 = 本机推荐值）
        <input
          type="number"
          value={v.maxTokens}
          min="0"
          max="30000"
          onChange={(e) => change({ maxTokens: +e.target.value })}
        />
      </label>
      <label className="field">
        全局截图快捷键
        <input value={v.shortcut} onChange={(e) => change({ shortcut: e.target.value })} />
      </label>
      <label className="toggle-row">
        截图绘制后自动复制
        <input
          type="checkbox"
          role="switch"
          checked={v.autoCopy}
          onChange={(e) => change({ autoCopy: e.target.checked })}
        />
      </label>
      {desktop && (
        <label className="toggle-row">
          关闭窗口时最小化到托盘
          <input
            type="checkbox"
            role="switch"
            checked={v.closeToTray}
            onChange={(e) => change({ closeToTray: e.target.checked })}
          />
        </label>
      )}
      {a.hardware?.warnings?.map((w) => (
        <p key={w} className="hint">
          {w}
        </p>
      ))}
      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        {desktop && (
          <button onClick={() => invoke('quit_app').catch((e) => setError(errorText(e)))}>
            退出应用
          </button>
        )}
        <button onClick={() => a.set({ dialog: a.health ? 'models' : 'setup' })}>
          本地环境与模型
        </button>
        <button className="primary" onClick={save}>
          保存设置
        </button>
      </div>
    </Modal>
  )
}
