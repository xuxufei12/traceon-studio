<div align="center">

<img src="apps/desktop/src-tauri/icons/128x128@2x.png" width="76" height="76" alt="TraceOn Studio" />

# TraceOn Studio

**把任意位图与屏幕截图，在自己的电脑上离线重绘为分层、可编辑的矢量 SVG。**

[![License: MIT](https://img.shields.io/badge/License-MIT-0A84FF.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64%20%7C%20macOS-1D1D1F.svg)](#-立即下载)
[![Model](https://img.shields.io/badge/Model-Baidu%20Unlimited--SVG-30D158.svg)](https://github.com/baidu/Unlimited-SVG)
[![Offline](https://img.shields.io/badge/Privacy-100%25%20%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF-5856D6.svg)](#-核心功能)

[立即下载](#-立即下载) · [核心功能](#-核心功能) · [适用场景](#-适用场景) · [三步上手](#-三步上手) · [English](#english)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/verification/workspace-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/verification/workspace-light.png" />
  <img src="docs/verification/workspace-dark.png" alt="TraceOn Studio 工作台界面" width="100%" />
</picture>

<sub>简约原生工作台，支持深色 / 浅色外观自由切换</sub>

</div>

---

## 为什么是 TraceOn Studio？

传统位图描摹工具往往只做像素边缘拟合，导出的文件充满零碎面片，文字被打散成不可修改的轮廓，层级也一片混乱。

**TraceOn Studio** 基于百度开源多模态模型 **[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)**，能够像设计师一样理解画面结构、文字与遮挡关系——**按图层顺序语义重绘、保留原生可编辑文字、全程在你的电脑本地离线完成**，图片不上传云端，零 API 费用。

---

## 🎯 适用场景

| 场景 | 你能用它做什么 |
| --- | --- |
| **📐 学术论文与图表** | 把论文配图、架构图、流程图转成无限放大零锯齿的矢量图，文字、字号与字体随时原地修改。 |
| **⚙️ 机械 CAD 与工程图** | 精细还原工程细线、剖面与尺寸标注，一键导出印刷级矢量 PDF。 |
| **🏠 建筑与室内户型图** | 自动区分墙体、家具与标注图层，隐藏或挪走前景物体后背景依然完整。 |
| **🎨 UI、Logo 与艺术插画** | 把网页/App 截图、AI 生成的位图 Logo 与插画一键转为可分层改色的矢量源文件，直接粘贴进 Figma / Illustrator。 |

---

## ✨ 核心功能

### ⚡ 截图即矢量，直接粘贴进设计软件
按下全局快捷键 **`Alt + Shift + V`**（macOS 为 **`Cmd + Shift + V`**）框选屏幕任意区域，软件在本地完成矢量化后自动写入剪贴板。切回 **Figma、Illustrator、Sketch、Excalidraw** 按 `Ctrl + V`（`Cmd + V`），立刻得到可编辑的矢量图层。

### 🎨 实时「逐笔绘制」与三档场景预设
- **逐层生长预览**：绘制期间实时在画布上呈现 AI 从背景到前景的逐笔作画过程，随时可点击停止并保留已完成图层。
- **三档无感预设**：内置 **精准（UI / CAD / Logo）**、**均衡（图标 / 插画）**、**艺术（照片 / 风景）** 模式，展开「高级参数」也可微调 Temperature 与生成上限。
- **自动去边与透明底还原**：自动裁切多余画布留白，支持一键移除纯色底板还原透明背景，随时可逆切换。

### 🔍 四种专业对比视图
顶部一键切换 **矢量画布 / 左右拉帘对比 / 半透明叠底 / SVG 源码** 四种模式。支持滚轮无极缩放、空格或鼠标中键自由平移，逐像素核对每一根线条与文字。

### 🧩 语义级轻编辑：图层、文字、一键换色
- **图层树管理**：画布与左侧图层树双向选中，支持隐藏/显示、删除、双击重命名、拖拽调整层级或移入分组，内置 **50 步撤销与重做**。
- **文字极速校对**：自动提取图中全部文字节点，原地修正文字内容、位置、字号与颜色，支持**一键全局替换字体**。
- **全图一键换色**：自动提取整张画布的填充与描边色板，点一下色块即可批量替换全图配色，轻松给 Logo 和插画换主题。

### 🎬 逐笔手绘生长动画 + 全生态多格式导出
- **逐笔动画导出**：直接按作画顺序生成 **图层渐显** 或 **路径描边生长** 动画，支持自定义时长、背景与结尾停顿，一键导出 **动态 SVG（纯 CSS）、GIF、MP4、WebM**，轻松做出惊艳的 PPT 演示或作品展示动画。
- **多格式交付**：支持 **SVGO 优化 SVG**（实时展示体积压缩比）、**1× / 2× / 4× / 8× 透明 PNG**、**印刷级矢量 PDF**，以及一键复制 **React (TSX) / Vue 组件 / Data URI**。

### 📦 批量队列、本地历史与硬件自适应
- **多图批量转换**：一次拖入多张图片自动顺序排队处理，完成后一键批量导出到指定文件夹；本地自动留存转换历史，随时重新打开继续编辑。
- **100% 本机离线，自动适配显卡**：高显存显卡自动满血精度运行，主流 6–11 GB 显存自动启用混合量化或显存协同，无独显电脑也能用 CPU 离线运行；默认空闲 10 分钟自动释放显存/内存，随时也可一键手动释放。

---

## 📥 立即下载

### Windows x64（v1.0.0）

| 版本 | 说明 | 下载 |
| --- | --- | --- |
| **标准安装程序（推荐）** | 图形化一键安装，自动创建桌面快捷方式 | [下载 EXE 安装包](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/TraceOn-Studio-1.0.0-windows-x64-setup.exe) |
| **便携免安装版** | 解压整个文件夹，双击 `TraceOn Studio.exe` 即可运行 | [下载便携 ZIP](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/TraceOn-Studio-1.0.0-windows-x64-portable.zip) |
| **MSI 安装包** | 适合标准 Windows 安装器部署 | [下载 MSI](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/TraceOn-Studio-1.0.0-windows-x64.msi) |

👉 查看全部历史版本与校验文件：[GitHub Releases](https://github.com/xuxufei12/traceon-studio/releases/latest)（macOS 版目前支持从源码构建 DMG，见文末开发者指南）

> **💡 用 AI 助手一句话下载**  
> 在 **豆包 PC 版** 或其他支持下载文件的 AI 助手聊天框里直接发送：  
> `帮我从这个 GitHub 链接下载最新版 Windows 安装包：https://github.com/xuxufei12/traceon-studio`

---

## 🚀 三步上手

1. **安装并启动**：运行 Windows 安装程序（或解压便携版运行 `TraceOn Studio.exe`）。
2. **图形向导一键配置**：首次打开后，跟随向导点击 **一键初始化运行时**（支持清华 / 阿里云国内加速源），再从 **ModelScope（国内高速）** 或 **Hugging Face** 下载官方模型（约 6.7 GB），也可直接导入本地已有模型目录。
3. **开始创作**：拖入图片、点击内置示例，或按 `Alt + Shift + V` 截屏体验——配置完成后，**断网也能完全离线使用**。

### 硬件参考

| 本机配置 | 自动匹配档位 |
| --- | --- |
| **NVIDIA 显卡 ≥ 12 GB 显存**（如 RTX 3060 12G / 4070 / 4090） | CUDA 原生全精度（满血效果、速度最快） |
| **NVIDIA 显卡 6–11 GB 显存**（如 RTX 3060 6G / 4060 / 3070） | 自动启用混合量化与显存协同，流畅运行 |
| **Apple Silicon Mac（16 GB 及以上推荐）** | 原生 Apple MPS 加速（源码构建） |
| **无独显 Windows / 核显 / Intel Mac** | CPU 多线程离线运行 |

<details>
<summary>使用小贴士（托盘驻留 · 快捷键 · 文件校验）</summary>

- **关闭与托盘**：关闭主窗口默认退出程序并立即释放模型内存；如需常驻后台随时截图，可在 **设置** 中开启「关闭窗口时最小化到托盘」。
- **自定义快捷键**：默认截图快捷键为 `Alt+Shift+V`（macOS 为 `Cmd+Shift+V`），可在 **设置** 中自由修改或开关自动复制。
- **文件完整性校验**：所有发行文件均附带 [SHA256SUMS.txt](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.0-windows.1/SHA256SUMS.txt)。安装包为开源社区构建，如 Windows 首次弹出未知发布者提示，核对校验值无误后点「仍要运行」即可。

</details>

---

<details>
<summary>🛠️ 开发者指南：从源码运行与构建（Windows / macOS）</summary>

### 环境要求
- Node.js 22+、Python 3.12、Rust (stable)
- Windows：MSVC C++ 生成工具与 Windows SDK；macOS：Xcode Command Line Tools

### 本地开发
```bash
npm ci
python -m venv .venv
# 激活虚拟环境：Windows 执行 .\.venv\Scripts\Activate.ps1，macOS 执行 source .venv/bin/activate
python -m pip install -r sidecar/requirements-test.txt uv==0.13.12

# 启动完整开发模式（真实本地模型）
npm run dev

# 无 GPU 界面快速调试（内置模拟流式引擎）
npm run dev:mock
```

### 测试与打包
```bash
python -m pytest -q sidecar/tests
npm run typecheck
npm test
npm run build
python scripts/bundle-uv.py
cargo test --locked --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run desktop:build
```

</details>

---

## English

**TraceOn Studio** is an open-source, 100% local desktop app that redraws raster images and screen captures into clean, layered, editable SVGs—powered by [Baidu Unlimited-SVG](https://github.com/baidu/Unlimited-SVG).

### Highlights
- **Snip-to-SVG & Paste Anywhere**: Press `Alt+Shift+V` (Windows) or `Cmd+Shift+V` (macOS) to capture any region of your screen and paste editable vector layers straight into Figma, Illustrator, Sketch, or Excalidraw.
- **Live Stroke-by-Stroke Preview**: Watch vectors draw layer by layer in real time, with three smart presets (**Precise** for UI/CAD/diagrams, **Balanced** for icons/illustrations, **Artistic** for photos), automatic crop/un-padding, and one-click background removal.
- **Semantic Vector Editing**: Inspect and reorder the layer tree (with 50-step undo/redo), fix text and swap fonts inline, and recolor the entire artwork from the extracted color palette.
- **Reveal & Stroke Animations + Pro Exports**: Generate step-by-step drawing animations (animated SVG, GIF, MP4, WebM), or export SVGO-optimized SVG, 1×–8× transparent PNG, vector PDF, React TSX, Vue SFC, and batch folders.
- **Private & Offline-First**: Runs entirely on your own GPU (auto-adapting across BF16, INT8/INT4, Apple MPS) or CPU with zero cloud uploads and zero API fees.

👉 **[Download Windows x64 Release](https://github.com/xuxufei12/traceon-studio/releases/latest)**

---

## 致谢与开源协议

- 开源协议：[MIT License](LICENSE)
- 核心模型：感谢百度开源 **[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)**（[Hugging Face](https://huggingface.co/baidu/Unlimited-SVG) · [ModelScope](https://modelscope.cn/models/baidu/Unlimited-SVG)）
