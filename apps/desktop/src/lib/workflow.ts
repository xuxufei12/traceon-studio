import { invoke } from '@tauri-apps/api/core'
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification'
import {
  api,
  bitmapBlob,
  connect,
  copy,
  desktop,
  errorText,
  events,
  fileUrl,
  getHistory,
  saveHistory,
  thumbnail,
} from '../api/local'
import { useApp } from '../store/appStore'
import { useCanvas } from '../store/canvasStore'
import { useBatch } from '../store/batchStore'
import { useSettings } from '../store/settingsStore'
import type { Hardware, Health, Meta, ModelStatus, Probe, Project } from '../types'
import { identify } from './svgInspector'
import { buildRenderablePartialSvg, safeSvg } from './svgStreamParser'
import { markBackground, optimized, postProcess } from './svgPostProcess'
export const notify = (notice: string) => useApp.getState().set({ notice })
export const report = (e: unknown) => notify(errorText(e))
export const beginSnip = () => {
  if (desktop) void invoke('begin_snip', { hideMain: true }).catch(report)
  else notify('请在桌面程序中使用截图转矢量。')
}
export async function refresh() {
  const [hardware, health, model] = await Promise.all([
    api<Hardware>('/hardware'),
    api<Health>('/health'),
    api<ModelStatus>('/models/status'),
  ])
  useApp.getState().set({ hardware, health, model })
}
export async function initialize() {
  const a = useApp.getState()
  if (desktop) {
    useSettings.getState().set({ closeToTray: await invoke<boolean>('get_close_to_tray') })
    const probe = await invoke<Probe>('probe_runtime')
    a.set({ probe })
    if (!probe.runtime_ready) {
      a.set({ dialog: 'setup' })
      return
    }
  } else if (!import.meta.env.VITE_TRACEON_PORT) return
  await connect()
  await refresh()
  await api('/settings', { idle_minutes: useSettings.getState().idle })
  const state = useApp.getState()
  if (!state.model?.ready && state.health?.device !== 'mock') a.set({ dialog: 'setup' })
}
export async function release() {
  await api('/models/unload', {})
  await refresh()
  notify('模型已卸载，下次绘制时会自动载入。')
}
export async function importFiles(input: File[], auto = false) {
  if (useApp.getState().busy) {
    useBatch.getState().add(input)
    useApp.getState().set({ left: 'batch' })
    return
  }
  const files = input.filter(
    (f) =>
      f.size <= 48 * 1024 ** 2 &&
      (/^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp|gif|tiff?|svg)$/i.test(f.name)),
  )
  if (files.length !== input.length) notify('已跳过无法识别或大于 48 MB 的文件。')
  if (!files.length) return
  if (files.length > 1) {
    useBatch.getState().add(files)
    useApp.getState().set({ left: 'batch' })
    return
  }
  const project = await fromFile(files[0])
  useCanvas.getState().open(project)
  useApp.getState().set({ partial: '', repaired: false })
  if (auto && !project.raw) await generate(project, true)
}
async function fromFile(file: File): Promise<Project> {
  const p: Project = {
    id: crypto.randomUUID(),
    name: file.name,
    source: '',
    raw: '',
    meta: null,
    crop: true,
    strip: false,
  }
  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    const safe = safeSvg(await file.text())
    if (!safe) throw new Error('无法解析该 SVG 文件')
    p.raw = identify(markBackground(safe, null))
  } else p.source = await fileUrl(file)
  return p
}
export async function openHistory(id: string) {
  if (useApp.getState().busy) return
  const entry = await getHistory(id)
  const safe = safeSvg(entry.raw)
  if (!safe) throw new Error('历史 SVG 无法读取')
  useCanvas.getState().open({ ...entry, raw: identify(safe) })
  useApp.getState().set({ partial: '', repaired: false })
}
export async function stop() {
  const a = useApp.getState()
  if (a.taskId)
    await api('/generate/' + a.taskId + '/cancel', {}).catch((e) => {
      if (useApp.getState().busy) report(e)
    })
}
export async function generate(
  project: Project = useCanvas.getState(),
  snip = false,
): Promise<{ svg: string; cancelled: boolean }> {
  const a = useApp.getState(),
    prefs = useSettings.getState()
  if (a.busy) throw new Error('请等待当前绘制完成。')
  if (!a.model?.ready && a.health?.device !== 'mock') {
    a.set({ dialog: 'setup' })
    throw new Error('请先在本地向导中配置模型。')
  }
  if (!project.source) throw new Error('请先导入一张位图。')
  const taskId = crypto.randomUUID()
  a.set({
    busy: true,
    partial: '',
    taskId,
    repaired: false,
    stage: '准备图片',
    metrics: { token_count: 0, tokens_per_sec: 0, elapsed_ms: 0 },
  })
  let meta: Meta | null = null,
    raw = '',
    last = 0,
    finished = false
  try {
    const form = new FormData(),
      blob = bitmapBlob(project.source)
    form.append('image', blob, project.name)
    form.append(
      'config',
      JSON.stringify({
        task_id: taskId,
        preset: prefs.preset,
        temperature: prefs.temperature ?? undefined,
        max_new_tokens: prefs.maxTokens || a.hardware?.default_max_tokens || 30000,
        device: prefs.device,
        precision: prefs.precision,
        offload: prefs.offload,
      }),
    )
    for await (const { event, data } of events('/generate', form)) {
      if (event === 'meta') {
        meta = data.preprocess
        useCanvas.setState({ meta, strip: !!meta?.has_alpha })
      }
      if (event === 'status') {
        if (data.reset) {
          raw = ''
          a.set({ partial: '' })
        }
        a.set({ stage: data.message })
      }
      if (event === 'token') {
        raw += data.chunk
        if (performance.now() - last >= 120) {
          const partial = buildRenderablePartialSvg(raw)
          a.set({
            partial: partial ? postProcess(partial, meta, useCanvas.getState().crop, false) : '',
            metrics: {
              token_count: data.token_count,
              tokens_per_sec: data.tokens_per_sec,
              elapsed_ms: data.elapsed_ms,
            },
          })
          last = performance.now()
        }
      }
      if (event === 'error') throw new Error(data.message + ' ' + data.suggestion)
      if (event === 'complete' || event === 'cancelled') {
        const cancelled = event === 'cancelled'
        const result = buildRenderablePartialSvg(data.raw_svg || data.partial_svg || raw)
        const c = useCanvas.getState()
        const edited = result ? identify(markBackground(result, meta)) : ''
        c.open({ ...project, raw: edited, meta, crop: c.crop, strip: c.strip })
        a.set({
          repaired: cancelled || data.repaired,
          metrics: {
            ...useApp.getState().metrics,
            token_count: data.token_count,
            elapsed_ms: data.elapsed_ms ?? useApp.getState().metrics.elapsed_ms,
          },
        })
        const svg = edited ? postProcess(edited, meta, c.crop, c.strip) : ''
        if (edited) {
          try {
            await saveHistory({
              ...project,
              raw: edited,
              meta,
              crop: c.crop,
              strip: c.strip,
              date: new Date().toISOString(),
              thumbnail: await thumbnail(project.source),
            })
          } catch (e) {
            report(e)
          }
        }
        if (snip && !cancelled && svg && prefs.autoCopy) {
          await copy(optimized(svg))
          notify('矢量已复制，可以粘贴到设计软件。')
          if (
            desktop &&
            ((await isPermissionGranted()) || (await requestPermission()) === 'granted')
          )
            sendNotification({
              title: 'TraceOn Studio',
              body: '矢量已就绪，可直接粘贴到设计软件。',
            })
        } else if (cancelled)
          notify(edited ? '已停止，已保留完成的图层。' : '已停止，尚未生成完整图层。')
        finished = true
        return { svg, cancelled }
      }
    }
    throw new Error('本机服务提前断开，可重试这张图片。')
  } finally {
    a.set({ busy: false, partial: '', taskId: '', stage: '' })
    if (!finished && raw) {
      const partial = buildRenderablePartialSvg(raw)
      if (partial) {
        useCanvas
          .getState()
          .open({ ...project, raw: identify(markBackground(partial, meta)), meta })
        a.set({ repaired: true })
      }
    }
    void api<Health>('/health')
      .then((health) => a.set({ health }))
      .catch(() => {})
  }
}
let batchActive = false,
  stopAfterCurrent = false
export async function pauseBatch() {
  stopAfterCurrent = true
  await stop()
}
export async function runBatch() {
  if (batchActive || useApp.getState().busy) return
  if (!useApp.getState().model?.ready && useApp.getState().health?.device !== 'mock') {
    useApp.getState().set({ dialog: 'setup' })
    return
  }
  batchActive = true
  stopAfterCurrent = false
  try {
    while (!stopAfterCurrent) {
      const item = useBatch.getState().items.find((i) => i.status === 'waiting')
      if (!item) break
      const update = useBatch.getState().update
      update(item.id, { status: 'running' })
      try {
        const p = await fromFile(item.file)
        useCanvas.getState().open(p)
        const { svg, cancelled } = p.raw ? { svg: p.raw, cancelled: false } : await generate(p)
        update(item.id, { status: cancelled ? 'cancelled' : 'done', svg })
        if (cancelled) break
      } catch (e) {
        update(item.id, { status: 'error', error: errorText(e) })
      }
    }
  } finally {
    batchActive = false
  }
}
