import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const win = process.platform === 'win32'
const mock = process.argv.includes('--dev-mock')
const preferred = join(
  root,
  mock ? '.venv' : 'data/runtime',
  win ? 'Scripts/python.exe' : 'bin/python',
)
const python =
  process.env.TRACEON_DEV_PYTHON || (existsSync(preferred) ? preferred : win ? 'python' : 'python3')
const uv = join(root, '.venv', win ? 'Scripts/uv.exe' : 'bin/uv')
const staged = spawnSync(
  python,
  [join(root, 'scripts/bundle-uv.py'), ...(existsSync(uv) ? ['--local-uv', uv] : [])],
  { stdio: 'inherit' },
)
if (staged.status !== 0) process.exit(staged.status || 1)
const cli = join(root, 'node_modules/@tauri-apps/cli/tauri.js')
const child = spawn(process.execPath, [cli, 'dev'], {
  cwd: join(root, 'apps/desktop'),
  stdio: 'inherit',
  env: {
    ...process.env,
    TRACEON_DEV_PYTHON: python,
    TRACEON_DATA_DIR: resolve(root, mock ? '.build/mock-data' : 'data'),
    TRACEON_DEV_MOCK: mock ? '1' : '0',
  },
})
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig))
child.on('exit', (code) => process.exit(code ?? 1))
