import { invoke, isTauri } from '@tauri-apps/api/core'
import { save, open } from '@tauri-apps/plugin-dialog'
import type { HistoryItem, HistoryRow } from '../types'
export const desktop = isTauri()
type Session = { port: number; token: string }
let session: Session | undefined
export async function connect() {
  if (desktop) session = await invoke<Session>('start_sidecar')
  else if (
    import.meta.env.DEV &&
    import.meta.env.VITE_TRACEON_PORT &&
    import.meta.env.VITE_TRACEON_SESSION
  ) {
    session = {
      port: Number(import.meta.env.VITE_TRACEON_PORT),
      token: import.meta.env.VITE_TRACEON_SESSION,
    }
  } else throw new Error('请打开 TraceOn Studio 桌面程序以连接本机模型。')
  return session
}
async function request(path: string, init: RequestInit = {}) {
  const current = session || (await connect())
  const send = (s: Session) =>
    fetch('http://127.0.0.1:' + s.port + path, {
      ...init,
      headers: { ...init.headers, Authorization: 'Bearer ' + s.token },
      cache: 'no-store',
    })
  let response: Response
  try {
    response = await send(current)
  } catch (error) {
    if (init.signal?.aborted) throw error
    session = undefined
    if (!desktop || (init.method && init.method !== 'GET')) throw error
    response = await send(await connect())
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    if (response.status === 401) session = undefined
    throw new Error(
      typeof detail.detail === 'string' ? detail.detail : '本地请求失败 (' + response.status + ')',
    )
  }
  return response
}
export async function transcodeVideo(
  blob: Blob,
  target: 'webm' | 'mp4',
  signal: AbortSignal,
  maxDuration: number,
) {
  const form = new FormData()
  form.append('video', blob, 'frames')
  form.append('max_duration', String(maxDuration))
  const response = await request('/exports/video/' + target, { method: 'POST', body: form, signal })
  return response.blob()
}
export async function api<T>(path: string, data?: unknown): Promise<T> {
  return (
    await request(
      path,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          },
    )
  ).json()
}
export async function* events(
  path: string,
  body: BodyInit,
  signal?: AbortSignal,
): AsyncGenerator<{ event: string; data: any }> {
  const res = await request(path, {
    method: 'POST',
    body,
    signal,
    headers: typeof body === 'string' ? { 'Content-Type': 'application/json' } : {},
  })
  if (!res.body) throw new Error('本地服务没有返回事件流')
  const reader = res.body.getReader(),
    decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      let split: RegExpExecArray | null
      while ((split = /\r?\n\r?\n/.exec(buffer))) {
        const block = buffer.slice(0, split.index)
        buffer = buffer.slice(split.index + split[0].length)
        let event = 'message'
        const lines: string[] = []
        for (const l of block.split(/\r?\n/)) {
          if (l.startsWith('event:')) event = l.slice(6).trim()
          if (l.startsWith('data:')) lines.push(l.slice(5).trimStart())
        }
        if (lines.length) yield { event, data: JSON.parse(lines.join('\n')) }
      }
      if (done) break
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
export async function copy(text: string) {
  if (desktop) await invoke('copy_text', { text })
  else await navigator.clipboard.writeText(text)
}
export async function chooseFolder() {
  return desktop ? await open({ directory: true, multiple: false }) : null
}
export async function saveBlob(name: string, blob: Blob) {
  if (desktop) {
    const path = await save({ defaultPath: name })
    if (!path) return false
    await invoke('save_bytes', {
      path,
      bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
    })
  } else {
    const a = document.createElement('a'),
      url = URL.createObjectURL(blob)
    a.download = name
    a.href = url
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return true
}
export async function saveNative(name: string, svg: string, format: 'png' | 'pdf', scale: number) {
  if (!desktop) throw new Error('请在桌面程序中使用原生 PNG / PDF 导出。')
  const path = await save({
    defaultPath: name,
    filters: [{ name: format.toUpperCase(), extensions: [format] }],
  })
  if (path) await invoke('export_vector', { path, svg, format, scale })
  return !!path
}
const historyKey = 'traceon.preview.history'
function previewHistory(): HistoryItem[] {
  try {
    return JSON.parse(localStorage.getItem(historyKey) || '[]')
  } catch {
    return []
  }
}
export async function listHistory(): Promise<HistoryRow[]> {
  return desktop ? invoke('history_list') : previewHistory()
}
export async function getHistory(id: string): Promise<HistoryItem> {
  return desktop ? invoke('history_get', { id }) : previewHistory().find((h) => h.id === id)!
}
export async function saveHistory(entry: HistoryItem) {
  if (desktop) await invoke('history_save', { entry })
  else
    localStorage.setItem(
      historyKey,
      JSON.stringify([entry, ...previewHistory().filter((h) => h.id !== entry.id)].slice(0, 5)),
    )
}
export async function clearHistory() {
  if (desktop) await invoke('history_clear')
  else localStorage.removeItem(historyKey)
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const fileUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
export function bitmapBlob(url: string) {
  const split = url.indexOf(',')
  const type = url.slice(5, split).split(';')[0] || 'image/png'
  const bytes = Uint8Array.from(atob(url.slice(split + 1)), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type })
}
let lastThumbnail: { source: string; result: Promise<string> } | undefined
export function thumbnail(src: string) {
  if (lastThumbnail?.source === src) return lastThumbnail.result
  const result = renderThumbnail(src).catch((error) => {
    if (lastThumbnail?.result === result) lastThumbnail = undefined
    throw error
  })
  lastThumbnail = { source: src, result }
  return result
}
async function renderThumbnail(src: string) {
  if (!src) return ''
  const im = new Image()
  im.src = src
  await im.decode()
  const canvas = document.createElement('canvas'),
    s = Math.min(1, 144 / Math.max(im.width, im.height))
  canvas.width = Math.max(1, Math.round(im.width * s))
  canvas.height = Math.max(1, Math.round(im.height * s))
  canvas.getContext('2d')!.drawImage(im, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}
