import { useEffect, useState } from 'react'
import {
  Camera,
  CodeXml,
  Columns2,
  Copy,
  FolderOpen,
  Frame,
  Layers2,
  Minus,
  Moon,
  PanelLeft,
  PanelRight,
  Settings,
  Square,
  Sun,
  X,
} from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { desktop } from '../api/local'
import { beginSnip, report } from '../lib/workflow'
import { useApp } from '../store/appStore'
import { useCanvas } from '../store/canvasStore'
import { useSettings } from '../store/settingsStore'
import { SegmentedControl } from './SegmentedControl'

const modes = [
  { value: 'vector', label: '矢量', icon: Frame },
  { value: 'split', label: '拉帘', icon: Columns2 },
  { value: 'onion', label: '叠底', icon: Layers2 },
  { value: 'source', label: '源码', icon: CodeXml },
] as const
const mac = /Mac/.test(navigator.platform)

function WindowControls() {
  const [maximized, setMaximized] = useState(false)
  const win = getCurrentWindow()
  useEffect(() => {
    const current = getCurrentWindow()
    let live = true
    const sync = () =>
      void current
        .isMaximized()
        .then((value) => {
          if (live) setMaximized(value)
        })
        .catch(report)
    sync()
    const subscription = current.onResized(sync)
    return () => {
      live = false
      void subscription.then((unlisten) => unlisten()).catch(report)
    }
  }, [])
  return (
    <div className="window-controls" role="group" aria-label="窗口控制">
      <button aria-label="最小化" title="最小化" onClick={() => win.minimize().catch(report)}>
        <Minus />
      </button>
      <button
        aria-label={maximized ? '还原窗口' : '最大化'}
        title={maximized ? '还原窗口' : '最大化'}
        onClick={() => win.toggleMaximize().catch(report)}
      >
        {maximized ? <Copy /> : <Square />}
      </button>
      <button
        className="window-close"
        aria-label="关闭窗口"
        title="关闭窗口"
        onClick={() => win.close().catch(report)}
      >
        <X />
      </button>
    </div>
  )
}

type Props = {
  onImport: () => void
  leftOpen: boolean
  onToggleLeft: () => void
  compactInspector: boolean
  rightOpen: boolean
  onToggleRight: () => void
}
export function TitleBar({
  onImport,
  leftOpen,
  onToggleLeft,
  compactInspector,
  rightOpen,
  onToggleRight,
}: Props) {
  const { health, model, set } = useApp()
  const { theme, shortcut, set: setPrefs } = useSettings()
  const { mode, view, name } = useCanvas()
  const test = health?.device === 'mock'
  const ready = !!(health && model?.ready)
  const status = test ? '测试模式' : ready ? '本地就绪' : health ? '待配置模型' : '本地环境'
  const device =
    health && !test
      ? [
          health.device.toUpperCase(),
          health.precision.toUpperCase(),
          health.cpu_vision && 'CPU 视觉编码',
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
  const tooltip = [status, device, '管理本地环境与模型'].filter(Boolean).join(' · ')
  const themeLabel = theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'
  return (
    <header className={'titlebar' + (desktop && mac ? ' mac-titlebar' : '')} data-tauri-drag-region>
      <div className="title-leading" data-tauri-drag-region>
        <div className="brand" title={name || 'TraceOn Studio'} data-tauri-drag-region>
          <svg viewBox="0 0 100 100" aria-hidden="true" className="app-mark">
            <path
              fill="currentColor"
              d="m15 43 26-24h44L72 33H47L29 50z M42 40h27L40 80H22z M69 47h16L61 80H45z"
            />
          </svg>
          <b>TraceOn</b>
        </div>
        <button
          className="icon"
          aria-label={leftOpen ? '收起左侧栏' : '展开左侧栏'}
          title={leftOpen ? '收起左侧栏' : '展开左侧栏'}
          aria-expanded={leftOpen}
          aria-controls="left-sidebar"
          onClick={onToggleLeft}
        >
          <PanelLeft size={17} />
        </button>
      </div>
      <SegmentedControl
        label="画布视图模式"
        className="view-modes"
        options={modes}
        value={mode}
        onChange={view}
      />
      <div className="header-actions" data-tauri-drag-region>
        <button
          className="icon"
          aria-label="截图"
          title={'截图转矢量 · ' + shortcut}
          onClick={beginSnip}
        >
          <Camera size={17} />
        </button>
        <button
          className="icon"
          aria-label="导入图片"
          title={'导入图片 · ' + (mac ? '⌘O' : 'Ctrl+O')}
          onClick={onImport}
        >
          <FolderOpen size={17} />
        </button>
        <button
          className="hardware-pill"
          aria-label={tooltip}
          title={tooltip}
          onClick={() => set({ dialog: health ? 'models' : 'setup' })}
        >
          <i
            className={'signal ' + (test || (health && !ready) ? 'warning' : ready ? 'ready' : '')}
          />
          <span>{status}</span>
        </button>
        <button
          className="icon"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={() => setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button
          className="icon"
          aria-label="设置"
          title="设置"
          onClick={() => set({ dialog: 'settings' })}
        >
          <Settings size={17} />
        </button>
        {compactInspector && (
          <button
            className="icon"
            aria-label={rightOpen ? '收起检查器' : '展开检查器'}
            title={rightOpen ? '收起检查器' : '展开检查器'}
            aria-expanded={rightOpen}
            aria-controls="right-inspector"
            onClick={onToggleRight}
          >
            <PanelRight size={17} />
          </button>
        )}
        {desktop && !mac && <WindowControls />}
      </div>
    </header>
  )
}
