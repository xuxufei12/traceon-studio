# TraceOn Studio

把截图或位图在自己的电脑上重绘为可编辑的 SVG。TraceOn Studio 使用百度 Unlimited-SVG、Tauri 2、React 19 和 Python 3.12。图片、推理、编辑、剪贴板和导出均在本机完成。应用采用 MIT 协议。

## 下载 Windows x64 版

普通安装可直接下载 1.0.0 的 Windows x64 安装程序。便携版需要解压整个目录，再打开 `TraceOn Studio.exe`。[下载安装程序（EXE）](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/TraceOn-Studio-1.0.0-windows-x64-setup.exe) · [便携 ZIP](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/TraceOn-Studio-1.0.0-windows-x64-portable.zip) · [MSI](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/TraceOn-Studio-1.0.0-windows-x64.msi) · [最新发行版](https://github.com/xuxufei12/traceon-studio/releases/latest)

代码签名证书正在申请，1.0.0 的 Windows 发行文件目前未签名。Windows 或浏览器可能显示 SmartScreen 提示，是否打开由使用者确认。下载后可用 PowerShell 的 `Get-FileHash -Algorithm SHA256 -LiteralPath "下载的文件名"` 与同名文件的校验值核对。[1.0.0 校验清单](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/SHA256SUMS.txt) · [本次 Defender 扫描记录](docs/验收记录.md#公开下载与扫描) · [微软的 SmartScreen 说明](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation)

关闭主窗口会默认退出程序并释放模型。需要后台截图时，在设置中打开 **关闭窗口时最小化到托盘**。再次打开程序会聚焦现有窗口，托盘菜单也可以完全退出。[Windows 实测记录](docs/验收记录.md)

### 用 Codex 或其他智能体下载

把仓库链接发给智能体时，可以这样写。

> 请从 https://github.com/xuxufei12/traceon-studio 下载最新版 Windows x64 安装包，核对 SHA-256，然后告诉我文件保存在哪里。

GitHub 提供无需登录的发行信息 JSON。在 `assets` 数组中，普通安装包名称以 `-windows-x64-setup.exe` 结尾，便携版以 `-windows-x64-portable.zip` 结尾。使用对应附件的 `browser_download_url` 下载，将本地文件的 SHA-256 与 `digest` 比对。两者一致后即可告知保存位置，由用户打开文件。[读取最新发行信息（JSON）](https://api.github.com/repos/xuxufei12/traceon-studio/releases/latest)

## 首次使用

1. 在 Windows 运行安装程序，或解压便携包并打开 `TraceOn Studio.exe`。本次发行提供 Windows x64 下载。macOS 开发者可从源码为 Apple Silicon 或 Intel Mac 构建 DMG，详见下文“开发与验证”。
2. 启动图形向导查看硬件档位。初始化前可选空间充足的数据目录。点击 **一键初始化运行时**，应用会用内置 uv 安装 Python 和本机适用的 PyTorch。可选官方、清华或阿里云镜像。
3. 从 ModelScope 或 Hugging Face 下载约 6.7 GB 的模型，或导入含有官方权重的本地目录。下载中断后自动从断点重试，最多五次。Windows 检出的 CRLF 文本也可验证。模型目录需要可写，以便备份并应用设备补丁。量化直接读取原始分片。模型管理可查看并清理旧版本的量化缓存。
4. 配置完成后可断网使用。完全隔离的电脑可以先在同平台、相同路径准备应用数据与运行时，再离线导入权重。**仅有模型文件时仍需先准备运行环境。**

## 本机推理档位

| 硬件 | 默认策略 |
| --- | --- |
| NVIDIA 上报 ≥11.5 GiB | CUDA 原生 BF16，较早的显卡使用 FP16 |
| NVIDIA 上报 ≥9.5 且 <11.5 GiB | CUDA INT8，显存不足时依次尝试 CUDA INT4、CPU 视觉编码与 CUDA INT4 解码、纯 CPU |
| NVIDIA 上报 <9.5 GiB | CUDA INT4（NF4），显存不足时使用 CPU 视觉编码与 CUDA INT4 解码，自动设备模式可继续回退纯 CPU |
| Apple Silicon，约 16 GB 及以上 | MPS，macOS 14+ 优先 BF16，按支持情况回退 FP16 |
| Apple Silicon，8 GB | MPS FP16，默认 12000 tokens，建议关闭其他大内存应用 |
| 无 CUDA / Intel Mac | CPU 多线程，FP32 或节省内存的 BF16 |

在 **设置 → 显存策略** 可固定 CPU 视觉编码与 GPU 4-bit 解码。长文本和复杂图形会显著增加耗时与内存。模型默认空闲 10 分钟自动卸载。点顶栏的 **本地就绪 → 释放内存** 可以立即卸载。Windows NVIDIA 默认使用 PyTorch 2.6.0 / cu126。Intel Mac 的兼容分支使用 PyTorch 2.2.2、torchvision 0.17.2 与 NumPy 1.x。官方 PyTorch 2.6 的 macOS 二进制面向 Apple Silicon。[PyTorch 2.6 文件](https://pypi.org/project/torch/2.6.0/#files) · [Intel Mac 兼容文件](https://pypi.org/project/torch/2.2.2/#files)

## 工作台

- 点顶栏的日月图标切换深浅外观，点应用名称旁的图标收放左侧栏。工作台会记住外观选择。
- 导入或拖放单张图，在右侧选择精准、均衡或艺术预设。展开 **高级参数** 可调整 Temperature 与 Max Tokens，留空 Token 上限会使用本机推荐值。绘制期间，画布顶部显示生成速度和图元数，可以停止并保留已完成部分。
- Windows 按 **Alt+Shift+V**，macOS 按 **Cmd+Shift+V** 框选当前屏幕。macOS 首次需在系统设置允许屏幕录制。可在设置中更改快捷键或关闭自动复制。
- 在矢量、拉帘、半透明叠底和 XML 源码间切换。滚轮缩放，空格拖动或鼠标中键平移。可逆切换灰边裁切和底板移除。
- 点击画布或图层树选中图元。双击图层名称重命名，拖到行首尾调整顺序，拖到组行中部移入该组。支持 50 步撤销和重做。
- 在文字面板校正文本、位置、字号、颜色和字体，在配色面板全局替换填充和描边。
- 导出优化 SVG、1/2/4/8 倍 PNG、矢量 PDF，或复制 React、Vue 组件和 Data URI。动画可选逐层渐显或路径描边，导出动态 SVG、GIF、WebM、MP4。视频优先使用系统 WebView 编码器，缺少目标编码器时会通过私有运行时中的 FFmpeg 在本机转换。复制 SVG 写入纯文本，保留原始 XML。
- 多选图片进入顺序批量队列。已完成和已停止的可用结果可一起导出到文件夹。重名文件自动编号。历史保存在本机，可重新打开或清空。

## 目录管理

| 目录 | 用途 |
| --- | --- |
| `apps/desktop/src` | React 工作台、画布与 SVG 工具 |
| `apps/desktop/src-tauri` | Rust 桌面外壳、截图、原生导出、运行时管理 |
| `sidecar` | 仅监听回环的 REST/SSE 服务、推理引擎与测试 |
| `scripts` | 开发启动、资源打包、测试与本地示例图构建 |
| `docs` | 原始规格和验收记录 |
| `release` | 当前电脑的发行文件、安装包及校验清单 |
| `data` | 项目快捷方式使用的解释器、运行时、模型、历史和缓存 |
| `.build`、`.venv`、`node_modules` | 独立开发工具、编译缓存、测试产物与依赖 |

普通安装版默认在 Windows 的 `%LOCALAPPDATA%/TraceOnStudio` 或 macOS 的 `~/Library/Application Support/TraceOnStudio` 下保存 `runtime/`、`models/baidu--Unlimited-SVG/`、`cache/`、`history/` 和设置。模型管理支持选择其他磁盘，迁移会校验新副本后切换绑定并保留原目录。安装包仅随附 uv、桌面程序和 Sidecar 源码。

Windows 便携版默认使用可执行文件旁的 `data/`。已配置的本机开发工作区可用顶层的 **启动 TraceOn Studio** 快捷方式打开项目数据，也可通过 `--data-dir` 显式指定绝对路径。开发调试时可以在 `traceon-portable.flag` 中填写一行 `relative=../../data`。

## 开发与验证

准备 Node.js 22+、Python 3.12、稳定版 Rust，以及 Windows 的 MSVC C++ 工具与 Windows SDK，或 macOS 的 Xcode Command Line Tools。仓库锁定 npm 和 Cargo 依赖。

```shell
npm ci
python -m venv .venv
```

激活项目虚拟环境（Windows PowerShell 执行 `.\.venv\Scripts\Activate.ps1`，macOS 执行 `source .venv/bin/activate`），然后运行以下命令。

```shell
python -m pip install -r sidecar/requirements-test.txt uv==0.13.12
npm run dev:mock
```

正式推理开发可用 `npm run dev`。开发脚本会暂存对应平台的 uv 和服务源码，由 Rust 启动、探活并回收动态端口的 Sidecar。GPU 权重不进入安装包。`--dev-mock` 和 `TRACEON_DEV_MOCK=1` 仅供显式开发或测试。发行版启动器会清除模拟开关。

```shell
python -m pytest -q sidecar/tests
npm run typecheck
npm test
npm run test:ui
npm run build
python scripts/bundle-uv.py
cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run desktop:build
```

浏览器端到端测试使用本机 Chrome，可用 `TRACEON_BROWSER` 指定 Chromium 可执行文件。`TRACEON_DEV_PYTHON` 可指定测试解释器。构建脚本可通过 `--local-uv` 复用本机同平台的 uv。GitHub Actions 定义了 Windows x64、macOS arm64、macOS x64 构建矩阵。源代码、示例图和权重清单均可离线读取。[本地模型上游](https://huggingface.co/baidu/Unlimited-SVG) · [ModelScope 镜像](https://modelscope.cn/models/baidu/Unlimited-SVG)

## English

TraceOn Studio is an MIT-licensed native desktop workspace for turning bitmap images and screen selections into editable SVGs with Baidu Unlimited-SVG. Inference runs locally. Setup installs a private Python environment with the bundled uv executable. Choose ModelScope, Hugging Face or an existing verified model directory. After setup, importing, inference, editing and exporting work offline.

**Quick start.** Download the Windows x64 setup executable, MSI or portable ZIP. Extract the entire portable ZIP before launching the application. Follow the setup wizard to install the private runtime and download or import the model. Pick a bitmap sample, then click the generation button. Use Alt+Shift+V on Windows or Cmd+Shift+V on macOS for screen selections. Closing the window exits by default. Enable close-to-tray in Settings to keep the service available in the background. [Download the latest release](https://github.com/xuxufei12/traceon-studio/releases/latest)

**Hardware.** NVIDIA systems start on CUDA. Low-memory GPUs use decoder-only NF4, with a hybrid CPU vision / GPU decoder mode for memory pressure. Apple Silicon uses MPS. CPU inference uses physical cores. The desktop exposes device, precision, token limit and idle unloading controls. The pinned Intel Mac fallback uses the last applicable CPython 3.12 x86-64 PyTorch wheel.

**Editing and export.** Streamed generation supports cancellation and partial SVG recovery. Compare the original and vector using a split slider or an opacity overlay, inspect XML, change the layer order, correct text and recolor the palette. Export optimized SVG, transparent PNG, vector PDF, TSX, Vue, animated SVG, GIF and system-supported video formats. Batch jobs run sequentially.

**Building.** Use the commands above for the Python tests, TypeScript checks, Vitest, browser acceptance suite and native builds. The model loader uses local files, a fixed official manifest and an idempotent device patch. A per-launch secret protects the loopback service. The only network-dependent product operations are explicitly initiated environment setup and weight downloads. See the acceptance record for measured Windows GPU and hybrid runs and for platform checks still requiring native hardware.
