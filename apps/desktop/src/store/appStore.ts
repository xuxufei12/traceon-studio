import { create } from 'zustand'
import type { Metrics, Hardware, Health, Probe, ModelStatus } from '../types'
export type DialogName = 'setup' | 'models' | 'settings' | 'animation' | null
type AppData = {
  probe: Probe | null
  hardware: Hardware | null
  health: Health | null
  model: ModelStatus | null
  dialog: DialogName
  busy: boolean
  stage: string
  metrics: Metrics
  notice: string
  taskId: string
  partial: string
  repaired: boolean
  left: 'layers' | 'batch' | 'history'
}
const initial: AppData = {
  probe: null,
  hardware: null,
  health: null,
  model: null,
  dialog: null,
  busy: false,
  stage: '',
  metrics: { token_count: 0, tokens_per_sec: 0, elapsed_ms: 0 },
  notice: '',
  taskId: '',
  partial: '',
  repaired: false,
  left: 'layers',
}
export const useApp = create<AppData & { set: (p: Partial<AppData>) => void }>((set) => ({
  ...initial,
  set: (p) => set(p),
}))
