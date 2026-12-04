<div align="center">

<img src="apps/desktop/src-tauri/icons/128x128@2x.png" width="76" height="76" alt="TraceOn Studio" />

# TraceOn Studio

**把任意位图与屏幕截图，在自己的电脑上离线重绘为分层、可编辑的矢量 SVG。**

**简体中文** · [English](README_EN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-0A84FF.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64%20%7C%20macOS-1D1D1F.svg)](#download)
[![Model](https://img.shields.io/badge/Model-Baidu%20Unlimited--SVG-30D158.svg)](https://github.com/baidu/Unlimited-SVG)
[![Offline](https://img.shields.io/badge/Privacy-100%25%20%E6%9C%AC%E5%9C%B0%E7%A6%BB%E7%BA%BF-5856D6.svg)](#features)

[立即下载](#download) · [适用场景](#use-cases) · [核心功能](#features) · [三步上手](#quick-start)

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

<a id="use-cases"></a>

## 🎯 适用场景

| 场景 | 你能用它做什么 |
| --- | --- |
| **✨ AI 生图转可交付矢量** | 把 Midjourney / Flux / 即梦生成的位图 Logo、图标、贴纸和插画一键转为分层矢量源文件，改配色、改文字、导出矢量 PDF 直接交稿印刷。 |
| **📊 PPT 汇报与白板草图重绘** | 会议白板照片、网页截来的架构图/流程图/数据图，截图即变高清矢量，原地改字、一键换成公司品牌色，还能导出逐笔动画做 PPT 炫酷出场。 |
| **📐 学术论文与科研配图** | 将模型架构图、实验流程图、统计图表转为无限放大零锯齿的矢量图，文字、字号与学术字体随时修改，投稿直接输出矢量 PDF。 |
| **🎨 UI 拆解与设计灵感复用** | 看到好用的 App 卡片、仪表盘或网页组件，按下快捷键截图转 SVG，直接粘贴进 Figma / Illustrator / Sketch 编辑图层与换色。 |
| **💻 前端图标与插画组件直出** | 把位图图标、空状态插画或装饰图形一键矢量化并自动 SVGO 瘦身，直接复制为 **React (TSX) / Vue 组件** 或 Data URI 贴进代码。 |
| **⚙️ 机械 CAD、电路与建筑户型图** | 精准还原工程细线、剖面标注与户型墙体，按前景/背景清晰分层，隐藏家具或标注后底层结构依然完整，方便老旧图纸数字化。 |
| **🎬 科普视频与自媒体手绘动画** | 无需 AE 或手绘板，把任意知识图谱、插画或流程图一键生成**「从白纸逐笔画出全图」的 MP4 / GIF / 动态 SVG**，做科普视频与博客封面超吸睛。 |
| **🖨️ 文创周边、贴纸与高清放大** | 手绘线稿拍照、品牌徽标一键转为清晰矢量路径，支持一键去底板还原透明背景，轻松用于贴纸印刷、周边定制、激光雕刻与 8× 超清大图导出。 |

---

<a id="features"></a>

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
- **全图一键换色** 自动提取填充色、描边色和渐变色标，点一下色块即可批量替换全图配色。

### 🎬 逐笔手绘生长动画 + 全生态多格式导出
- **逐笔动画导出**：直接按作画顺序生成 **图层渐显** 或 **路径描边生长** 动画，支持自定义时长、背景与结尾停顿，一键导出 **动态 SVG（纯 CSS）、GIF、MP4、WebM**，轻松做出惊艳的 PPT 演示或作品展示动画。
- **多格式交付**：支持 **SVGO 优化 SVG**（实时展示体积压缩比）、**1× / 2× / 4× / 8× 透明 PNG**、**印刷级矢量 PDF**，以及一键复制 **React (TSX) / Vue 组件 / Data URI**。

### 📦 批量队列、本地历史与硬件自适应
- **多图批量转换**：一次拖入多张图片自动顺序排队处理，完成后一键批量导出到指定文件夹；本地自动留存转换历史，随时重新打开继续编辑。
- **100% 本机离线，自动适配显卡**：高显存显卡自动满血精度运行，主流 6–11 GB 显存自动启用混合量化或显存协同，无独显电脑也能用 CPU 离线运行；默认空闲 10 分钟自动释放显存/内存，随时也可一键手动释放。

---

<a id="download"></a>

## 📥 立即下载

### Windows x64（v1.0.1）

| 版本 | 说明 | 下载 |
| --- | --- | --- |
| **标准安装程序（推荐）** | 图形化一键安装，自动创建桌面快捷方式 | [下载 EXE 安装包](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/TraceOn-Studio-1.0.1-windows-x64-setup.exe) |
| **便携免安装版** | 解压整个文件夹，双击 `TraceOn Studio.exe` 即可运行 | [下载便携 ZIP](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/TraceOn-Studio-1.0.1-windows-x64-portable.zip) |
| **MSI 安装包** | 适合标准 Windows 安装器部署 | [下载 MSI](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/TraceOn-Studio-1.0.1-windows-x64.msi) |

👉 查看全部历史版本与校验文件：[GitHub Releases](https://github.com/xuxufei12/traceon-studio/releases/latest)（macOS 版目前支持从源码构建 DMG，见文末开发者指南）

> **💡 用 AI 助手一句话下载**  
> 在 **豆包 PC 版** 或其他支持下载文件的 AI 助手聊天框里直接发送：  
> `帮我从这个 GitHub 链接下载最新版 Windows 安装包：https://github.com/xuxufei12/traceon-studio`

下载工具可从 GitHub 的发行信息中读取每个附件的下载地址和 SHA-256。[读取最新发行信息（JSON）](https://api.github.com/repos/xuxufei12/traceon-studio/releases/latest)

---

<a id="quick-start"></a>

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
- **文件完整性校验** 本版 Windows 程序尚未签名。可用 PowerShell 的 `Get-FileHash -Algorithm SHA256` 核对下载文件，再自行决定是否打开。[SHA256SUMS.txt](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/SHA256SUMS.txt)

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

## 致谢与开源协议

- 开源协议：[MIT License](LICENSE)
- 核心模型：感谢百度开源 **[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)**（[Hugging Face](https://huggingface.co/baidu/Unlimited-SVG) · [ModelScope](https://modelscope.cn/models/baidu/Unlimited-SVG)）
