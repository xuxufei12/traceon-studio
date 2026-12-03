export const samples = [
  { id: 'ridge', name: '山脊日出', kind: '扁平插画' },
  { id: 'tide', name: '潮汐曲线', kind: 'UI 卡片' },
  { id: 'flow', name: '双轨流程', kind: '流程图' },
]
export async function loadSample(id: string, name: string) {
  const response = await fetch('/samples/' + id + '.png')
  if (!response.ok) throw new Error('本地示例读取失败')
  return new File([await response.blob()], name + '.png', { type: 'image/png' })
}
