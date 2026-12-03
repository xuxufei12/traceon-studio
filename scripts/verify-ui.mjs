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
  await page.getByText('测试模式', { exact: true }).waitFor()
  async function appearance(theme) {
    if ((await page.locator('html').getAttribute('data-theme')) !== theme)
      await button(theme === 'dark' ? '切换到深色模式' : '切换到浅色模式').click()
    await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme)
  }
  async function checkLayout(theme) {
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    const issues = await page.evaluate((theme) => {
      const issues = []
      const q = (sel) => document.querySelector(sel)
      const rect = (sel) => q(sel).getBoundingClientRect()
      const fits = (child, parent) =>
        child.left >= parent.left - 1 &&
        child.right <= parent.right + 1 &&
        child.top >= parent.top - 1 &&
        child.bottom <= parent.bottom + 1
      const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      if (
        document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight
      )
        issues.push('document overflow')
      for (const selector of [
        '.titlebar',
        '.title-leading',
        '.view-modes',
        '.header-actions',
        '.canvas-pane',
        '.panel',
        '.empty-art',
        '.sample-list',
        '.empty-actions',
        '.canvas-controls',
        '.streaming',
        '.panel-tabs',
        '.switch-group',
      ]) {
        for (const el of document.querySelectorAll(selector)) {
          if (!el.getClientRects().length) continue
          if (!fits(el.getBoundingClientRect(), viewport) || el.scrollWidth > el.clientWidth + 1)
            issues.push(selector + ' overflow')
        }
      }
      if (
        rect('.titlebar').height !== 52 ||
        rect('.canvas-pane').top !== 52 ||
        Math.abs(rect('.canvas-pane').bottom - innerHeight) > 1
      )
        issues.push('workspace geometry')
      if (
        rect('.title-leading .icon').right > rect('.view-modes').left ||
        rect('.view-modes').right > rect('.header-actions').left
      )
        issues.push('toolbar collision')
      const left = rect('.left'),
        right = rect('.right')
      if ((left.width && left.width !== 240) || (right.width && right.width !== 268))
        issues.push('panel width')
      const pane = q('.canvas-pane'),
        style = getComputedStyle(pane)
      if (!style.fontFamily.includes('SF Pro Text') || style.fontVariantNumeric !== 'tabular-nums')
        issues.push('workspace typography')
      if (
        style.backgroundColor !== (theme === 'dark' ? 'rgb(20, 20, 22)' : 'rgb(239, 239, 242)') ||
        style.backgroundImage !== 'none'
      )
        issues.push('canvas color')
      if (q('.zoom')) {
        const zoom = rect('.zoom'),
          canvas = rect('.canvas-pane')
        if (
          zoom.height !== 34 ||
          Math.abs(canvas.bottom - zoom.bottom - 18) > 1 ||
          Math.abs(zoom.left + zoom.width / 2 - canvas.left - canvas.width / 2) > 1
        )
          issues.push('floating zoom placement')
      } else if (q('.empty-art') && (q('.artboard') || q('.filter'))) issues.push('empty controls')
      return issues
    }, theme)
    assert.deepEqual(
      issues,
      [],
      theme + ' ' + JSON.stringify(page.viewportSize()) + ' ' + issues.join(', '),
    )
  }
  const sizes = [
    [1420, 880],
    [1280, 720],
    [1024, 768],
    [900, 620],
    [768, 620],
    [375, 667],
    [320, 568],
  ]
  for (const theme of ['dark', 'light']) {
    await appearance(theme)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await checkLayout(theme)
      if (width === 1420 || width === 900 || width === 375)
        await page.screenshot({ path: join(work, theme + '-empty-' + width + '.png') })
      if (width === 375) {
        await button('展开左侧栏').click()
        assert.ok(await button('历史').isVisible())
        await page.keyboard.press('Escape')
        await button('展开检查器').click()
        await checkLayout(theme)
        await button('收起检查器').click()
      }
    }
    await page.setViewportSize({ width: 1360, height: 820 })
  }
  await appearance('dark')
  await button('收起左侧栏').click()
  assert.equal(await page.locator('.left').isVisible(), false)
  await button('展开左侧栏').click()
  await button('生成').focus()
  await page.keyboard.press('End')
  assert.equal(await button('导出').getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Home')
  assert.equal(await button('生成').getAttribute('aria-pressed'), 'true')
  await button('均衡').click()
  assert.match(await page.locator('.preset-description').textContent(), /图标/)
  await page.locator('.advanced summary').click()
  assert.equal(await page.getByLabel('Temperature', { exact: true }).inputValue(), '0.3')
  await page.getByLabel('Temperature', { exact: true }).fill('0.65')
  await page.getByLabel('Max Tokens', { exact: true }).fill('8192')
  await page.getByLabel('Max Tokens', { exact: true }).press('Enter')
  await page.evaluate(() => {
    // CDP can omit the body of multipart requests containing image files.
    const send = window.fetch
    window.generationRequests = []
    window.fetch = (url, init) => {
      if (init?.body instanceof FormData && init.body.has('config'))
        window.generationRequests.push(JSON.parse(init.body.get('config')))
      return send(url, init)
    }
  })
  await page.locator('.advanced summary').click()
  const sample = join(root, 'apps/desktop/public/samples/ridge.png')
  await button('山脊日出').click()
  await page.locator('.artboard img').waitFor()
  const crop = page.getByRole('switch', { name: '自动裁切灰边' })
  assert.equal(await crop.isChecked(), true)
  await crop.click()
  assert.equal(await crop.isChecked(), false)
  await crop.click()
  assert.match(
    await page.locator('.artboard').evaluate((el) => getComputedStyle(el).backgroundImage),
    /conic-gradient/,
  )
  for (const theme of ['dark', 'light']) {
    await appearance(theme)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await checkLayout(theme)
    }
    await page.setViewportSize({ width: 1360, height: 820 })
    await button('放大').click()
    assert.equal(await page.locator('.zoom output').textContent(), '125%')
    await button('适应').click()
    await page.screenshot({ path: join(work, theme + '-artboard.png') })
  }
  await appearance('dark')
  console.log(
    'PASS both themes, seven viewport sizes, empty and loaded canvas, both sidebars and zoom',
  )
  await button('开始本地转矢量').click()
  await page.locator('.ink path').first().waitFor()
  await button('停止').click()
  await page.getByText('已保留部分绘制', { exact: true }).waitFor()
  const firstConfig = await page.evaluate(() => window.generationRequests[0])
  assert.equal(firstConfig.temperature, 0.65)
  assert.equal(firstConfig.max_new_tokens, 8192)
  await button('精准').click()
  await page.locator('.advanced summary').click()
  assert.equal(await page.getByLabel('Temperature', { exact: true }).inputValue(), '0')
  await button('恢复推荐值').click()
  await page.locator('.advanced summary').click()
  assert.ok((await page.locator('.ink path').count()) > 0)
  console.log('PASS streaming and cancellation')
  await button('开始本地转矢量').click()
  await page.locator('.ink text').waitFor()
  assert.equal(await page.evaluate(() => 'temperature' in window.generationRequests[1]), false)
  await page.waitForFunction(() => !document.querySelector('.streaming'))
  await button('拉帘').click()
  await page.getByLabel('对比比例').fill('63')
  assert.match(await page.locator('.ink').getAttribute('style'), /63%/)
  await button('叠底').click()
  await checkLayout('dark')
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
  await button('撤销').click()
  assert.notEqual(await page.locator('.ink text').textContent(), '校对完成')
  await button('重做').click()
  assert.equal(await page.locator('.ink text').textContent(), '校对完成')
  await button('复制 SVG').click()
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /校对完成/)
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
  await button('历史').click()
  await page.locator('.history-row').first().click()
  assert.match(await page.locator('.artboard').getAttribute('title'), /山脊日出/)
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
  for (const dpi of [1.25, 1.5, 2]) {
    const viewport = { width: 800, height: 600 }
    const overlay = await browser.newPage({ viewport, deviceScaleFactor: dpi })
    await overlay.addInitScript(
      ({ width, height }) => {
        window.__TAURI_INTERNALS__ = {
          invoke: async (command, args) => {
            if (command === 'snip_frame') {
              const pixels = document.createElement('canvas')
              pixels.width = width
              pixels.height = height
              return { src: pixels.toDataURL(), width, height }
            }
            if (command === 'finish_snip') window.croppedPixels = args
          },
        }
      },
      { width: viewport.width * dpi, height: viewport.height * dpi },
    )
    await overlay.goto('http://127.0.0.1:1420/?snip=1')
    await overlay.locator('.snip img').waitFor()
    await overlay.mouse.move(139, 87)
    await overlay.mouse.down()
    await overlay.mouse.move(31, 22)
    await overlay.mouse.up()
    await overlay.waitForFunction(() => !!window.croppedPixels)
    const x = Math.round(31 * dpi),
      y = Math.round(22 * dpi)
    assert.deepEqual(await overlay.evaluate(() => window.croppedPixels), {
      x,
      y,
      width: Math.round(139 * dpi) - x,
      height: Math.round(87 * dpi) - y,
    })
    await overlay.close()
  }
  console.log('PASS physical crop coordinates at 125%, 150%, and 200% simulated display scaling')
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
