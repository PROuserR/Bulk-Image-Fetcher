# FrameVault — Capture, Local AI Synthesis & Precision Grading Studio

> **Extract true full-resolution masters from any gallery, hub, Picazor collection, or Instagram profile—select like a desktop file manager, synthesize and inpaint/outpaint with ComfyUI, SD WebUI, or Online Gemini, grade and convert formats while preserving original resolution, and export verified batches in one Next.js 16 workstation.**

**FrameVault** is a local-first **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, and **TypeScript** creative-engineering suite styled in the **2026 Obsidian Atelier** darkroom aesthetic. The left Studio Rail is organized into four clean partitions (**Web Scrapper**, **Gallery**, **Tools**, and **Documentation**), paired with a **`Cmd/Ctrl+K` Command Palette**, **Working Tray** cross-studio pipeline, **AI Engines** switcher, **Export Presets**, light/dark calibration, and multi-layer client + server caching.

---

## End-to-End Architecture

```text
  Webpage URL · Picazor Gallery · Nested Hub · Instagram Profile · Local Folder
                                       │
                                       ▼
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ Web Scrapper — Capture Studio                                           │
  │  • Cheerio DOM, JSON-LD, srcset, Picazor & CDN master un-shrinking      │
  │  • Nested Hub crawler (/api/scrape/discover-galleries & /nested)        │
  │  • 3-Tier Instagram scraper (got-scraping / SSR / playwright-core)      │
  │  • Paste HTML / JSON, DevTools Harvester & non-UK CORS Relay fallbacks  │
  └───────────────────┬─────────────────────────────────┬───────────────────┘
                      │                                 │
                      ▼                                 ▼
  ┌───────────────────────────────────────┐ ┌───────────────────────────────┐
  │ Gallery — Contact Sheet & Folder View │ │ Tools — Creative Studios      │
  │  • Marquee box drag anywhere on page  │ │  • Photo Editor (7 tools +    │
  │  • Shift / Ctrl / Ctrl+A shortcuts    │ │    Original/Custom Converter) │
  │  • Only Person · Exclude Landscape AI │ │  • GIF89a + Video Frame Clip  │
  │  • SHA-256 Checksum Verifier & Tray   │ │  • Face & ID Sort (Offline)   │
  └───────────────────┬───────────────────┘ │  • AI Image Gen (3 Tabs +     │
                      │                     │    Brush/Rect Inpaint/Outpaint│
                      ▼                     └───────────────┬───────────────┘
        Resumable .ZIP (Range 206) · Direct Disk Folder ◀───┘
```

---

## Core Capabilities

### 1. Capture Studio (*Web Scrapper*)
- **CDN & Site Master Un-shrinking**: Rewrites width-capped and cropped URL derivatives across **Picazor** (gallery + detail download resolution + HTML upload/paste fallback), **WordPress** (`-300x200.jpg`), **Wikimedia Commons**, **Unsplash**, **Cloudinary**, **Shopify** (`_master`), **Flickr**, **Pinterest** (`/originals/`), **Blogger / Google** (`/s0/`), **YouTube** (`maxresdefault.jpg`), `<picture>` / `srcset`, and Schema.org `contentUrl` targets.
- **Nested Multi-Gallery Hub Crawler** (`/api/scrape/discover-galleries` & `/api/scrape/nested`): Discovers and scores child galleries across hub/category pagination, queues selectable child albums concurrently, and tags images with `galleryId`/`galleryTitle` provenance.
- **3-Tier Instagram Profile Pipeline** (`/api/instagram/profile`): Uses TLS-fingerprinted HTTP (`got-scraping`), SSR hydration JSON parsing, and a `playwright-core` browser fallback with carousel expansion, HD avatars, pagination resume, and optional in-memory `sessionid`.
- **Desktop-Grade Marquee & Explorer Selection**: Drag a selection rectangle starting anywhere around the workspace, combine **`Shift + Click`** (range), **`Ctrl/Cmd + Click`** (toggle), **`Ctrl/Cmd + A`** (select all matching), and **`Esc`** (clear).
- **Resumable `.ZIP` Archives & SHA-256 Checksums**: Client LRU cache packaging or streamed server `.ZIP` staging with HTTP `Range` (`206 Partial Content`) pause/resume, direct-to-folder saves (File System Access API), and verifiable `SHA256SUMS` manifests (`ChecksumVerifierModal`).

### 2. Folder Gallery (*Gallery*)
- **Zero-Upload Local Folder Workbench** (`FolderGalleryStudio.tsx`): Inspect local disk folders (`webkitdirectory` or drag-and-drop) with Grid/Masonry layouts, subfolder filtering, star favorites, AI human-face filtering, explorer marquee box selection, zoomable lightbox (`FolderLightboxModal`), and direct routing to every tool studio.

### 3. Unified Photo Editor (*Tools*)
Seven integrated darkroom tools sharing one queue without leaving your active workspace:
- **Rotate & Flip**, **Brush Paint**, **Typography Text**, **Stickers**, **8-Handle Crop & Resize** (freeform/locked aspect ratios + native `sharp` server directory processing), **14-Slider Color Grading + 9 Face-Anchored AR Lenses** (`B&W Noir`, `Vintage Sepia`, `Golden Hour`, `Crisp Vivid`, `Matte Film`, `Cool Nordic`, `Cyber Neon`, `Puppy Ears`, `Flower Crown`, `90s VHS`, etc.), and **Format Converter** (`PNG`, `JPEG`, `WebP`, `AVIF`, `TIFF`, `ICO`, `BMP`, `GIF`) supporting **Keep Original Resolution** or **Custom Resize**, alpha flattening matte, EXIF/ICC stripping, and batch `.ZIP` export.

### 4. GIF89a Motion & Video Clip Extractor (*Tools*)
- **Pure Client GIF89a Synthesizer** (`GifMakerStudio.tsx`, `gifEncoder.ts`): Median Cut 256-color quantization with 4×4 Bayer dithering, Forward/Reverse/Boomerang playback, crossfade morphing, and styled captions.
- **Video-to-Frame Clip Extractor** (`VideoClipExtractorPanel.tsx`): Trim start/end timestamps from local or remote videos and sample monotonic frame sequences directly into the GIF storyboard.

### 5. Face & ID Sort (*Tools*)
- **Offline & Cloud Identity Clustering** (`HumanClassifierStudio.tsx`): Groups batches or local server directories into per-person folders using local Python (**InsightFace `buffalo_l`**, **MediaPipe Pose Landmarker**, and **scikit-learn**) or Gemini multimodal grouping with editable cluster labels, folder export, and `.ZIP` download.

### 6. AI Image Gen (*Tools*)
Organized cleanly into **three engine tabs**:
1. **`ComfyUI`**: Zero-JSON automatic workflow builder for **Qwen 2.1 / Qwen-Image** (`UNETLoader` + `TextEncodeQwenImageEditPlus` + `AuraFlow`), **Flux / UNET**, and **SDXL / SD1.5**, plus automatic **Custom JSON (API Format)** drag-and-drop node mapping without placeholder editing.
2. **`Online Gemini / Custom REST`**: Compact protocol sub-switcher for **Online Gemini** (1K/2K/4K resolution tiers), **Custom REST** endpoints (with custom `/generate` path & `Browser Direct` / `Server Proxy` routing), and **OpenAI Images API**.
3. **`SD WebUI / Forge`**: Automatic1111 / Forge checkpoint discovery, sampler/CFG controls, and AI Edit denoise control.
- **Resolution Mode**: Toggle between **Keep Original Image Resolution** (auto-matching your AI Edit / Inpaint canvas dimensions cleanly) and **Custom Resolution / Aspect Presets**.
- **Interactive Brush & Rectangle Inpaint + Outpaint** (`InpaintOutpaintCanvas.tsx`): Paint feathered brush masks or drag rectangular regions for diffusion inpainting, or expand canvas padding (top/right/bottom/left) for outpainting—synced seamlessly to ComfyUI, SD WebUI, and Online Gemini.
- **Prompt Styles, Surprise Mix & Linked AI Assistant**: Mix up to 3 of 35 curated visual styles with adjustable intensity, inspect AI Edit renders with a **Before/After split slider**, or collaborate with the floating **AI Assistant** (`Local Gemma 4 E2B`, **Online Gemini**, **Ollama**, or any **OpenAI-compatible** endpoint).

---

## Performance & Optimization Architecture

- **Lazy Route & Studio Code-Splitting (`src/App.tsx`, `UnifiedPhotoEditor.tsx`, `ImageGenStudio.tsx`)**: Non-initial studios (`FolderGalleryStudio`, `UnifiedPhotoEditor`, `GifMakerStudio`, `HumanClassifierStudio`, `ImageGenStudio`, `DeploymentDocs`) and heavy modals (`InpaintOutpaintCanvas`, `ChecksumVerifierModal`, `FullImageLinksModal`, `CommandPalette`, `LightboxModal`, `FloatingAssistant`) are loaded dynamically via `next/dynamic` (`ssr: false`) with hover/focus chunk prefetching (`onPrefetchTab`) so the initial bundle stays lean.
- **rAF-Batched Gallery & Marquee Updates (`useExplorerSelection.ts`, `GalleryView.tsx`)**: Pointer drag marquee hit-testing runs inside `requestAnimationFrame` against cached document-space card rects with `Set` equality short-circuiting, while thumbnail decode updates coalesce per animation frame and cards use CSS layout containment (`.fv-card-contain`).
- **Multi-Layer Caching (`clientImageCache.ts`, `fetchHelpers.ts`, `galleryScraperService.ts`)**: Bounded 120 MB client Blob LRU cache with in-flight deduplication, server-side 128 MB buffer cache, and 90-second single-gallery scrape cache.
- **Next.js 16 Tuning (`next.config.ts`)**: `httpAgentOptions.keepAlive`, gzip/Brotli compression, `optimizePackageImports` for `lucide-react` & `motion`, and `serverExternalPackages` for `sharp`, `playwright-core`, and `got-scraping`.

---

## Getting Started

### Prerequisites
- **Node.js 20+** (Node 22+ recommended) & **npm 10+**
- *(Optional)* **Python 3.10+** (`npm run setup:python`) for offline Face & ID clustering (`insightface`, `mediapipe`, `scikit-learn`, `opencv-python-headless`)
- *(Optional)* **`llama.cpp` (`llama-server`)**, **Ollama**, **ComfyUI**, or **SD WebUI / Forge** for local offline AI generation and vision chat

### 1. Environment Variables
Copy `.env.example` to `.env` and configure any optional services:

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | For Cloud AI features | Server-side Google Gemini API key (`process.env.GEMINI_API_KEY`) for **Online Gemini Image Gen**, **Only Person · Exclude Landscape (AI)**, and **AI Assistant**. |
| `APP_URL` | Optional | Public origin URL of the running app (defaults to `http://localhost:3000`). |
| `CHROMIUM_PATH` | Optional | Path to local Chromium/Chrome binary for Playwright Instagram fallbacks. |
| `GEMMA_SERVER_URL`, `GEMMA_LLAMA_SERVER_BIN`, `GEMMA_MODEL_PATH`, `GEMMA_MMPROJ_PATH`, `GEMMA_LLAMA_PORT`, `GEMMA_THREADS`, `GEMMA_CTX_SIZE` | Optional | Runtime parameters for local `llama-server` Gemma 4 E2B multimodal inference. |

### 2. Install, Test & Run
```bash
npm install
npm run dev       # Starts Next.js 16 on http://localhost:3000
npm test          # Runs Node.js node:test unit suite (tsx --test)
npm run lint      # Strict TypeScript check (tsc --noEmit)
npm run build     # Builds production bundles into .next/
npm start         # Serves production build on port 3000
```

---

## Directory Structure (Overview)

```text
├── next.config.ts                     # Next.js 16 tuning, keepAlive, optimizePackageImports & headers
├── src/
│   ├── App.tsx                        # Workspace controller, lazy studio loader & cross-studio handoffs
│   ├── hooks/
│   │   └── useExplorerSelection.ts    # rAF-throttled Marquee box selection & Shift/Ctrl/Ctrl+A shortcuts
│   ├── app/
│   │   ├── layout.tsx / globals.css   # Root shell, Obsidian Atelier tokens & .fv-card-contain
│   │   └── api/                       # Health, OpenAPI 3.1, Scrape, Process, Convert, ZIP & AI routes
│   ├── components/                    # 40 modular React 19 UI studios, canvases & popovers
│   ├── server/                        # Node services: sharp processors, Gemini/Gemma, Python worker, OpenAPI
│   └── utils/                         # Deterministic pure logic, encoders, scrapers & *.test.ts suites
```

---

## REST API Reference

Inspect **`GET /api/openapi.json`** or open the in-app **Setup & Runtime** studio for live interactive requests.

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, configured capabilities, limits, and active preset/format catalogs. |
| `GET` | `/api/openapi.json` | Machine-readable OpenAPI 3.1.0 specification. |
| `GET/POST` | `/api/process` | Stateless image crop, resize, studio preset / 14-slider color grade, and optional face check. |
| `GET/POST` | `/api/convert` | Converts images across PNG/JPEG/WebP/AVIF/TIFF/ICO/BMP/GIF with Original or Custom resolution & metadata options. |
| `GET/POST` | `/api/ai/gemini/image-gen` | Server-side Online Gemini Text to Image, AI Edit, Inpaint, and Outpaint generation (1K/2K/4K). |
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

## Privacy & License

- Never commit `.env` secrets, personal cookies/session tokens, or scraped media archives.
- Session tokens entered in the UI remain strictly in-memory for active requests and are never persisted to disk.
- Licensed under **Apache-2.0**.
