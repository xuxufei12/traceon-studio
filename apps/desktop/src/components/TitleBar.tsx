import { Camera, FolderOpen, Settings2, Cpu, MemoryStick } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { useApp } from '../store/appStore'
import { useSettings } from '../store/settingsStore'
import { release, report } from '../lib/workflow'
export function TitleBar({ onImport }: { onImport: () => void }) {
  const { health, probe, set, busy } = useApp(),
    shortcut = useSettings((s) => s.shortcut)
  return (
    <header className="titlebar">
      <div className="brand">
        <svg width="35" height="35" viewBox="0 0 100 100" aria-hidden="true">
          <path fill="#a4e5df" d="m8 43 28-27h51L73 30H43L23 51z" />
          <path fill="#70c8de" d="M38 38h29L36 84H17z" />
          <path fill="#f5ba71" d="M70 47h18L61 84H44z" />
        </svg>
        <b>
          TraceOn <span>Studio</span>
        </b>
      </div>
      <div className="header-actions">
        <button onClick={() => invoke('begin_snip').catch(report)} title={shortcut}>
          <Camera size={16} />
          截图转矢量 <kbd>{shortcut.replace('Super', '⌘').replace('Shift', '⇧')}</kbd>
        </button>
        <button onClick={onImport}>
          <FolderOpen size={16} />
          导入图片
        </button>
      </div>
      <div className="hardware">
        <button
          title="本机环境与模型管理"
          onClick={() => set({ dialog: health ? 'models' : 'setup' })}
        >
          <i className={health ? 'signal on' : 'signal'} />
          <Cpu size={14} />
          {health
            ? health.device.toUpperCase() + ' / ' + health.precision.toUpperCase()
            : probe?.runtime_ready
              ? '连接本机'
              : '本地环境'}
        </button>
        {health?.cpu_vision && <small>CPU 视觉</small>}
        {health && (
          <button
            className="release"
            disabled={busy}
            onClick={() => release().catch(report)}
            title={'释放内存 · ' + Math.round(health.memory_used_mb) + ' MB'}
          >
            <MemoryStick size={16} />
            <small>{Math.round(health.memory_used_mb)} MB</small>
          </button>
        )}
      </div>
      <button
        className="icon"
        onClick={() => set({ dialog: 'settings' })}
        title="设置"
        aria-label="设置"
      >
        <Settings2 size={18} />
      </button>
    </header>
  )
}
