import { create } from 'zustand'
import type { QueueItem } from '../types'
type Batch = {
  items: QueueItem[]
  add: (files: File[]) => void
  update: (id: string, patch: Partial<QueueItem>) => void
  clear: () => void
}
export const useBatch = create<Batch>((set) => ({
  items: [],
  add: (files) =>
    set((s) => ({
      items: [
        ...s.items,
        ...files.map((file) => ({
          id: crypto.randomUUID(),
          file,
          name: file.name,
          status: 'waiting' as const,
        })),
      ],
    })),
  update: (id, patch) =>
    set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) })),
  clear: () => set((s) => ({ items: s.items.filter((i) => i.status === 'running') })),
}))
