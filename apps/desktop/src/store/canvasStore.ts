import { create } from 'zustand'
import type { Project, ViewMode } from '../types'
import { parseSvg, serialize } from '../lib/svgStreamParser'
const empty: Project = {
  id: '',
  name: '',
  source: '',
  raw: '',
  meta: null,
  crop: true,
  strip: false,
}
type State = Project & {
  selected: string
  mode: ViewMode
  past: string[]
  future: string[]
  editGroup: { key: string; at: number; raw: string } | null
  open: (p: Project) => void
  select: (id: string) => void
  view: (m: ViewMode) => void
  setFlags: (p: Partial<Pick<Project, 'crop' | 'strip'>>) => void
  edit: (fn: (root: SVGSVGElement) => void, group?: string, baseline?: string) => void
  endEdit: () => void
  undo: () => void
  redo: () => void
}
export const useCanvas = create<State>((set, get) => ({
  ...empty,
  selected: '',
  mode: 'vector',
  past: [],
  future: [],
  editGroup: null,
  endEdit: () => set({ editGroup: null }),
  open: (p) => set({ ...p, selected: '', past: [], future: [], editGroup: null }),
  select: (selected) => set({ selected }),
  view: (mode) => set({ mode }),
  setFlags: (p) => set(p),
  edit: (fn, group, baseline) => {
    const s = get()
    if (!s.raw) return
    const doc = parseSvg(baseline ?? s.raw)
    fn(doc)
    const raw = serialize(doc)
    if (raw === s.raw) return
    const at = performance.now()
    const merge =
      group && s.editGroup?.key === group && s.editGroup.raw === s.raw && at - s.editGroup.at <= 500
    set({
      raw,
      past: merge ? s.past : [...s.past, s.raw].slice(-50),
      future: [],
      editGroup: group ? { key: group, at, raw } : null,
    })
  },
  undo: () => {
    const s = get()
    if (s.past.length)
      set({
        raw: s.past.at(-1)!,
        past: s.past.slice(0, -1),
        future: [s.raw, ...s.future],
        editGroup: null,
      })
  },
  redo: () => {
    const s = get()
    if (s.future.length)
      set({
        raw: s.future[0],
        past: [...s.past, s.raw],
        future: s.future.slice(1),
        editGroup: null,
      })
  },
}))
