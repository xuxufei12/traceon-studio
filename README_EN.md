<div align="center">

<img src="apps/desktop/src-tauri/icons/128x128@2x.png" width="76" height="76" alt="TraceOn Studio" />

# TraceOn Studio

**Redraw any bitmap image or screen capture into clean, layered, editable SVGs—100% locally on your own computer.**

[简体中文](README.md) · **English**

[![License: MIT](https://img.shields.io/badge/License-MIT-0A84FF.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64%20%7C%20macOS-1D1D1F.svg)](#download)
[![Model](https://img.shields.io/badge/Model-Baidu%20Unlimited--SVG-30D158.svg)](https://github.com/baidu/Unlimited-SVG)
[![Offline](https://img.shields.io/badge/Privacy-100%25%20Local%20%26%20Offline-5856D6.svg)](#features)

[Download](#download) · [Use Cases](#use-cases) · [Features](#features) · [Quick Start](#quick-start)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/verification/workspace-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/verification/workspace-light.png" />
  <img src="docs/verification/workspace-dark.png" alt="TraceOn Studio Workspace" width="100%" />
</picture>

<sub>Clean native desktop studio with adaptive Dark & Light themes</sub>

</div>

---

## Why TraceOn Studio?

Traditional image tracers fit edges into a messy polygon soup—shattering text into uneditable outlines and flattening everything into tangled paths.

Powered by Baidu's open-source multimodal model **[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)**, **TraceOn Studio** redraws visuals the way a human designer works: **structured layer order, occluded background recovery, native editable text, and 100% local offline execution**—your images never leave your machine, with zero API costs.

---

<a id="use-cases"></a>

## 🎯 What You Can Use It For

| Use Case | What It Solves |
| --- | --- |
| **✨ Last Mile for AI Art** | Turn raster logos, icons, stickers, and illustrations from Midjourney or Flux into layered, recolorable vector source files and print-ready PDFs. |
| **📊 Slides, Reports & Whiteboard Notes** | Snap a whiteboard photo or web diagram—get crisp vectors in seconds, fix labels inline, recolor to your brand palette, or export reveal animations for keynote decks. |
| **📐 Academic Papers & Research Figures** | Convert architecture diagrams, flowcharts, and charts into infinitely sharp vectors with editable labels and fonts, ready for LaTeX or journal vector PDFs. |
| **🎨 UI Breakdown & Design Inspiration** | Capture any standout app card, dashboard, or web component with a global hotkey and paste clean vector layers straight into Figma, Illustrator, or Sketch. |
| **💻 Frontend Icons & Components** | Vectorize raster icons and empty-state illustrations, optimize with SVGO, and copy production-ready **React (TSX), Vue SFC, or Data URI** snippets in one click. |
| **⚙️ Mechanical CAD, Schematics & Floor Plans** | Faithfully reconstruct fine engineering strokes, cross-sections, callouts, and floor-plan walls with clean occlusion layers—ideal for digitizing legacy drawings. |
| **🎬 Explainer Videos & Blog Animations** | No After Effects required—turn any static diagram or illustration into a **step-by-step hand-drawn MP4, GIF, or CSS Animated SVG** for videos, docs, and posts. |
| **🖨️ Merch, Stickers & Ultra-Sharp Upscaling** | Convert hand-drawn sketches and emblems into crisp paths, strip solid backgrounds for instant transparency, and export up to 8× PNGs or print-ready PDFs for merch and laser cutting. |

---

<a id="features"></a>

## ✨ Features

### ⚡ Snip-to-SVG & Paste Straight into Design Tools
Press **`Alt + Shift + V`** (Windows) or **`Cmd + Shift + V`** (macOS) to capture any region of your screen. TraceOn Studio vectorizes it locally and copies clean SVG markup to your clipboard—just hit `Ctrl + V` / `Cmd + V` inside **Figma, Illustrator, Sketch, or Excalidraw** to get editable vector layers immediately.

### 🎨 Real-Time Stroke-by-Stroke Preview & Smart Presets
- **Live Streaming Canvas**: Watch your graphic draw itself layer by layer from background to foreground in real time. Stop anytime and keep everything drawn so far.
- **Three Effortless Presets**: Switch between **Precise** (UI / CAD / Logos), **Balanced** (Icons / Flat Illustrations), and **Artistic** (Photos / Paintings), with optional advanced controls for Temperature and Max Tokens.
- **Auto Crop & Background Removal**: Automatically trims padding back to the original aspect ratio and lets you strip solid backgrounds to restore transparency with one toggle.

### 🔍 Four Pro Inspection Views
Switch effortlessly between **Vector Canvas**, **Split-Screen Slider**, **Opacity Overlay**, and **Syntax-Highlighted SVG Source**. Zoom smoothly with your scroll wheel and pan with Space + drag or middle-click.

### 🧩 Built-In Semantic Vector Editor
- **Layer Tree**: Two-way selection between canvas and layers, visibility toggle, delete, double-click rename, drag-and-drop reordering and grouping, plus **50-step Undo / Redo**.
- **Inline Text Editor**: Lists every text element in one place—fix typos, adjust position, size, and color, or swap fonts across the entire graphic in one click.
- **One-Click Global Recolor** collects fills, strokes and gradient stop colors in one palette. Select a swatch to replace matching colors throughout the drawing.

### 🎬 Drawing Animations & Full Export Suite
- **Step-by-Step Drawing Animations**: Turn the natural drawing order into **Layer Reveal** or **Stroke Draw** animations with customizable duration, background, and end hold—export as **self-contained Animated SVG (CSS), GIF, MP4, or WebM**.
- **Production Exports**: Export **SVGO-optimized SVG** (with live size savings), **1× / 2× / 4× / 8× transparent PNG**, **vector PDF**, or copy **React (TSX) / Vue SFC / Data URI** directly to clipboard.

### 📦 Batch Queue, Local History & Adaptive Hardware
- **Batch Processing & History**: Drop multiple images to process sequentially and export to a folder in one click. Local conversion history lets you reopen and continue editing anytime.
- **Hardware-Aware Local Engine**: Runs full precision on high-VRAM NVIDIA GPUs, automatically enables mixed quantization or hybrid CPU-vision offload on 6–11 GB GPUs, accelerates via Metal (MPS) on Apple Silicon, and falls back to multi-core CPU when no discrete GPU is present. Idle models automatically unload after 10 minutes to free memory.

---

<a id="download"></a>

## 📥 Download

### Windows x64 (v1.0.1)

| Package | Description | Link |
| --- | --- | --- |
| **Installer EXE (Recommended)** | Guided setup with Start Menu & desktop shortcut | [Download EXE Setup](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/TraceOn-Studio-1.0.1-windows-x64-setup.exe) |
| **Portable ZIP** | Extract the full folder and run `TraceOn Studio.exe` | [Download Portable ZIP](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/TraceOn-Studio-1.0.1-windows-x64-portable.zip) |
| **MSI Package** | Standard Windows Installer package | [Download MSI](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/TraceOn-Studio-1.0.1-windows-x64.msi) |

👉 Browse all releases & checksums: [GitHub Releases](https://github.com/xuxufei12/traceon-studio/releases/latest) *(macOS DMG can be built from source—see the developer section below)*

> **💡 Download via AI Assistant**  
> You can also paste this repo link into **Doubao PC** or any download-capable AI assistant:  
> `Download the latest Windows installer from https://github.com/xuxufei12/traceon-studio`

Download tools can read the URL and SHA-256 digest of each attachment from GitHub. [Latest release metadata (JSON)](https://api.github.com/repos/xuxufei12/traceon-studio/releases/latest)

---

<a id="quick-start"></a>

## 🚀 Quick Start

1. **Install & Launch**: Run the Windows installer (or extract the portable ZIP and launch `TraceOn Studio.exe`).
2. **One-Click Setup Wizard**: Follow the first-run wizard to initialize the isolated Python runtime, then download the official model (~6.7 GB) from **Hugging Face** or **ModelScope**—or import an existing local model folder.
3. **Start Tracing**: Drop any image, try a built-in sample, or press `Alt + Shift + V` to snip your screen. Once set up, **everything works 100% offline**.

### Hardware Guide

| Hardware | Automatic Profile |
| --- | --- |
| **NVIDIA GPU ≥ 12 GB VRAM** (e.g., RTX 3060 12G / 4070 / 4090) | Native CUDA full precision (fastest & highest fidelity) |
| **NVIDIA GPU 6–11 GB VRAM** (e.g., RTX 3060 6G / 4060 / 3070) | Automatic mixed quantization & hybrid memory offload |
| **Apple Silicon Mac (16 GB+ recommended)** | Native Apple MPS acceleration (build from source) |
| **No Discrete GPU / Intel Mac** | Multi-threaded local CPU mode |

<details>
<summary>Tips (System Tray · Shortcuts · Checksums)</summary>

- **Close & Tray Behavior**: Closing the main window exits the app and frees model memory by default. To keep TraceOn running in the background for instant snips, enable **Minimize to tray on close** in **Settings**.
- **Custom Shortcuts**: Customize the global capture hotkey (`Alt+Shift+V` on Windows, `Cmd+Shift+V` on macOS) or toggle auto-copy anytime in **Settings**.
- **Checksum verification** is available for all three downloads. This Windows release is unsigned. Compare the file's SHA-256 digest with the release manifest before deciding whether to open it. [SHA256SUMS.txt](https://github.com/xuxufei12/traceon-studio/releases/download/v1.0.1/SHA256SUMS.txt)

</details>

---

<details>
<summary>🛠️ Build from Source (Windows / macOS)</summary>

### Prerequisites
- Node.js 22+, Python 3.12, Rust (stable)
- Windows: MSVC C++ Build Tools & Windows SDK; macOS: Xcode Command Line Tools

### Local Development
```bash
npm ci
python -m venv .venv
# Activate venv: .\.venv\Scripts\Activate.ps1 (Windows) or source .venv/bin/activate (macOS)
python -m pip install -r sidecar/requirements-test.txt uv==0.13.12

# Full local mode (real model inference)
npm run dev

# Fast UI development without a GPU (built-in mock streaming engine)
npm run dev:mock
```

### Tests & Packaging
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

## Credits & License

- License: [MIT License](LICENSE)
- Model: Powered by Baidu's open-source **[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)** ([Hugging Face](https://huggingface.co/baidu/Unlimited-SVG) · [ModelScope](https://modelscope.cn/models/baidu/Unlimited-SVG))
