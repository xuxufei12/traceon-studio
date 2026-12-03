import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { ShieldCheck, Cpu, Check, ArrowRight } from 'lucide-react'
import { useApp } from '../store/appStore'
import { api, chooseFolder, connect, desktop, errorText } from '../api/local'
import { refresh } from '../lib/workflow'
import { Modal } from './Modal'
import { ModelControls } from './ModelManagerModal'
import type { Probe } from '../types'
export function LocalSetupWizard() {
  const { probe, health, model, hardware, set } = useApp(),
    [working, setWorking] = useState(false),
    [mirror, setMirror] = useState('default')
  const [step, setStep] = useState(0),
    [logs, setLogs] = useState<string[]>([]),
    [error, setError] = useState('')
  useEffect(() => {
    if (!desktop) return
    const un = listen<{ step: number; line: string }>('runtime-log', ({ payload }) => {
      setStep(payload.step)
      setLogs((prev) => [...prev.slice(-40), payload.line])
    })
    return () => {
      void un.then((f) => f())
    }
  }, [])
  const hw = hardware || probe
  async function install() {
    setWorking(true)
    setError('')
    try {
      await invoke('install_runtime', { mirror })
      set({ probe: await invoke<Probe>('probe_runtime') })
      await connect()
      await refresh()
      await api('/settings', { idle_minutes: 10 })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setWorking(false)
    }
  }
  return (
    <Modal title="本地环境向导" close={() => set({ dialog: null })} locked={working}>
      <div className="privacy">
        <ShieldCheck size={22} />
        <div>
          <b>100% 本机离线运行</b>
          <small>图片始终留在当前电脑。首次配置会下载运行时与权重。</small>
        </div>
      </div>
      <section className="wizard-step">
        <h3>
          <i>1</i>硬件自检
        </h3>
        {hw ? (
          <div className="hardware-box">
            <Cpu size={22} />
            <span>
              <b>{hw.gpu_name || hw.arch}</b>
              <small>
                {hw.ram_gb.toFixed(1)} GB 内存
                {hw.vram_gb > 0 ? ' · ' + hw.vram_gb.toFixed(2) + ' GiB 显存' : ''} · 推荐{' '}
                {hw.recommended_device.toUpperCase()} / {hw.recommended_precision.toUpperCase()}
              </small>
            </span>
          </div>
        ) : (
          <p className="hint">
            {desktop ? '正在读取本机硬件…' : '请使用桌面程序配置本机推理环境。'}
          </p>
        )}
      </section>
      <section className="wizard-step">
        <h3>
          <i>2</i>安装独立运行时 {health && <Check size={16} />}
        </h3>
        {health ? (
          <small>Python 3.12 · 本地服务已就绪</small>
        ) : (
          <>
            <label className="field">
              软件包镜像
              <select value={mirror} disabled={working} onChange={(e) => setMirror(e.target.value)}>
                <option value="default">PyPI 官方源</option>
                <option value="tsinghua">清华大学镜像</option>
                <option value="aliyun">阿里云镜像</option>
              </select>
            </label>
            <button className="primary" disabled={working || !desktop} onClick={install}>
              一键初始化运行时
            </button>
          </>
        )}
        {probe && <p className="path">数据目录　{probe.data_dir}</p>}
        {probe?.can_choose_dir && (
          <button
            disabled={working}
            onClick={async () => {
              try {
                const path = await chooseFolder()
                if (path) set({ probe: await invoke<Probe>('set_data_directory', { path }) })
              } catch (e) {
                setError(errorText(e))
              }
            }}
          >
            更改数据目录
          </button>
        )}
        {logs.length > 0 && (
          <>
            <progress max={3} value={step} />
            <pre className="log">{logs.slice(-6).join('\n')}</pre>
          </>
        )}
      </section>
      <section className="wizard-step">
        <h3>
          <i>3</i>准备模型权重 {model?.ready && <Check size={16} />}
        </h3>
        {health ? (
          <ModelControls onBusy={setWorking} />
        ) : (
          <small>运行时就绪后，可下载权重或导入已有目录。</small>
        )}
      </section>
      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        <button disabled={working} onClick={() => set({ dialog: null })}>
          {model?.ready ? '进入工作台' : '先查看工作台'}
          <ArrowRight size={14} />
        </button>
      </div>
    </Modal>
  )
}
