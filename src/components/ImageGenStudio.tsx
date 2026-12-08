'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import JSZip from 'jszip';
import {
  AlertCircle,
  ArrowRightLeft,
  Bookmark,
  BookOpen,
  Brush,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cloud,
  Code2,
  Dices,
  Download,
  Expand,
  FileArchive,
  FileJson,
  FolderOpen,
  Globe,
  History,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  Upload,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildDefaultExtraReferenceRole,
  clampDimension,
  DEFAULT_IMAGE_GEN_SETTINGS,
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DEFAULT_SAMPLERS_BY_BACKEND,
  DiscoveredImageGenModel,
  EXTRA_REFERENCE_ROLE_OPTIONS,
  GeminiImageSize,
  GeneratedImageArtifact,
  generatedArtifactToScrapedImage,
  GEMINI_REST_SUB_PROTOCOLS,
  getDefaultBaseUrlForBackend,
  getImageGenStudioTabForBackend,
  IMAGE_GEN_ASPECT_PRESETS,
  IMAGE_GEN_BACKEND_PRESETS,
  IMAGE_GEN_STUDIO_TABS,
  ImageGenBackendType,
  ImageGenEndpointSettings,
  ImageGenGenerationMode,
  ImageGenRequestParams,
  ImageGenResolutionMode,
  ImageGenTransportMode,
  isOnlineImageGenBackend,
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  loadImageGenSettings,
  mapDimensionsToGeminiAspectRatio,
  MAX_EXTRA_REFERENCE_IMAGES,
  normalizeImageGenBaseUrl,
  ONLINE_GEMINI_IMAGE_MODELS,
  type ReferenceImageSlot,
  resolveBackendForStudioTab,
  resolveImageGenTargetDimensions,
  resolveImageGenTransport,
  sanitizeCustomEndpointPath,
  saveImageGenSettings,
  selectGeminiTierForDimensions,
  STARTER_IMAGE_PROMPTS,
} from '../utils/localImageGenConfig';
import {
  buildQuickEditPresetPromptUpdate,
  COMFY_PIPELINE_OPTIONS,
  type ComfyAutoBindOptions,
  type ComfyPipelinePreset,
  type ComfyServerCapabilities,
  computeMatchedAspectDimensions,
  DEFAULT_COMFY_AUTO_BIND,
  deleteComfyWorkflowPreset,
  detectComfyPipelineFromModel,
  filterQuickEditPresets,
  inspectComfyWorkflow,
  loadCachedComfyCapabilities,
  loadSavedComfyWorkflows,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  QUICK_EDIT_CATEGORIES,
  QUICK_EDIT_PRESETS,
  type QuickEditCategory,
  type QuickEditPreset,
  resolveComfyModelAndLoader,
  saveComfyWorkflowPreset,
  type SavedComfyWorkflowPreset,
} from '../utils/comfyWorkflowUtils';
import {
  discoverImageGenModels,
  generateImagesWithLocalBackend,
} from '../utils/localImageGenClient';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
  filterImageGenStyles,
  getSelectedStylePresets,
  IMAGE_GEN_STYLE_CATEGORIES,
  IMAGE_GEN_STYLE_INTENSITIES,
  IMAGE_GEN_STYLES,
  type ImageGenStyleCategory,
  type ImageGenStyleIntensity,
  MAX_ACTIVE_IMAGE_STYLES,
  rollSurprisePromptAndStyles,
  toggleStyleSelection,
} from '../utils/imageGenStyles';
import { triggerBlobDownload } from '../utils/downloader';
import {
  ensureImageDataUrlInBrowser,
  runPromptArchitectWithLlm,
} from '../utils/customLlmClient';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  CustomLlmSettings,
  getActiveEngineDisplayName,
  loadCustomLlmSettings,
} from '../utils/customLlmConfig';
import {
  getDimensionsForAspectRatio,
  type ImageGenPromptDraft,
  type PromptVariationItem,
} from '../utils/promptArchitectLogic';
import { resolveSeededPreviewUrl } from '../utils/folderGalleryLogic';
import type { ScrapedImage } from '../utils/scraperLogic';
import {
  appendBatchQueueItems,
  type BatchQueueItem,
  type BatchResolutionMode,
  buildBatchItemRequestParams,
  buildBatchOutputFilename,
  clearCompletedBatchItems,
  MAX_BATCH_QUEUE_ITEMS,
  removeBatchQueueItem,
  resetAllBatchItemsToPending,
  retryFailedBatchItems,
  runBatchImageProcessing,
  summarizeBatchQueue,
} from '../utils/batchImageGenLogic';
import type { InpaintOutpaintCanvasHandle } from './InpaintOutpaintCanvas';
import { ImageGenOutputStage } from './ImageGenOutputStage';
import { AiWorkflowPanel } from './AiWorkflowPanel';
import { AiWorkflowOutputStage } from './AiWorkflowOutputStage';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowStepItem,
  type AiWorkflowTemplate,
  buildWorkflowStepRequestParams,
  expandWorkflowPlanToItems,
  planGalleryWorkflowWithLlm,
  summarizeWorkflowItems,
} from '../utils/aiWorkflowPlanner';
import {
  IMAGE_GEN_UI_MODE_EVENT,
  type ImageGenQuickRecipe,
  type ImageGenUiMode,
  type PromptHistoryEntry,
  pushPromptHistoryEntry,
  type QueuedGenJob,
  readImageGenUiMode,
  readPromptHistory,
  writeImageGenUiMode,
  writePromptHistory,
} from '../utils/imageGenUxLogic';
import {
  formatAutoTunedSummary,
  QUICK_LOCAL_MODEL_SUGGESTIONS,
  resolveRecommendedModelSettings,
} from '../utils/imageGenModelPresets';

const InpaintOutpaintCanvas = dynamic(
  () => import('./InpaintOutpaintCanvas').then((m) => m.InpaintOutpaintCanvas),
  { ssr: false }
);
import {
  clampMaskBlur,
  clampOutpaintPad,
  computeOutpaintPresetPadding,
  DEFAULT_INPAINT_SETTINGS,
  DEFAULT_OUTPAINT_SETTINGS,
  INPAINT_FILL_MODE_OPTIONS,
  OUTPAINT_PRESET_BUTTONS,
  type Img2ImgEditSubMode,
  type InpaintFillMode,
  type InpaintSettings,
  type InpaintTool,
  type MaskCoverageStats,
  type OutpaintEdgeFill,
  type OutpaintGeometry,
  type OutpaintSettings,
} from '../utils/inpaintOutpaintLogic';

interface ImageGenStudioProps {
  seededInitImage?: ScrapedImage | null;
  onClearSeededInit?: () => void;
  seededBatchImages?: ScrapedImage[];
  onClearSeededBatch?: () => void;
  pendingPromptDraft?: ImageGenPromptDraft | null;
  onClearPendingPromptDraft?: () => void;
  onOpenChatForPrompt?: (seedPrompt: string, initImageDataUrl?: string) => void;
  onOpenSetupDocs?: () => void;
  onNotify?: (message: string) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  onSendToImageEditor?: (targets: ScrapedImage[]) => void;
  onSendToGifMaker?: (targets: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (targets: ScrapedImage[]) => void;
}

const SAMPLE_QWEN_EDIT_COMFY_WORKFLOW = JSON.stringify(
  {
    '1': {
      class_type: 'UNETLoader',
      inputs: { unet_name: 'qwen_image_edit_fp8_e4m3fn.safetensors', weight_dtype: 'default' },
    },
    '2': {
      class_type: 'CLIPLoader',
      inputs: { clip_name: 'qwen_2.5_vl_7b_fp8_scaled.safetensors', type: 'qwen_image', device: 'default' },
    },
    '3': {
      class_type: 'VAELoader',
      inputs: { vae_name: 'qwen_image_vae.safetensors' },
    },
    '4': {
      class_type: 'ModelSamplingAuraFlow',
      inputs: { model: ['1', 0], shift: 3.1 },
    },
    '5': {
      class_type: 'LoadImage',
      inputs: { image: 'input.png' },
    },
    '6': {
      class_type: 'VAEEncode',
      inputs: { pixels: ['5', 0], vae: ['3', 0] },
    },
    '7': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { clip: ['2', 0], vae: ['3', 0], image1: ['5', 0], prompt: 'Edit instruction' },
    },
    '8': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { clip: ['2', 0], vae: ['3', 0], image1: ['5', 0], prompt: '' },
    },
    '10': {
      class_type: 'KSampler',
      inputs: {
        seed: 1,
        steps: 20,
        cfg: 4.0,
        sampler_name: 'euler',
        scheduler: 'simple',
        denoise: 1.0,
        model: ['4', 0],
        positive: ['7', 0],
        negative: ['8', 0],
        latent_image: ['6', 0],
      },
    },
    '11': {
      class_type: 'VAEDecode',
      inputs: { samples: ['10', 0], vae: ['3', 0] },
    },
    '12': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'framevault_qwen', images: ['11', 0] },
    },
  },
  null,
  2
);

export const ImageGenStudio: React.FC<ImageGenStudioProps> = ({
  seededInitImage = null,
  onClearSeededInit,
  seededBatchImages = [],
  onClearSeededBatch,
  pendingPromptDraft = null,
  onClearPendingPromptDraft,
  onOpenChatForPrompt,
  onOpenSetupDocs,
  onNotify,
  onStageInTray,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToGemmaCaptioner,
}) => {
  const [settings, setSettings] = useState<ImageGenEndpointSettings>(() =>
    loadImageGenSettings()
  );
  const initialModelProfile = resolveRecommendedModelSettings({
    backend: settings.backend,
    model: settings.model,
    comfyPipeline: settings.comfyPipeline,
  });
  const [uiMode, setUiMode] = useState<ImageGenUiMode>('simple');
  const [isAutoTuned, setIsAutoTuned] = useState<boolean>(true);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [promptHistory, setPromptHistory] = useState<PromptHistoryEntry[]>([]);
  const [queuedJobs, setQueuedJobs] = useState<QueuedGenJob[]>([]);
  const queuedJobsRef = useRef<QueuedGenJob[]>([]);
  const [isConnectorOpen, setIsConnectorOpen] = useState<boolean>(false);
  const [showComfyWorkflowEditor, setShowComfyWorkflowEditor] = useState<boolean>(false);

  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredImageGenModel[]>([]);
  const [comfyCapabilities, setComfyCapabilities] = useState<ComfyServerCapabilities | null>(() => {
    const initial = loadImageGenSettings();
    return initial.backend === 'comfyui'
      ? loadCachedComfyCapabilities(initial.baseUrl)
      : null;
  });
  const [savedWorkflows, setSavedWorkflows] = useState<SavedComfyWorkflowPreset[]>(() =>
    loadSavedComfyWorkflows()
  );
  const [workflowSaveName, setWorkflowSaveName] = useState<string>('');
  const [matchedInputLabel, setMatchedInputLabel] = useState<string>('');
  const [availableSamplers, setAvailableSamplers] = useState<string[]>(
    DEFAULT_SAMPLERS_BY_BACKEND[settings.backend]
  );
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [onlineConfigured, setOnlineConfigured] = useState<boolean | null>(null);
  const [connectionState, setConnectionState] = useState<{
    status: 'idle' | 'ok' | 'error';
    message: string;
    transport?: 'browser-direct' | 'server-proxy';
  }>({ status: 'idle', message: '' });

  // Generation parameters (seeded from active model's optimal defaults)
  const [studioWorkMode, setStudioWorkMode] = useState<'single' | 'workflow'>('single');
  const [mode, setMode] = useState<ImageGenGenerationMode>('txt2img');

  // Automated Multi-Stage Gallery Workflow state
  const [wfBriefPrompt, setWfBriefPrompt] = useState<string>('');
  const [wfConsistencyMode, setWfConsistencyMode] =
    useState<AiWorkflowConsistencyMode>('chain-first-output');
  const [wfReferenceDataUrl, setWfReferenceDataUrl] = useState<string>('');
  const [wfAnchorOutputDataUrl, setWfAnchorOutputDataUrl] = useState<string>('');
  const [wfPlan, setWfPlan] = useState<AiGalleryWorkflowPlan | null>(null);
  const [wfItems, setWfItems] = useState<AiWorkflowStepItem[]>([]);
  const [wfIsPlanning, setWfIsPlanning] = useState<boolean>(false);
  const [wfPlanningStatus, setWfPlanningStatus] = useState<string>('');
  const [wfIsRunning, setWfIsRunning] = useState<boolean>(false);
  const [wfProgressText, setWfProgressText] = useState<string>('');
  const [wfError, setWfError] = useState<string | null>(null);
  const [wfIsExportingZip, setWfIsExportingZip] = useState<boolean>(false);
  const workflowAbortRef = useRef<AbortController | null>(null);

  const [prompt, setPrompt] = useState<string>('');
  const [negativePrompt, setNegativePrompt] = useState<string>(
    'blurry, low quality, distorted anatomy, artifacts, watermark'
  );
  const [selectedStyleIds, setSelectedStyleIds] = useState<string[]>([]);
  const [styleIntensity, setStyleIntensity] = useState<ImageGenStyleIntensity>('balanced');
  const [activeStyleCategory, setActiveStyleCategory] = useState<ImageGenStyleCategory>('all');
  const [styleSearchQuery, setStyleSearchQuery] = useState<string>('');
  const [quickEditCategory, setQuickEditCategory] = useState<QuickEditCategory>('all');
  const [activeQuickEditId, setActiveQuickEditId] = useState<string | null>(null);
  const [width, setWidth] = useState<number>(initialModelProfile.recommendedWidth || 1024);
  const [height, setHeight] = useState<number>(initialModelProfile.recommendedHeight || 1024);
  const [img2imgResolutionMode, setImg2imgResolutionMode] =
    useState<ImageGenResolutionMode>('original');
  const [enforceCustomExactPixels, setEnforceCustomExactPixels] = useState<boolean>(true);
  const [steps, setSteps] = useState<number>(initialModelProfile.steps);
  const [cfgScale, setCfgScale] = useState<number>(initialModelProfile.cfgScale);
  const [sampler, setSampler] = useState<string>(initialModelProfile.sampler);
  const [seed, setSeed] = useState<number>(-1);
  const [batchCount, setBatchCount] = useState<number>(1);
  const [denoisingStrength, setDenoisingStrength] = useState<number>(
    initialModelProfile.denoisingStrength
  );
  const [initImageDataUrl, setInitImageDataUrl] = useState<string>('');
  const [extraReferences, setExtraReferences] = useState<ReferenceImageSlot[]>([]);
  const [img2imgInputMode, setImg2imgInputMode] = useState<'single' | 'batch'>('single');
  const [img2imgSubMode, setImg2imgSubMode] = useState<Img2ImgEditSubMode>('standard');
  const [inpaintTool, setInpaintTool] = useState<InpaintTool>('brush');
  const [inpaintBrushSize, setInpaintBrushSize] = useState<number>(42);
  const [inpaintSettings, setInpaintSettings] = useState<InpaintSettings>(() => ({
    ...DEFAULT_INPAINT_SETTINGS,
  }));
  const [inpaintMaskDataUrl, setInpaintMaskDataUrl] = useState<string>('');
  const [inpaintMaskStats, setInpaintMaskStats] = useState<MaskCoverageStats | null>(null);
  const [sourceNaturalSize, setSourceNaturalSize] = useState<{ width: number; height: number }>({
    width: 1024,
    height: 1024,
  });
  const [outpaintSettings, setOutpaintSettings] = useState<OutpaintSettings>(() => ({
    padding: { ...DEFAULT_OUTPAINT_SETTINGS.padding },
    feather: DEFAULT_OUTPAINT_SETTINGS.feather,
    edgeFill: DEFAULT_OUTPAINT_SETTINGS.edgeFill,
  }));
  const [outpaintCompositeDataUrl, setOutpaintCompositeDataUrl] = useState<string>('');
  const [outpaintMaskDataUrl, setOutpaintMaskDataUrl] = useState<string>('');
  const [outpaintGeo, setOutpaintGeo] = useState<OutpaintGeometry | null>(null);
  const [stageViewMode, setStageViewMode] = useState<'editor' | 'output'>('editor');

  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [batchResolutionMode, setBatchResolutionMode] =
    useState<BatchResolutionMode>('original');
  const [isRunningBatch, setIsRunningBatch] = useState<boolean>(false);
  const [batchProgressText, setBatchProgressText] = useState<string>('');
  const [isExportingBatchZip, setIsExportingBatchZip] = useState<boolean>(false);

  // Generation runtime & outputs
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [genStatus, setGenStatus] = useState<string>('');
  const [genProgress, setGenProgress] = useState<number>(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [history, setHistory] = useState<GeneratedImageArtifact[]>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [isDragOverImg2Img, setIsDragOverImg2Img] = useState<boolean>(false);
  const [isDragOverExtraRefs, setIsDragOverExtraRefs] = useState<boolean>(false);
  const [compareMode, setCompareMode] = useState<boolean>(false);

  // Linked Chat LLM Prompt Director state
  const [llmSettings, setLlmSettings] = useState<CustomLlmSettings>(() =>
    loadCustomLlmSettings()
  );
  const [isEnhancingPrompt, setIsEnhancingPrompt] = useState<boolean>(false);
  const [promptEnhanceStatus, setPromptEnhanceStatus] = useState<string>('');
  const [promptDirectorError, setPromptDirectorError] = useState<string | null>(null);
  const [promptDirectorNotice, setPromptDirectorNotice] = useState<{
    sourceLabel: string;
    rationale: string;
  } | null>(null);
  const [promptVariations, setPromptVariations] = useState<PromptVariationItem[]>([]);
  const promptUndoSnapshotRef = useRef<{
    prompt: string;
    negativePrompt: string;
    styleIds: string[];
    intensity: ImageGenStyleIntensity;
    width: number;
    height: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const promptAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraRefsFileInputRef = useRef<HTMLInputElement | null>(null);
  const batchFilesInputRef = useRef<HTMLInputElement | null>(null);
  const batchFolderInputRef = useRef<HTMLInputElement | null>(null);
  const workflowFileInputRef = useRef<HTMLInputElement | null>(null);
  const inpaintCanvasRef = useRef<InpaintOutpaintCanvasHandle | null>(null);

  const activeArtifact =
    history.find((item) => item.id === selectedArtifactId) ?? history[0] ?? null;

  const isOnlineBackend = isOnlineImageGenBackend(settings.backend);
  const effectiveTransport = resolveImageGenTransport(settings);

  useEffect(() => {
    setUiMode(readImageGenUiMode(window.localStorage));
    setPromptHistory(readPromptHistory(window.localStorage));
  }, []);

  useEffect(() => {
    queuedJobsRef.current = queuedJobs;
  }, [queuedJobs]);

  useEffect(() => {
    const onSettingsChanged = (event: Event) => {
      const detail = (event as CustomEvent<ImageGenEndpointSettings>).detail;
      if (detail) {
        setSettings(detail);
        setAvailableSamplers(DEFAULT_SAMPLERS_BY_BACKEND[detail.backend]);
      }
    };
    window.addEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, onSettingsChanged);
    return () => {
      window.removeEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, onSettingsChanged);
    };
  }, []);

  useEffect(() => {
    if (!isOnlineImageGenBackend(settings.backend)) return;
    let cancelled = false;
    void discoverImageGenModels(settings).then((res) => {
      if (cancelled) return;
      setOnlineConfigured(res.ok);
    });
    return () => {
      cancelled = true;
    };
  }, [settings.backend]);

  useEffect(() => {
    if (!activeArtifact?.sourceInitDataUrl) {
      setCompareMode(false);
    }
  }, [activeArtifact?.id, activeArtifact?.sourceInitDataUrl]);

  const onClearSeededInitRef = useRef(onClearSeededInit);
  useEffect(() => {
    onClearSeededInitRef.current = onClearSeededInit;
  }, [onClearSeededInit]);

  const onClearSeededBatchRef = useRef(onClearSeededBatch);
  useEffect(() => {
    onClearSeededBatchRef.current = onClearSeededBatch;
  }, [onClearSeededBatch]);

  const measureDataUrlDimensions = useCallback(
    (dataUrl: string): Promise<{ width?: number; height?: number }> => {
      if (!dataUrl || typeof window === 'undefined') {
        return Promise.resolve({});
      }
      return new Promise((resolve) => {
        const img = new window.Image();
        img.onload = () => {
          resolve({
            width: img.naturalWidth > 0 ? img.naturalWidth : undefined,
            height: img.naturalHeight > 0 ? img.naturalHeight : undefined,
          });
        };
        img.onerror = () => resolve({});
        img.src = dataUrl;
      });
    },
    []
  );

  const autoMatchImageDimensions = useCallback((dataUrl: string) => {
    if (!dataUrl || typeof window === 'undefined') return;
    const img = new window.Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const natW = img.naturalWidth;
        const natH = img.naturalHeight;
        setSourceNaturalSize({ width: natW, height: natH });
        const matched = computeMatchedAspectDimensions(natW, natH);
        setWidth(matched.width);
        setHeight(matched.height);
        const ratioLabel = mapDimensionsToGeminiAspectRatio(natW, natH);
        setMatchedInputLabel(`${natW}×${natH} (${ratioLabel})`);
      }
    };
    img.src = dataUrl;
  }, []);

  useEffect(() => {
    const onLlmChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<CustomLlmSettings>).detail;
      if (detail) setLlmSettings(detail);
    };
    const onUiModeChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<ImageGenUiMode>).detail;
      if (detail === 'simple' || detail === 'pro') {
        setUiMode(detail);
      }
    };
    window.addEventListener(CUSTOM_LLM_SETTINGS_EVENT, onLlmChanged);
    window.addEventListener(IMAGE_GEN_UI_MODE_EVENT, onUiModeChanged);
    return () => {
      window.removeEventListener(CUSTOM_LLM_SETTINGS_EVENT, onLlmChanged);
      window.removeEventListener(IMAGE_GEN_UI_MODE_EVENT, onUiModeChanged);
    };
  }, []);

  const onClearPendingDraftRef = useRef(onClearPendingPromptDraft);
  useEffect(() => {
    onClearPendingDraftRef.current = onClearPendingPromptDraft;
  }, [onClearPendingPromptDraft]);

  useEffect(() => {
    if (!pendingPromptDraft) return;
    promptUndoSnapshotRef.current = {
      prompt,
      negativePrompt,
      styleIds: [...selectedStyleIds],
      intensity: styleIntensity,
      width,
      height,
    };
    setPrompt(pendingPromptDraft.prompt);
    if (pendingPromptDraft.negativePrompt !== undefined) {
      setNegativePrompt(pendingPromptDraft.negativePrompt);
    }
    if (pendingPromptDraft.styleIds) {
      setSelectedStyleIds(pendingPromptDraft.styleIds);
    }
    if (pendingPromptDraft.intensity) {
      setStyleIntensity(pendingPromptDraft.intensity);
    }
    if (pendingPromptDraft.aspectRatio) {
      const dims = getDimensionsForAspectRatio(pendingPromptDraft.aspectRatio);
      setWidth(dims.width);
      setHeight(dims.height);
    }
    if (pendingPromptDraft.initImageDataUrl) {
      setInitImageDataUrl(pendingPromptDraft.initImageDataUrl);
      setMode('img2img');
    } else if (pendingPromptDraft.mode) {
      setMode(pendingPromptDraft.mode);
    }
    setPromptDirectorError(null);
    setPromptDirectorNotice({
      sourceLabel: pendingPromptDraft.sourceLabel,
      rationale:
        pendingPromptDraft.rationale ||
        'Loaded crafted prompt and visual styles from Chat & Guide.',
    });
    onNotify?.(`Applied prompt from ${pendingPromptDraft.sourceLabel}`);
    onClearPendingDraftRef.current?.();
    // Only trigger when a new draft ID arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPromptDraft?.id]);

  useEffect(() => {
    if (!seededInitImage) return;
    let cancelled = false;
    const rawUrl = seededInitImage.fullUrl || seededInitImage.thumbnailUrl || '';
    const resolvedUrl = resolveSeededPreviewUrl(rawUrl, seededInitImage.galleryUrl);
    if (!resolvedUrl) {
      onClearSeededInitRef.current?.();
      return;
    }

    setMode('img2img');
    setImg2imgInputMode('single');
    setGenError(null);

    void (async () => {
      try {
        const dataUrl = await ensureImageDataUrlInBrowser(resolvedUrl, 4096);
        if (cancelled) return;
        setInitImageDataUrl(dataUrl);
        autoMatchImageDimensions(dataUrl);
        onNotify?.(`Loaded "${seededInitImage.filename || 'reference image'}" into AI Edit.`);
      } catch {
        if (!cancelled) {
          setGenError('Could not load selected reference image for AI Edit.');
        }
      } finally {
        if (!cancelled) {
          onClearSeededInitRef.current?.();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [seededInitImage, onNotify, autoMatchImageDimensions]);

  useEffect(() => {
    if (!seededBatchImages || seededBatchImages.length === 0) return;
    let cancelled = false;
    setMode('img2img');
    setImg2imgInputMode('batch');
    setUiMode('pro');
    setGenError(null);

    void (async () => {
      const candidates = seededBatchImages.slice(0, MAX_BATCH_QUEUE_ITEMS);
      const settled = await Promise.allSettled(
        candidates.map(async (item, index) => {
          const rawUrl = item.fullUrl || item.thumbnailUrl || '';
          const resolvedUrl = resolveSeededPreviewUrl(rawUrl, item.galleryUrl);
          if (!resolvedUrl) return null;
          const dataUrl = await ensureImageDataUrlInBrowser(resolvedUrl, 4096);
          const dims = await measureDataUrlDimensions(dataUrl);
          return {
            filename: item.filename || `image-${index + 1}.png`,
            sourceDataUrl: dataUrl,
            sourceWidth: dims.width ?? item.width,
            sourceHeight: dims.height ?? item.height,
          };
        })
      );

      if (cancelled) return;
      const valid = settled
        .map((r) => (r.status === 'fulfilled' ? r.value : null))
        .filter((v): v is NonNullable<typeof v> => v !== null);

      if (valid.length > 0) {
        setBatchQueue((prev) => appendBatchQueueItems(prev, valid, MAX_BATCH_QUEUE_ITEMS));
        onNotify?.(`Loaded ${valid.length} image(s) into Batch Edit Queue.`);
      } else {
        setGenError('Could not load any of the selected images into the Batch Queue.');
      }
      onClearSeededBatchRef.current?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [seededBatchImages, measureDataUrlDimensions, onNotify]);

  const updateSettings = useCallback((next: ImageGenEndpointSettings) => {
    const saved = saveImageGenSettings(next);
    setSettings(saved);
  }, []);

  const applyRecommendedSettings = useCallback(
    (
      targetSettings: ImageGenEndpointSettings,
      samplersOverride?: string[],
      capsOverride?: Partial<ComfyServerCapabilities> | null
    ) => {
      const profile = resolveRecommendedModelSettings({
        backend: targetSettings.backend,
        model: targetSettings.model,
        comfyPipeline: targetSettings.comfyPipeline,
        availableSamplers: samplersOverride ?? availableSamplers,
        comfyCapabilities: capsOverride ?? comfyCapabilities,
      });
      setSteps(profile.steps);
      setCfgScale(profile.cfgScale);
      setSampler(profile.sampler);
      setDenoisingStrength(profile.denoisingStrength);
      setWidth((prevW) =>
        mode === 'txt2img' &&
        ((prevW === 512 && profile.recommendedWidth === 1024) ||
          (prevW === 1024 && profile.recommendedWidth === 512))
          ? profile.recommendedWidth
          : prevW
      );
      setHeight((prevH) =>
        mode === 'txt2img' &&
        ((prevH === 512 && profile.recommendedHeight === 1024) ||
          (prevH === 1024 && profile.recommendedHeight === 512))
          ? profile.recommendedHeight
          : prevH
      );
      setIsAutoTuned(true);
      return profile;
    },
    [availableSamplers, comfyCapabilities, mode]
  );

  const applyModelSelectionWithAutoTuning = useCallback(
    (nextModel: string, baseSettings: ImageGenEndpointSettings = settings) => {
      const provisionalProfile = resolveRecommendedModelSettings({
        backend: baseSettings.backend,
        model: nextModel,
        comfyPipeline: baseSettings.comfyPipeline,
        availableSamplers,
        comfyCapabilities,
      });
      let nextSettings: ImageGenEndpointSettings = {
        ...baseSettings,
        model: nextModel,
      };
      if (
        baseSettings.backend === 'comfyui' &&
        baseSettings.comfyPipeline !== 'custom-json' &&
        provisionalProfile.isExplicitMatch &&
        provisionalProfile.comfyPipeline
      ) {
        const pipe = provisionalProfile.comfyPipeline;
        nextSettings = {
          ...nextSettings,
          comfyPipeline: baseSettings.comfyPipeline === 'auto' ? 'auto' : pipe,
          ...(comfyCapabilities && (pipe === 'qwen-image' || pipe === 'flux-unet')
            ? {
                comfyClipModel: pickBestClipForPipeline(
                  pipe,
                  comfyCapabilities.clipModels,
                  baseSettings.comfyClipModel
                ),
                comfyVaeModel: pickBestVaeForPipeline(
                  pipe,
                  comfyCapabilities.vaeModels,
                  baseSettings.comfyVaeModel
                ),
              }
            : {}),
        };
      }
      updateSettings(nextSettings);
      return applyRecommendedSettings(nextSettings);
    },
    [applyRecommendedSettings, availableSamplers, comfyCapabilities, settings, updateSettings]
  );

  const handleSelectBackend = (backend: ImageGenBackendType) => {
    const preset = IMAGE_GEN_BACKEND_PRESETS.find((p) => p.backend === backend);
    const defaultUrl = getDefaultBaseUrlForBackend(backend);
    const prevWasDefault = IMAGE_GEN_BACKEND_PRESETS.some(
      (p) => normalizeImageGenBaseUrl(p.baseUrl, p.backend) === settings.baseUrl
    );

    const nextSettings: ImageGenEndpointSettings = {
      ...settings,
      backend,
      baseUrl:
        backend === 'gemini'
          ? ''
          : prevWasDefault || !settings.baseUrl
            ? defaultUrl
            : settings.baseUrl,
      customEndpointPath:
        preset?.customEndpointPath || settings.customEndpointPath || '/generate',
      model:
        backend === 'gemini'
          ? ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === settings.model)
            ? settings.model
            : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL
          : preset?.suggestedModel ?? settings.model,
      geminiImageSize: settings.geminiImageSize || '1K',
    };

    updateSettings(nextSettings);
    setConnectionState({ status: 'idle', message: '' });
    setDiscoveredModels([]);
    const samplersForBackend = DEFAULT_SAMPLERS_BY_BACKEND[backend];
    setAvailableSamplers(samplersForBackend);
    applyRecommendedSettings(nextSettings, samplersForBackend);
    if (backend === 'gemini') {
      setOnlineConfigured(null);
      void discoverImageGenModels(nextSettings).then((res) => {
        setOnlineConfigured(res.ok);
      });
    }
  };

  const handleConnectAndLoadModels = async () => {
    if (isProbing) return;
    setIsProbing(true);
    setConnectionState({ status: 'idle', message: '' });

    const normalizedUrl = normalizeImageGenBaseUrl(settings.baseUrl, settings.backend);
    const normalizedSettings: ImageGenEndpointSettings = {
      ...settings,
      baseUrl: normalizedUrl,
      customEndpointPath:
        settings.backend === 'custom-rest'
          ? sanitizeCustomEndpointPath(settings.customEndpointPath)
          : settings.customEndpointPath,
    };
    updateSettings(normalizedSettings);

    const res = await discoverImageGenModels(normalizedSettings);
    setIsProbing(false);

    if (!res.ok) {
      setConnectionState({
        status: 'error',
        message: res.error || 'Could not reach the image generation endpoint.',
        transport: res.resolvedTransport,
      });
      return;
    }

    setDiscoveredModels(res.models);
    if (res.comfyCapabilities) {
      setComfyCapabilities(res.comfyCapabilities);
    }
    const nextSamplers = res.samplers.length > 0 ? res.samplers : availableSamplers;
    if (res.samplers.length > 0) {
      setAvailableSamplers(res.samplers);
    }

    const firstModelId = res.models[0]?.id;
    const nextModel =
      firstModelId &&
      (!normalizedSettings.model.trim() ||
        !res.models.some((m) => m.id === normalizedSettings.model))
        ? firstModelId
        : normalizedSettings.model;

    let finalSettings = normalizedSettings;
    if (settings.backend === 'comfyui' && res.comfyCapabilities) {
      const caps = res.comfyCapabilities;
      const effectivePipe =
        normalizedSettings.comfyPipeline === 'qwen-image' ||
        normalizedSettings.comfyPipeline === 'flux-unet' ||
        normalizedSettings.comfyPipeline === 'checkpoint'
          ? normalizedSettings.comfyPipeline
          : detectComfyPipelineFromModel(nextModel, caps);
      const bestClip =
        effectivePipe === 'qwen-image' || effectivePipe === 'flux-unet'
          ? pickBestClipForPipeline(effectivePipe, caps.clipModels, normalizedSettings.comfyClipModel)
          : normalizedSettings.comfyClipModel;
      const bestVae =
        effectivePipe === 'qwen-image' || effectivePipe === 'flux-unet'
          ? pickBestVaeForPipeline(effectivePipe, caps.vaeModels, normalizedSettings.comfyVaeModel)
          : normalizedSettings.comfyVaeModel;
      finalSettings = {
        ...normalizedSettings,
        model: nextModel,
        comfyClipModel: bestClip,
        comfyVaeModel: bestVae,
      };
      updateSettings(finalSettings);
    } else if (nextModel !== normalizedSettings.model) {
      finalSettings = { ...normalizedSettings, model: nextModel };
      updateSettings(finalSettings);
    }

    applyRecommendedSettings(finalSettings, nextSamplers, res.comfyCapabilities ?? comfyCapabilities);

    const viaLabel =
      res.resolvedTransport === 'browser-direct' ? 'Browser Direct (Offline)' : 'Server Proxy';
    const capBits: string[] = [];
    if (res.models.length > 0) {
      capBits.push(`${res.models.length} model${res.models.length === 1 ? '' : 's'}`);
    }
    if (res.comfyCapabilities?.qwenEditNode) {
      capBits.push('Qwen Edit Ready');
    }
    const msg =
      capBits.length > 0
        ? `Connected via ${viaLabel} · ${capBits.join(' · ')}`
        : `Connected via ${viaLabel} · Ready`;

    setConnectionState({
      status: 'ok',
      message: msg,
      transport: res.resolvedTransport,
    });
    onNotify?.(msg);
  };

  const handleResetEndpointDefaults = () => {
    setDiscoveredModels([]);
    setComfyCapabilities(null);
    setConnectionState({ status: 'idle', message: '' });
    const defaultSamplers = DEFAULT_SAMPLERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend];
    setAvailableSamplers(defaultSamplers);
    updateSettings({ ...DEFAULT_IMAGE_GEN_SETTINGS });
    applyRecommendedSettings({ ...DEFAULT_IMAGE_GEN_SETTINGS }, defaultSamplers, null);
  };

  const handleSelectAspectPreset = (presetWidth: number, presetHeight: number) => {
    if (mode === 'img2img') {
      setImg2imgResolutionMode('custom');
    }
    setWidth(presetWidth);
    setHeight(presetHeight);
  };

  const handleSwapDimensions = () => {
    setWidth(height);
    setHeight(width);
  };

  const readInitImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        setGenError('Please upload an image file (PNG, JPG, WebP) for AI Edit.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setInitImageDataUrl(reader.result);
          setMode('img2img');
          setImg2imgInputMode('single');
          setGenError(null);
          autoMatchImageDimensions(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [autoMatchImageDimensions]
  );

  const readBatchImageFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
      );
      if (files.length === 0) {
        setGenError('Select one or more image files (PNG, JPG, WebP) to add to the Batch Queue.');
        return;
      }

      const loaded = await Promise.all(
        files.slice(0, MAX_BATCH_QUEUE_ITEMS).map(
          (file) =>
            new Promise<{
              filename: string;
              sourceDataUrl: string;
              sourceWidth?: number;
              sourceHeight?: number;
            } | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = async () => {
                if (typeof reader.result !== 'string') {
                  resolve(null);
                  return;
                }
                const dims = await measureDataUrlDimensions(reader.result);
                resolve({
                  filename: file.name,
                  sourceDataUrl: reader.result,
                  sourceWidth: dims.width,
                  sourceHeight: dims.height,
                });
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      );

      const valid = loaded.filter((item): item is NonNullable<typeof item> => item !== null);
      if (valid.length === 0) {
        setGenError('Could not read any selected image files for batch processing.');
        return;
      }

      setMode('img2img');
      setImg2imgInputMode('batch');
      setGenError(null);
      setBatchQueue((prev) => appendBatchQueueItems(prev, valid, MAX_BATCH_QUEUE_ITEMS));
      onNotify?.(`Added ${valid.length} image${valid.length === 1 ? '' : 's'} to Batch Queue.`);
    },
    [measureDataUrlDimensions, onNotify]
  );

  const readExtraReferenceFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
      );
      if (files.length === 0) {
        setGenError('Select image files (PNG, JPG, WebP) for Additional References.');
        return;
      }

      const remainingSlots = Math.max(0, MAX_EXTRA_REFERENCE_IMAGES - extraReferences.length);
      if (remainingSlots === 0) {
        setGenError(
          `Maximum ${MAX_EXTRA_REFERENCE_IMAGES} additional references allowed (Images 2–5). Remove one to add another.`
        );
        return;
      }

      const loaded = await Promise.all(
        files.slice(0, remainingSlots).map(
          (file) =>
            new Promise<{ filename: string; dataUrl: string } | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  resolve({ filename: file.name, dataUrl: reader.result });
                } else {
                  resolve(null);
                }
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      );

      const valid = loaded.filter((item): item is NonNullable<typeof item> => item !== null);
      if (valid.length === 0) return;

      setGenError(null);
      setExtraReferences((prev) => {
        const next = [...prev];
        const existingKeys = new Set(
          prev.map((r) => `${r.dataUrl.length}::${r.dataUrl.slice(0, 96)}`)
        );
        for (const item of valid) {
          if (next.length >= MAX_EXTRA_REFERENCE_IMAGES) break;
          const sig = `${item.dataUrl.length}::${item.dataUrl.slice(0, 96)}`;
          if (existingKeys.has(sig)) continue;
          existingKeys.add(sig);
          next.push({
            id: `xref-${Date.now()}-${next.length}-${Math.random().toString(36).slice(2, 6)}`,
            label: buildDefaultExtraReferenceRole(next.length),
            dataUrl: item.dataUrl,
            filename: item.filename,
          });
        }
        return next;
      });

      onNotify?.(
        `Added ${valid.length} swap reference image${valid.length === 1 ? '' : 's'} (Image ${
          extraReferences.length + 2
        }${valid.length > 1 ? `–${Math.min(5, extraReferences.length + 1 + valid.length)}` : ''}).`
      );
    },
    [extraReferences.length, onNotify]
  );

  // Global Ctrl+V / Cmd+V paste image shortcut directly into Image-to-Image (Single or Batch)
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length === 0) return;

      e.preventDefault();
      if (mode === 'img2img' && img2imgInputMode === 'batch') {
        void readBatchImageFiles(imageFiles);
      } else if (imageFiles.length > 1) {
        void readBatchImageFiles(imageFiles);
      } else {
        readInitImageFile(imageFiles[0]);
        onNotify?.('Pasted image from clipboard into AI Edit');
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [readInitImageFile, readBatchImageFiles, mode, img2imgInputMode, onNotify]);

  const handlePasteFromClipboardButton = async () => {
    if (!navigator.clipboard?.read) {
      onNotify?.('Press Ctrl+V (or Cmd+V) to paste an image directly.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const pastedFiles: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          pastedFiles.push(
            new File([blob], `pasted-${Date.now()}-${pastedFiles.length + 1}.png`, {
              type: imgType,
            })
          );
        }
      }
      if (pastedFiles.length > 0) {
        if (mode === 'img2img' && img2imgInputMode === 'batch') {
          await readBatchImageFiles(pastedFiles);
        } else {
          readInitImageFile(pastedFiles[0]);
          onNotify?.('Pasted image from clipboard into AI Edit');
        }
        return;
      }
      setGenError('No image found in clipboard. Copy an image first or press Ctrl+V.');
    } catch {
      onNotify?.('Press Ctrl+V (or Cmd+V) anywhere here to paste an image.');
    }
  };

  const handleWorkflowFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const check = inspectComfyWorkflow(text);
      updateSettings({
        ...settings,
        comfyPipeline: 'custom-json',
        comfyWorkflowTemplate: text,
      });
      setShowComfyWorkflowEditor(true);
      if (check.valid) {
        onNotify?.(`Loaded "${file.name}" (${check.nodeCount} nodes auto-bound to UI)`);
      } else {
        setGenError(check.error || 'Could not parse workflow JSON.');
      }
    };
    reader.readAsText(file);
  };

  const selectedStylePresets = getSelectedStylePresets(selectedStyleIds);
  const compiledPrompt = composeStyledPrompt(prompt, selectedStyleIds, styleIntensity);
  const compiledNegativePrompt = composeStyledNegativePrompt(negativePrompt, selectedStyleIds);
  const visibleStylePresets = filterImageGenStyles(activeStyleCategory, styleSearchQuery);
  const visibleQuickEditPresets = filterQuickEditPresets(quickEditCategory);
  const activeQuickEditPreset =
    QUICK_EDIT_PRESETS.find((preset) => preset.id === activeQuickEditId) ?? null;

  const handleApplyQuickEditPreset = (preset: QuickEditPreset) => {
    const update = buildQuickEditPresetPromptUpdate(preset);
    setPrompt(update.prompt);
    setActiveQuickEditId(preset.id);
    if (update.negativePrompt) {
      setNegativePrompt(update.negativePrompt);
    }
    setGenError(null);
    onNotify?.(`Loaded "${preset.label}"`);
  };

  const handleToggleStyle = (styleId: string) => {
    setSelectedStyleIds((prev) =>
      toggleStyleSelection(prev, styleId, MAX_ACTIVE_IMAGE_STYLES)
    );
  };

  const handleSurpriseMix = () => {
    const mix = rollSurprisePromptAndStyles(prompt);
    setPrompt(mix.prompt);
    setNegativePrompt(mix.negativePrompt);
    setSelectedStyleIds(mix.styleIds);
    setStyleIntensity(mix.intensity);
    setGenError(null);
    const names = getSelectedStylePresets(mix.styleIds)
      .map((s) => s.name)
      .join(' + ');
    onNotify?.(`Loaded "${mix.label}"${names ? ` (${names})` : ''}`);
  };

  const handleApplyCompiledPromptToBox = () => {
    if (!compiledPrompt) return;
    setPrompt(compiledPrompt);
    if (compiledNegativePrompt) {
      setNegativePrompt(compiledNegativePrompt);
    }
    setSelectedStyleIds([]);
    onNotify?.('Applied full stylized prompt into the Prompt editor.');
  };

  const activeChatLlmLabel = getActiveEngineDisplayName(llmSettings);

  const applyDirectorSuggestion = (suggestion: {
    prompt: string;
    negativePrompt?: string;
    styleIds?: string[];
    intensity?: ImageGenStyleIntensity;
    aspectRatio?: '1:1' | '4:3' | '3:4' | '16:9' | '9:16';
    rationale?: string;
    sourceLabel: string;
  }) => {
    promptUndoSnapshotRef.current = {
      prompt,
      negativePrompt,
      styleIds: [...selectedStyleIds],
      intensity: styleIntensity,
      width,
      height,
    };
    setPrompt(suggestion.prompt);
    if (suggestion.negativePrompt) {
      setNegativePrompt(suggestion.negativePrompt);
    }
    if (suggestion.styleIds && suggestion.styleIds.length > 0) {
      setSelectedStyleIds(suggestion.styleIds);
    }
    if (suggestion.intensity) {
      setStyleIntensity(suggestion.intensity);
    }
    if (suggestion.aspectRatio && mode === 'txt2img') {
      const dims = getDimensionsForAspectRatio(suggestion.aspectRatio);
      setWidth(dims.width);
      setHeight(dims.height);
    }
    setPromptDirectorNotice({
      sourceLabel: suggestion.sourceLabel,
      rationale: suggestion.rationale || 'Upgraded prompt, lighting cues, and matched styles.',
    });
  };

  const handleRunPromptArchitect = async (action: 'expand' | 'variations') => {
    if (isEnhancingPrompt || isGenerating) return;
    const primaryPreviewUrl =
      mode === 'img2img'
        ? initImageDataUrl || (img2imgInputMode === 'batch' ? batchQueue[0]?.sourceDataUrl || '' : '')
        : '';
    const effectiveAction =
      action === 'expand' &&
      mode === 'img2img' &&
      (Boolean(primaryPreviewUrl) || extraReferences.length > 0)
        ? 'img2img-brief'
        : action;

    setPromptDirectorError(null);
    setIsEnhancingPrompt(true);
    setPromptEnhanceStatus(`Connecting to ${activeChatLlmLabel}...`);

    const controller = new AbortController();
    promptAbortRef.current = controller;

    try {
      const activeBackendMeta = IMAGE_GEN_BACKEND_PRESETS.find((b) => b.id === settings.backend);
      const res = await runPromptArchitectWithLlm(llmSettings, {
        action: effectiveAction,
        seedPrompt: prompt,
        negativePrompt,
        selectedStyleIds,
        intensity: styleIntensity,
        mode,
        targetBackendLabel: activeBackendMeta?.label || settings.backend,
        initImageDataUrl: primaryPreviewUrl || undefined,
        extraReferences: mode === 'img2img' ? extraReferences : undefined,
        signal: controller.signal,
        onStatus: setPromptEnhanceStatus,
      });

      if (effectiveAction === 'variations' && res.result.variations && res.result.variations.length > 0) {
        setPromptVariations(res.result.variations);
        onNotify?.(
          `Generated ${res.result.variations.length} prompt concepts via ${res.sourceLabel}`
        );
      } else {
        setPromptVariations([]);
        applyDirectorSuggestion({
          prompt: res.result.prompt,
          negativePrompt: res.result.negativePrompt,
          styleIds: res.result.styleIds,
          intensity: res.result.intensity,
          aspectRatio: res.result.aspectRatio,
          rationale: res.result.rationale,
          sourceLabel: res.sourceLabel,
        });
        onNotify?.(`Prompt supercharged by ${res.sourceLabel}`);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setPromptDirectorError(
          err?.message ||
            'Could not reach your Chat LLM. Check AI Engines in the top bar or try again.'
        );
      }
    } finally {
      promptAbortRef.current = null;
      setIsEnhancingPrompt(false);
      setPromptEnhanceStatus('');
    }
  };

  const handleUndoPromptEnhancement = () => {
    const snap = promptUndoSnapshotRef.current;
    if (!snap) return;
    setPrompt(snap.prompt);
    setNegativePrompt(snap.negativePrompt);
    setSelectedStyleIds(snap.styleIds);
    setStyleIntensity(snap.intensity);
    setWidth(snap.width);
    setHeight(snap.height);
    promptUndoSnapshotRef.current = null;
    setPromptDirectorNotice(null);
    onNotify?.('Restored previous prompt.');
  };

  const buildSingleGenerateRequest = (): {
    reqParams: ImageGenRequestParams;
    rawPrompt: string;
    styleIds: string[];
    styleIntensityValue?: ImageGenStyleIntensity;
    isSingleCanvasEdit: boolean;
  } | null => {
    if (!prompt.trim()) {
      setGenError('Enter a prompt describing the image you want to generate.');
      return null;
    }
    if (mode === 'img2img' && !initImageDataUrl) {
      setGenError('Upload, drop, or Ctrl+V paste a reference image for AI Edit.');
      return null;
    }
    const isPromptOnlyMode = uiMode === 'simple';
    if (
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'inpaint'
    ) {
      if (!inpaintMaskDataUrl) {
        setGenError('Paint with Brush or draw a Box / Rect on the image canvas to create an Inpaint mask.');
        setStageViewMode('editor');
        return null;
      }
    }
    if (
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'outpaint'
    ) {
      if (!outpaintGeo?.hasExpansion || !outpaintCompositeDataUrl || !outpaintMaskDataUrl) {
        setGenError('Expand at least one edge (Top, Bottom, Left, or Right) or click an Outpaint preset first.');
        setStageViewMode('editor');
        return null;
      }
    }

    const effectivePrompt = isPromptOnlyMode
      ? prompt.trim()
      : compiledPrompt || prompt.trim();
    const effectiveNegative = isPromptOnlyMode
      ? ''
      : compiledNegativePrompt || negativePrompt.trim();

    const isSingleInpaint =
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'inpaint';
    const isSingleOutpaint =
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'outpaint';

    const resolvedDims = resolveImageGenTargetDimensions({
      mode,
      img2imgInputMode: isPromptOnlyMode ? 'single' : img2imgInputMode,
      img2imgSubMode: isPromptOnlyMode ? 'standard' : img2imgSubMode,
      resolutionMode: isPromptOnlyMode ? 'original' : img2imgResolutionMode,
      sourceNaturalSize,
      outpaintTargetSize:
        isSingleOutpaint && outpaintGeo
          ? { width: outpaintGeo.targetWidth, height: outpaintGeo.targetHeight }
          : null,
      customWidth: width,
      customHeight: height,
      enforceCustomExactPixels,
    });
    const effectiveInitUrl = isSingleOutpaint
      ? outpaintCompositeDataUrl
      : mode === 'img2img'
        ? initImageDataUrl
        : undefined;
    const effectiveMaskUrl = isSingleOutpaint
      ? outpaintMaskDataUrl
      : isSingleInpaint
        ? inpaintMaskDataUrl
        : undefined;

    const reqParams: ImageGenRequestParams = {
      mode,
      img2imgSubMode:
        !isPromptOnlyMode && mode === 'img2img' && img2imgInputMode === 'single'
          ? img2imgSubMode
          : 'standard',
      prompt: effectivePrompt,
      negativePrompt: effectiveNegative,
      width: resolvedDims.width,
      height: resolvedDims.height,
      preserveExactResolution: resolvedDims.preserveExactResolution,
      targetPixelWidth: resolvedDims.targetPixelWidth,
      targetPixelHeight: resolvedDims.targetPixelHeight,
      steps,
      cfgScale,
      sampler,
      seed: isPromptOnlyMode ? -1 : seed,
      batchCount: isPromptOnlyMode ? 1 : batchCount,
      denoisingStrength,
      initImageDataUrl: effectiveInitUrl,
      ...(effectiveMaskUrl ? { maskDataUrl: effectiveMaskUrl } : {}),
      ...(isSingleInpaint
        ? {
            inpaintMaskBlur: inpaintSettings.maskBlur,
            inpaintingFill: inpaintSettings.inpaintingFill,
            inpaintFullRes: inpaintSettings.inpaintFullRes,
            inpaintFullResPadding: inpaintSettings.inpaintFullResPadding,
            inpaintInvertMask: inpaintSettings.invertMask,
          }
        : {}),
      ...(isSingleOutpaint && outpaintGeo
        ? {
            inpaintMaskBlur: outpaintSettings.feather,
            inpaintingFill: 0 as const,
            outpaintPadding: outpaintGeo.padding,
          }
        : {}),
      extraReferences:
        mode === 'img2img' && extraReferences.length > 0 ? extraReferences : undefined,
      aspectRatio: isOnlineBackend
        ? mapDimensionsToGeminiAspectRatio(
            resolvedDims.targetPixelWidth,
            resolvedDims.targetPixelHeight
          )
        : undefined,
      imageSize: isOnlineBackend
        ? selectGeminiTierForDimensions(
            resolvedDims.targetPixelWidth,
            resolvedDims.targetPixelHeight,
            settings.geminiImageSize || '1K'
          )
        : undefined,
    };

    return {
      reqParams,
      rawPrompt: prompt.trim(),
      styleIds: [...selectedStyleIds],
      styleIntensityValue: selectedStyleIds.length > 0 ? styleIntensity : undefined,
      isSingleCanvasEdit: isSingleInpaint || isSingleOutpaint,
    };
  };

  const recordPromptHistory = (
    rawPromptValue: string,
    negPromptValue: string,
    styleIdsValue: string[],
    intensityValue: ImageGenStyleIntensity,
    usedSeed: number,
    usedMode: ImageGenGenerationMode
  ) => {
    setPromptHistory((prev) => {
      const next = pushPromptHistoryEntry(prev, {
        prompt: rawPromptValue,
        negativePrompt: negPromptValue,
        styleIds: styleIdsValue,
        styleIntensity: intensityValue,
        seed: usedSeed,
        mode: usedMode,
        backend: settings.backend,
      });
      writePromptHistory(window.localStorage, next);
      return next;
    });
  };

  const executeSingleGenRequest = async (payload: {
    reqParams: ImageGenRequestParams;
    rawPrompt: string;
    styleIds: string[];
    styleIntensityValue?: ImageGenStyleIntensity;
    isSingleCanvasEdit?: boolean;
  }) => {
    setGenError(null);
    setIsGenerating(true);
    setGenStatus('Sending request to model API...');
    setGenProgress(0.06);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const results = await generateImagesWithLocalBackend(settings, payload.reqParams, {
        signal: controller.signal,
        onStatus: setGenStatus,
        onProgress: setGenProgress,
        comfyCapabilities,
      });

      const decoratedResults: GeneratedImageArtifact[] = results.map((artifact) => ({
        ...artifact,
        rawPrompt: payload.rawPrompt,
        appliedStyleIds: payload.styleIds.length > 0 ? [...payload.styleIds] : undefined,
        appliedStyleIntensity: payload.styleIntensityValue,
      }));

      recordPromptHistory(
        payload.rawPrompt,
        payload.reqParams.negativePrompt,
        payload.styleIds,
        payload.styleIntensityValue || 'balanced',
        decoratedResults[0]?.seed ?? payload.reqParams.seed,
        payload.reqParams.mode
      );

      setHistory((prev) => [...decoratedResults, ...prev]);
      setSelectedArtifactId(decoratedResults[0].id);
      if (payload.isSingleCanvasEdit) {
        setStageViewMode('output');
      }
      setGenStatus('');
      setGenProgress(1);
      onNotify?.(
        `Generated ${decoratedResults.length} image${decoratedResults.length === 1 ? '' : 's'} (${(
          decoratedResults[0].durationMs / 1000
        ).toFixed(1)}s)`
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setGenError('Generation cancelled.');
      } else {
        setGenError(err?.message || 'Image generation failed.');
      }
    } finally {
      abortRef.current = null;
      const nextQueued = queuedJobsRef.current[0];
      if (nextQueued) {
        const remaining = queuedJobsRef.current.slice(1);
        queuedJobsRef.current = remaining;
        setQueuedJobs(remaining);
        void executeSingleGenRequest({
          reqParams: nextQueued.reqParams,
          rawPrompt: nextQueued.rawPrompt,
          styleIds: nextQueued.selectedStyleIds,
          styleIntensityValue: nextQueued.styleIntensity,
        });
      } else {
        setIsGenerating(false);
      }
    }
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    const payload = buildSingleGenerateRequest();
    if (!payload) return;
    await executeSingleGenRequest(payload);
  };

  const handleEnqueueCurrentJob = () => {
    const payload = buildSingleGenerateRequest();
    if (!payload) return;
    const job: QueuedGenJob = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: payload.rawPrompt.slice(0, 36),
      createdAt: Date.now(),
      reqParams: payload.reqParams,
      rawPrompt: payload.rawPrompt,
      selectedStyleIds: payload.styleIds,
      styleIntensity: payload.styleIntensityValue,
    };
    setQueuedJobs((prev) => {
      const next = [...prev, job];
      queuedJobsRef.current = next;
      return next;
    });
    onNotify?.('Added render job to queue');
  };

  const handleCancelQueuedJob = useCallback((jobId: string) => {
    setQueuedJobs((prev) => {
      const next = prev.filter((j) => j.id !== jobId);
      queuedJobsRef.current = next;
      return next;
    });
  }, []);

  const handleCancelGeneration = () => {
    if (queuedJobsRef.current.length > 0) {
      queuedJobsRef.current = [];
      setQueuedJobs([]);
    }
    abortRef.current?.abort();
  };

  const batchSummary = summarizeBatchQueue(batchQueue);

  const handleStartBatchProcess = async () => {
    if (isGenerating || isRunningBatch) return;
    if (!prompt.trim()) {
      setGenError('Enter an edit prompt (e.g. click "Remove Watermark") before running the batch.');
      return;
    }
    if (batchQueue.length === 0) {
      setGenError('Add two or more images or choose a folder to run Batch Image Processing.');
      return;
    }

    const hasPendingOrError = batchQueue.some(
      (item) => item.status === 'pending' || item.status === 'error'
    );
    const itemsToProcess = hasPendingOrError
      ? batchQueue
      : resetAllBatchItemsToPending(batchQueue);

    if (!hasPendingOrError) {
      setBatchQueue(itemsToProcess);
    }

    setGenError(null);
    setIsRunningBatch(true);
    setBatchProgressText('Starting batch processing...');

    const controller = new AbortController();
    batchAbortRef.current = controller;

    const effectivePrompt = compiledPrompt || prompt.trim();
    const effectiveNegative = compiledNegativePrompt || negativePrompt.trim();

    try {
      const result = await runBatchImageProcessing({
        items: itemsToProcess,
        signal: controller.signal,
        onStatus: setBatchProgressText,
        onUpdateItems: (updater) => setBatchQueue((prev) => updater(prev)),
        onItemSuccess: (artifact) => {
          setHistory((prev) => [artifact, ...prev]);
          setSelectedArtifactId(artifact.id);
        },
        processItem: async (item, itemIndex, signal) => {
          const reqParams = buildBatchItemRequestParams({
            item,
            prompt: effectivePrompt,
            negativePrompt: effectiveNegative,
            fallbackWidth: width,
            fallbackHeight: height,
            batchResolutionMode,
            steps,
            cfgScale,
            sampler,
            baseSeed: seed,
            itemIndex,
            denoisingStrength,
            isOnlineBackend,
            geminiImageSize: settings.geminiImageSize,
            extraReferences: extraReferences.length > 0 ? extraReferences : undefined,
          });

          const outputs = await generateImagesWithLocalBackend(settings, reqParams, {
            signal,
            comfyCapabilities,
          });
          if (!outputs[0]) {
            throw new Error(`No image returned for ${item.filename}`);
          }
          return {
            ...outputs[0],
            rawPrompt: prompt.trim(),
            appliedStyleIds: selectedStyleIds.length > 0 ? [...selectedStyleIds] : undefined,
            appliedStyleIntensity: selectedStyleIds.length > 0 ? styleIntensity : undefined,
          };
        },
      });

      if (result.cancelled) {
        setGenError(
          `Batch paused after ${result.processedCount} processed image${result.processedCount === 1 ? '' : 's'}.`
        );
      } else if (result.failedCount > 0) {
        onNotify?.(
          `Batch finished: ${result.processedCount} processed, ${result.failedCount} failed (click Retry Failed)`
        );
      } else {
        onNotify?.(
          `Batch complete: ${result.processedCount} image${result.processedCount === 1 ? '' : 's'} processed`
        );
      }
    } catch (err: any) {
      setGenError(err?.message || 'Batch image processing failed.');
    } finally {
      batchAbortRef.current = null;
      setIsRunningBatch(false);
      setBatchProgressText('');
    }
  };

  const handleCancelBatch = () => {
    batchAbortRef.current?.abort();
  };

  const handleRetryFailedBatch = () => {
    setBatchQueue((prev) => retryFailedBatchItems(prev));
    setGenError(null);
  };

  const handleClearCompletedBatch = () => {
    setBatchQueue((prev) => clearCompletedBatchItems(prev));
  };

  const handleExportBatchZip = async () => {
    const doneItems = batchQueue.filter((item) => item.status === 'done' && item.outputArtifact);
    if (doneItems.length === 0 || isExportingBatchZip) return;
    setIsExportingBatchZip(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < doneItems.length; i++) {
        const entry = doneItems[i];
        const artifact = entry.outputArtifact!;
        const resp = await fetch(artifact.dataUrl);
        const blob = await resp.blob();
        const filename = buildBatchOutputFilename(
          entry.filename,
          i,
          activeQuickEditPreset?.label || 'batch'
        );
        zip.file(filename, blob);
      }
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `batch-processed-${doneItems.length}.zip`);
      onNotify?.(`Exported ${doneItems.length} batch-processed PNGs as ZIP`);
    } catch {
      setGenError('Failed to package batch outputs into ZIP.');
    } finally {
      setIsExportingBatchZip(false);
    }
  };

  const workflowSummary = summarizeWorkflowItems(wfItems);

  const compileWorkflowBrief = async (
    briefText: string,
    modeOverride?: AiWorkflowConsistencyMode
  ) => {
    const cleanText = briefText.trim();
    if (!cleanText || wfIsPlanning || wfIsRunning) return;
    setWfIsPlanning(true);
    setWfError(null);
    setWfPlanningStatus('Compiling workflow stages...');
    try {
      const effectiveConsistency = modeOverride ?? wfConsistencyMode;
      const nextPlan = await planGalleryWorkflowWithLlm(llmSettings, cleanText, {
        consistencyMode: effectiveConsistency,
        hasReferenceImage: Boolean(wfReferenceDataUrl),
        onStatus: setWfPlanningStatus,
      });
      setWfConsistencyMode(nextPlan.consistencyMode);
      setWfPlan(nextPlan);
      setWfAnchorOutputDataUrl('');
      setWfItems(expandWorkflowPlanToItems(nextPlan));
      onNotify?.(
        `Compiled ${nextPlan.totalTargetImages}-image workflow across ${nextPlan.stages.length} stages`
      );
    } catch (err: any) {
      setWfError(err?.message || 'Failed to compile workflow brief.');
    } finally {
      setWfIsPlanning(false);
      setWfPlanningStatus('');
    }
  };

  const handleApplyWorkflowTemplate = (tpl: AiWorkflowTemplate) => {
    setWfBriefPrompt(tpl.prompt);
    setWfConsistencyMode(tpl.consistencyMode);
    void compileWorkflowBrief(tpl.prompt, tpl.consistencyMode);
  };

  const handleUpdateWorkflowStage = (stageId: string, patch: Partial<AiWorkflowStage>) => {
    setWfPlan((prev) => {
      if (!prev) return prev;
      const nextStages = prev.stages.map((st) => (st.id === stageId ? { ...st, ...patch } : st));
      const nextTotal = nextStages.reduce((sum, st) => sum + st.count, 0);
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextTotal,
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handleAddWorkflowStage = () => {
    setWfPlan((prev) => {
      if (!prev) return prev;
      const idx = prev.stages.length + 1;
      const newStage: AiWorkflowStage = {
        id: `wf-stage-custom-${Date.now().toString(36)}`,
        title: `Custom Stage ${idx}`,
        folderSlug: `${String(idx).padStart(2, '0')}-custom-stage-${idx}`,
        count: 5,
        operation: wfConsistencyMode === 'reference-edit' ? 'edit' : 'generate',
        promptTemplate: `${prev.subjectAnchor}, additional curated angle and moody studio lighting`,
        negativePrompt: 'lowres, deformed, blurry, watermark, text',
        aspectRatio: prev.stages[0]?.aspectRatio || '3:4',
        variationHints: [
          'clean three-quarter camera angle',
          'dramatic soft rim illumination',
          'editorial candid pose',
          'close detail portrait study',
          'balanced daylight backdrop',
        ],
      };
      const nextStages = [...prev.stages, newStage];
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextStages.reduce((sum, st) => sum + st.count, 0),
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handleRemoveWorkflowStage = (stageId: string) => {
    setWfPlan((prev) => {
      if (!prev || prev.stages.length <= 1) return prev;
      const nextStages = prev.stages.filter((st) => st.id !== stageId);
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextStages.reduce((sum, st) => sum + st.count, 0),
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handlePasteWorkflowRefFromClipboard = async () => {
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const clipItem of items) {
          const imgType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                setWfReferenceDataUrl(reader.result);
                onNotify?.('Pasted reference photo into AI Workflow');
              }
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
      }
      setWfError('No image found in clipboard. Copy an image or drag a file.');
    } catch {
      setWfError('Clipboard image read blocked by browser permissions. Use Upload instead.');
    }
  };

  const executeWorkflowQueue = async (targetList?: AiWorkflowStepItem[]) => {
    if (wfIsRunning || isGenerating || isRunningBatch || !wfPlan) return;
    if (wfConsistencyMode === 'reference-edit' && !wfReferenceDataUrl) {
      setWfError('Upload or paste a Reference Photo for AI Edit workflow mode.');
      return;
    }

    const baseList = targetList
      ? targetList
      : wfItems.some((it) => it.status === 'pending' || it.status === 'error')
        ? wfItems
        : wfItems.map((it) => ({
            ...it,
            status: 'pending' as const,
            error: undefined,
            outputArtifact: undefined,
          }));

    if (!targetList && baseList !== wfItems) {
      setWfItems(baseList);
      setWfAnchorOutputDataUrl('');
    }

    const queue = baseList.filter((it) => it.status === 'pending' || it.status === 'error');
    if (queue.length === 0) return;

    setWfError(null);
    setWfIsRunning(true);
    setWfProgressText(`Starting automated workflow (${queue.length} shots)...`);

    const controller = new AbortController();
    workflowAbortRef.current = controller;

    let liveAnchorUrl =
      wfAnchorOutputDataUrl ||
      baseList.find((it) => it.index === 0 && it.status === 'done' && it.outputArtifact)
        ?.outputArtifact?.dataUrl ||
      '';

    let okCount = 0;
    let errCount = 0;

    try {
      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        if (controller.signal.aborted) break;
        const slot = queue[qIdx];
        setWfProgressText(
          `Rendering #${slot.globalNumber} of ${wfPlan.totalTargetImages}: ${slot.stageTitle}`
        );

        setWfItems((prev) =>
          prev.map((entry) =>
            entry.id === slot.id
              ? { ...entry, status: 'processing', error: undefined, startedAt: Date.now() }
              : entry
          )
        );

        try {
          const reqParams = buildWorkflowStepRequestParams({
            item: slot,
            consistencyMode: wfConsistencyMode,
            referenceImageDataUrl: wfReferenceDataUrl || undefined,
            anchorOutputDataUrl: liveAnchorUrl || undefined,
            extraReferences: extraReferences.length > 0 ? extraReferences : undefined,
            settings,
            steps,
            cfgScale,
            sampler,
            denoisingStrength,
            baseSeed: seed,
          });

          const results = await generateImagesWithLocalBackend(settings, reqParams, {
            signal: controller.signal,
            comfyCapabilities,
          });
          if (!results[0]) {
            throw new Error(`No output returned for #${slot.globalNumber}`);
          }

          const artifact: GeneratedImageArtifact = {
            ...results[0],
            rawPrompt: slot.prompt,
          };

          if (slot.index === 0 && !liveAnchorUrl) {
            liveAnchorUrl = artifact.dataUrl;
            setWfAnchorOutputDataUrl(artifact.dataUrl);
          }

          okCount += 1;
          setWfItems((prev) =>
            prev.map((entry) =>
              entry.id === slot.id
                ? {
                    ...entry,
                    status: 'done',
                    error: undefined,
                    outputArtifact: artifact,
                    finishedAt: Date.now(),
                  }
                : entry
            )
          );
          setHistory((prev) => [artifact, ...prev]);
          setSelectedArtifactId(artifact.id);
        } catch (err: any) {
          if (err?.name === 'AbortError' || controller.signal.aborted) {
            setWfItems((prev) =>
              prev.map((entry) =>
                entry.id === slot.id
                  ? { ...entry, status: 'pending', error: undefined, startedAt: undefined }
                  : entry
              )
            );
            break;
          }
          errCount += 1;
          setWfItems((prev) =>
            prev.map((entry) =>
              entry.id === slot.id
                ? {
                    ...entry,
                    status: 'error',
                    error: err?.message || 'Generation failed',
                    finishedAt: Date.now(),
                  }
                : entry
            )
          );
        }
      }

      if (controller.signal.aborted) {
        onNotify?.(`Workflow paused (${okCount} generated this run)`);
      } else if (errCount > 0) {
        onNotify?.(`Workflow complete: ${okCount} done, ${errCount} failed`);
      } else {
        onNotify?.(`Workflow gallery complete: ${okCount} images generated`);
      }
    } finally {
      workflowAbortRef.current = null;
      setWfIsRunning(false);
      setWfProgressText('');
    }
  };

  const handleRunSingleWorkflowItem = (slot: AiWorkflowStepItem) => {
    void executeWorkflowQueue([{ ...slot, status: 'pending', error: undefined }]);
  };

  const handleStopWorkflow = () => {
    workflowAbortRef.current?.abort();
  };

  const handleResetWorkflowQueue = () => {
    setWfAnchorOutputDataUrl('');
    setWfError(null);
    setWfItems((prev) =>
      prev.map((it) => ({
        ...it,
        status: 'pending',
        error: undefined,
        outputArtifact: undefined,
        startedAt: undefined,
        finishedAt: undefined,
      }))
    );
  };

  const handleRetryFailedWorkflow = () => {
    setWfError(null);
    setWfItems((prev) =>
      prev.map((it) => (it.status === 'error' ? { ...it, status: 'pending', error: undefined } : it))
    );
  };

  const handleExportWorkflowZip = async () => {
    const doneItems = wfItems.filter((it) => it.status === 'done' && it.outputArtifact);
    if (doneItems.length === 0 || wfIsExportingZip || !wfPlan) return;
    setWfIsExportingZip(true);
    try {
      const zip = new JSZip();
      for (const entry of doneItems) {
        const resp = await fetch(entry.outputArtifact!.dataUrl);
        const blob = await resp.blob();
        zip.file(entry.zipPath, blob);
      }
      zip.file(
        'workflow-manifest.json',
        JSON.stringify(
          {
            galleryTitle: wfPlan.galleryTitle,
            briefPrompt: wfPlan.briefPrompt,
            subjectAnchor: wfPlan.subjectAnchor,
            consistencyMode: wfConsistencyMode,
            exportedCount: doneItems.length,
            stages: wfPlan.stages.map((st) => ({
              title: st.title,
              count: st.count,
              operation: st.operation,
              aspectRatio: st.aspectRatio,
              promptTemplate: st.promptTemplate,
            })),
          },
          null,
          2
        )
      );
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `workflow-gallery-${doneItems.length}.zip`);
      onNotify?.(`Exported ${doneItems.length} workflow images into stage folders (.ZIP)`);
    } catch {
      setWfError('Failed to export workflow gallery ZIP.');
    } finally {
      setWfIsExportingZip(false);
    }
  };

  const handleDownloadSingle = async (
    artifact: GeneratedImageArtifact,
    overrideFilename?: string
  ) => {
    try {
      const resp = await fetch(artifact.dataUrl);
      const blob = await resp.blob();
      const slug = artifact.prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);
      triggerBlobDownload(
        blob,
        overrideFilename || `${slug || 'generated'}-${artifact.seed}.png`
      );
    } catch {
      setGenError('Could not prepare PNG file for download.');
    }
  };

  const handleExportSessionZip = async () => {
    if (history.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < history.length; i++) {
        const item = history[i];
        const resp = await fetch(item.dataUrl);
        const blob = await resp.blob();
        const slug = item.prompt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 28);
        zip.file(`${String(i + 1).padStart(2, '0')}-${slug || 'image'}-${item.seed}.png`, blob);
      }
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `local-ai-renders-${history.length}.zip`);
      onNotify?.(`Exported ${history.length} generated images as ZIP`);
    } catch {
      setGenError('Failed to package generated images into ZIP.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleUseAsImg2Img = (artifact: GeneratedImageArtifact) => {
    setInitImageDataUrl(artifact.dataUrl);
    setMode('img2img');
    autoMatchImageDimensions(artifact.dataUrl);
    onNotify?.('Loaded generated image into AI Edit input');
  };

  const handleReuseParameters = (artifact: GeneratedImageArtifact) => {
    setPrompt(artifact.rawPrompt || artifact.prompt);
    setNegativePrompt(artifact.negativePrompt);
    setSelectedStyleIds(artifact.appliedStyleIds ? [...artifact.appliedStyleIds] : []);
    if (artifact.appliedStyleIntensity) {
      setStyleIntensity(artifact.appliedStyleIntensity);
    }
    setWidth(artifact.width);
    setHeight(artifact.height);
    setSteps(artifact.steps);
    setCfgScale(artifact.cfgScale);
    setSampler(artifact.sampler);
    setSeed(artifact.seed);
    onNotify?.(`Applied prompt & seed ${artifact.seed}`);
  };

  const handleApplyStarterPrompt = useCallback((starterPrompt: string, starterNegative: string) => {
    setPrompt(starterPrompt);
    setNegativePrompt(starterNegative);
  }, []);

  const handleApplyQuickRecipe = useCallback(
    (recipe: ImageGenQuickRecipe) => {
      setMode(recipe.mode);
      if (recipe.mode === 'img2img') {
        setImg2imgInputMode('single');
        setImg2imgSubMode(recipe.subMode || 'standard');
      }
      setPrompt(recipe.prompt);
      setNegativePrompt(recipe.negativePrompt);
      setWidth(recipe.width);
      setHeight(recipe.height);
      setSelectedStyleIds(recipe.styleIds);
      onNotify?.(`Loaded recipe "${recipe.title}"`);
    },
    [onNotify]
  );

  const handleRestoreHistoryEntry = (entry: PromptHistoryEntry) => {
    setPrompt(entry.prompt);
    setNegativePrompt(entry.negativePrompt);
    setSelectedStyleIds([...entry.styleIds]);
    setStyleIntensity(entry.styleIntensity);
    setSeed(entry.seed);
    setMode(entry.mode);
    setIsHistoryOpen(false);
    onNotify?.('Restored prompt & seed from history');
  };

  const handleToggleUiMode = (nextMode: ImageGenUiMode) => {
    setUiMode(nextMode);
    writeImageGenUiMode(window.localStorage, nextMode);
  };

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setSelectedArtifactId(null);
  }, []);

  const supportsSampler =
    settings.backend === 'a1111' ||
    settings.backend === 'comfyui' ||
    settings.backend === 'custom-rest';

  const activeOnlineModelLabel =
    ONLINE_GEMINI_IMAGE_MODELS.find((m) => m.id === settings.model)?.label ||
    settings.model ||
    DEFAULT_ONLINE_GEMINI_IMAGE_MODEL;

  const activeComfyPipeline: ComfyPipelinePreset = settings.comfyPipeline || 'auto';
  const resolvedComfyPipeline =
    activeComfyPipeline === 'qwen-image' ||
    activeComfyPipeline === 'flux-unet' ||
    activeComfyPipeline === 'checkpoint'
      ? activeComfyPipeline
      : activeComfyPipeline === 'custom-json'
        ? 'custom-json'
        : settings.comfyWorkflowTemplate.trim()
          ? 'custom-json'
          : detectComfyPipelineFromModel(settings.model, comfyCapabilities);

  const workflowAnalysis =
    settings.backend === 'comfyui' && settings.comfyWorkflowTemplate.trim()
      ? inspectComfyWorkflow(settings.comfyWorkflowTemplate)
      : null;

  const autoBindConfig: ComfyAutoBindOptions = {
    ...DEFAULT_COMFY_AUTO_BIND,
    ...(settings.comfyAutoBind || {}),
  };

  const activeModelProfile = resolveRecommendedModelSettings({
    backend: settings.backend,
    model: settings.model,
    comfyPipeline: settings.comfyPipeline,
    availableSamplers,
    comfyCapabilities,
  });

  const quickModelPresets = QUICK_LOCAL_MODEL_SUGGESTIONS.filter((preset) =>
    preset.backends.includes(settings.backend)
  );

  return (
    <section
      aria-label="AI Image Generation Studio"
      className="space-y-5 min-w-0 max-w-full"
    >
      {/* Top Endpoint Connector Card */}
      <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl transition-colors min-w-0">
        <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              {isOnlineBackend ? (
                <Cloud className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                AI Image Studio
              </h1>
              {isOnlineBackend ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  <span>{activeOnlineModelLabel}</span>
                  {settings.model === 'gemini-nano-banana-2.1' && (
                    <>
                      {' · '}
                      <span className="font-mono">{settings.geminiImageSize || '1K'}</span>
                    </>
                  )}
                  {' · '}
                  <span className="inline-flex items-center gap-1">
                    <Cloud className="w-3 h-3 text-blue-600 dark:text-blue-400 inline" />
                    <span>Online Gemini</span>
                  </span>
                </p>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {settings.model || activeModelProfile.label}
                  </span>
                  {' · '}
                  <span className="font-mono">
                    {steps} steps · CFG {cfgScale.toFixed(1)}
                  </span>
                  {' · '}
                  <span className="inline-flex items-center gap-1 align-middle">
                    {effectiveTransport === 'browser-direct' ? (
                      <>
                        <WifiOff className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{settings.baseUrl}</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>{settings.baseUrl}</span>
                      </>
                    )}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {isOnlineBackend ? (
              onlineConfigured === true ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Online Ready</span>
                </span>
              ) : onlineConfigured === false ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Missing GEMINI_API_KEY</span>
                </span>
              ) : null
            ) : connectionState.status === 'ok' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Connected</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Not Connected</span>
              </span>
            )}

            {onOpenSetupDocs &&
              ((isOnlineBackend && onlineConfigured === false) ||
                (!isOnlineBackend && connectionState.status !== 'ok')) && (
                <button
                  type="button"
                  data-testid="img-gen-setup-guide-btn"
                  onClick={onOpenSetupDocs}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Setup Guide</span>
                </button>
              )}

            <div
              role="radiogroup"
              aria-label="Interface Complexity"
              data-testid="img-gen-ui-mode-toggle"
              className="inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]"
            >
              {(
                [
                  { id: 'simple', label: 'Prompt Only' },
                  { id: 'pro', label: 'Advanced' },
                ] as Array<{ id: ImageGenUiMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={uiMode === opt.id}
                  data-testid={`img-gen-ui-mode-${opt.id}`}
                  onClick={() => handleToggleUiMode(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    uiMode === opt.id
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="img-gen-connector-toggle"
              onClick={() => setIsConnectorOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:bg-[#E2E2DF] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{isConnectorOpen ? 'Hide Engine' : 'Engine & Model'}</span>
              {isConnectorOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {isConnectorOpen && (
          <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-4">
            {/* Three-Tab Studio Backend Selector: ComfyUI | Online Gemini / Custom REST | SD WebUI / Forge */}
            {(() => {
              const activeStudioTab = getImageGenStudioTabForBackend(settings.backend);
              return (
                <>
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div
                      role="tablist"
                      aria-label="Image Generation Engine Tabs"
                      className="inline-flex flex-wrap p-1 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl gap-1"
                    >
                      {IMAGE_GEN_STUDIO_TABS.map((tab) => {
                        const isActive = activeStudioTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            data-testid={`img-gen-tab-${tab.id}`}
                            title={tab.description}
                            onClick={() =>
                              handleSelectBackend(
                                resolveBackendForStudioTab(tab.id, settings.backend)
                              )
                            }
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      {activeStudioTab === 'comfyui' && (
                        <button
                          type="button"
                          onClick={() => setShowComfyWorkflowEditor((prev) => !prev)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            showComfyWorkflowEditor || settings.comfyWorkflowTemplate.trim()
                              ? 'border-blue-600/40 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                              : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          <span>
                            {settings.comfyWorkflowTemplate.trim()
                              ? 'Custom JSON Auto-Bound'
                              : 'Custom JSON / Import'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleResetEndpointDefaults}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>

                  {activeStudioTab === 'gemini-rest' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
                      <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                        Provider Protocol
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Online Gemini or Custom REST Protocol"
                        className="inline-flex flex-wrap p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] gap-0.5"
                      >
                        {GEMINI_REST_SUB_PROTOCOLS.map((proto) => {
                          const isSelected = settings.backend === proto.backend;
                          return (
                            <button
                              key={proto.backend}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              data-testid={`img-gen-subprotocol-${proto.backend}`}
                              onClick={() => handleSelectBackend(proto.backend)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                isSelected
                                  ? 'bg-[#111113] text-white dark:bg-blue-600'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                              }`}
                            >
                              {proto.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            {isOnlineBackend ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div
                    className={
                      settings.model === 'gemini-nano-banana-2.1'
                        ? 'md:col-span-8'
                        : 'md:col-span-12'
                    }
                  >
                    <label
                      htmlFor="online-gemini-image-model"
                      className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                    >
                      Online Image Model
                    </label>
                    <select
                      id="online-gemini-image-model"
                      value={
                        ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === settings.model)
                          ? settings.model
                          : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL
                      }
                      onChange={(e) => applyModelSelectionWithAutoTuning(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {ONLINE_GEMINI_IMAGE_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {settings.model === 'gemini-nano-banana-2.1' && (
                    <div className="md:col-span-4">
                      <span className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                        Output Resolution Tier
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Gemini Image Resolution"
                        className="grid grid-cols-3 gap-1 h-9 p-1 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]"
                      >
                        {(['1K', '2K', '4K'] as GeminiImageSize[]).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            role="radio"
                            aria-checked={(settings.geminiImageSize || '1K') === sz}
                            onClick={() =>
                              updateSettings({ ...settings, geminiImageSize: sz })
                            }
                            className={`rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                              (settings.geminiImageSize || '1K') === sz
                                ? 'bg-white dark:bg-[#27272F] text-blue-600 dark:text-blue-300 shadow-xs'
                                : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {onlineConfigured === false ? (
                  <div
                    role="status"
                    className="flex items-start gap-2 px-3 py-2 rounded-lg text-xs border bg-amber-500/8 border-amber-500/25 text-amber-800 dark:text-amber-200"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Online Gemini Image Generation requires a billing-enabled GEMINI_API_KEY configured in Settings &gt; Secrets.
                    </span>
                  </div>
                ) : (
                  <div
                    role="status"
                    className="flex items-start gap-2 px-3 py-2 rounded-lg text-xs border bg-blue-500/8 border-blue-500/25 text-blue-800 dark:text-blue-200"
                  >
                    <Cloud className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      Online Gemini AI runs server-side without local GPU hardware (requires a billing-enabled GEMINI_API_KEY in Settings &gt; Secrets).
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* URL, Endpoint Path, Model, Transport Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div
                    className={
                      settings.backend === 'custom-rest' ? 'md:col-span-3' : 'md:col-span-4'
                    }
                  >
                    <label
                      htmlFor="img-gen-base-url"
                      className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                    >
                      API Base URL
                    </label>
                    <input
                      id="img-gen-base-url"
                      type="url"
                      value={settings.baseUrl}
                      onChange={(e) => {
                        setConnectionState({ status: 'idle', message: '' });
                        updateSettings({ ...settings, baseUrl: e.target.value });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleConnectAndLoadModels();
                        }
                      }}
                      placeholder={getDefaultBaseUrlForBackend(settings.backend)}
                      className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {settings.backend === 'custom-rest' && (
                    <div className="md:col-span-2">
                      <label
                        htmlFor="img-gen-custom-path"
                        className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                      >
                        Generate Path
                      </label>
                      <input
                        id="img-gen-custom-path"
                        type="text"
                        value={settings.customEndpointPath}
                        onChange={(e) =>
                          updateSettings({
                            ...settings,
                            customEndpointPath: e.target.value,
                          })
                        }
                        placeholder="/generate"
                        className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}

                  <div
                    className={
                      settings.backend === 'custom-rest' ? 'md:col-span-3' : 'md:col-span-4'
                    }
                  >
                    <label
                      htmlFor="img-gen-model-input"
                      className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                    >
                      Model / Checkpoint
                    </label>
                    {discoveredModels.length > 0 ? (
                      <div className="flex gap-1.5">
                        <select
                          id="img-gen-model-select"
                          aria-label="Discovered models"
                          value={
                            discoveredModels.some((m) => m.id === settings.model)
                              ? settings.model
                              : ''
                          }
                          onChange={(e) => {
                            if (e.target.value) {
                              applyModelSelectionWithAutoTuning(e.target.value);
                            }
                          }}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          {!discoveredModels.some((m) => m.id === settings.model) && (
                            <option value="">Custom ({settings.model || 'enter below'})</option>
                          )}
                          {discoveredModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <>
                        <input
                          id="img-gen-model-input"
                          type="text"
                          list="fv-local-model-presets"
                          value={settings.model}
                          onChange={(e) => applyModelSelectionWithAutoTuning(e.target.value)}
                          placeholder={
                            settings.backend === 'a1111'
                              ? 'Current WebUI checkpoint (optional)'
                              : settings.backend === 'comfyui'
                                ? 'qwen-image-2.1-turbo.safetensors or click Connect'
                                : 'qwen-image-2.1-turbo'
                          }
                          className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <datalist id="fv-local-model-presets">
                          {quickModelPresets.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label}
                            </option>
                          ))}
                        </datalist>
                      </>
                    )}
                  </div>

                  <div className="md:col-span-4 flex items-end gap-2">
                    <div className="flex-1 min-w-0">
                      <label
                        htmlFor="img-gen-routing"
                        className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                      >
                        Routing
                      </label>
                      <select
                        id="img-gen-routing"
                        value={settings.transport}
                        onChange={(e) =>
                          updateSettings({
                            ...settings,
                            transport: e.target.value as ImageGenTransportMode,
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="auto">Auto (Offline)</option>
                        <option value="browser-direct">Browser Direct</option>
                        <option value="server-proxy">Server Proxy</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleConnectAndLoadModels()}
                      disabled={isProbing}
                      className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {isProbing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Connect</span>
                    </button>
                  </div>
                </div>

                {/* Custom Model Override Input when models dropdown is displayed */}
                {discoveredModels.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400">Active model ID:</span>
                    <input
                      id="img-gen-model-input"
                      type="text"
                      value={settings.model}
                      onChange={(e) => applyModelSelectionWithAutoTuning(e.target.value)}
                      aria-label="Override active model ID"
                      className="h-7 px-2.5 rounded-md bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] min-w-[220px] focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}

                {/* Quick Model Presets + Auto-Tuned Profile Readout */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span
                    data-testid="img-gen-connector-autotune-caption"
                    className="text-zinc-600 dark:text-zinc-300"
                  >
                    <strong className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      Auto-tuned ({activeModelProfile.label}):
                    </strong>{' '}
                    {activeModelProfile.rationale}
                  </span>
                  {discoveredModels.length === 0 && quickModelPresets.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {quickModelPresets.map((preset) => {
                        const isSelected =
                          settings.model.trim().toLowerCase() === preset.id.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`quick-model-preset-${preset.id}`}
                            onClick={() => applyModelSelectionWithAutoTuning(preset.id)}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                              isSelected
                                ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold'
                                : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* ComfyUI Smart Zero-JSON Pipeline Bar + CLIP/VAE Auto-Picker */}
                {settings.backend === 'comfyui' && (
                  <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          ComfyUI Graph Automation
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {resolvedComfyPipeline === 'qwen-image'
                            ? 'Zero-JSON Qwen 2.1 / Qwen-Image pipeline active (auto-builds Txt2Img & Edit graphs from UI controls).'
                            : resolvedComfyPipeline === 'flux-unet'
                              ? 'Zero-JSON Flux / UNET pipeline active with FluxGuidance.'
                              : resolvedComfyPipeline === 'custom-json'
                                ? 'Driving your custom ComfyUI API JSON automatically from UI controls.'
                                : 'Zero-JSON Checkpoint pipeline active (SDXL / SD1.5).'}
                        </p>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="ComfyUI Pipeline Mode"
                        className="inline-flex flex-wrap xl:flex-nowrap shrink-0 gap-1 p-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                      >
                        {COMFY_PIPELINE_OPTIONS.map((opt) => {
                          const isSelected = activeComfyPipeline === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              title={opt.hint}
                              onClick={() => {
                                const nextModel =
                                  comfyCapabilities &&
                                  (opt.id === 'qwen-image' ||
                                    opt.id === 'flux-unet' ||
                                    opt.id === 'checkpoint')
                                    ? resolveComfyModelAndLoader(
                                        settings.model,
                                        opt.id,
                                        comfyCapabilities
                                      ).modelName
                                    : settings.model;
                                const nextClip =
                                  opt.id === 'qwen-image' || opt.id === 'flux-unet'
                                    ? pickBestClipForPipeline(
                                        opt.id,
                                        comfyCapabilities?.clipModels || [],
                                        settings.comfyClipModel
                                      )
                                    : settings.comfyClipModel;
                                const nextVae =
                                  opt.id === 'qwen-image' || opt.id === 'flux-unet'
                                    ? pickBestVaeForPipeline(
                                        opt.id,
                                        comfyCapabilities?.vaeModels || [],
                                        settings.comfyVaeModel
                                      )
                                    : settings.comfyVaeModel;
                                const nextSettings: ImageGenEndpointSettings = {
                                  ...settings,
                                  model: nextModel,
                                  comfyPipeline: opt.id,
                                  comfyClipModel: nextClip,
                                  comfyVaeModel: nextVae,
                                };
                                updateSettings(nextSettings);
                                if (opt.id === 'custom-json') {
                                  setShowComfyWorkflowEditor(true);
                                }
                                applyRecommendedSettings(
                                  nextSettings,
                                  availableSamplers,
                                  comfyCapabilities
                                );
                              }}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                isSelected
                                  ? 'bg-[#111113] dark:bg-blue-600 text-white'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {(resolvedComfyPipeline === 'qwen-image' ||
                      resolvedComfyPipeline === 'flux-unet') && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06]">
                        <div>
                          <label
                            htmlFor="comfy-clip-input"
                            className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                          >
                            Text Encoder (CLIPLoader)
                          </label>
                          {comfyCapabilities?.clipModels?.length ? (
                            <select
                              id="comfy-clip-input"
                              value={settings.comfyClipModel || ''}
                              onChange={(e) =>
                                updateSettings({ ...settings, comfyClipModel: e.target.value })
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              {comfyCapabilities.clipModels.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              id="comfy-clip-input"
                              type="text"
                              value={settings.comfyClipModel || ''}
                              onChange={(e) =>
                                updateSettings({ ...settings, comfyClipModel: e.target.value })
                              }
                              placeholder={
                                resolvedComfyPipeline === 'qwen-image'
                                  ? 'qwen_2.5_vl_7b_fp8_scaled.safetensors'
                                  : 't5xxl_fp8_e4m3fn.safetensors'
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="comfy-vae-input"
                            className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                          >
                            VAE Model (VAELoader)
                          </label>
                          {comfyCapabilities?.vaeModels?.length ? (
                            <select
                              id="comfy-vae-input"
                              value={settings.comfyVaeModel || ''}
                              onChange={(e) =>
                                updateSettings({ ...settings, comfyVaeModel: e.target.value })
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              {comfyCapabilities.vaeModels.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              id="comfy-vae-input"
                              type="text"
                              value={settings.comfyVaeModel || ''}
                              onChange={(e) =>
                                updateSettings({ ...settings, comfyVaeModel: e.target.value })
                              }
                              placeholder={
                                resolvedComfyPipeline === 'qwen-image'
                                  ? 'qwen_image_vae.safetensors'
                                  : 'ae.safetensors'
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ComfyUI Custom API Workflow JSON Auto-Mapper & Preset Library */}
                {settings.backend === 'comfyui' && showComfyWorkflowEditor && (
                  <div className="p-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          Custom ComfyUI API Workflow JSON (Auto-Mapped to UI)
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Drop or paste ANY ComfyUI <span className="font-mono">Save (API Format)</span> JSON — FrameVault automatically injects your Prompt, Reference Image, Seed, Steps, CFG, Dimensions, and Model without editing placeholders.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          ref={workflowFileInputRef}
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleWorkflowFileUpload(f);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => workflowFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500/40 cursor-pointer"
                        >
                          <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Import .json</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSettings({
                              ...settings,
                              comfyPipeline: 'custom-json',
                              comfyWorkflowTemplate: SAMPLE_QWEN_EDIT_COMFY_WORKFLOW,
                            })
                          }
                          className="px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500/40 cursor-pointer"
                        >
                          Load Qwen 2.1 Edit Example
                        </button>
                        {settings.comfyWorkflowTemplate.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSettings({
                                ...settings,
                                comfyPipeline: 'auto',
                                comfyWorkflowTemplate: '',
                              })
                            }
                            className="px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-slate-500 hover:text-red-500 cursor-pointer"
                          >
                            Clear &amp; Use Zero-JSON Graph
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Live Node Auto-Detection & Override Toggles */}
                    {workflowAnalysis && (
                      <div className="space-y-2">
                        {!workflowAnalysis.valid ? (
                          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{workflowAnalysis.error}</span>
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-lg fv-surface border border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {workflowAnalysis.hasPlaceholders
                                    ? `Template mode (${workflowAnalysis.nodeCount} nodes · {{tokens}} active)`
                                    : `Auto-mapped ${workflowAnalysis.nodeCount} nodes — use UI controls directly:`}
                                </span>
                              </span>
                              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                                {workflowAnalysis.positiveNodes[0] && (
                                  <span>
                                    Prompt #{workflowAnalysis.positiveNodes[0].nodeId} (
                                    {workflowAnalysis.positiveNodes[0].classType})
                                  </span>
                                )}
                                {workflowAnalysis.loadImageNodes[0] && (
                                  <span>
                                    · Input #{workflowAnalysis.loadImageNodes[0].nodeId} (LoadImage)
                                  </span>
                                )}
                                {workflowAnalysis.samplerNodes[0] && (
                                  <span>
                                    · {workflowAnalysis.samplerNodes[0].classType} #
                                    {workflowAnalysis.samplerNodes[0].nodeId}
                                  </span>
                                )}
                              </div>
                            </div>

                            {!workflowAnalysis.hasPlaceholders && (
                              <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06] text-[11px]">
                                {(
                                  [
                                    { key: 'bindPrompts', label: 'Drive Prompts' },
                                    { key: 'bindInitImage', label: 'Drive Input Image' },
                                    { key: 'bindSamplerAndSeed', label: 'Drive Seed/Steps/CFG' },
                                    { key: 'bindDimensions', label: 'Drive Width/Height' },
                                    { key: 'bindModel', label: 'Drive Model' },
                                  ] as Array<{ key: keyof ComfyAutoBindOptions; label: string }>
                                ).map((opt) => (
                                  <label
                                    key={opt.key}
                                    className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={autoBindConfig[opt.key]}
                                      onChange={(e) =>
                                        updateSettings({
                                          ...settings,
                                          comfyAutoBind: {
                                            ...autoBindConfig,
                                            [opt.key]: e.target.checked,
                                          },
                                        })
                                      }
                                      className="rounded accent-blue-600"
                                    />
                                    <span>{opt.label}</span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <textarea
                      rows={5}
                      value={settings.comfyWorkflowTemplate}
                      onChange={(e) =>
                        updateSettings({
                          ...settings,
                          comfyPipeline: e.target.value.trim() ? 'custom-json' : 'auto',
                          comfyWorkflowTemplate: e.target.value,
                        })
                      }
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files?.[0];
                        if (f) handleWorkflowFileUpload(f);
                      }}
                      placeholder="Drop a ComfyUI Save (API Format) .json file or paste JSON here..."
                      className="w-full p-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />

                    {/* Save & Switch Workflow Presets */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={workflowSaveName}
                          onChange={(e) => setWorkflowSaveName(e.target.value)}
                          placeholder="Preset name (e.g. Qwen 2.1 Edit)"
                          aria-label="Workflow preset name"
                          className="h-7 w-56 max-w-full px-2.5 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          disabled={!settings.comfyWorkflowTemplate.trim()}
                          onClick={() => {
                            const updated = saveComfyWorkflowPreset(
                              workflowSaveName || 'Custom Workflow',
                              settings.comfyWorkflowTemplate
                            );
                            setSavedWorkflows(updated);
                            setWorkflowSaveName('');
                            onNotify?.('Saved workflow preset');
                          }}
                          className="h-7 px-2.5 rounded-md bg-[#111113] dark:bg-blue-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Bookmark className="w-3 h-3" />
                          <span>Save Preset</span>
                        </button>
                      </div>

                      {savedWorkflows.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {savedWorkflows.map((wf) => (
                            <div
                              key={wf.id}
                              className="inline-flex items-center rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  updateSettings({
                                    ...settings,
                                    comfyPipeline: 'custom-json',
                                    comfyWorkflowTemplate: wf.workflowJson,
                                  });
                                  onNotify?.(`Loaded workflow "${wf.name}"`);
                                }}
                                className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                              >
                                {wf.name}
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete workflow ${wf.name}`}
                                onClick={() => setSavedWorkflows(deleteComfyWorkflowPreset(wf.id))}
                                className="px-1.5 py-1 text-slate-400 hover:text-red-500 border-l border-[#E2E2DF] dark:border-white/[0.08] cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Connection Status Feedback */}
                {connectionState.status !== 'idle' && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs border ${
                      connectionState.status === 'ok'
                        ? 'bg-emerald-500/8 border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                        : 'bg-red-500/8 border-red-500/25 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {connectionState.status === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{connectionState.message}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Main Two-Column Image Studio Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Left Control Rail */}
        <div className="lg:col-span-5 xl:col-span-4 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
          {/* Generation Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap">
              Mode
            </span>
            <div
              role="radiogroup"
              aria-label="Generation Mode"
              className="inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
            >
              <button
                type="button"
                role="radio"
                data-testid="img-gen-mode-txt2img"
                aria-checked={studioWorkMode === 'single' && mode === 'txt2img'}
                onClick={() => {
                  setStudioWorkMode('single');
                  setMode('txt2img');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioWorkMode === 'single' && mode === 'txt2img'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Text to Image
              </button>
              <button
                type="button"
                role="radio"
                data-testid="img-gen-mode-img2img"
                aria-checked={studioWorkMode === 'single' && mode === 'img2img'}
                onClick={() => {
                  setStudioWorkMode('single');
                  setMode('img2img');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioWorkMode === 'single' && mode === 'img2img'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                AI Edit
              </button>
              <button
                type="button"
                role="radio"
                data-testid="img-gen-mode-workflow"
                aria-checked={studioWorkMode === 'workflow'}
                onClick={() => setStudioWorkMode('workflow')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioWorkMode === 'workflow'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                AI Workflow
              </button>
            </div>
          </div>

          {studioWorkMode === 'workflow' ? (
            <AiWorkflowPanel
              briefPrompt={wfBriefPrompt}
              onBriefPromptChange={setWfBriefPrompt}
              consistencyMode={wfConsistencyMode}
              onConsistencyModeChange={setWfConsistencyMode}
              referenceImageDataUrl={wfReferenceDataUrl}
              onReferenceImageChange={setWfReferenceDataUrl}
              onPasteReferenceFromClipboard={() => void handlePasteWorkflowRefFromClipboard()}
              plan={wfPlan}
              summary={workflowSummary}
              isPlanning={wfIsPlanning}
              planningStatus={wfPlanningStatus}
              isRunningWorkflow={wfIsRunning}
              workflowProgressText={wfProgressText}
              workflowError={wfError}
              activeEngineLabel={
                isOnlineBackend
                  ? activeOnlineModelLabel
                  : settings.model || activeModelProfile.label
              }
              anchorOutputDataUrl={wfAnchorOutputDataUrl}
              onCompileWorkflow={() => void compileWorkflowBrief(wfBriefPrompt)}
              onApplyTemplate={handleApplyWorkflowTemplate}
              onUpdateStage={handleUpdateWorkflowStage}
              onAddStage={handleAddWorkflowStage}
              onRemoveStage={handleRemoveWorkflowStage}
              onRunWorkflow={() => void executeWorkflowQueue()}
              onStopWorkflow={handleStopWorkflow}
              onResetWorkflowQueue={handleResetWorkflowQueue}
              onRetryFailedWorkflow={handleRetryFailedWorkflow}
            />
          ) : (
            <>

          {/* AI Edit Dropzone: Minimal Single Reference in Prompt-Only Mode, Full Workbench in Advanced Mode */}
          {mode === 'img2img' && (
            <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
              {uiMode === 'simple' ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                    Reference Image
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handlePasteFromClipboardButton()}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
                      title="Paste image from clipboard (or press Ctrl+V anywhere)"
                    >
                      <ClipboardPaste className="w-3 h-3" />
                      <span>Paste</span>
                    </button>
                    {initImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setInitImageDataUrl('');
                          setMatchedInputLabel('');
                        }}
                        className="text-[11px] text-slate-500 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Reference Input Mode"
                    className="inline-flex p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={img2imgInputMode === 'single'}
                      onClick={() => setImg2imgInputMode('single')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        img2imgInputMode === 'single'
                          ? 'bg-[#111113] text-white dark:bg-blue-600'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                      }`}
                    >
                      Single Image
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={img2imgInputMode === 'batch'}
                      onClick={() => setImg2imgInputMode('batch')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        img2imgInputMode === 'batch'
                          ? 'bg-[#111113] text-white dark:bg-blue-600'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                      }`}
                    >
                      Batch Queue{batchQueue.length > 0 ? ` (${batchQueue.length})` : ''}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handlePasteFromClipboardButton()}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
                      title="Paste image from clipboard (or press Ctrl+V anywhere)"
                    >
                      <ClipboardPaste className="w-3 h-3" />
                      <span>Paste</span>
                    </button>
                    {img2imgInputMode === 'single' && initImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setInitImageDataUrl('');
                          setMatchedInputLabel('');
                        }}
                        className="text-[11px] text-slate-500 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    {img2imgInputMode === 'batch' && batchQueue.length > 0 && !isRunningBatch && (
                      <button
                        type="button"
                        onClick={() => setBatchQueue([])}
                        className="text-[11px] text-slate-500 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
                      >
                        Clear Queue
                      </button>
                    )}
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files;
                  if (files && files.length > 1) {
                    void readBatchImageFiles(files);
                  } else if (files?.[0]) {
                    readInitImageFile(files[0]);
                  }
                  e.target.value = '';
                }}
              />
              <input
                ref={batchFilesInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void readBatchImageFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <input
                ref={(el) => {
                  batchFolderInputRef.current = el;
                  if (el) {
                    el.setAttribute('webkitdirectory', '');
                    el.setAttribute('directory', '');
                  }
                }}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void readBatchImageFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />

              {uiMode === 'simple' || img2imgInputMode === 'single' ? (
                <div className="space-y-3">
                  {/* Single Img2Img Edit Operation Switch: Standard vs Inpaint vs Outpaint (Advanced only) */}
                  {uiMode === 'pro' && (
                    <div
                      role="tablist"
                      aria-label="AI Edit Operation"
                      className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                    >
                      {(
                        [
                          { id: 'standard', label: 'Standard' },
                          { id: 'inpaint', label: 'Inpaint Mask', icon: Brush },
                          { id: 'outpaint', label: 'Outpaint', icon: Expand },
                        ] as Array<{
                          id: Img2ImgEditSubMode;
                          label: string;
                          icon?: React.ComponentType<{ className?: string }>;
                        }>
                      ).map((tab) => {
                        const active = img2imgSubMode === tab.id;
                        const Icon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            data-testid={`img2img-submode-${tab.id}`}
                            aria-selected={active}
                            onClick={() => {
                              setImg2imgSubMode(tab.id);
                              setGenError(null);
                              if (tab.id !== 'standard') {
                                setStageViewMode('editor');
                              }
                            }}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                              active
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {Icon && <Icon className="w-3 h-3 shrink-0" />}
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {initImageDataUrl ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={initImageDataUrl}
                          alt="AI Edit reference"
                          className="w-16 h-16 rounded-lg object-cover border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#09090B] shrink-0"
                        />
                        {uiMode === 'simple' ||
                        isOnlineBackend ||
                        (settings.backend === 'comfyui' && resolvedComfyPipeline === 'qwen-image') ? (
                          <div className="flex-1 min-w-0 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                            {matchedInputLabel && (
                              <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 truncate mb-0.5">
                                Matched {matchedInputLabel}
                              </div>
                            )}
                            {uiMode === 'simple' ? (
                              <span>
                                Ready ({sourceNaturalSize.width}×{sourceNaturalSize.height} px). Describe the change in your prompt below.
                              </span>
                            ) : img2imgSubMode === 'inpaint' ? (
                              'Use the Inpaint Mask canvas on the right with Brush or Box / Rect, then describe the edit below.'
                            ) : img2imgSubMode === 'outpaint' ? (
                              'Set Top/Bottom/Left/Right padding below or drag the edge handles on the Outpaint stage.'
                            ) : settings.backend === 'comfyui' ? (
                              'Reference attached. Qwen Edit auto-encodes the input image with your prompt below.'
                            ) : (
                              'Reference image attached. Describe the edits, lighting, or style changes in your prompt below.'
                            )}
                          </div>
                        ) : (
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                                Denoising Strength
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                                {denoisingStrength.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.05}
                              max={1}
                              step={0.05}
                              value={denoisingStrength}
                              onChange={(e) => {
                                setDenoisingStrength(Number(e.target.value));
                                setIsAutoTuned(false);
                              }}
                              aria-label="Denoising Strength"
                              className="w-full accent-blue-600 cursor-pointer"
                            />
                          </div>
                        )}
                      </div>

                      {/* Inpaint Tool & Diffusion Controls */}
                      {uiMode === 'pro' && img2imgSubMode === 'inpaint' && (
                        <div
                          data-testid="inpaint-left-controls"
                          className="p-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                              Masking Tools
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-blue-600 dark:text-blue-400">
                              {inpaintMaskStats && inpaintMaskStats.maskedPixelCount > 0
                                ? `${inpaintMaskStats.coveragePercent.toFixed(1)}% masked`
                                : 'No mask yet'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setInpaintTool('brush');
                                setStageViewMode('editor');
                              }}
                              className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                                inpaintTool === 'brush'
                                  ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                                  : 'border-[#E2E2DF] dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300'
                              }`}
                            >
                              <Brush className="w-3 h-3" />
                              <span>Brush</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setInpaintTool('rect');
                                setStageViewMode('editor');
                              }}
                              className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                                inpaintTool === 'rect'
                                  ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                                  : 'border-[#E2E2DF] dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300'
                              }`}
                            >
                              <Square className="w-3 h-3" />
                              <span>Box / Rect</span>
                            </button>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-zinc-500 dark:text-zinc-400">Brush Size</span>
                              <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                                {inpaintBrushSize}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={6}
                              max={200}
                              step={2}
                              value={inpaintBrushSize}
                              onChange={(e) => setInpaintBrushSize(Number(e.target.value))}
                              aria-label="Inpaint brush diameter"
                              className="w-full accent-blue-600 cursor-pointer"
                            />
                          </div>

                          {!isOnlineBackend && (
                            <div className="space-y-2 pt-1.5 border-t border-[#E2E2DF] dark:border-white/[0.06]">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-zinc-500 dark:text-zinc-400">
                                    Mask Blur (px)
                                  </span>
                                  <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                                    {inpaintSettings.maskBlur}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={64}
                                  step={1}
                                  value={inpaintSettings.maskBlur}
                                  onChange={(e) =>
                                    setInpaintSettings((prev) => ({
                                      ...prev,
                                      maskBlur: clampMaskBlur(Number(e.target.value)),
                                    }))
                                  }
                                  aria-label="Inpaint mask blur"
                                  className="w-full accent-blue-600 cursor-pointer"
                                />
                              </div>

                              {settings.backend === 'a1111' && (
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label
                                      htmlFor="inpaint-fill-mode"
                                      className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5"
                                    >
                                      Masked Content
                                    </label>
                                    <select
                                      id="inpaint-fill-mode"
                                      value={inpaintSettings.inpaintingFill}
                                      onChange={(e) =>
                                        setInpaintSettings((prev) => ({
                                          ...prev,
                                          inpaintingFill: Number(e.target.value) as InpaintFillMode,
                                        }))
                                      }
                                      className="w-full h-7 px-1.5 rounded bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6]"
                                    >
                                      {INPAINT_FILL_MODE_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div>
                                    <span className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">
                                      Inpaint Area
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInpaintSettings((prev) => ({
                                          ...prev,
                                          inpaintFullRes: !prev.inpaintFullRes,
                                        }))
                                      }
                                      className={`w-full h-7 px-2 rounded border text-[11px] font-medium cursor-pointer ${
                                        inpaintSettings.inpaintFullRes
                                          ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                                          : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-700 dark:text-zinc-300'
                                      }`}
                                    >
                                      {inpaintSettings.inpaintFullRes ? 'Only Masked' : 'Whole Picture'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Outpaint Expansion Controls */}
                      {uiMode === 'pro' && img2imgSubMode === 'outpaint' && (
                        <div
                          data-testid="outpaint-left-controls"
                          className="p-2.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                              Expand Canvas Margins
                            </span>
                            {outpaintGeo && (
                              <span className="font-mono text-[10px] tabular-nums text-blue-600 dark:text-blue-400">
                                {outpaintGeo.targetWidth}×{outpaintGeo.targetHeight}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {OUTPAINT_PRESET_BUTTONS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                data-testid={`outpaint-preset-${preset.id}`}
                                onClick={() => {
                                  const pad = computeOutpaintPresetPadding(
                                    sourceNaturalSize.width,
                                    sourceNaturalSize.height,
                                    preset.id
                                  );
                                  setOutpaintSettings((prev) => ({ ...prev, padding: pad }));
                                  setStageViewMode('editor');
                                }}
                                className="px-1.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[10px] font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap cursor-pointer"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                { key: 'top', label: 'Top (px)' },
                                { key: 'bottom', label: 'Bottom (px)' },
                                { key: 'left', label: 'Left (px)' },
                                { key: 'right', label: 'Right (px)' },
                              ] as Array<{ key: keyof OutpaintSettings['padding']; label: string }>
                            ).map((edge) => (
                              <div key={edge.key}>
                                <label
                                  htmlFor={`outpaint-pad-${edge.key}`}
                                  className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5"
                                >
                                  {edge.label}
                                </label>
                                <input
                                  id={`outpaint-pad-${edge.key}`}
                                  type="number"
                                  min={0}
                                  max={1536}
                                  step={16}
                                  value={outpaintSettings.padding[edge.key]}
                                  onChange={(e) => {
                                    const val = clampOutpaintPad(Number(e.target.value));
                                    setOutpaintSettings((prev) => ({
                                      ...prev,
                                      padding: {
                                        ...prev.padding,
                                        [edge.key]: val,
                                      },
                                    }));
                                  }}
                                  className="w-full h-7 px-2 rounded bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6]"
                                />
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06]">
                            <div>
                              <div className="flex items-center justify-between text-[10px] mb-0.5">
                                <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                                  Seam Feather
                                </span>
                                <span className="font-mono tabular-nums text-[#111113] dark:text-zinc-200">
                                  {outpaintSettings.feather}px
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={48}
                                step={2}
                                value={outpaintSettings.feather}
                                onChange={(e) =>
                                  setOutpaintSettings((prev) => ({
                                    ...prev,
                                    feather: Number(e.target.value),
                                  }))
                                }
                                aria-label="Outpaint seam feather"
                                className="w-full accent-blue-600 cursor-pointer"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="outpaint-edge-fill"
                                className="block text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5"
                              >
                                Border Context
                              </label>
                              <select
                                id="outpaint-edge-fill"
                                value={outpaintSettings.edgeFill}
                                onChange={(e) =>
                                  setOutpaintSettings((prev) => ({
                                    ...prev,
                                    edgeFill: e.target.value as OutpaintEdgeFill,
                                  }))
                                }
                                className="w-full h-7 px-1.5 rounded bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6]"
                              >
                                <option value="edge-blur">Edge Blur</option>
                                <option value="neutral-dark">Dark Canvas</option>
                                <option value="neutral-light">Light Canvas</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragOverImg2Img(true);
                      }}
                      onDragLeave={() => setIsDragOverImg2Img(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragOverImg2Img(false);
                        const dropped = e.dataTransfer.files;
                        if (dropped && dropped.length > 1) {
                          void readBatchImageFiles(dropped);
                        } else if (dropped?.[0]) {
                          readInitImageFile(dropped[0]);
                        }
                      }}
                      className={`w-full py-4 px-3 rounded-lg border border-dashed flex flex-col items-center justify-center gap-1 text-center transition-colors cursor-pointer ${
                        isDragOverImg2Img
                          ? 'border-blue-600 bg-blue-600/8 text-blue-600 dark:text-blue-400'
                          : 'border-slate-300 dark:border-white/[0.14] text-zinc-500 dark:text-zinc-400 hover:border-slate-400 dark:hover:border-white/25'
                      }`}
                    >
                      <Upload className="w-4 h-4" />
                      <span className="text-xs font-medium">
                        Drop, upload, or press Ctrl+V to paste image
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                /* Batch Queue Multi-Image Input Panel */
                <div
                  data-testid="batch-queue-panel"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOverImg2Img(true);
                  }}
                  onDragLeave={() => setIsDragOverImg2Img(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOverImg2Img(false);
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      void readBatchImageFiles(e.dataTransfer.files);
                    }
                  }}
                  className="space-y-2.5"
                >
                  <div
                    className={`p-3 rounded-lg border border-dashed text-center space-y-2 transition-colors ${
                      isDragOverImg2Img
                        ? 'border-blue-600 bg-blue-600/8'
                        : 'border-slate-300 dark:border-white/[0.14] bg-white/60 dark:bg-[#18181D]/60'
                    }`}
                  >
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                      Queue up to {MAX_BATCH_QUEUE_ITEMS} images to apply the same edit prompt (e.g. Remove Watermark) sequentially.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => batchFilesInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                      >
                        <Upload className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Add Images</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => batchFolderInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Add Folder</span>
                      </button>
                    </div>
                  </div>

                  {/* Batch Output Resolution Policy */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-600 dark:text-zinc-300 font-semibold">
                        Batch Resolution
                      </span>
                      {batchQueue.length > 0 && (
                        <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                          {batchSummary.done}/{batchSummary.total} done
                          {batchSummary.error > 0 ? ` · ${batchSummary.error} failed` : ''}
                        </span>
                      )}
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Batch Resolution Mode"
                      className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                    >
                      {(
                        [
                          { id: 'original', label: 'Original', hint: 'Keep each file exact pixels' },
                          { id: 'match-aspect', label: 'Match ~1K', hint: 'Match aspect around 1K px' },
                          { id: 'custom', label: 'Custom W×H', hint: 'Use Output Resolution below' },
                        ] as Array<{ id: BatchResolutionMode; label: string; hint: string }>
                      ).map((opt) => {
                        const isSelected = batchResolutionMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            data-testid={`batch-res-${opt.id}`}
                            title={opt.hint}
                            onClick={() => setBatchResolutionMode(opt.id)}
                            className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isSelected
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!isOnlineBackend &&
                    !(settings.backend === 'comfyui' && resolvedComfyPipeline === 'qwen-image') && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                            Denoising Strength
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                            {denoisingStrength.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={denoisingStrength}
                          onChange={(e) => setDenoisingStrength(Number(e.target.value))}
                          aria-label="Batch Denoising Strength"
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>
                    )}

                  {/* Queued Items List */}
                  {batchQueue.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="max-h-[210px] overflow-y-auto space-y-1 pr-0.5">
                        {batchQueue.map((item, idx) => (
                          <div
                            key={item.id}
                            className={`flex items-center gap-2 p-1.5 rounded-lg border bg-white dark:bg-[#18181D] ${
                              item.status === 'processing'
                                ? 'border-blue-600'
                                : item.status === 'error'
                                  ? 'border-red-500/40'
                                  : item.status === 'done'
                                    ? 'border-emerald-500/35'
                                    : 'border-[#E2E2DF] dark:border-white/[0.08]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (item.outputArtifact) {
                                  setSelectedArtifactId(item.outputArtifact.id);
                                  setCompareMode(true);
                                }
                              }}
                              title={
                                item.outputArtifact
                                  ? 'Click to compare Before vs After in Studio Stage'
                                  : item.filename
                              }
                              className="w-9 h-9 rounded-md overflow-hidden bg-[#EEEEEC] dark:bg-[#09090B] shrink-0 border border-[#E2E2DF] dark:border-white/[0.08] cursor-pointer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={item.outputArtifact?.dataUrl || item.sourceDataUrl}
                                alt={item.filename}
                                className="w-full h-full object-cover"
                              />
                            </button>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1.5 min-w-0">
                                <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200 truncate">
                                  {idx + 1}. {item.filename}
                                </span>
                                {item.sourceWidth && item.sourceHeight && (
                                  <span className="font-mono text-[10px] tabular-nums text-slate-400 shrink-0">
                                    {item.sourceWidth}×{item.sourceHeight}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[10px] font-medium">
                                {item.status === 'pending' && (
                                  <span className="text-zinc-500 dark:text-zinc-400">
                                    Queued
                                  </span>
                                )}
                                {item.status === 'processing' && (
                                  <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                    <span>Processing...</span>
                                  </span>
                                )}
                                {item.status === 'done' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    <span>
                                      Done
                                      {item.outputArtifact
                                        ? ` · ${(item.outputArtifact.durationMs / 1000).toFixed(1)}s`
                                        : ''}
                                    </span>
                                  </span>
                                )}
                                {item.status === 'error' && (
                                  <span
                                    className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 truncate"
                                    title={item.error}
                                  >
                                    <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{item.error || 'Failed'}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {!isRunningBatch && (
                              <button
                                type="button"
                                onClick={() =>
                                  setBatchQueue((prev) => removeBatchQueueItem(prev, item.id))
                                }
                                aria-label={`Remove ${item.filename}`}
                                className="p-1 text-slate-400 hover:text-red-500 shrink-0 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      {(batchSummary.error > 0 || batchSummary.done > 0) && !isRunningBatch && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            {batchSummary.error > 0 && (
                              <button
                                type="button"
                                onClick={handleRetryFailedBatch}
                                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Retry Failed ({batchSummary.error})
                              </button>
                            )}
                            {batchSummary.done > 0 && (
                              <button
                                type="button"
                                onClick={handleClearCompletedBatch}
                                className="text-[11px] font-medium text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white whitespace-nowrap cursor-pointer"
                              >
                                Clear Done
                              </button>
                            )}
                          </div>
                          {batchSummary.done > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleExportBatchZip()}
                              disabled={isExportingBatchZip}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              {isExportingBatchZip ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <FileArchive className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                              )}
                              <span>Batch ZIP ({batchSummary.done})</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Additional Swap / Style References & Quick Edit Presets (Advanced mode only) */}
              {uiMode === 'pro' && (
                <>
              {/* Additional Swap / Style References (Image 2, Image 3, ... for Single & Batch Queue) */}
              <div
                data-testid="extra-refs-panel"
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOverExtraRefs(true);
                }}
                onDragLeave={() => setIsDragOverExtraRefs(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOverExtraRefs(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    void readExtraReferenceFiles(e.dataTransfer.files);
                  }
                }}
                className={`p-2.5 rounded-xl border space-y-2 transition-colors ${
                  isDragOverExtraRefs
                    ? 'border-blue-600 bg-blue-600/8'
                    : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      Swap / Style References
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap">
                      {extraReferences.length}/{MAX_EXTRA_REFERENCE_IMAGES}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {extraReferences.length < MAX_EXTRA_REFERENCE_IMAGES && (
                      <button
                        type="button"
                        data-testid="add-extra-ref-btn"
                        onClick={() => extraRefsFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                      >
                        <ImagePlus className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        <span>Add Ref</span>
                      </button>
                    )}
                    {extraReferences.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExtraReferences([])}
                        className="text-[11px] text-slate-400 hover:text-red-500 font-medium whitespace-nowrap cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <input
                  ref={extraRefsFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void readExtraReferenceFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />

                {extraReferences.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => extraRefsFileInputRef.current?.click()}
                    className="w-full py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] hover:border-blue-500/40 text-[11px] text-zinc-500 dark:text-zinc-400 text-center transition-colors cursor-pointer"
                  >
                    Attach Outfit, Shoes, or Style images (Image 2–5) to swap onto{' '}
                    {img2imgInputMode === 'batch' ? 'every batch photo' : 'Image 1'}
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    {extraReferences.map((ref, idx) => {
                      const isPresetRole = (EXTRA_REFERENCE_ROLE_OPTIONS as readonly string[]).includes(
                        ref.label
                      );
                      return (
                        <div
                          key={ref.id}
                          data-testid={`extra-ref-row-${idx}`}
                          className="flex items-center gap-2 p-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ref.dataUrl}
                            alt={`Reference Image ${idx + 2}: ${ref.label}`}
                            className="w-9 h-9 rounded-md object-cover bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex items-center justify-between gap-1.5 min-w-0">
                              <span className="font-mono text-[10px] font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                                Image {idx + 2}
                              </span>
                              {ref.filename && (
                                <span className="text-[10px] text-slate-400 truncate">
                                  {ref.filename}
                                </span>
                              )}
                            </div>

                            {isPresetRole ? (
                              <select
                                aria-label={`Role for Image ${idx + 2}`}
                                value={ref.label}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setExtraReferences((prev) =>
                                    prev.map((item) =>
                                      item.id === ref.id
                                        ? {
                                            ...item,
                                            label: val === '__custom__' ? 'Custom Item' : val,
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="w-full h-6 px-1.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                              >
                                {EXTRA_REFERENCE_ROLE_OPTIONS.map((roleOpt) => (
                                  <option key={roleOpt} value={roleOpt}>
                                    {roleOpt}
                                  </option>
                                ))}
                                <option value="__custom__">Custom label...</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  aria-label={`Custom role for Image ${idx + 2}`}
                                  value={ref.label}
                                  maxLength={32}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setExtraReferences((prev) =>
                                      prev.map((item) =>
                                        item.id === ref.id ? { ...item, label: val } : item
                                      )
                                    );
                                  }}
                                  placeholder="Label (e.g. Jacket)"
                                  className="flex-1 min-w-0 h-6 px-1.5 rounded bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                                />
                                <button
                                  type="button"
                                  title="Switch back to preset role list"
                                  onClick={() =>
                                    setExtraReferences((prev) =>
                                      prev.map((item) =>
                                        item.id === ref.id
                                          ? { ...item, label: buildDefaultExtraReferenceRole(idx) }
                                          : item
                                      )
                                    )
                                  }
                                  className="text-[10px] text-slate-400 hover:text-blue-500 px-1 cursor-pointer whitespace-nowrap"
                                >
                                  Presets
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            aria-label={`Remove Reference Image ${idx + 2}`}
                            onClick={() =>
                              setExtraReferences((prev) =>
                                prev.filter((item) => item.id !== ref.id)
                              )
                            }
                            className="p-1 text-slate-400 hover:text-red-500 shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}

                    <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400 pt-0.5">
                      {isOnlineBackend
                        ? `Online Gemini sends Image 1 (${
                            img2imgInputMode === 'batch' ? 'each queued photo' : 'main subject'
                          }) + ${extraReferences.length} swap reference${
                            extraReferences.length === 1 ? '' : 's'
                          }.`
                        : settings.backend === 'comfyui'
                          ? `ComfyUI Qwen 2.1 maps Image 1 + Image 2${
                              extraReferences.length >= 2 ? ' + Image 3' : ''
                            } natively${
                              extraReferences.length > 2
                                ? ' (first 2 extra refs used in Qwen).'
                                : '.'
                            }`
                          : 'Multi-reference swapping works with Online Gemini AI and ComfyUI Qwen 2.1.'}
                    </p>
                  </div>
                )}
              </div>

              {/* 1-Click Qwen 2.1 Quick Edit Presets */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    Qwen 2.1 Quick Edit Presets
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Quick Edit Categories"
                  className="flex flex-wrap items-center gap-1"
                >
                  {QUICK_EDIT_CATEGORIES.map((category) => {
                    const isSelected = quickEditCategory === category.id;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setQuickEditCategory(category.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] border border-[#E2E2DF] dark:border-white/[0.12] shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        {category.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-1 max-h-[120px] overflow-y-auto pr-0.5">
                  {visibleQuickEditPresets.map((preset) => {
                    const isActive = activeQuickEditId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isActive}
                        title={preset.hint}
                        onClick={() => handleApplyQuickEditPreset(preset)}
                        className={`px-2 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          isActive
                            ? 'border-blue-600 bg-blue-600/10 text-[#111113] dark:text-[#F4F4F6] font-semibold'
                            : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] hover:border-blue-500/40 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {activeQuickEditPreset && (
                  <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {activeQuickEditPreset.hint}
                  </p>
                )}
              </div>
                </>
              )}
            </div>
          )}

          {/* Prompt & Chat LLM Director */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="img-gen-prompt"
                className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap"
              >
                Prompt
              </label>
              <div className="relative flex flex-wrap items-center gap-2 shrink-0">
                {uiMode === 'pro' && (
                  <>
                    <button
                      type="button"
                      data-testid="img-gen-history-btn"
                      onClick={() => setIsHistoryOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                      title="Restore recent prompts & seeds"
                    >
                      <History className="w-3 h-3" />
                      <span>History{promptHistory.length > 0 ? ` (${promptHistory.length})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSurpriseMix}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                      title="Load an unexpected scene prompt paired with curated artistic styles"
                    >
                      <Dices className="w-3 h-3" />
                      <span>Surprise Mix</span>
                    </button>
                    {onOpenChatForPrompt && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenChatForPrompt(
                            prompt.trim(),
                            mode === 'img2img' ? initImageDataUrl : undefined
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                        title="Brainstorm and refine prompts inside the floating Chat drawer"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>Ask Chat</span>
                      </button>
                    )}
                  </>
                )}
                {prompt && (
                  <button
                    type="button"
                    onClick={() => setPrompt('')}
                    className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}

                {uiMode === 'pro' && isHistoryOpen && (
                  <div
                    data-testid="img-gen-history-popover"
                    className="absolute right-0 top-full mt-1.5 z-30 w-80 max-w-[90vw] bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.14] rounded-xl shadow-2xl p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="text-[11px] font-bold text-[#111113] dark:text-[#F4F4F6]">
                        Recent Prompts &amp; Seeds
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsHistoryOpen(false)}
                        aria-label="Close prompt history"
                        className="text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {promptHistory.length === 0 ? (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 px-1 py-2">
                        Generated prompts and seeds appear here automatically for 1-click recall.
                      </p>
                    ) : (
                      <div className="max-h-60 overflow-y-auto space-y-1">
                        {promptHistory.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleRestoreHistoryEntry(item)}
                            className="w-full text-left p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] hover:border-blue-500/45 transition-colors cursor-pointer space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                              <span>{item.mode === 'img2img' ? 'AI Edit' : 'Text to Image'}</span>
                              <span>Seed {item.seed}</span>
                            </div>
                            <div className="text-[11px] text-[#111113] dark:text-zinc-200 line-clamp-2 leading-snug">
                              {item.prompt}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <textarea
              id="img-gen-prompt"
              rows={uiMode === 'simple' ? 4 : 3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              placeholder={
                uiMode === 'simple'
                  ? mode === 'img2img'
                    ? 'Describe the edits AI should make to your image... (Ctrl/Cmd + Enter)'
                    : 'Describe what you want to create... (Ctrl/Cmd + Enter)'
                  : 'Describe your subject or short idea, or let the Chat LLM write one... (Ctrl/Cmd + Enter)'
              }
              className="w-full p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs sm:text-[13px] leading-relaxed text-[#111113] dark:text-[#F4F4F6] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
            />

            {/* Chat LLM Prompt Director Strip (Advanced mode only) */}
            {uiMode === 'pro' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isEnhancingPrompt ? (
                      <button
                        type="button"
                        onClick={() => promptAbortRef.current?.abort()}
                        className="h-7 px-2.5 rounded-lg border border-red-500/35 bg-red-500/10 text-[11px] font-semibold text-red-600 dark:text-red-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Cancel</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid="llm-enhance-prompt-btn"
                          onClick={() => void handleRunPromptArchitect('expand')}
                          disabled={isGenerating}
                          title="Expand your idea (or AI Edit reference photo) into an art-directed prompt + matching styles via the linked Chat LLM"
                          className="h-7 px-2.5 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>
                            {mode === 'img2img' && initImageDataUrl
                              ? 'Describe Photo Prompt'
                              : 'AI Enhance Prompt'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="llm-3-ideas-btn"
                          onClick={() => void handleRunPromptArchitect('variations')}
                          disabled={isGenerating}
                          title="Generate 3 distinct prompt & style concepts using the linked Chat LLM"
                          className="h-7 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          <span>3 Concepts</span>
                        </button>
                      </>
                    )}
                  </div>

                  <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 truncate max-w-full">
                    {promptEnhanceStatus || `LLM: ${activeChatLlmLabel}`}
                  </span>
                </div>

                {promptDirectorError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 px-3 py-2 rounded-lg bg-red-500/8 border border-red-500/25 text-[11px] text-red-700 dark:text-red-300"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{promptDirectorError}</span>
                  </div>
                )}

                {promptDirectorNotice && (
                  <div className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg bg-blue-600/8 border border-blue-600/20 text-[11px] text-[#111113] dark:text-zinc-200">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-blue-700 dark:text-blue-300 truncate">
                        {promptDirectorNotice.sourceLabel}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-snug">
                        {promptDirectorNotice.rationale}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {promptUndoSnapshotRef.current && (
                        <button
                          type="button"
                          onClick={handleUndoPromptEnhancement}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E2E2DF] dark:border-white/[0.12] bg-white dark:bg-[#18181D] text-[10px] font-semibold hover:border-blue-500/40 cursor-pointer"
                        >
                          <Undo2 className="w-2.5 h-2.5" />
                          <span>Undo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPromptDirectorNotice(null)}
                        aria-label="Dismiss prompt note"
                        className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                {promptVariations.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                        LLM Prompt Concepts (Click to load)
                      </span>
                      <button
                        type="button"
                        onClick={() => setPromptVariations([])}
                        className="text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {promptVariations.map((variant, idx) => (
                        <button
                          key={`${variant.title}-${idx}`}
                          type="button"
                          data-testid={`llm-variation-card-${idx}`}
                          onClick={() => {
                            applyDirectorSuggestion({
                              ...variant,
                              rationale: `Loaded concept "${variant.title}".`,
                              sourceLabel: activeChatLlmLabel,
                            });
                            setPromptVariations([]);
                          }}
                          className="w-full p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] hover:border-blue-500/50 text-left transition-colors cursor-pointer space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                              {variant.title}
                            </span>
                            {variant.aspectRatio && (
                              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                {variant.aspectRatio}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-snug">
                            {variant.prompt}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Prompt Styles Workbench (Advanced mode only) */}
          {uiMode === 'pro' && (
            <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Palette className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap">
                  Prompt Styles
                </span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {selectedStyleIds.length}/{MAX_ACTIVE_IMAGE_STYLES}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(styleSearchQuery.trim() || activeStyleCategory !== 'all') && (
                  <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    {visibleStylePresets.length}/{IMAGE_GEN_STYLES.length}
                  </span>
                )}
                {selectedStyleIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedStyleIds([])}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-500 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer whitespace-nowrap"
                  >
                    Clear Styles
                  </button>
                )}
              </div>
            </div>

            {/* Style Search Filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={styleSearchQuery}
                onChange={(e) => setStyleSearchQuery(e.target.value)}
                aria-label="Filter prompt styles"
                placeholder={`Search ${IMAGE_GEN_STYLES.length} styles (e.g. anime, cyberpunk, polaroid)...`}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {styleSearchQuery && (
                <button
                  type="button"
                  onClick={() => setStyleSearchQuery('')}
                  aria-label="Clear style search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Tabs */}
            <div
              role="tablist"
              aria-label="Style Categories"
              className="flex flex-wrap items-center gap-1"
            >
              {IMAGE_GEN_STYLE_CATEGORIES.map((category) => {
                const isActive = activeStyleCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveStyleCategory(category.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] border border-[#E2E2DF] dark:border-white/[0.12] shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {category.label}
                  </button>
                );
              })}
            </div>

            {/* Style Cards Grid */}
            <div className="grid grid-cols-2 gap-1.5 max-h-[244px] overflow-y-auto pr-0.5">
              {visibleStylePresets.length > 0 ? (
                visibleStylePresets.map((style) => {
                  const isSelected = selectedStyleIds.includes(style.id);
                  return (
                    <button
                      key={style.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleToggleStyle(style.id)}
                      className={`p-2 rounded-lg border text-left transition-colors cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-600/10 text-[#111113] dark:text-[#F4F4F6]'
                          : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-[#111113] dark:text-zinc-200 hover:border-slate-300 dark:hover:border-white/20'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="grid grid-cols-3 h-1 w-full rounded-[2px] overflow-hidden gap-0.5"
                      >
                        {style.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-full w-full"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[11px] font-semibold leading-tight truncate">
                            {style.name}
                          </span>
                          {isSelected && (
                            <CheckCircle2 className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400 truncate">
                          {style.tagline}
                        </p>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="col-span-2 py-4 px-3 rounded-lg border border-dashed border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-center space-y-1.5">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    No styles match &ldquo;{styleSearchQuery.trim()}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStyleSearchQuery('');
                      setActiveStyleCategory('all');
                    }}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Reset style filters
                  </button>
                </div>
              )}
            </div>

            {/* Intensity Control & Compiled Prompt Preview */}
            {selectedStyleIds.length > 0 && (
              <div className="pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    Style Strength
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Style Strength"
                    className="inline-flex p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                  >
                    {IMAGE_GEN_STYLE_INTENSITIES.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={styleIntensity === opt.id}
                        title={opt.hint}
                        onClick={() => setStyleIntensity(opt.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          styleIntensity === opt.id
                            ? 'bg-[#111113] text-white dark:bg-blue-600'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
                      Active Stack: {selectedStylePresets.map((s) => s.name).join(' + ')}
                    </span>
                    {compiledPrompt && (
                      <button
                        type="button"
                        onClick={handleApplyCompiledPromptToBox}
                        className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        title="Bake styled text directly into your Prompt box so you can customize every word"
                      >
                        Apply to Box
                      </button>
                    )}
                  </div>
                  <p
                    data-testid="compiled-prompt-preview"
                    className="text-[11px] leading-relaxed text-[#111113] dark:text-zinc-200 line-clamp-3"
                  >
                    {compiledPrompt
                      ? compiledPrompt
                      : 'Enter a subject above to preview the stylized generation prompt.'}
                  </p>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Prompt-Only Mode: Single Clean Toggle to Unlock Advanced Features & Options */}
          {uiMode === 'simple' && (
            <div className="space-y-1.5">
              <button
                type="button"
                data-testid="img-gen-advanced-toggle"
                aria-expanded={false}
                onClick={() => handleToggleUiMode('pro')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] flex items-center justify-between gap-2 text-left hover:border-blue-500/45 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Advanced Features &amp; Options
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Resolution, Styles, AI Director, Inpaint/Outpaint, Steps, CFG, Seed
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
                  <span>Open</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
              </button>
              <p
                data-testid="img-gen-auto-tune-summary"
                className="px-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate"
              >
                {formatAutoTunedSummary(activeModelProfile, settings.backend)}
              </p>
            </div>
          )}

          {uiMode === 'pro' && (
            <>
              {/* Auto-Tuned Profile Readout + Reset */}
              <div
                data-testid="img-gen-auto-tune-bar"
                className="px-3 py-2 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                    {isAutoTuned
                      ? `Auto-tuned for ${activeModelProfile.label}`
                      : `Custom overrides (${activeModelProfile.label})`}
                  </div>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    {activeModelProfile.rationale}
                  </p>
                </div>
                {!isAutoTuned && (
                  <button
                    type="button"
                    data-testid="img-gen-reset-best-btn"
                    onClick={() => applyRecommendedSettings(settings)}
                    className="px-2 py-1 rounded-md border border-blue-600/30 bg-blue-600/10 hover:bg-blue-600/15 text-[10px] font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reset to Best
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="img-gen-negative-prompt"
                  className="block text-xs font-semibold text-[#111113] dark:text-zinc-200"
                >
                  {isOnlineBackend ? 'Avoid Elements (Optional)' : 'Negative Prompt'}
                </label>
                <textarea
                  id="img-gen-negative-prompt"
                  rows={2}
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="Things to avoid (blurry, watermark, artifacts...)"
                  className="w-full p-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs leading-relaxed text-[#111113] dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                />
              </div>

              {/* Output Resolution: Original vs Custom + Aspect Presets + Exact WxH */}
              {(() => {
                const isSingleImg2Img = mode === 'img2img' && img2imgInputMode === 'single';
                const isOutpaintStage = isSingleImg2Img && img2imgSubMode === 'outpaint';
                const showOriginalVsCustomToggle = isSingleImg2Img && !isOutpaintStage;
                const usingOriginalResolution =
                  (showOriginalVsCustomToggle && img2imgResolutionMode === 'original') ||
                  (mode === 'img2img' &&
                    img2imgInputMode === 'batch' &&
                    batchResolutionMode === 'original');
                const previewW =
                  isOutpaintStage && outpaintGeo
                    ? outpaintGeo.targetWidth
                    : usingOriginalResolution
                      ? sourceNaturalSize.width
                      : width;
                const previewH =
                  isOutpaintStage && outpaintGeo
                    ? outpaintGeo.targetHeight
                    : usingOriginalResolution
                      ? sourceNaturalSize.height
                      : height;
                const showCustomDimensions =
                  !isOutpaintStage &&
                  (!showOriginalVsCustomToggle || img2imgResolutionMode === 'custom');

                return (
                  <div className="space-y-2" data-testid="img-gen-resolution-section">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200">
                        {isOutpaintStage ? 'Outpaint Resolution' : 'Output Resolution'}
                      </span>
                      <span
                        data-testid="img-gen-resolution-readout"
                        className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400"
                      >
                        {previewW} × {previewH} px
                        {isOnlineBackend
                          ? ` · ${mapDimensionsToGeminiAspectRatio(previewW, previewH)}`
                          : ''}
                      </span>
                    </div>

                    {showOriginalVsCustomToggle && (
                      <div
                        role="radiogroup"
                        aria-label="Output Resolution Mode"
                        className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={img2imgResolutionMode === 'original'}
                          data-testid="img-gen-res-original"
                          onClick={() => setImg2imgResolutionMode('original')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            img2imgResolutionMode === 'original'
                              ? 'bg-[#111113] text-white dark:bg-blue-600'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          Original
                          {initImageDataUrl
                            ? ` (${sourceNaturalSize.width}×${sourceNaturalSize.height})`
                            : ''}
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={img2imgResolutionMode === 'custom'}
                          data-testid="img-gen-res-custom"
                          onClick={() => {
                            setImg2imgResolutionMode('custom');
                            if (initImageDataUrl && width === 1024 && height === 1024) {
                              setWidth(sourceNaturalSize.width);
                              setHeight(sourceNaturalSize.height);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            img2imgResolutionMode === 'custom'
                              ? 'bg-[#111113] text-white dark:bg-blue-600'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          Custom W × H
                        </button>
                      </div>
                    )}

                    {isOutpaintStage ? (
                      <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                        Canvas output follows your expanded Outpaint edges ({previewW} × {previewH}{' '}
                        px).
                      </p>
                    ) : showOriginalVsCustomToggle && img2imgResolutionMode === 'original' ? (
                      <div
                        data-testid="img-gen-original-res-note"
                        className="px-2.5 py-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] text-zinc-600 dark:text-zinc-300 leading-snug"
                      >
                        {initImageDataUrl
                          ? `Keeping exact source image pixels (${sourceNaturalSize.width} × ${sourceNaturalSize.height} px).`
                          : 'Keeps the uploaded image’s exact pixel resolution once loaded.'}
                      </div>
                    ) : null}

                    {showCustomDimensions && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-1.5">
                          {IMAGE_GEN_ASPECT_PRESETS.filter(
                            (preset) => !isOnlineBackend || preset.id !== '512'
                          ).map((preset) => {
                            const isSelected = width === preset.width && height === preset.height;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleSelectAspectPreset(preset.width, preset.height)
                                }
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                  isSelected
                                    ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold'
                                    : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-11 gap-2 items-center">
                          <div className="col-span-5">
                            <label htmlFor="img-gen-width" className="sr-only">
                              Width
                            </label>
                            <input
                              id="img-gen-width"
                              data-testid="img-gen-width-input"
                              type="number"
                              min={64}
                              max={4096}
                              step={8}
                              value={width}
                              onChange={(e) =>
                                setWidth(
                                  Math.min(4096, Math.max(64, Number(e.target.value) || 1024))
                                )
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          <div className="col-span-1 flex justify-center">
                            <button
                              type="button"
                              onClick={handleSwapDimensions}
                              aria-label="Swap width and height"
                              className="p-1 text-slate-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="col-span-5">
                            <label htmlFor="img-gen-height" className="sr-only">
                              Height
                            </label>
                            <input
                              id="img-gen-height"
                              data-testid="img-gen-height-input"
                              type="number"
                              min={64}
                              max={4096}
                              step={8}
                              value={height}
                              onChange={(e) =>
                                setHeight(
                                  Math.min(4096, Math.max(64, Number(e.target.value) || 1024))
                                )
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <label className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={enforceCustomExactPixels}
                              onChange={(e) => setEnforceCustomExactPixels(e.target.checked)}
                              className="rounded accent-blue-600 cursor-pointer"
                            />
                            <span>Deliver exact pixel size</span>
                          </label>
                          {mode === 'img2img' && initImageDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setWidth(sourceNaturalSize.width);
                                setHeight(sourceNaturalSize.height);
                              }}
                              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              Use source ({sourceNaturalSize.width}×{sourceNaturalSize.height})
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Sampling Parameters Grid */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                {!isOnlineBackend && (
                  <>
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <label
                          htmlFor="img-gen-steps"
                          className="font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Steps
                        </label>
                        <span
                          data-testid="img-gen-steps-value"
                          className="font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] font-semibold"
                        >
                          {steps}
                        </span>
                      </div>
                      <input
                        id="img-gen-steps"
                        type="range"
                        min={1}
                        max={80}
                        step={1}
                        value={steps}
                        onChange={(e) => {
                          setSteps(Number(e.target.value));
                          setIsAutoTuned(false);
                        }}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <label
                          htmlFor="img-gen-cfg"
                          className="font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          CFG Scale
                        </label>
                        <span
                          data-testid="img-gen-cfg-value"
                          className="font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] font-semibold"
                        >
                          {cfgScale.toFixed(1)}
                        </span>
                      </div>
                      <input
                        id="img-gen-cfg"
                        type="range"
                        min={1}
                        max={20}
                        step={0.5}
                        value={cfgScale}
                        onChange={(e) => {
                          setCfgScale(Number(e.target.value));
                          setIsAutoTuned(false);
                        }}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="img-gen-seed"
                        className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                      >
                        Seed (-1 random)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="img-gen-seed"
                          type="number"
                          value={seed}
                          onChange={(e) => setSeed(Number(e.target.value))}
                          className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setSeed(-1)}
                          title="Randomize seed"
                          aria-label="Randomize seed"
                          className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-slate-600 dark:text-slate-300 hover:text-[#111113] dark:hover:text-white shrink-0 cursor-pointer"
                        >
                          <Dices className="w-3.5 h-3.5" />
                        </button>
                        {activeArtifact && (
                          <button
                            type="button"
                            onClick={() => setSeed(activeArtifact.seed)}
                            title={`Lock active seed (${activeArtifact.seed})`}
                            aria-label="Lock active seed"
                            className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 shrink-0 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}

                <div className={isOnlineBackend ? 'col-span-2' : ''}>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="img-gen-batch"
                      className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Batch Count
                    </label>
                    {mode === 'img2img' && img2imgInputMode === 'batch' && (
                      <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                        1 output / queued file
                      </span>
                    )}
                  </div>
                  <div
                    id="img-gen-batch"
                    role="radiogroup"
                    aria-label="Batch Count"
                    className="grid grid-cols-4 gap-1 h-8"
                  >
                    {[1, 2, 3, 4].map((count) => {
                      const isBatchLocked = mode === 'img2img' && img2imgInputMode === 'batch';
                      const activeCount = isBatchLocked ? 1 : batchCount;
                      return (
                        <button
                          key={count}
                          type="button"
                          role="radio"
                          aria-checked={activeCount === count}
                          disabled={isBatchLocked && count !== 1}
                          onClick={() => setBatchCount(count)}
                          className={`rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            activeCount === count
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {count}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sampler Selector */}
              {!isOnlineBackend && supportsSampler && (
                <div>
                  <label
                    htmlFor="img-gen-sampler"
                    className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Sampler
                  </label>
                  <select
                    id="img-gen-sampler"
                    value={
                      availableSamplers.includes(sampler) ? sampler : availableSamplers[0] || ''
                    }
                    onChange={(e) => {
                      setSampler(e.target.value);
                      setIsAutoTuned(false);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {availableSamplers.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          {/* Error Banner */}
          {genError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{genError}</span>
            </div>
          )}

          {/* Primary Generate / Batch Process / Cancel CTA */}
          <div className="pt-1 space-y-2">
            {isRunningBatch ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleCancelBatch}
                  className="w-full h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    Cancel Batch ({Math.min(batchSummary.total, batchSummary.done + batchSummary.error + 1)}/{batchSummary.total})
                  </span>
                </button>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">{batchProgressText || 'Processing batch...'}</span>
                    <span className="font-mono tabular-nums">
                      {batchSummary.completedPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#EEEEEC] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${Math.max(6, batchSummary.completedPercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : isGenerating ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelGeneration}
                    className="flex-1 h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    data-testid="img-gen-queue-add-btn"
                    onClick={handleEnqueueCurrentJob}
                    title="Queue another prompt to auto-run next"
                    className="h-10 px-3.5 rounded-xl border border-blue-600/35 bg-blue-600/10 hover:bg-blue-600/15 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Queue</span>
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">{genStatus || 'Generating...'}</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(genProgress * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#EEEEEC] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${Math.max(8, Math.round(genProgress * 100))}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : uiMode === 'pro' && mode === 'img2img' && img2imgInputMode === 'batch' ? (
              <button
                type="button"
                onClick={() => void handleStartBatchProcess()}
                className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {batchQueue.length === 0
                    ? 'Process Batch Queue'
                    : batchSummary.pending + batchSummary.error > 0
                      ? `Process Batch (${batchSummary.pending + batchSummary.error} Image${batchSummary.pending + batchSummary.error === 1 ? '' : 's'})`
                      : `Re-run Batch (${batchSummary.total} Image${batchSummary.total === 1 ? '' : 's'})`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="img-gen-submit-btn"
                onClick={() => void handleGenerate()}
                className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {mode === 'img2img'
                    ? uiMode === 'pro' && img2imgSubMode === 'inpaint'
                      ? 'Inpaint Masked Area'
                      : uiMode === 'pro' && img2imgSubMode === 'outpaint'
                        ? 'Outpaint Canvas'
                        : 'Apply AI Edit'
                    : uiMode === 'pro' && batchCount > 1
                      ? `Generate ${batchCount} Images`
                      : 'Generate Image'}
                </span>
              </button>
            )}
          </div>
            </>
          )}
        </div>

        {/* Right Canvas & Session History OR Automated Workflow Contact Sheet */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">
          {studioWorkMode === 'workflow' ? (
            <AiWorkflowOutputStage
              plan={wfPlan}
              items={wfItems}
              summary={workflowSummary}
              isRunningWorkflow={wfIsRunning}
              isExportingZip={wfIsExportingZip}
              anchorOutputDataUrl={wfAnchorOutputDataUrl}
              onRunSingleItem={handleRunSingleWorkflowItem}
              onExportWorkflowZip={() => void handleExportWorkflowZip()}
              onDownloadSingle={(art, filename) => void handleDownloadSingle(art, filename)}
              onUseAsImg2Img={(art) => {
                setStudioWorkMode('single');
                handleUseAsImg2Img(art);
              }}
              onStageInTray={onStageInTray}
              onSendToImageEditor={onSendToImageEditor}
              onSendToGifMaker={onSendToGifMaker}
            />
          ) : (
            <>
              {/* Interactive Inpaint / Outpaint Stage Switcher when editing Single Image (Advanced mode only) */}
              {uiMode === 'pro' &&
                mode === 'img2img' &&
                img2imgInputMode === 'single' &&
                initImageDataUrl &&
                img2imgSubMode !== 'standard' && (
                  <>
                    {history.length > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <div
                          role="tablist"
                          aria-label="Studio Stage View"
                          className="inline-flex p-1 rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] gap-1"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={stageViewMode === 'editor'}
                            onClick={() => setStageViewMode('editor')}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              stageViewMode === 'editor'
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {img2imgSubMode === 'inpaint'
                              ? 'Inpaint Mask Editor'
                              : 'Outpaint Frame Editor'}
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={stageViewMode === 'output'}
                            onClick={() => setStageViewMode('output')}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              stageViewMode === 'output'
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            Generated Result ({history.length})
                          </button>
                        </div>
                      </div>
                    )}

                    {(stageViewMode === 'editor' || !activeArtifact) && (
                      <InpaintOutpaintCanvas
                        ref={inpaintCanvasRef}
                        sourceDataUrl={initImageDataUrl}
                        subMode={img2imgSubMode}
                        tool={inpaintTool}
                        onToolChange={setInpaintTool}
                        brushSize={inpaintBrushSize}
                        onBrushSizeChange={setInpaintBrushSize}
                        invertMask={inpaintSettings.invertMask}
                        onInvertMaskChange={(invert) =>
                          setInpaintSettings((prev) => ({ ...prev, invertMask: invert }))
                        }
                        outpaintSettings={outpaintSettings}
                        onOutpaintPaddingChange={(nextPad) =>
                          setOutpaintSettings((prev) => ({ ...prev, padding: nextPad }))
                        }
                        onNaturalSizeDetected={(sz) => setSourceNaturalSize(sz)}
                        onInpaintMaskChange={(maskUrl, stats) => {
                          setInpaintMaskDataUrl(maskUrl);
                          setInpaintMaskStats(stats);
                        }}
                        onOutpaintCompositeChange={(compositeUrl, maskUrl, geo) => {
                          setOutpaintCompositeDataUrl(compositeUrl);
                          setOutpaintMaskDataUrl(maskUrl);
                          setOutpaintGeo(geo);
                        }}
                      />
                    )}
                  </>
                )}

              {/* Active Canvas Output Stage, Session Filmstrip & Fullscreen Lightbox */}
              <ImageGenOutputStage
                showStage={
                  !(
                    uiMode === 'pro' &&
                    mode === 'img2img' &&
                    img2imgInputMode === 'single' &&
                    initImageDataUrl &&
                    img2imgSubMode !== 'standard' &&
                    (stageViewMode === 'editor' || !activeArtifact)
                  )
                }
                isAdvancedMode={uiMode === 'pro'}
                activeArtifact={activeArtifact}
                history={history}
                compareMode={compareMode}
                onCompareModeChange={setCompareMode}
                onSelectArtifactId={setSelectedArtifactId}
                onApplyStarterPrompt={handleApplyStarterPrompt}
                onApplyRecipe={handleApplyQuickRecipe}
                queuedJobs={queuedJobs}
                onCancelQueuedJob={handleCancelQueuedJob}
                onDownloadSingle={(art) => void handleDownloadSingle(art)}
                onUseAsImg2Img={handleUseAsImg2Img}
                onReuseParameters={handleReuseParameters}
                onStageInTray={onStageInTray}
                onSendToImageEditor={onSendToImageEditor}
                onSendToGifMaker={onSendToGifMaker}
                onSendToGemmaCaptioner={onSendToGemmaCaptioner}
                batchDoneCount={batchSummary.done}
                isExportingBatchZip={isExportingBatchZip}
                isExportingZip={isExportingZip}
                onExportBatchZip={() => void handleExportBatchZip()}
                onExportSessionZip={() => void handleExportSessionZip()}
                onClearHistory={handleClearHistory}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
};
