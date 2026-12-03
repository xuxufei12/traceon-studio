import { useEffect, useMemo, useRef, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { X } from 'lucide-react'
import { TitleBar } from './components/TitleBar'
import { LeftSidebar } from './components/LeftSidebar'
import { RightInspector } from './components/RightInspector'
import { CanvasViewport } from './components/CanvasViewport'
import { AnimationModal } from './components/AnimationModal'
import { SettingsModal } from './components/SettingsModal'
import { ModelManagerModal } from './components/ModelManagerModal'
import { LocalSetupWizard } from './components/LocalSetupWizard'
import { useApp } from './store/appStore'
import { useCanvas } from './store/canvasStore'
import { useBatch } from './store/batchStore'
import { api, bitmapBlob, desktop, saveHistory, thumbnail } from './api/local'
import { importFiles, initialize, report } from './lib/workflow'
import { postProcess } from './lib/svgPostProcess'
import { geometry, parseSvg } from './lib/svgStreamParser'
import type { Health } from './types'

function useNarrowerThan(width: number) {
  const query = useMemo(() => window.matchMedia('(max-width: ' + width + 'px)'), [width])
  const [matches, setMatches] = useState(query.matches)
  useEffect(() => {
    const update = () => setMatches(query.matches)
    query.addEventListener('change', update)
    update()
    return () => query.removeEventListener('change', update)
  }, [query])
  return matches
}

export default function App() {
  const a = useApp(),
    c = useCanvas(),
    input = useRef<HTMLInputElement>(null)
  const compactLeft = useNarrowerThan(899),
    compactRight = useNarrowerThan(699)
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null)
  const leftOpen = compactLeft ? drawer === 'left' : !leftCollapsed
  const rightOpen = !compactRight || drawer === 'right'
  const overlayOpen = (compactLeft && drawer === 'left') || (compactRight && drawer === 'right')
  useEffect(() => {
    setDrawer(null)
  }, [compactLeft, compactRight])
  useEffect(() => {
    if (!overlayOpen) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useApp.getState().dialog) setDrawer(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [overlayOpen])
  useEffect(() => {
    document.title = c.name ? c.name + ' · TraceOn Studio' : 'TraceOn Studio'
  }, [c.name])
  useEffect(() => {
    void initialize().catch((e) => {
      report(e)
      if (desktop) useApp.getState().set({ dialog: 'setup' })
    })
    if (!desktop) return
    const subs = [
      listen<string>('snip-image', async ({ payload }) => {
        try {
          const blob = bitmapBlob(payload)
          await importFiles(
            [new File([blob], '截图-' + Date.now() + '.png', { type: 'image/png' })],
            true,
          )
        } catch (e) {
          report(e)
        }
      }),
      listen<string>('studio-error', (e) => report(e.payload)),
    ]
    return () => {
      for (const p of subs) void p.then((f) => f())
    }
  }, [])
  useEffect(() => {
    if (!a.health) return
    const t = setInterval(() => {
      void api<Health>('/health')
        .then((health) => useApp.getState().set({ health }))
        .catch(report)
    }, 15000)
    return () => clearInterval(t)
  }, [!!a.health])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        input.current?.click()
        return
      }
      if (
        (e.target as Element).closest('input,textarea,select,[contenteditable]') ||
        useApp.getState().busy ||
        useApp.getState().dialog
      )
        return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        const st = useCanvas.getState()
        if (e.shiftKey) st.redo()
        else st.undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        useCanvas.getState().redo()
      }
    }
    const paste = (e: ClipboardEvent) => {
      if ((e.target as Element).closest('input,textarea') || useApp.getState().dialog) return
      const files = Array.from(e.clipboardData?.files || [])
      if (files.length) {
        e.preventDefault()
        void importFiles(files).catch(report)
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('paste', paste)
    }
  }, [])
  useEffect(() => {
    if (!c.raw || !c.id || a.busy) return
    let current = true
    const t = setTimeout(() => {
      void thumbnail(c.source)
        .then((tn) => {
          if (!current) return
          return saveHistory({
            id: c.id,
            name: c.name,
            source: c.source,
            raw: c.raw,
            meta: c.meta,
            crop: c.crop,
            strip: c.strip,
            date: new Date().toISOString(),
            thumbnail: tn,
          })
        })
        .catch(report)
    }, 650)
    return () => {
      current = false
      clearTimeout(t)
    }
  }, [c.id, c.name, c.raw, c.meta, c.source, c.crop, c.strip, a.busy])
  useEffect(() => {
    if (!a.notice) return
    const t = setTimeout(() => useApp.getState().set({ notice: '' }), 8000)
    return () => clearTimeout(t)
  }, [a.notice])
  const svg = useMemo(
    () => (a.busy ? a.partial : postProcess(c.raw, c.meta, c.crop, c.strip)),
    [a.busy, a.partial, c.raw, c.meta, c.crop, c.strip],
  )
  const count = useMemo(() => (svg ? parseSvg(svg).querySelectorAll(geometry).length : 0), [svg])
  const add = (files: File[]) => {
    if (useApp.getState().left === 'batch') {
      useBatch.getState().add(files)
      return
    }
    void importFiles(files).catch(report)
  }
  return (
    <main
      className="studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (e.dataTransfer.files.length) add(Array.from(e.dataTransfer.files))
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*,.tif,.tiff"
        multiple
        hidden
        onChange={(e) => {
          add(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      <TitleBar
        onImport={() => input.current?.click()}
        leftOpen={leftOpen}
        onToggleLeft={() =>
          compactLeft ? setDrawer(leftOpen ? null : 'left') : setLeftCollapsed(!leftCollapsed)
        }
        compactInspector={compactRight}
        rightOpen={rightOpen}
        onToggleRight={() => setDrawer(rightOpen ? null : 'right')}
      />
      <div className="workarea" data-left-open={leftOpen} data-right-open={rightOpen}>
        <LeftSidebar onImport={() => input.current?.click()} />
        <CanvasViewport svg={svg} count={count} onImport={() => input.current?.click()} />
        <RightInspector svg={svg} />
        {overlayOpen && (
          <button className="drawer-scrim" aria-label="收起侧栏" onClick={() => setDrawer(null)} />
        )}
      </div>
      {a.dialog === 'setup' && <LocalSetupWizard />}
      {a.dialog === 'models' && <ModelManagerModal />}
      {a.dialog === 'settings' && <SettingsModal />}
      {a.dialog === 'animation' && svg && <AnimationModal svg={svg} name={c.name} />}
      {a.notice && (
        <div className="toast" role="status">
          {a.notice}
          <button onClick={() => a.set({ notice: '' })} aria-label="关闭提示">
            <X size={14} />
          </button>
        </div>
      )}
    </main>
  )
}
