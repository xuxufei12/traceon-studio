import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import type { AnimationOptions } from '../types'
import { cleanSvg } from './svgPostProcess'
import { parseSvg, serialize, NS, geometry } from './svgStreamParser'
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const percent = (v: number) => (v * 100).toFixed(5) + '%'
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
type Step = {
  el: SVGElement
  pen: SVGElement | null
  length: number
  start: number
  end: number
  opacity: number
}
export function createAnimation(svg: string, opt: AnimationOptions) {
  const root = parseSvg(cleanSvg(svg))
  const bounds = (root.getAttribute('viewBox') || '').split(/[ ,]+/).map(Number)
  const [x, y, w, h] =
    bounds.length === 4
      ? bounds
      : [
          0,
          0,
          parseFloat(root.getAttribute('width') || '512'),
          parseFloat(root.getAttribute('height') || '512'),
        ]
  root.setAttribute('viewBox', [x, y, w, h].join(' '))
  root.setAttribute('width', String(w))
  root.setAttribute('height', String(h))
  const drawing = Array.from(root.querySelectorAll<SVGElement>(geometry)).filter(
    (e) => !e.closest('defs,mask,clipPath,pattern,marker,symbol'),
  )
  const total = opt.duration + (opt.hold ? 1.5 : 0)
  if (opt.background !== 'transparent') {
    const bg = document.createElementNS(NS, 'rect')
    Object.entries({ x, y, width: w, height: h }).forEach(([k, v]) => bg.setAttribute(k, String(v)))
    bg.setAttribute('fill', opt.background)
    root.prepend(bg)
    if (opt.background === 'checker') {
      const id = 'traceon-check-' + crypto.randomUUID()
      const defs = document.createElementNS(NS, 'defs'),
        pattern = document.createElementNS(NS, 'pattern')
      pattern.id = id
      pattern.setAttribute('patternUnits', 'userSpaceOnUse')
      pattern.setAttribute('width', '24')
      pattern.setAttribute('height', '24')
      const tile = document.createElementNS(NS, 'path')
      tile.setAttribute('d', 'M0 0h12v12H0z M12 12h12v12H12z')
      tile.setAttribute('fill', '#d4d8da')
      const plain = document.createElementNS(NS, 'rect')
      plain.setAttribute('width', '24')
      plain.setAttribute('height', '24')
      plain.setAttribute('fill', '#fff')
      pattern.append(plain, tile)
      defs.append(pattern)
      root.prepend(defs)
      bg.setAttribute('fill', 'url(#' + id + ')')
    }
  }
  const win = Math.min(
    opt.duration,
    Math.max((opt.duration / Math.max(drawing.length, 1)) * 1.6, opt.duration * 0.065),
  )
  const steps: Step[] = drawing.map((el, i) => {
    const start = drawing.length <= 1 ? 0 : (i / (drawing.length - 1)) * (opt.duration - win)
    let pen: SVGElement | null = null,
      length = 1
    if (opt.mode === 'stroke' && el.localName !== 'text') {
      try {
        length = Math.max(1, (el as SVGGeometryElement).getTotalLength())
      } catch {
        /* pathLength normalizes unsupported geometry. */
      }
      pen = el.cloneNode(true) as SVGElement
      pen.removeAttribute('id')
      const stroke = el.style.stroke || el.getAttribute('stroke')
      const fill = el.style.fill || el.getAttribute('fill')
      pen.style.fill = 'none'
      pen.style.stroke =
        stroke && stroke !== 'none' ? stroke : fill && fill !== 'none' ? fill : 'currentColor'
      pen.style.strokeWidth =
        el.style.strokeWidth || el.getAttribute('stroke-width') || String(Math.max(w, h) / 500)
      pen.setAttribute('pathLength', String(length))
      pen.style.strokeDasharray = String(length)
      el.parentNode!.insertBefore(pen, el)
    }
    const opacity = parseFloat(el.style.opacity || el.getAttribute('opacity') || '1')
    return {
      el,
      pen,
      length,
      start,
      end: start + win,
      opacity: Number.isFinite(opacity) ? opacity : 1,
    }
  })
  function frame(time: number) {
    for (const { el, pen, length, start, end, opacity } of steps) {
      const p = clamp((time - start) / (end - start))
      el.style.opacity = String(opacity * (pen ? clamp((p - 0.65) / 0.35) : p))
      if (pen) {
        pen.style.strokeDashoffset = String(length * (1 - clamp(p / 0.8)))
        pen.style.opacity = String(p === 0 ? 0 : opacity * (1 - clamp((p - 0.8) / 0.2)))
      }
    }
    return serialize(root)
  }
  function animated() {
    const css: string[] = []
    const anim = (n: SVGElement, name: string, keys: string) => {
      css.push('@keyframes ' + name + '{' + keys + '}')
      n.style.animation = name + ' ' + total + 's linear ' + (opt.loop ? 'infinite' : '1') + ' both'
    }
    steps.forEach(({ el, pen, length, start, end, opacity }, i) => {
      const s = start / total,
        e = end / total,
        mid = (start + (end - start) * 0.65) / total
      anim(
        el,
        'traceFill' + i,
        '0%,' +
          percent(pen ? mid : s) +
          '{opacity:0}' +
          percent(e) +
          ',100%{opacity:' +
          opacity +
          '}',
      )
      if (pen)
        anim(
          pen,
          'tracePen' + i,
          '0%,' +
            percent(s) +
            '{stroke-dashoffset:' +
            length +
            ';opacity:0}' +
            percent(s + (e - s) * 0.02) +
            '{opacity:' +
            opacity +
            '}' +
            percent(s + (e - s) * 0.8) +
            '{stroke-dashoffset:0;opacity:' +
            opacity +
            '}' +
            percent(e) +
            ',100%{stroke-dashoffset:0;opacity:0}',
        )
    })
    const style = document.createElementNS(NS, 'style')
    style.textContent = css.join('\n')
    root.prepend(style)
    const result = serialize(root)
    style.remove()
    for (const { el, pen } of steps) {
      el.style.removeProperty('animation')
      pen?.style.removeProperty('animation')
    }
    return result
  }
  return { frame, animated, total, width: w, height: h, count: steps.length }
}
export const svgUri = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
export function videoMime(format: 'mp4' | 'webm') {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return ''
  return (
    (format === 'mp4'
      ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4']
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    ).find((v) => MediaRecorder.isTypeSupported(v)) || ''
  )
}
export async function exportAnimation(
  svg: string,
  opt: AnimationOptions,
  format: 'gif' | 'webm' | 'mp4',
  progress: (n: number) => void,
  signal: AbortSignal,
  transcode?: (
    blob: Blob,
    target: 'webm' | 'mp4',
    signal: AbortSignal,
    maxDuration: number,
  ) => Promise<Blob>,
) {
  const a = createAnimation(svg, opt)
  const limit = format === 'gif' ? 640 : 1920,
    maxHeight = format === 'gif' ? 640 : 1080
  const scale = Math.min(limit / a.width, maxHeight / a.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(2, 2 * Math.round((a.width * scale) / 2))
  canvas.height = Math.max(2, 2 * Math.round((a.height * scale) / 2))
  const ctx = canvas.getContext('2d', { willReadFrequently: format === 'gif' })!
  const fps = format === 'gif' ? 15 : 30,
    frames = Math.ceil(a.total * fps)
  const encoder = format === 'gif' ? GIFEncoder() : null
  let recorder: MediaRecorder | undefined,
    stream: MediaStream | undefined,
    finished: Promise<Blob> | undefined
  if (!encoder) {
    const mime =
      videoMime(format as 'webm' | 'mp4') ||
      (transcode && videoMime(format === 'mp4' ? 'webm' : 'mp4'))
    if (!mime)
      throw new Error('当前系统 WebView 未提供这种视频编码器，请选择另一种视频格式或 GIF。')
    const manual =
      typeof CanvasCaptureMediaStreamTrack !== 'undefined' &&
      typeof CanvasCaptureMediaStreamTrack.prototype.requestFrame === 'function'
    stream = canvas.captureStream(manual ? 0 : fps)
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 7_000_000 })
    const parts: BlobPart[] = []
    finished = new Promise((resolve, reject) => {
      recorder!.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      recorder!.onstop = () => resolve(new Blob(parts, { type: mime }))
      recorder!.onerror = () => reject(new Error('系统视频编码失败'))
    })
  }
  try {
    const interval = 1000 / fps
    let nextDue = 0
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      // If preparing the next SVG is slow, hold the recorder's clock. Never
      // submit several late frames back-to-back to catch up with wall time.
      let pausedAt: number | undefined
      const pause = () => {
        if (recorder?.state === 'recording') {
          recorder.pause()
          pausedAt = performance.now()
        }
      }
      const timer =
        i && recorder ? setTimeout(pause, Math.max(0, nextDue - performance.now())) : undefined
      const img = new Image()
      try {
        img.src = svgUri(a.frame(i === frames - 1 ? a.total : i / fps))
        await img.decode()
      } finally {
        clearTimeout(timer)
      }
      signal.throwIfAborted()
      if (recorder) {
        if (i === 0) recorder.start()
        else if (pausedAt !== undefined) {
          recorder.resume()
          nextDue += performance.now() - pausedAt
        } else await sleep(Math.max(0, nextDue - performance.now()))
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      if (encoder) {
        const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        const colors = quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: true })
        const transparentIndex = colors.findIndex((c) => c[3] === 0)
        encoder.writeFrame(applyPalette(rgba, colors, 'rgba4444'), canvas.width, canvas.height, {
          palette: colors,
          delay: 1000 / fps,
          transparent: transparentIndex >= 0,
          transparentIndex: Math.max(0, transparentIndex),
          dispose: 2,
          repeat: opt.loop ? 0 : -1,
        })
        if (i % 3 === 0) await sleep(0)
      } else {
        const track = stream!.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
        track.requestFrame?.()
        const submitted = performance.now()
        // Keep the target cadence across ordinary Windows timer jitter. After a
        // long stall, allow at least half a frame before the next submission.
        nextDue =
          i === 0 ? submitted + interval : Math.max(nextDue + interval, submitted + interval / 2)
      }
      progress((i + 1) / frames)
    }
    if (encoder) {
      encoder.finish()
      return new Blob([new Uint8Array(encoder.bytes()).buffer], { type: 'image/gif' })
    }
    await sleep(Math.max(0, nextDue - performance.now()))
    signal.throwIfAborted()
    recorder!.stop()
    const result = await finished!
    if (transcode && format !== 'gif' && !result.type.startsWith('video/' + format))
      return transcode(result, format, signal, Math.min(30, Math.ceil(opt.duration + 1.5 + 4)))
    return result
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    stream?.getTracks().forEach((t) => t.stop())
  }
}
