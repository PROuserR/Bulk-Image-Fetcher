<div align="center">

# 🎞️ FrameVault
### Capture, Local AI Synthesis & Precision Grading Studio

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-2F855A?style=for-the-badge)](https://www.apache.org/licenses/LICENSE-2.0)

> **Extract true full-resolution masters from any gallery, nested hub, Picazor collection, or Instagram profile—curate locally in a zero-upload Folder Gallery, edit and format-convert without losing resolution, synthesize or AI Edit with ComfyUI, SD WebUI, or Online Gemini, and export verified batches in one Next.js 16 workstation.**

[✨ Visual Tour](#-visual-studio-tour) · [🧩 Core Studios](#-core-capabilities) · [🤖 AI Image & AI Edit](#-4-ai-image-studio-text-to-image--ai-edit) · [⚡ Architecture](#-performance--optimization-architecture) · [🚀 Getting Started](#-getting-started) · [🔌 REST API](#-rest-api-reference)

<br />

<img src="docs/screenshots/capture-studio.png" alt="FrameVault Capture Studio in Obsidian Atelier dark theme showing webpage, nested gallery, Instagram, Open-Tab Harvester, Paste HTML, and Save Data preview toggle" width="100%" />

</div>

---

## ✨ Why FrameVault?

**FrameVault** brings every step of high-resolution visual capture, curation, grading, motion synthesis, and local/cloud AI image generation into a single **Obsidian Atelier** workspace (with calibrated **Dark** and **Light** modes):

- 🌐 **True Master Recovery** — Un-shrinks CDN thumbnails into original full-resolution assets across galleries, Picazor, WordPress, Unsplash, Cloudinary, Shopify, Wikimedia, Instagram carousels, and nested multi-page hubs.
- 📉 **Data-Saver Capture Mode** — Toggle **Save Data (Hide Previews)** to scrape URLs, inspect counts/filenames, and export `.ZIP` archives or local folders without burning bandwidth on grid previews.
- 🗂️ **Zero-Upload Local Inspection** — Browse local folders right in your browser (`webkitdirectory` or drag-and-drop), filter portraits with AI, marquee-select like a desktop file manager, and stage favorites in the **`+ Tray`**.
- 🤖 **Zero-Clutter AI Studio + Auto-Tuning** — Opens cleanly in **Prompt Only** mode with one-click **Advanced Features & Options** (Brush/Box Inpaint, 4-edge Outpaint, 35 Prompt Styles, Multi-Ref Swaps) and automatic optimal settings per model (such as **Qwen Image 2.1 Turbo** at `8 steps · CFG 2.0 · euler`).
- 📖 **Built-In User Manual & OpenAPI 3.1** — Includes a searchable 8-chapter **User Manual & Best Practices** guide alongside interactive REST API docs inside the app.

---

## 📸 Visual Studio Tour

### 🌐 1. Capture Studio (*Web Scrapper*)
*(Shown in the hero banner above)*
- 🔍 **Smart CDN & Detail Resolution**: Rewrites cropped/width-capped URLs across **Picazor** (gallery + detail download resolution + HTML upload/paste), **WordPress** (`-300x200.jpg`), **Wikimedia Commons**, **Unsplash**, **Cloudinary**, **Shopify** (`_master`), **Flickr**, **Pinterest** (`/originals/`), **Blogger/Google** (`/s0/`), **YouTube** (`maxresdefault.jpg`), `<picture>` / `srcset`, and Schema.org `contentUrl`.
- 🕸️ **Nested Multi-Gallery Crawler**: Discovers and scores child galleries across hub pagination (`/api/scrape/discover-galleries` & `/api/scrape/nested`), queuing albums concurrently with `galleryId`/`galleryTitle` tags.
- 📸 **3-Tier Instagram Pipeline** (`/api/instagram/profile`): Combines TLS-fingerprinted HTTP (`got-scraping`), SSR hydration JSON parsing, and `playwright-core` fallback for carousels, HD avatars, and pagination resume.
- 📶 **Save Data (Hide Previews)**: Skip loading preview thumbnails on metered connections while keeping extraction counts, filename inspection, folder export, and `.ZIP` packaging intact.
- 📦 **Resumable `.ZIP` & `SHA256SUMS`**: Client LRU packaging or HTTP `Range` (`206 Partial Content`) resumable `.ZIP` archives, direct disk saves (File System Access API), and cryptographic verification (`ChecksumVerifierModal`).

---

### 🗂️ 2. Folder Gallery (*Zero-Upload Workbench*)

<img src="docs/screenshots/folder-gallery.png" alt="FrameVault Folder Gallery displaying a curated fine-art collection with subfolder filter, AI Person filter, zoom slider, Grid/Masonry/List modes, and quick Send to studio actions" width="100%" />

- 📂 **Instant Local Browsing**: Open any local folder (`webkitdirectory` or drag-and-drop) or try the **6-work curated exhibition** without uploading files to any server.
- 🖱️ **Desktop-Grade Selection**: Drag a marquee box anywhere around the grid, use **`Shift + Click`** (range), **`Ctrl/Cmd + Click`** (toggle), **`Ctrl/Cmd + A`** (select visible), and **`Esc`** (clear).
- 🧠 **AI Person Filter & Quick Actions**: Filter by subfolders, aspect ratios, favorites (`★`), or visible human faces, zoom thumbnails smoothly, open the fullscreen lightbox, or dispatch selections straight to **Photo Editor**, **GIF89a**, **Face Sort**, **Batch AI Edit**, or the **`+ Tray`**.

---

### 🎨 3. Unified Photo Editor & Exact-Pixel Format Converter

<img src="docs/screenshots/photo-editor.png" alt="FrameVault Unified Photo Editor showing 7 integrated tools, 6-photo queue strip, Rotate and Orientation panel, and direct PNG/JPEG/WebP export controls" width="100%" />

Seven darkroom tools sharing one non-destructive queue:
- 🔄 **Rotate & Flip** (`-180°` to `+180°` fine tilt, `±90°`, Horizontal/Vertical mirror, transparent/matte fills)
- 🖌️ **Paint & Erase** (freehand brush markup with undoable eraser)
- 🔤 **Typography Text** & 🧩 **Stickers & Layered Cutouts**
- ✂️ **8-Handle Crop & Resize** (freeform/locked ratios + server-side `sharp` directory batch processing)
- 🎛️ **14-Slider Color Grading + 9 Face-Anchored AR Lenses** (`B&W Noir`, `Vintage Sepia`, `Golden Hour`, `Crisp Vivid`, `Matte Film`, `Cool Nordic`, `Cyber Neon`, `Puppy Ears`, `Flower Crown`, `90s VHS`)
- 🔁 **Lossless & Exact Format Converter** (`PNG`, `JPEG`, `WebP`, `AVIF`, `TIFF`, `ICO`, `BMP`, `GIF`) supporting **Keep Original Resolution** or **Custom Resize**, alpha matte flattening, EXIF/ICC stripping, and batch `.ZIP` export.

---

### 🤖 4. AI Image Studio (*Text to Image & AI Edit*)

Designed to stay **effortless by default** while unlocking **full diffusion control** when you need it:

| ⚡ Clean Prompt-Only Default (`Prompt Only`) | 🎛️ Full Control & Model Auto-Tuning (`Advanced`) |
| :---: | :---: |
| <img src="docs/screenshots/ai-image-prompt-only.png" alt="AI Image Studio in default Prompt Only mode showing clean Text to Image and AI Edit toggle, prompt box, and Advanced Features & Options drawer" width="100%" /> | <img src="docs/screenshots/ai-image-advanced-qwen.png" alt="AI Image Studio in Advanced mode with ComfyUI Qwen Image 2.1 Turbo auto-tuned to 8 steps and CFG 2.0, zero-JSON graph automation, and AI Prompt Director" width="100%" /> |

- 🪶 **Prompt-Only First Impression**: Defaults to a distraction-free workspace—pick **Text to Image** or **AI Edit**, type your prompt (or launch a Starter Prompt), and press `Ctrl/Cmd + Enter`.
- 🎯 **Automatic Per-Model Best Settings**: Selecting a model or quick preset automatically configures its optimal steps, CFG scale, and sampler—for example, **Qwen Image 2.1 Turbo** auto-tunes to **`8 steps · CFG 2.0 · euler`**, **Qwen Image 2.1 Edit FP8** to **`24 steps · CFG 4.0`**, and **Flux.1 Schnell** to **`4 steps · CFG 1.0`**.
- 🔌 **Three Native Engine Tabs**:
  1. **ComfyUI**: Zero-JSON automatic workflow builder for **Qwen 2.1 / Qwen-Image** (`UNETLoader` + `TextEncodeQwenImageEditPlus` + `AuraFlow`), **Flux / UNET**, and **SDXL / SD1.5**, plus automatic drag-and-drop **Custom JSON (API Format)** mapping without editing placeholders.
  2. **Online Gemini / Custom REST**: Supports **Online Gemini** (`1K`/`2K`/`4K` tiers), **Custom REST** endpoints (`/generate` path + `Browser Direct` / `Server Proxy`), and **OpenAI Images API**.
  3. **SD WebUI / Forge**: Automatic1111 / Forge checkpoint discovery, sampler/CFG controls, and AI Edit denoising strength.
- 🖌️ **Brush & Rectangle Inpaint + 4-Edge Outpaint**: Paint feathered masks, box-select regions, or expand canvas edges—synced cleanly across ComfyUI, SD WebUI, and Online Gemini, paired with **Keep Original Image Resolution** vs **Custom Aspect Presets**.
- 🎭 **35 Curated Prompt Styles, 3-Concept AI Director & Before/After Split Compare**: Mix up to 3 visual styles, enhance prompts via local **Gemma 4 E2B / Ollama / Gemini**, swap items across multi-reference slots (Image 2–5), and scrub AI Edit outputs with a live split slider.

---

### 📖 5. Built-In User Manual & Dual-Theme Calibration (*Light & Dark*)

<img src="docs/screenshots/user-manual.png" alt="FrameVault User Manual and Best Practices in calibrated Light mode showing searchable chapters, recommended workflows, and Setup & REST API switch" width="100%" />

- 📚 **8-Chapter Searchable User Manual** (`?tab=docs`, shortcut `7`): Practical guides for Capture Studio data-saver scraping, Folder Gallery curation, Photo Editor export discipline, GIF89a dithering, offline Face & ID clustering, **AI Image Gen & AI Edit recipes**, and pro quality/speed checklists (seed locking, prompt order, Turbo step hygiene).
- ☀️🌙 **Dual-Theme Parity**: Switch seamlessly between **Obsidian Atelier (Dark)** and **Studio Daylight (Light)** from the header bar so color grading and contrast stay accurate in any lighting environment.

---

## 🧩 Core Capabilities Matrix

| Shortcut | Studio | Partition | Highlight Capabilities |
| :---: | :--- | :--- | :--- |
| **`1`** | **Capture Studio** | Web Scrapper | Master CDN un-shrinking, Nested Hub crawler, 3-Tier Instagram pipeline, Save Data mode, Resumable `206` `.ZIP` & `SHA256SUMS` |
| **`2`** | **Folder Gallery** | Gallery | Zero-upload local folder & subfolder explorer, Grid/Masonry/List, AI Person filter, Marquee drag select, `+ Tray` |
| **`3`** | **Photo Editor** | Tools | Rotate/Flip, Paint/Erase, Text, Stickers, 8-Handle Crop/Resize (`sharp` server support), 14-Slider Grade + 9 AR Lenses, 8-Format Converter |
| **`4`** | **GIF89a Motion** | Tools | Pure client Median Cut 256-color quantization, 4×4 Bayer dithering, Forward/Reverse/Boomerang, Crossfades, Captions, Video Clip Frame Extractor |
| **`5`** | **Face & ID Sort** | Tools | Offline Python identity clustering (**InsightFace `buffalo_l`**, **MediaPipe**, **scikit-learn**) or Gemini grouping, editable clusters & `.ZIP` export |
| **`6`** | **AI Image Gen** | Tools | Prompt-Only default + Advanced drawer, **AI Edit**, Inpaint/Outpaint, Per-Model Auto-Tuning (**Qwen 2.1 Turbo**, Flux, SDXL, Gemini, Forge) |
| **`7`** | **User Manual & Docs** | Documentation | Searchable 8-chapter User Manual, end-to-end playbooks, keyboard shortcuts, interactive REST API explorer & OpenAPI 3.1 schema |

> 💡 **Quick Jump Everywhere**: Press **`Cmd/Ctrl + K`** anywhere to open the **Command Palette**, manage **Export Presets**, switch **AI Engines**, or collaborate with the floating **AI Assistant** (`Local Gemma 4 E2B`, **Online Gemini**, **Ollama**, or any **OpenAI-compatible** endpoint).

---

## 🏗️ End-to-End Architecture

```text
  Webpage URL · Picazor Gallery · Nested Hub · Instagram Profile · Local Folder
                                       │
                                       ▼
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ 🌐 Web Scrapper — Capture Studio                                        │
  │  • Cheerio DOM, JSON-LD, srcset, Picazor & CDN master un-shrinking      │
  │  • Nested Hub crawler (/api/scrape/discover-galleries & /nested)        │
  │  • 3-Tier Instagram scraper (got-scraping / SSR / playwright-core)      │
  │  • Save Data (Hide Previews), Paste HTML/JSON & Open-Tab Harvester      │
  └───────────────────┬─────────────────────────────────┬───────────────────┘
                      │                                 │
                      ▼                                 ▼
  ┌───────────────────────────────────────┐ ┌───────────────────────────────┐
  │ 🗂️ Gallery — Contact Sheet & Folder   │ │ 🎨 Tools — Creative Studios   │
  │  • Marquee box drag anywhere on grid  │ │  • Photo Editor (7 tools +    │
  │  • Shift / Ctrl / Ctrl+A shortcuts    │ │    Original/Custom Converter) │
  │  • Only Person · Exclude Landscape AI │ │  • GIF89a + Video Frame Clip  │
  │  • SHA-256 Checksum Verifier & + Tray │ │  • Face & ID Sort (Offline)   │
  └───────────────────┬───────────────────┘ │  • AI Image Gen & AI Edit +   │
                      │                     │    Inpaint/Outpaint & Qwen    │
                      ▼                     └───────────────┬───────────────┘
        📦 Resumable .ZIP (Range 206) · 💾 Direct Disk Folder ◀──┘
```

---

## ⚡ Performance & Optimization Architecture

- 🪶 **Lazy Route & Studio Code-Splitting** (`src/App.tsx`, `UnifiedPhotoEditor.tsx`, `ImageGenStudio.tsx`): Heavy studios and modals (`FolderGalleryStudio`, `UnifiedPhotoEditor`, `GifMakerStudio`, `HumanClassifierStudio`, `ImageGenStudio`, `DeploymentDocs`, `InpaintOutpaintCanvas`, `ChecksumVerifierModal`, `FullImageLinksModal`, `CommandPalette`, `LightboxModal`, `FloatingAssistant`) load dynamically via `next/dynamic` (`ssr: false`) with hover/focus chunk prefetching (`onPrefetchTab`).
- 🎯 **rAF-Batched Gallery & Marquee Updates** (`useExplorerSelection.ts`, `GalleryView.tsx`): Pointer marquee hit-testing runs inside `requestAnimationFrame` against cached card bounding rects with `Set` equality short-circuiting and CSS layout containment (`.fv-card-contain`).
- 💾 **Multi-Layer Caching** (`clientImageCache.ts`, `fetchHelpers.ts`, `galleryScraperService.ts`): Bounded 120 MB client Blob LRU cache with in-flight deduplication, server-side 128 MB buffer cache, and 90-second single-gallery scrape cache.
- ⚙️ **Next.js 16 Tuning** (`next.config.ts`): `httpAgentOptions.keepAlive`, gzip/Brotli compression, `optimizePackageImports` for `lucide-react` & `motion`, and `serverExternalPackages` for `sharp`, `playwright-core`, and `got-scraping`.

---

## 🚀 Getting Started

### 📋 Prerequisites
- **Node.js 20+** (Node 22+ recommended) & **npm 10+**
- *(Optional)* **Python 3.10+** (`npm run setup:python`) for offline Face & ID clustering (`insightface`, `mediapipe`, `scikit-learn`, `opencv-python-headless`)
- *(Optional)* **`llama.cpp` (`llama-server`)**, **Ollama**, **ComfyUI**, or **SD WebUI / Forge** for local offline AI generation and vision chat

### 🔑 1. Environment Variables
Copy `.env.example` to `.env` and configure any optional services:

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | For Cloud AI features | Server-side Google Gemini API key (`process.env.GEMINI_API_KEY`) for **Online Gemini Image Gen & AI Edit**, **Only Person · Exclude Landscape (AI)**, and **AI Assistant**. |
| `APP_URL` | Optional | Public origin URL of the running app (defaults to `http://localhost:3000`). |
| `CHROMIUM_PATH` | Optional | Path to local Chromium/Chrome binary for Playwright Instagram fallbacks. |
| `GEMMA_SERVER_URL`, `GEMMA_LLAMA_SERVER_BIN`, `GEMMA_MODEL_PATH`, `GEMMA_MMPROJ_PATH`, `GEMMA_LLAMA_PORT`, `GEMMA_THREADS`, `GEMMA_CTX_SIZE` | Optional | Runtime parameters for local `llama-server` Gemma 4 E2B multimodal inference. |

### 💻 2. Install, Test & Run
```bash
npm install
npm run dev       # Starts Next.js 16 on http://localhost:3000
npm test          # Runs Node.js node:test unit suite (tsx --test)
npm run lint      # Strict TypeScript check (tsc --noEmit)
npm run build     # Builds production bundles into .next/
npm start         # Serves production build on port 3000
```

---

## 📁 Directory Structure

```text
├── docs/screenshots/                  # Live UI screenshots embedded in README.md
├── next.config.ts                     # Next.js 16 tuning, keepAlive, optimizePackageImports & headers
├── src/
│   ├── App.tsx                        # Workspace controller, lazy studio loader & cross-studio handoffs
│   ├── hooks/
│   │   └── useExplorerSelection.ts    # rAF-throttled Marquee box selection & Shift/Ctrl/Ctrl+A shortcuts
│   ├── app/
│   │   ├── layout.tsx / globals.css   # Root shell, Obsidian Atelier tokens & .fv-card-contain
│   │   └── api/                       # Health, OpenAPI 3.1, Scrape, Process, Convert, ZIP & AI routes
│   ├── components/                    # Modular React 19 UI studios, canvases & popovers
│   ├── server/                        # Node services: sharp processors, Gemini/Gemma, Python worker, OpenAPI
│   └── utils/                         # Deterministic pure logic, User Manual chapters, encoders & *.test.ts suites
```

---

## 🔌 REST API Reference

Inspect **`GET /api/openapi.json`** or open **User Manual & Docs → Setup & REST API** inside the app for live interactive requests.

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, configured capabilities, limits, and active preset/format catalogs. |
| `GET` | `/api/openapi.json` | Machine-readable OpenAPI 3.1.0 specification. |
| `GET/POST` | `/api/process` | Stateless image crop, resize, studio preset / 14-slider color grade, and optional face check. |
| `GET/POST` | `/api/convert` | Converts images across PNG/JPEG/WebP/AVIF/TIFF/ICO/BMP/GIF with Original or Custom resolution & metadata options. |
| `GET/POST` | `/api/ai/gemini/image-gen` | Server-side Online Gemini Text to Image, **AI Edit**, Inpaint, and Outpaint generation (`1K`/`2K`/`4K`). |
| `POST` | `/api/ai/local-image-gen` | Server proxy bridge for local ComfyUI, SD WebUI / Forge, OpenAI Images API, and Custom REST endpoints. |
| `POST` | `/api/scrape` | Scrapes webpage URLs, Picazor galleries, Instagram profiles, raw HTML, or Harvester manifests. |
| `POST` | `/api/scrape/discover-galleries` | Discovers and ranks child galleries on hub/category pages (with pagination). |
| `POST` | `/api/scrape/nested` | Crawls selected child galleries concurrently into a unified merged collection. |
| `POST` | `/api/instagram/profile` | Paginated Instagram profile feed, carousels, and HD avatars. |
| `POST` | `/api/deep-resolve` | Resolves full-resolution master URLs from linked detail webpages. |
| `GET/POST` | `/api/links` | Exports harvested direct master links as JSON, CSV, or TXT. |
| `GET` | `/api/proxy` | CORS-bypass image proxy with smart site `Referer` headers and LRU cache. |
| `GET` | `/api/download-file` | Streams single master image downloads with fallback resolution. |
| `GET/POST/DELETE` | `/api/download-zip` | NDJSON-streamed `.zip` builder and staged HTTP `Range` (`206`) resumable downloads. |
| `POST/GET` | `/api/crop-resize/*` | Local server directory scan, thumbnail preview, `sharp` batch processing, and `.zip` export. |
| `POST` | `/api/ai/human-face-filter` | Evaluates up to 12 images via Gemini vision for visible human faces. |
| `POST` | `/api/ai/classify-humans/*` | Offline InsightFace + MediaPipe person clustering, ZIP packaging, and folder export. |
| `GET/POST` | `/api/ai/gemma/*` | Local Gemma 4 E2B multimodal status, chat, batch captioning, and `.zip` export. |
| `GET` | `/api/export-full-project` | Packages the complete Next.js 16 codebase into a downloadable `.zip`. |

---

## 🔒 Privacy & 📜 License

- 🛡️ Never commit `.env` secrets, personal cookies/session tokens, or scraped media archives.
- 🧠 Session tokens entered in the UI remain strictly in-memory for active requests and are never persisted to disk.
- 📄 Licensed under **Apache-2.0**.
