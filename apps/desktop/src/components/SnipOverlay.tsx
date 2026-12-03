import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
type P = { x: number; y: number }
export function SnipOverlay() {
  const [frame, setFrame] = useState<{ src: string; width: number; height: number } | null>(null),
    [start, setStart] = useState<P | null>(null),
    [end, setEnd] = useState<P | null>(null),
    [error, setError] = useState('')
  useEffect(() => {
    void invoke<NonNullable<typeof frame>>('snip_frame')
      .then(setFrame)
      .catch((e) => setError(String(e)))
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void invoke('cancel_snip')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const bounds = (a: P, b: P) => ({
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  })
  const r = start && end ? bounds(start, end) : null
  return (
    <main
      className="snip"
      onPointerDown={(e) => {
        if (e.button === 0) {
          setStart({ x: e.clientX, y: e.clientY })
          setEnd({ x: e.clientX, y: e.clientY })
          e.currentTarget.setPointerCapture(e.pointerId)
        }
      }}
      onPointerMove={(e) => {
        if (start) setEnd({ x: e.clientX, y: e.clientY })
      }}
      onPointerUp={(e) => {
        if (!start || !frame) return
        const rect = e.currentTarget.getBoundingClientRect()
        const b = bounds(start, { x: e.clientX, y: e.clientY }),
          sx = frame.width / rect.width,
          sy = frame.height / rect.height
        if (b.width < 2 || b.height < 2) {
          void invoke('cancel_snip')
          return
        }
        const x = Math.max(0, Math.round((b.left - rect.left) * sx))
        const y = Math.max(0, Math.round((b.top - rect.top) * sy))
        void invoke('finish_snip', {
          x,
          y,
          width: Math.max(
            0,
            Math.min(frame.width, Math.round((b.left + b.width - rect.left) * sx)) - x,
          ),
          height: Math.max(
            0,
            Math.min(frame.height, Math.round((b.top + b.height - rect.top) * sy)) - y,
          ),
        }).catch((e) => setError(String(e)))
        setStart(null)
      }}
    >
      {frame && <img src={frame.src} alt="屏幕截图" draggable={false} />}
      <div className={r ? 'snip-clear' : 'snip-dim'} />
      {r && (
        <div className="snip-box" style={r}>
          <span>
            {Math.round((r.width * (frame?.width || innerWidth)) / innerWidth)} ×{' '}
            {Math.round((r.height * (frame?.height || innerHeight)) / innerHeight)} px
          </span>
        </div>
      )}
      <p>{error || '拖动框选屏幕区域，Esc 取消'}</p>
    </main>
  )
}
