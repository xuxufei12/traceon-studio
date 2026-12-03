import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'

const root = fileURLToPath(new URL('../', import.meta.url)),
  work = join(root, '.build', 'ui-' + Date.now())
await mkdir(work, { recursive: true })
const which = join(
  root,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
)
const python = process.env.TRACEON_DEV_PYTHON || (existsSync(which) ? which : 'python')
const token = randomUUID()
const mock = spawn(
  python,
  ['-u', join(root, 'sidecar/server.py'), '--dev-mock', '--parent', String(process.pid)],
  {
    env: { ...process.env, TRACEON_DATA_DIR: work, TRACEON_SESSION: token, PYTHONUTF8: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
let vite, browser
async function ready(url) {
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('Vite did not become ready')
}
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Sidecar startup timed out')), 30000)
    mock.stdout.on('data', (data) => {
      const m = /READY port=(\d+)/.exec(String(data))
      if (m) {
        clearTimeout(timer)
        resolve(m[1])
      }
    })
    mock.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error('Sidecar exited ' + code))
    })
    mock.on('error', reject)
  })
  vite = spawn(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'],
    {
      cwd: join(root, 'apps/desktop'),
      stdio: 'inherit',
      env: { ...process.env, VITE_TRACEON_PORT: port, VITE_TRACEON_SESSION: token },
    },
  )
  await ready('http://127.0.0.1:1420')
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    ...(process.env.TRACEON_BROWSER ? { executablePath: process.env.TRACEON_BROWSER } : {}),
  })
  const ctx = await browser.newContext({
    viewport: { width: 1360, height: 820 },
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await ctx.newPage(),
    errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('http://127.0.0.1:1420')
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.getByText('开发测试引擎', { exact: true }).waitFor()
  await page.screenshot({ path: join(work, 'workspace.png') })
  const sample = join(root, 'apps/desktop/public/samples/ridge.png')
  await page.locator('input[type=file]').setInputFiles(sample)
  await button('开始本地转矢量').click()
  await page.locator('.ink path').first().waitFor()
  await button('停止').click()
  await page.getByText('已保留部分绘制', { exact: true }).waitFor()
  assert.ok((await page.locator('.ink path').count()) > 0)
  console.log('PASS streaming and cancellation')
  await button('开始本地转矢量').click()
  await page.locator('.ink text').waitFor()
  await page.waitForFunction(() => !document.querySelector('.streaming'))
  await button('拉帘').click()
  await page.getByLabel('对比比例').fill('63')
  assert.match(await page.locator('.ink').getAttribute('style'), /63%/)
  await button('叠底').click()
  await button('源码').click()
  await page.locator('.cm-content').waitFor()
  await button('矢量').click()
  await page.locator('.ink text').click()
  assert.equal(await page.locator('.layer-row.selected').count(), 1)
  const layer = page.locator('.layer-row.selected')
  await layer.getByTitle('隐藏图层').click()
  assert.match(await page.locator('.ink text').getAttribute('style'), /none/)
  await layer.getByTitle('显示图层').click()
  await button('文字').click()
  await page.getByLabel('文字内容').fill('校对完成')
  assert.equal(await page.locator('.ink text').textContent(), '校对完成')
  await button('配色').click()
  await page.getByLabel('替换颜色 #337088').fill('#ac4422')
  assert.equal(await page.locator('.ink path').first().getAttribute('stroke'), '#ac4422')
  await button('导出').click()
  async function download(trigger, name) {
    const wait = page.waitForEvent('download', { timeout: 120000 })
    await trigger()
    const result = await wait
    const file = join(work, name)
    await result.saveAs(file)
    return readFile(file)
  }
  const output = await download(() => button('导出文件').click(), 'edited.svg')
  assert.match(output.toString(), /校对完成/)
  await page.getByLabel('交付格式').selectOption('react')
  await button('复制代码').click()
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /SVGProps/)
  console.log('PASS comparison, layers, text, palette, svg and TSX')
  await button('逐笔动画').click()
  await page.getByLabel('绘制方式').selectOption('stroke')
  await page.getByLabel('绘制时长').selectOption('3')
  const animated = await download(() => button('导出动画').click(), 'animated.svg')
  assert.match(animated.toString(), /@keyframes/)
  await page.getByLabel('文件格式').selectOption('gif')
  const gif = await download(() => button('导出动画').click(), 'drawing.gif')
  assert.match(gif.subarray(0, 6).toString(), /GIF8/)
  for (const fmt of ['webm', 'mp4']) {
    if (await page.locator('option[value="' + fmt + '"]').isDisabled()) continue
    await page.getByLabel('文件格式').selectOption(fmt)
    const video = await download(() => button('导出动画').click(), 'drawing.' + fmt)
    assert.ok(video.length > 1000)
    console.log('PASS ' + fmt, video.length)
  }
  await page.getByRole('dialog').getByLabel('关闭', { exact: true }).click()
  await button('批量').click()
  await page
    .locator('input[type=file]')
    .setInputFiles([sample, join(root, 'apps/desktop/public/samples/tide.png')])
  await button('开始队列').click()
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.queue-row small').length === 2 &&
      [...document.querySelectorAll('.queue-row small')].every((n) => n.textContent === '已完成'),
  )
  console.log('PASS batch, animated SVG and GIF')
  assert.deepEqual(errors, [])
  console.log('Artifacts:', work)
} finally {
  await browser?.close()
  for (const child of [vite, mock])
    if (child && child.exitCode === null) {
      const ended = once(child, 'exit')
      child.kill()
      await ended
    }
}
