/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ManualCategory = 'all' | 'getting-started' | 'studios' | 'best-practices';

export interface ManualStepTip {
  title: string;
  detail: string;
}

export interface UserManualChapter {
  id: string;
  order: string;
  category: Exclude<ManualCategory, 'all'>;
  title: string;
  subtitle: string;
  summary: string;
  whenToUse: string;
  bestResultsTips: ManualStepTip[];
  recommendedSettings?: string;
}

export interface UserManualPlaybook {
  id: string;
  title: string;
  goal: string;
  steps: string[];
}

export const USER_MANUAL_CATEGORIES: ReadonlyArray<{
  id: ManualCategory;
  label: string;
}> = [
  { id: 'all', label: 'All Chapters' },
  { id: 'getting-started', label: 'Getting Started' },
  { id: 'studios', label: 'Studio Guides' },
  { id: 'best-practices', label: 'Getting the Best Results' },
];

export const USER_MANUAL_CHAPTERS: ReadonlyArray<UserManualChapter> = [
  {
    id: 'workspace-flow',
    order: '01',
    category: 'getting-started',
    title: 'How FrameVault Works & Workspace Navigation',
    subtitle: 'Web Scrapper · Gallery · Tools · Documentation',
    summary:
      'FrameVault organizes every stage of visual production into four clean workspace partitions without forcing uploads to external clouds.',
    whenToUse:
      'Use number keys 1–7 to switch studios instantly, or press Cmd/Ctrl+K to open the Command Palette from anywhere.',
    bestResultsTips: [
      {
        title: 'Move selections effortlessly with + Tray',
        detail:
          'Stage favorite images in the floating Staging Tray from Capture Studio or Folder Gallery, then dispatch them together into Photo Editor, GIF89a Motion, or Batch AI Edit.',
      },
      {
        title: 'Select groups like a desktop file manager',
        detail:
          'Click and drag anywhere around a grid to Marquee-select multiple thumbnails, hold Shift to select a range, or Ctrl/Cmd+Click to toggle individual picks.',
      },
      {
        title: 'Choose Light or Dark theme with parity contrast',
        detail:
          'Switch themes anytime from the top header bar — color previews and neutral darkrooms adapt cleanly so you can judge exposure and skin tones accurately.',
      },
    ],
  },
  {
    id: 'capture-studio',
    order: '02',
    category: 'studios',
    title: 'Capture Studio: Fast Extraction & Data-Saving Mode',
    subtitle: 'Full-resolution masters · Bandwidth saver · Resumable .ZIP',
    summary:
      'Pull full-resolution source masters from webpages, nested gallery hubs, Picazor galleries, Instagram profiles, or pasted HTML manifests.',
    whenToUse:
      'Start here whenever you need clean highest-resolution originals from a gallery URL without manually opening dozens of pages.',
    bestResultsTips: [
      {
        title: 'Turn off Preview Images to save bandwidth',
        detail:
          'Disable the "Preview Images" toggle when extracting on metered connections or very large hubs — FrameVault still counts, inspects filenames/URLs, and exports ZIPs or folder saves without fetching preview thumbnails.',
      },
      {
        title: 'Paste raw HTML for authenticated pages',
        detail:
          'If a gallery requires an active login session in your own browser, copy the page HTML source and paste it into the HTML tab so FrameVault resolves the master image links offline.',
      },
      {
        title: 'Save directly to a local folder or resumable ZIP',
        detail:
          'On Chromium browsers, export directly into a local directory or generate a compressed .ZIP with Range 206 resume support for reliable large downloads.',
      },
    ],
    recommendedSettings: 'Large hubs: toggle Preview Images OFF · Export via Folder Save or .ZIP',
  },
  {
    id: 'folder-gallery',
    order: '03',
    category: 'studios',
    title: 'Folder Gallery: Zero-Upload Local Inspection',
    subtitle: 'Local folders · Grid/Masonry · Face filtering',
    summary:
      'Inspect local folders and nested subfolders instantaneously in browser memory with smooth zoom, metadata sorting, and AI human-portrait filtering.',
    whenToUse:
      'Open this tab whenever your photos already live on disk and you want to cull, compare, and route shots to another studio without copying files.',
    bestResultsTips: [
      {
        title: 'Switch Grid & Masonry for mixed aspect ratios',
        detail:
          'Use Grid when comparing portrait crops at uniform height, and switch to Masonry when reviewing mixed wide landscapes and vertical editorial frames.',
      },
      {
        title: 'Inspect at 100% before editing',
        detail:
          'Double-click or press Lightbox on any shot to check eye sharpness, resolution dimensions, and EXIF orientation before sending it to AI Edit or Photo Editor.',
      },
      {
        title: 'Filter Portraits quickly',
        detail:
          'Run the Human Face filter to isolate people shots from scenery, UI captures, or stray textures before running Face & ID Sort.',
      },
    ],
  },
  {
    id: 'smb-online-gallery',
    order: '03b',
    category: 'studios',
    title: 'Online SMB Gallery: Discover LAN & NAS Photo Shares',
    subtitle: 'SMB2/SMB3 discovery · Port 445 · Remote folder streaming',
    summary:
      'Discover Synology NAS, Windows, Samba, and macOS devices over your local network using SMB2/SMB3 and mDNS, authenticate safely, and stream photo libraries live.',
    whenToUse:
      'Use Online SMB Gallery whenever high-res photo archives live on another computer or studio NAS on your network.',
    bestResultsTips: [
      {
        title: 'Probe shares automatically with Find Shares',
        detail:
          'Select any discovered device and click Find Shares to inspect readable media shares before mounting.',
      },
      {
        title: 'Stream lightweight previews while exporting masters',
        detail:
          'Grid cards stream fast server-resized thumbnails while Lightbox, Photo Editor, AI Edit, and Export .ZIP fetch full-resolution originals.',
      },
    ],
    recommendedSettings: 'Port 445 (SMB2/SMB3) · Include subfolders enabled',
  },
  {
    id: 'photo-editor',
    order: '04',
    category: 'studios',
    title: 'Photo Editor & Pixel-Exact Converter',
    subtitle: '14-slider grading · 8-handle crop · Multi-format export',
    summary:
      'Color grade, crop precisely, annotate with brushes/text/stickers, and batch-convert across PNG, JPEG, WebP, AVIF, TIFF, ICO, and BMP.',
    whenToUse:
      'Use Photo Editor for deterministic, pixel-accurate framing and color grading prior to publishing or feeding clean references into AI Edit.',
    bestResultsTips: [
      {
        title: 'Keep Original Resolution when converting formats',
        detail:
          'Choose Original Resolution in the converter when migrating PNG/TIFF masters to WebP or AVIF so you shrink file size without accidental resampling.',
      },
      {
        title: 'Combine subtle Contrast + Clarity before AI Edit',
        detail:
          'Giving AI Edit a balanced, cleanly cropped reference photo yields significantly sharper structure and fewer lighting hallucinations.',
      },
      {
        title: 'Save favorite looks as presets',
        detail:
          'Dial in exposure, warmth, shadows, and vibrance across your 14 sliders, then apply presets consistently across a shoot.',
      },
    ],
    recommendedSettings: 'Web publishing: WebP or AVIF at 88–92% quality · Original pixels kept',
  },
  {
    id: 'gif-motion',
    order: '05',
    category: 'studios',
    title: 'GIF89a Motion & Video Frame Extractor',
    subtitle: 'Video clips · Frame bursts · Ping-pong loops',
    summary:
      'Extract crisp PNG frames from video clips or assemble multi-frame image bursts into smooth, looping GIF89a animations.',
    whenToUse:
      'Turn short video snippets, before/after edits, or camera bursts into lightweight shareable loops.',
    bestResultsTips: [
      {
        title: 'Use 12–15 FPS and 480–720px width for crisp motion',
        detail:
          'GIF palettes hold far cleaner gradients when width stays balanced rather than pushing 1080p at high frame rates.',
      },
      {
        title: 'Enable Ping-Pong Reverse for seamless cinemagraphs',
        detail:
          'Forward-then-backward playback removes jarring loop cuts on portraits, foliage, or AI variation sequences.',
      },
    ],
  },
  {
    id: 'face-id-sort',
    order: '06',
    category: 'studios',
    title: 'Face & ID Sort: Offline Identity Clustering',
    subtitle: 'Local Python worker · Cluster merge · Folder export',
    summary:
      'Group photos by person automatically, merge look-alike clusters with a click, and export organized per-identity folders.',
    whenToUse:
      'Ideal after shoots, events, or multi-model captures when you need every shot of a specific person gathered neatly together.',
    bestResultsTips: [
      {
        title: 'Start with clear front-facing anchor frames',
        detail:
          'Include a few sharp, evenly lit portraits in your batch — embedding clustering anchors side profiles much more reliably when a frontal frame exists.',
      },
      {
        title: 'Inspect and merge edge clusters',
        detail:
          'Dramatic sunglasses or harsh shadow shoots sometimes split into two clusters; select both and merge them before exporting folders.',
      },
    ],
  },
  {
    id: 'ai-image-gen',
    order: '07',
    category: 'studios',
    title: 'AI Image Gen & AI Edit: Simple Mode, Advanced & Auto-Tuning',
    subtitle: 'Prompt-only default · Model auto-tuning · Local & Cloud',
    summary:
      'Create from scratch (Text to Image) or transform existing photos (AI Edit) using Online Gemini or local ComfyUI / SD WebUI / Forge.',
    whenToUse:
      'Stay in Prompt Only mode for quick everyday generation and AI edits; open Advanced Features & Options whenever you want Prompt Styles, Batch Queue, Inpaint Mask, Outpaint, or manual Steps/CFG control.',
    bestResultsTips: [
      {
        title: 'Let Auto-Tuning pick Steps & CFG per model',
        detail:
          'Selecting a checkpoint automatically loads its optimal parameters — for example, Qwen Image 2.1 Turbo auto-sets 8 steps, CFG 2.0, euler sampler, and simple scheduler; Flux Schnell uses 4 steps; standard Qwen 2.1 uses 24 steps at CFG 4.0.',
      },
      {
        title: 'Keep AI Edit instructions direct and specific',
        detail:
          'State exactly what should change and what should stay fixed (e.g., "Change the wool coat to tailored emerald linen while keeping the face, pose, and window light identical").',
      },
      {
        title: 'Automate full 10–100 image galleries with AI Workflow',
        detail:
          'Switch Mode to AI Workflow to describe an entire multi-stage shoot in one prompt (for example: 50 images of one character spanning illustrations, front turnarounds, profiles, and scenes). FrameVault compiles editable stages, optionally locks Image #1 as a consistency anchor, and exports organized stage folders as a .ZIP.',
      },
      {
        title: 'Open Advanced Features & Options for Inpaint & Outpaint',
        detail:
          'Reveal Advanced mode when you need Brush/Box Inpaint masking, 4-edge Outpaint canvas expansion, multi-reference Swaps (Image 2–5), curated Prompt Styles, or LLM Prompt Director concepts.',
      },
    ],
    recommendedSettings:
      'Qwen 2.1 Turbo: 8 steps · CFG 2.0 · euler | Flux Schnell: 4 steps · CFG 1.0 | SDXL: 28 steps · CFG 6.5',
  },
  {
    id: 'prompt-and-hardware-best-practices',
    order: '08',
    category: 'best-practices',
    title: 'How to Get the Best Quality & Speed Out of FrameVault',
    subtitle: 'Prompt craft · Seed locking · End-to-end pipelines',
    summary:
      'Practical habits that noticeably improve visual fidelity, color consistency, and local GPU throughput across every studio.',
    whenToUse:
      'Review these techniques whenever outputs feel soft, overly stylized, or inconsistent across multiple edits.',
    bestResultsTips: [
      {
        title: 'Write prompts in visual order: Subject → Action → Lighting → Camera/Medium',
        detail:
          'Concrete lighting and material nouns ("soft north window light, brushed aluminum, natural skin texture") outperform vague buzzwords like "8k ultra hyperrealistic".',
      },
      {
        title: 'Lock your Seed in Advanced mode to iterate cleanly',
        detail:
          'Once a composition works, click Lock Active Seed next to the Seed box and tweak only a phrase or lighting cue so the framing stays anchored.',
      },
      {
        title: 'Never over-step Turbo or Lightning models',
        detail:
          'Distilled Turbo models like Qwen Image 2.1 Turbo and SDXL Turbo degrade if pushed to 30+ steps or high CFG. Keep them on their auto-tuned 4–8 steps and low CFG (1.0–2.5).',
      },
      {
        title: 'Use Original Resolution in AI Edit unless reframing',
        detail:
          'In Advanced AI Edit mode, keeping Original Resolution avoids distortion when retouching portraits or removing unwanted objects.',
      },
    ],
  },
];

export const USER_MANUAL_PLAYBOOKS: ReadonlyArray<UserManualPlaybook> = [
  {
    id: 'playbook-quick-ai-edit',
    title: '1-Minute Clean Photo Retouch (AI Edit)',
    goal: 'Remove distractions or restyle a local photo while preserving subject identity.',
    steps: [
      'Open Folder Gallery (key 2) or drag your photo straight into AI Image Gen (key 6) -> AI Edit.',
      'Stay in Prompt Only mode for speed, verify your engine is Ready, and describe only what should change.',
      'Hit Apply AI Edit — if using Qwen Image 2.1 Turbo locally, auto-tuning runs at 8 steps / CFG 2.0 automatically.',
      'Switch to Before/After Compare on the output stage to verify details before exporting.',
    ],
  },
  {
    id: 'playbook-bandwidth-scrape-to-gallery',
    title: 'Low-Data Gallery Harvest & Curated Archive',
    goal: 'Collect clean portrait assets without wasting mobile data or disk space.',
    steps: [
      'In Capture Studio (key 1), turn Preview Images OFF before pasting a large gallery or hub URL.',
      'Inspect the extracted count and filenames, filter or select desired items, and Save to Folder or export .ZIP.',
      'Open Folder Gallery (key 2) offline, enable Human Face Filter, and add top picks to + Tray.',
      'Send the + Tray straight to Photo Editor (key 3) to batch-convert keepers to WebP or AVIF.',
    ],
  },
  {
    id: 'playbook-advanced-outpaint-grade',
    title: 'Editorial Re-Frame & Color Grade Pipeline',
    goal: 'Expand a tight vertical crop into a widescreen header with film-grade color.',
    steps: [
      'Open AI Image Gen (key 6) -> AI Edit and click Open on Advanced Features & Options.',
      'Choose Outpaint, click a 16:9 preset or dial Left/Right edge padding, and prompt the surrounding scene.',
      'Click Send to Photo Editor on the generated result.',
      'Apply a balanced Curve/Golden Hour look and export exact target dimensions.',
    ],
  },
];

export function filterUserManualChapters(
  category: ManualCategory,
  searchQuery: string
): UserManualChapter[] {
  const q = searchQuery.trim().toLowerCase();
  return USER_MANUAL_CHAPTERS.filter((chapter) => {
    if (category !== 'all' && chapter.category !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      chapter.title,
      chapter.subtitle,
      chapter.summary,
      chapter.whenToUse,
      chapter.recommendedSettings || '',
      ...chapter.bestResultsTips.map((t) => `${t.title} ${t.detail}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
