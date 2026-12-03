import { Square, RotateCw } from 'lucide-react'
import { useApp } from '../store/appStore'
import { generate, report, stop } from '../lib/workflow'
export function StreamingBar({ count }: { count: number }) {
  const { busy, stage, metrics, repaired } = useApp()
  if (!busy && !repaired) return null
  return (
    <div className="streaming glass" role="group" aria-label="生成进度" data-running={busy}>
      <i className="stream-dot" aria-hidden="true" />
      <span className="stream-stage" role="status" title={stage}>
        {busy ? stage : '已保留部分绘制'}
      </span>
      <span className="stream-value" title={'已生成 ' + metrics.token_count + ' tokens'}>
        {metrics.tokens_per_sec.toFixed(1)} <small>Tokens/s</small>
      </span>
      <span className="stream-value" title="已生成图元">
        {count} <small>图元</small>
      </span>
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
