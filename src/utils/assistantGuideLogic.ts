/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { UnifiedEditorTool, WorkspaceTabId } from './unifiedEditorLogic';
import { IMAGE_GEN_STYLES } from './imageGenStyles';
import { isCreativePromptRequest } from './promptArchitectLogic';

export interface AssistantActionTarget {
  id: string;
  label: string;
  tab: WorkspaceTabId;
  editorTool?: UnifiedEditorTool;
  description: string;
}

export interface AssistantQuickPrompt {
  id: string;
  label: string;
  prompt: string;
}

export interface AssistantAppContext {
  activeTab: WorkspaceTabId;
  extractedCount: number;
  trayCount: number;
}

export const STUDIO_DIRECTORY_META: Record<
  WorkspaceTabId,
  { name: string; summary: string; keyActions: string[] }
> = {
  scraper: {
    name: 'Capture Studio',
    summary:
      'Extract full-resolution images from webpages, nested multi-gallery hubs, Instagram profiles, in-tab relays, or pasted HTML—then verify lossless .ZIP or direct folder downloads.',
    keyActions: [
      'Paste any webpage URL and click Extract Full Images',
      'Toggle Follow Linked Detail Webpages to un-shrink thumbnails',
      'Switch tabs for Nested Galleries, Instagram Profile, Open-Tab Harvester, or Paste HTML',
      'Use SHA-256 Verify Checksums to audit every downloaded image before finishing',
    ],
  },
  gallery: {
    name: 'Folder Gallery',
    summary:
      'Browse local computer folders cleanly with adjustable thumbnail zoom, sorting, masonry/grid views, full-screen lightbox inspection, and instant routing to other studios.',
    keyActions: [
      'Click Pick Folder to load local photos safely in the browser',
      'Adjust grid zoom, sort order, or view photos full-screen',
      'Send selected photos to Photo Editor, Face Sort, GIF89a, AI Edit, or AI Assistant',
    ],
  },
  smb: {
    name: 'Online SMB Gallery',
    summary:
      'Discover SMB2/SMB3 devices on your local network (port 445 & mDNS), browse shared folders on a NAS, Mac, or Windows PC, and stream remote photos into every FrameVault studio.',
    keyActions: [
      'Click Scan LAN Devices to probe your local network for SMB2/SMB3 shares',
      'Enter host, share name, or UNC/smb:// address and authenticate with volatile session isolation',
      'Browse remote subfolders, inspect in fullscreen Lightbox, export .ZIP, or send photos to Photo Editor and AI Edit',
    ],
  },
  editor: {
    name: 'Photo Editor',
    summary:
      'Unified gallery-style image editor combining Rotate & Flip, Paint & Erase brushwork, Text overlays, Stickers & Image stamps, Aspect-Ratio Crop & Resize, Color Filters & AR Lenses, and Convert Format (PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, GIF).',
    keyActions: [
      'Switch between Rotate, Paint, Text, Stickers, Crop, Filters, and Convert Format from one unified toolbar',
      'Convert images between PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, and GIF or batch-export processed sets',
    ],
  },
  gif: {
    name: 'GIF89a Motion',
    summary:
      'Build looping animated GIFs from extracted images or trim segments from video clips with 256-color quantization, Bayer dithering, boomerang loops, and text captions.',
    keyActions: [
      'Extract frames from a local or URL video clip',
      'Reorder frames, tune FPS / boomerang loop / crossfade, and export GIF89a',
    ],
  },
  classifier: {
    name: 'Face & ID Sort',
    summary:
      'Filter out landscapes and non-person frames using AI human face detection and cluster recurring portraits by identity.',
    keyActions: [
      'Isolate portraits with AI person detection',
      'Group matching faces into identity clusters and export sorted sets',
    ],
  },
  generate: {
    name: 'AI Image Gen',
    summary:
      'Generate or transform images (Text to Image and AI Edit) with Online Gemini AI or local SD WebUI / Forge, ComfyUI, OpenAI-compatible Images API, and custom REST servers.',
    keyActions: [
      'Stack up to 3 Prompt Styles (Cinema, Illustration, 3D Craft, Print) and adjust Style Strength',
      'Click Surprise Mix to pair a creative prompt with matching artistic styles',
      'Switch to AI Edit to restyle or edit an existing photo',
    ],
  },
  docs: {
    name: 'User Manual & Docs',
    summary:
      'Interactive User Manual, API endpoints, OpenAPI reference, and local connection guides for Online Gemini and local inference engines.',
    keyActions: [
      'Browse the interactive User Manual and studio playbooks',
      'Review REST endpoints and OpenAPI specification',
    ],
  },
  settings: {
    name: 'Settings',
    summary:
      'Unified configuration hub for Look & Feel themes, AI Assistant & Image Gen engines, Batch Export Presets, Capture defaults, and local storage resets.',
    keyActions: [
      'Customize themes, accent hue, typography, corners, and spacing density',
      'Configure Online Gemini, Ollama, OpenAI-compatible, ComfyUI, and SD WebUI backends',
      'Manage Batch Export Presets, Data Saver capture defaults, and local storage resets',
    ],
  },
};

export function getAssistantQuickPrompts(
  activeTab: WorkspaceTabId
): AssistantQuickPrompt[] {
  const baseTour: AssistantQuickPrompt = {
    id: 'tour',
    label: 'Give me a tour of the app',
    prompt: 'Give me a quick overview of all the studios in FrameVault and how they connect.',
  };

  switch (activeTab) {
    case 'scraper':
      return [
        {
          id: 'scraper-fullres',
          label: 'How to capture full-res images?',
          prompt: 'How do I capture full-resolution images from a webpage or Instagram profile without getting thumbnails?',
        },
        {
          id: 'scraper-lossless',
          label: 'Verify lossless downloads',
          prompt: 'How do I make sure my .ZIP or folder download did not miss any images and verify checksums?',
        },
        baseTour,
      ];
    case 'gallery':
      return [
        {
          id: 'gallery-browse',
          label: 'Browse & sort a local folder',
          prompt: 'How do I browse a local folder and send selected photos to edit or sort faces?',
        },
        {
          id: 'gallery-edit',
          label: 'Where are edit & filter tools?',
          prompt: 'Where can I rotate, paint, add text/stickers, crop, or filter photos from my folder?',
        },
        baseTour,
      ];
    case 'smb':
      return [
        {
          id: 'smb-discover',
          label: 'How to discover SMB devices?',
          prompt: 'How does Online SMB Gallery discover NAS, Mac, or Windows shares on my local network?',
        },
        {
          id: 'smb-connect',
          label: 'Connect with UNC path & credentials',
          prompt: 'How do smb:// or \\\\server\\share addresses work and how are credentials protected?',
        },
        baseTour,
      ];
    case 'editor':
      return [
        {
          id: 'editor-tools',
          label: 'How to use Rotate, Paint & Stickers?',
          prompt: 'How do all 6 tools inside the unified Photo Editor work together?',
        },
        {
          id: 'editor-batch',
          label: 'Batch crop or grade multiple photos',
          prompt: 'How can I apply crop sizes or color filters cleanly across multiple images?',
        },
        baseTour,
      ];
    case 'gif':
      return [
        {
          id: 'gif-video',
          label: 'Turn a video clip into a GIF',
          prompt: 'How do I extract frames from a video clip and export a crisp looping GIF89a?',
        },
        {
          id: 'gif-quality',
          label: 'Improve GIF loops & dithering',
          prompt: 'What settings control boomerang looping, frame delay, and Bayer dithering?',
        },
        baseTour,
      ];
    case 'classifier':
      return [
        {
          id: 'face-isolate',
          label: 'Filter only human portraits',
          prompt: 'How do I exclude landscapes and group photos by person identity?',
        },
        baseTour,
      ];
    case 'generate':
      return [
        {
          id: 'gen-craft-prompt',
          label: 'Write a detailed image prompt for me',
          prompt:
            'Write a vivid image prompt for an atmospheric architectural greenhouse at sunrise, plus suggest negative keywords and style.',
        },
        {
          id: 'gen-styles',
          label: 'How do Prompt Styles work?',
          prompt: 'How do I combine Prompt Styles, adjust Style Strength, or use Surprise Mix in AI Image Gen?',
        },
        {
          id: 'gen-img2img',
          label: 'Restyle or edit a photo (AI Edit)',
          prompt: 'How do I load an image into AI Edit and transform its style?',
        },
      ];
    case 'docs':
      return [
        baseTour,
        {
          id: 'docs-engines',
          label: 'Where do I configure AI engines?',
          prompt: 'How do I configure Online Gemini or connect local Ollama / ComfyUI / SD WebUI?',
        },
        {
          id: 'docs-shortcuts',
          label: 'Keyboard shortcuts & Working Tray',
          prompt: 'What keyboard shortcuts exist and how does the Working Tray pass photos between studios?',
        },
      ];
    case 'settings':
    default:
      return [
        baseTour,
        {
          id: 'settings-engines',
          label: 'Connect Gemini or local AI',
          prompt: 'How do I configure Online Gemini or connect local Ollama / ComfyUI / SD WebUI?',
        },
        {
          id: 'settings-presets',
          label: 'Configure export presets & themes',
          prompt: 'How do themes, batch export presets, and capture data-saver mode work?',
        },
      ];
  }
}

export function buildAssistantSystemPrompt(ctx: AssistantAppContext): string {
  const current = STUDIO_DIRECTORY_META[ctx.activeTab];
  const directoryLines = (Object.keys(STUDIO_DIRECTORY_META) as WorkspaceTabId[])
    .map((tab) => `- ${STUDIO_DIRECTORY_META[tab].name}: ${STUDIO_DIRECTORY_META[tab].summary}`)
    .join('\n');

  return [
    'You are the FrameVault AI Assistant, a friendly, concise, expert guide built into the FrameVault creative studio app.',
    `The user is currently viewing "${current.name}". Extracted images in session: ${ctx.extractedCount}. Items staged in Working Tray: ${ctx.trayCount}.`,
    'Available FrameVault studios:',
    directoryLines,
    'Shortcuts & cross-studio features:',
    '- Press Cmd/Ctrl+K anytime to open Quick Jump Command Palette, or keys 1-7 to switch studios.',
    '- Working Tray stages selected images so you can pass them between Folder Gallery, Photo Editor, GIF89a Motion, Face & ID Sort, AI Image Gen (AI Edit), and the AI Assistant.',
    '- Capture Studio supports lossless verified .ZIP and direct folder downloads with SHA-256 verification and automatic missing-file retries.',
    '- AI Engines in the top header lets users pick Online Gemini AI, Ollama, or OpenAI-compatible endpoints.',
    `- AI Image Gen supports mixing visual style presets (${IMAGE_GEN_STYLES.map((s) => s.name).join(', ')}). When the user asks you to write or improve an image generation prompt (or attaches an image to restyle), format your answer with crisp "Prompt:" and "Negative:" lines and optionally name 1-2 matching style presets so they can click "Use in AI Image Gen" right away.`,
    'Always give clear, step-by-step guidance referencing exact studio and button names. If the user attaches images, analyze them directly and suggest helpful next studios (e.g., Photo Editor, AI Edit, GIF89a).',
  ].join('\n');
}

interface GuideRule {
  id: string;
  keywords: RegExp;
  reply: string;
}

const APP_GUIDE_RULES: GuideRule[] = [
  {
    id: 'tour',
    keywords: /\b(tour|overview|all studios|what can this app|how does.*app work|walkthrough|help me start|get started)\b/i,
    reply: [
      '**Welcome to FrameVault** — here is how the 8 studios fit together:',
      '1. **Capture Studio**: Extract full-resolution images from webpages, nested multi-gallery hubs, or Instagram profiles, then save them cleanly with lossless SHA-256 verification.',
      '2. **Folder Gallery**: Open any folder on your computer to browse, zoom, inspect full-screen, and send photos straight into any processing tool.',
      '3. **Online SMB Gallery**: Discover SMB2/SMB3 devices across your local network and stream remote NAS, Mac, or Windows photo shares.',
      '4. **Photo Editor**: One unified canvas for **Rotate & Flip**, **Paint & Erase**, **Text**, **Stickers & Images**, **Crop & Resize**, and **Filters & AR Lenses**.',
      '5. **GIF89a Motion**: Turn video clips or photo sequences into crisp looping animated GIFs.',
      '6. **Face & ID Sort**: Filter out landscapes to keep only human portraits and cluster recurring faces.',
      '7. **AI Image Gen**: Create images from text or restyle photos (**AI Edit**) with **Prompt Styles**, **Surprise Mix**, Online Gemini AI, ComfyUI, or SD WebUI.',
      '8. **User Manual & Docs**: User guide, API docs, and connection details. Use **⌘K** (or **Ctrl+K**) anytime to jump studios!',
    ].join('\n'),
  },
  {
    id: 'smb-gallery',
    keywords: /\b(smb|smb2|smb3|nas|samba|cifs|network share|unc|discover device|online gallery|port 445)\b/i,
    reply: [
      'Use **Online SMB Gallery** (under **Gallery** in the sidebar) to discover and browse network shares:',
      '- Click **Scan LAN** to probe your subnet on TCP **port 445** (SMB2/SMB3 Negotiate) and mDNS (`_smb._tcp.local`).',
      '- Select a discovered device or paste an address like `smb://192.168.1.50/Photos` or `\\\\Studio-NAS.local\\Pictures`, enter credentials if required, and click **Connect & Open Online Gallery**.',
      '- Credentials stay only in volatile server session memory and are never saved in URLs or browser storage.',
    ].join('\n'),
  },
  {
    id: 'capture-lossless',
    keywords: /\b(download|zip|miss|missing|checksum|sha-?256|lossless|verify|extract|scrape|crawl|instagram|harvester|un-shrink|full[- ]?res)\b/i,
    reply: [
      'To capture full-resolution images and ensure zero missing files:',
      '- In **Capture Studio**, keep **Follow Linked Detail Webpages** checked so thumbnail links automatically upgrade to full-res master files.',
      '- For multi-gallery pages, Instagram profiles, or blocked tabs, switch the source tabs (**Nested Galleries**, **Instagram Profile**, or **Open-Tab Harvester**).',
      '- Every **.ZIP** or **Direct Folder Save** validates downloaded image bytes, retries failed transfers automatically, and lets you inspect exact counts and **SHA-256 Checksums** before finishing.',
    ].join('\n'),
  },
  {
    id: 'photo-editor',
    keywords: /\b(edit|editor|rotate|flip|paint|brush|erase|text|sticker|crop|resize|filter|lens|color grade|grading|convert|format|webp|avif|png|jpeg|jpg|ico|bmp|tiff)\b/i,
    reply: [
      'All editing and format conversion tools live inside one unified **Photo Editor**:',
      '- Use the top tool selector to switch cleanly between **Rotate & Flip**, **Paint & Erase**, **Text**, **Stickers & Images**, **Crop & Resize**, **Filters & Lenses**, and **Convert Format**.',
      '- Inside **Convert Format**, drop any image (or send one from **Capture**, **Folder Gallery**, **Working Tray**, or **AI Image Gen**) to convert it to **PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, or GIF** with quality, matte background, scaling, and batch ZIP export.',
    ].join('\n'),
  },
  {
    id: 'image-gen',
    keywords: /\b(style|styles|surprise mix|image gen|generate|ai edit|img2img|comfy|a1111|webui|forge|prompt|cfg|seed|banana)\b/i,
    reply: [
      'In **AI Image Gen**, you can synthesize or restyle images online or locally:',
      '- **Prompt Styles**: Click up to **3 styles** across **Cinema**, **Illustration**, **3D Craft**, and **Print** to fuse aesthetics together, choose **Subtle / Balanced / Bold** strength, or preview the compiled prompt before generating.',
      '- **Surprise Mix**: Click **Surprise Mix** above the Prompt box to load an inventive scene paired with complementary styles.',
      '- **AI Edit**: Switch Mode to **AI Edit** (or click **AI Edit** on any photo) and drop or paste (`Ctrl+V`) a reference photo.',
    ].join('\n'),
  },
  {
    id: 'gif-motion',
    keywords: /\b(gif|gif89a|video|clip|frame|frames|boomerang|dither|animation|loop)\b/i,
    reply: [
      'Use **GIF89a Motion** to turn images or video into looping GIFs:',
      '- Upload a video clip (or paste a video URL) to extract evenly spaced frames across a trimmed time window.',
      '- Reorder frames, enable **Boomerang** or crossfades, tune FPS and Bayer dithering, add text overlays, and export a crisp 256-color **GIF89a**.',
    ].join('\n'),
  },
  {
    id: 'face-sort',
    keywords: /\b(face|portrait|identity|cluster|classifier|person|exclude landscape)\b/i,
    reply: [
      'Open **Face & ID Sort** to isolate and organize portraits:',
      '- Run AI person scanning to separate portraits from landscapes or background clutter.',
      '- Group recurring faces into identity clusters so you can preview or export shots of specific people.',
    ].join('\n'),
  },
  {
    id: 'folder-gallery',
    keywords: /\b(folder|local files|pick folder|working tray|tray|stage|zoom|masonry)\b/i,
    reply: [
      'Use **Folder Gallery** and the **Working Tray** to move photos effortlessly:',
      '- In **Folder Gallery**, click **Pick Folder** to inspect local images with adjustable grid zoom, sorting, and fullscreen lightbox comparison.',
      '- Add images to the **Working Tray** (`+ Tray`) to carry a working set across **Photo Editor**, **GIF89a Motion**, **Face Sort**, **AI Image Gen**, or right here into **AI Assistant**.',
    ].join('\n'),
  },
  {
    id: 'engines-setup',
    keywords: /\b(setting|settings|config|configure|engine|engines|gemini|ollama|openai|api|cors|setup|shortcut|keyboard|theme|dark|light|preset|presets)\b/i,
    reply: [
      'All preferences live in one place under **Settings** (bottom of the sidebar, gear button in the header, or press **9**):',
      '- **Appearance & Themes**: Switch presets, accent color, typography, corner radius, and workspace spacing.',
      '- **AI Engines**: Connect **Built-in Gemma**, **Online Gemini**, **Ollama**, **OpenAI API**, **ComfyUI**, or **A1111 / Forge**.',
      '- **Export Presets & Capture**: Create WebP/JPEG/PNG batch presets, toggle Capture **Data Saver** previews, set proxy/Instagram defaults, or reset stored preferences.',
    ].join('\n'),
  },
];

/**
 * Answers questions about using FrameVault directly when the user asks an app-guidance
 * question without an active LLM or as an instant fallback. Returns null if the question
 * does not match app-navigation/help topics.
 */
export function answerAppGuideOffline(
  question: string,
  ctx: AssistantAppContext
): { reply: string; matchedTopic: string } | null {
  const q = question.trim();
  if (!q) return null;
  if (isCreativePromptRequest(q)) return null;

  for (const rule of APP_GUIDE_RULES) {
    if (rule.keywords.test(q)) {
      return { reply: rule.reply, matchedTopic: rule.id };
    }
  }

  // Fallback contextual guidance when user explicitly asks "where", "how", or "help"
  if (/\b(how|where|help|guide|what|why|can i)\b/i.test(q)) {
    const current = STUDIO_DIRECTORY_META[ctx.activeTab];
    return {
      matchedTopic: `context-${ctx.activeTab}`,
      reply: [
        `You are currently in **${current.name}** — ${current.summary}`,
        ...current.keyActions.map((step) => `- ${step}`),
        'Ask me about **capturing full-res images**, **verifying lossless downloads**, **Photo Editor tools**, **GIF89a**, **Face Sort**, or **AI Image Gen styles** anytime.',
      ].join('\n'),
    };
  }

  return null;
}

/**
 * Extracts up to 3 relevant clickable navigation buttons from an assistant prompt/response
 * so users can jump straight to the recommended studio or editor tool.
 */
export function suggestAssistantActions(
  text: string,
  activeTab: WorkspaceTabId
): AssistantActionTarget[] {
  const hay = text.toLowerCase();
  const actions: AssistantActionTarget[] = [];
  const seen = new Set<string>();

  const add = (action: AssistantActionTarget) => {
    if (seen.has(action.id)) return;
    seen.add(action.id);
    actions.push(action);
  };

  if (/\b(capture studio|extract|scrape|crawl|instagram|checksum|harvester|zip|lossless)\b/.test(hay) && activeTab !== 'scraper') {
    add({
      id: 'go-scraper',
      label: 'Open Capture Studio',
      tab: 'scraper',
      description: 'Extract images & verify checksums',
    });
  }
  if (/\b(folder gallery|pick folder|local folder)\b/.test(hay) && activeTab !== 'gallery') {
    add({
      id: 'go-gallery',
      label: 'Open Folder Gallery',
      tab: 'gallery',
      description: 'Browse local image folders',
    });
  }
  if (/\b(online smb|smb gallery|smb|nas|network share)\b/.test(hay) && activeTab !== 'smb') {
    add({
      id: 'go-smb',
      label: 'Open Online SMB Gallery',
      tab: 'smb',
      description: 'Discover LAN devices & SMB shares',
    });
  }
  if (/\b(sticker|stickers)\b/.test(hay)) {
    add({
      id: 'go-editor-stickers',
      label: activeTab === 'editor' ? 'Jump to Stickers' : 'Open Editor · Stickers',
      tab: 'editor',
      editorTool: 'stickers',
      description: 'Insert badges & image cutouts',
    });
  } else if (/\b(crop|resize)\b/.test(hay)) {
    add({
      id: 'go-editor-crop',
      label: activeTab === 'editor' ? 'Jump to Crop' : 'Open Editor · Crop',
      tab: 'editor',
      editorTool: 'crop',
      description: 'Aspect-ratio frame & batch resize',
    });
  } else if (/\b(filter|filters|lenses|color grade)\b/.test(hay)) {
    add({
      id: 'go-editor-filters',
      label: activeTab === 'editor' ? 'Jump to Filters' : 'Open Editor · Filters',
      tab: 'editor',
      editorTool: 'filters',
      description: 'Color grading & AR lenses',
    });
  } else if (/\b(photo editor|rotate|paint|brush|text overlay)\b/.test(hay) && activeTab !== 'editor') {
    add({
      id: 'go-editor',
      label: 'Open Photo Editor',
      tab: 'editor',
      description: 'Rotate, paint, text, crop & filters',
    });
  }
  if (/\b(gif89a|gif|boomerang|video clip)\b/.test(hay) && activeTab !== 'gif') {
    add({
      id: 'go-gif',
      label: 'Open GIF89a Motion',
      tab: 'gif',
      description: 'Create looping GIFs from clips or frames',
    });
  }
  if (/\b(face & id|face sort|portrait|identity|classifier)\b/.test(hay) && activeTab !== 'classifier') {
    add({
      id: 'go-classifier',
      label: 'Open Face & ID Sort',
      tab: 'classifier',
      description: 'Filter & cluster portraits',
    });
  }
  if (/\b(ai image gen|prompt style|surprise mix|ai edit|img2img|comfyui|webui|generate)\b/.test(hay) && activeTab !== 'generate') {
    add({
      id: 'go-generate',
      label: 'Open AI Image Gen',
      tab: 'generate',
      description: 'Generate & style AI images',
    });
  }
  if (/\b(setup & runtime|openapi|rest api|cors|user manual)\b/.test(hay) && activeTab !== 'docs') {
    add({
      id: 'go-docs',
      label: 'Open User Manual & Docs',
      tab: 'docs',
      description: 'View user manual, API & runtime docs',
    });
  }
  if (/\b(settings|theme|themes|export preset|ai engine|data saver|ollama|comfyui)\b/.test(hay) && activeTab !== 'settings') {
    add({
      id: 'go-settings',
      label: 'Open Settings',
      tab: 'settings',
      description: 'Configure themes, AI engines & presets',
    });
  }

  return actions.slice(0, 3);
}
