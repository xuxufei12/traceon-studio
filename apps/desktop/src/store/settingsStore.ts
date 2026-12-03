import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Device, Precision, Preset } from '../types'
export type Preferences = {
  theme: 'dark' | 'light'
  preset: Preset
  temperature: number | null
  device: Device
  precision: Precision
  offload: 'auto' | 'vision-cpu' | 'off'
  maxTokens: number
  idle: 0 | 5 | 10 | 30
  shortcut: string
  autoCopy: boolean
  closeToTray: boolean
}
const defaults: Preferences = {
  theme: 'dark',
  preset: 'precise',
  temperature: null,
  device: 'auto',
  precision: 'auto',
  offload: 'auto',
  maxTokens: 0,
  idle: 10,
  shortcut: /Mac/.test(navigator.platform) ? 'Super+Shift+V' : 'Alt+Shift+V',
  autoCopy: true,
  closeToTray: false,
}
export const useSettings = create<Preferences & { set: (patch: Partial<Preferences>) => void }>()(
  persist((set) => ({ ...defaults, set: (patch) => set(patch) }), {
    name: 'traceon.preferences.v1',
  }),
)
