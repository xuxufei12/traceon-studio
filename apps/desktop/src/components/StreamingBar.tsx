import { Square, Activity, RotateCw } from 'lucide-react'
import { useApp } from '../store/appStore'
import { generate, report, stop } from '../lib/workflow'
export function StreamingBar({ count }: { count: number }) {
  const { busy, stage, metrics, repaired } = useApp()
  if (!busy && !repaired) return null
  return (
    <div className="streaming" role="status">
      <Activity size={16} />
      <span>{busy ? stage : '已保留部分绘制'}</span>
      <small>
        {metrics.tokens_per_sec.toFixed(1)} tok/s · {metrics.token_count} tokens · {count} 图元
      </small>
      <button
        onClick={() => {
          if (busy) void stop()
          else void generate().catch(report)
        }}
      >
        {busy ? <Square size={13} /> : <RotateCw size={13} />} {busy ? '停止' : '重试'}
      </button>
    </div>
  )
}
