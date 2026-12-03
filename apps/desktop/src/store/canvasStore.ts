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
  open: (p: Project) => void
  select: (id: string) => void
  view: (m: ViewMode) => void
  setFlags: (p: Partial<Pick<Project, 'crop' | 'strip'>>) => void
  edit: (fn: (root: SVGSVGElement) => void) => void
  undo: () => void
  redo: () => void
}
export const useCanvas = create<State>((set, get) => ({
  ...empty,
  selected: '',
  mode: 'vector',
  past: [],
  future: [],
  open: (p) => set({ ...p, selected: '', past: [], future: [] }),
  select: (selected) => set({ selected }),
  view: (mode) => set({ mode }),
  setFlags: (p) => set(p),
  edit: (fn) => {
    const s = get()
    if (!s.raw) return
    const doc = parseSvg(s.raw)
    fn(doc)
    const raw = serialize(doc)
    if (raw !== s.raw) set({ raw, past: [...s.past, s.raw].slice(-50), future: [] })
  },
  undo: () => {
    const s = get()
    if (s.past.length)
      set({ raw: s.past.at(-1)!, past: s.past.slice(0, -1), future: [s.raw, ...s.future] })
  },
  redo: () => {
    const s = get()
    if (s.future.length)
      set({ raw: s.future[0], past: [...s.past, s.raw], future: s.future.slice(1) })
  },
}))
