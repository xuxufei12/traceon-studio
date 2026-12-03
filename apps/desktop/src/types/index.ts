export type Preset = 'precise' | 'balanced' | 'artistic'
export type Device = 'auto' | 'cpu' | 'mps' | 'cuda'
export type Precision = 'auto' | 'fp32' | 'fp16' | 'bf16' | 'int4' | 'int8'
export type ViewMode = 'vector' | 'split' | 'onion' | 'source'
export type Meta = {
  orig_width: number
  orig_height: number
  canvas_size: number
  pad_left: number
  pad_top: number
  content_width: number
  content_height: number
  has_alpha: boolean
}
export type Hardware = {
  os: string
  arch: string
  ram_gb: number
  cpu_cores: number
  gpu_name: string
  vram_gb: number
  recommended_device: string
  recommended_precision: string
  default_max_tokens: number
  warnings?: string[]
}
export type Probe = Hardware & { runtime_ready: boolean; data_dir: string; can_choose_dir: boolean }
export type Health = {
  device: string
  precision: string
  model_loaded: boolean
  memory_used_mb: number
  cpu_vision?: boolean
  local_video?: boolean
}
export type ModelStatus = {
  ready: boolean
  path: string
  default_path: string
  size_bytes: number
  cache_dir: string
  quant_cache_bytes: number
  missing_files: string[]
  download: DownloadProgress
}
export type DownloadProgress = {
  file: string
  percent: number
  speed_bps: number
  downloaded_bytes: number
  total_bytes: number
  done: boolean
  active: boolean
}
export type Metrics = { token_count: number; tokens_per_sec: number; elapsed_ms: number }
export type Project = {
  id: string
  name: string
  source: string
  raw: string
  meta: Meta | null
  crop: boolean
  strip: boolean
}
export type HistoryRow = { id: string; name: string; date: string; thumbnail: string }
export type HistoryItem = Project & HistoryRow
export type QueueItem = {
  id: string
  file: File
  name: string
  status: 'waiting' | 'running' | 'done' | 'cancelled' | 'error'
  svg?: string
  error?: string
}
export type AnimationOptions = {
  mode: 'reveal' | 'stroke'
  duration: number
  background: 'transparent' | 'white' | 'black' | 'checker'
  loop: boolean
  hold: boolean
}
export type Layer = {
  id: string
  name: string
  tag: string
  depth: number
  parent: string | null
  hidden: boolean
  background: boolean
}
export type ExportType = 'svg' | 'png' | 'pdf' | 'react' | 'vue' | 'uri'
