'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  ClipboardPaste,
  Compass,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { ScrapedImage } from '../utils/scraperLogic';
import type { UnifiedEditorTool, WorkspaceTabId } from '../utils/unifiedEditorLogic';
import { resolveSeededPreviewUrl } from '../utils/folderGalleryLogic';
import type { GemmaChatTurn, GemmaImageAttachment } from '../utils/gemmaCaptionLogic';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  CustomLlmSettings,
  DEFAULT_ONLINE_GEMINI_VISION_MODEL,
  getActiveEngineDisplayName,
  isOnlineLlmProvider,
  loadCustomLlmSettings,
  usesCustomEndpointLlm,
} from '../utils/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  fetchOnlineGeminiVisionStatus,
  runCustomLlmChatTurn,
} from '../utils/customLlmClient';
import {
  answerAppGuideOffline,
  buildAssistantSystemPrompt,
  getAssistantQuickPrompts,
  STUDIO_DIRECTORY_META,
  suggestAssistantActions,
} from '../utils/assistantGuideLogic';
import {
  extractImagePromptFromChatMessage,
  type ImageGenPromptDraft,
} from '../utils/promptArchitectLogic';

interface FloatingAssistantProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: WorkspaceTabId;
  extractedCount: number;
  trayCount: number;
  seededImages?: ScrapedImage[];
  onClearSeeded?: () => void;
  seededChatPrompt?: { id: string; text: string; imageDataUrl?: string } | null;
  onClearSeededChatPrompt?: () => void;
  onSendPromptToImageGen?: (draft: ImageGenPromptDraft) => void;
  onNavigateToStudio: (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => void;
  onNotify?: (message: string) => void;
}

function ChatLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 3.5C6.753 3.5 2.5 7.212 2.5 11.79c0 2.025.833 3.88 2.216 5.318-.195 1.195-.672 2.306-1.404 3.243a.45.45 0 0 0 .383.724c1.694-.094 3.31-.54 4.716-1.304A10.7 10.7 0 0 0 12 20.08c5.247 0 9.5-3.712 9.5-8.29S17.247 3.5 12 3.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8.75" cy="11.8" r="1.15" fill="currentColor" />
      <circle cx="12" cy="11.8" r="1.15" fill="currentColor" />
      <circle cx="15.25" cy="11.8" r="1.15" fill="currentColor" />
    </svg>
  );
}

interface AssistantDisplayMessage extends GemmaChatTurn {
  id: string;
  sourceLabel?: string;
  userPromptContext?: string;
  sourceAttachmentDataUrl?: string;
}

async function consumeNdjsonStream(
  response: Response,
  onEvent: (event: any) => void
) {
  if (!response.body) {
    throw new Error('Streaming response body missing');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      let parsed: any;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        // ignore partial line
        continue;
      }
      onEvent(parsed);
    }
  }
  const trailing = buffer.trim();
  if (trailing) {
    let parsed: any = null;
    try {
      parsed = JSON.parse(trailing);
    } catch {
      // ignore trailing incomplete chunk
    }
    if (parsed) {
      onEvent(parsed);
    }
  }
}

async function encodeFileToCompactJpeg(file: File, maxEdge = 640): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<string>((resolve, reject) => {
      const img = new Image();
      const timer = setTimeout(() => reject(new Error('Image decoding timed out')), 12000);
      img.onload = () => {
        clearTimeout(timer);
        const natW = Math.max(1, img.naturalWidth || img.width || 1);
        const natH = Math.max(1, img.naturalHeight || img.height || 1);
        const scale = Math.min(1, maxEdge / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Unable to decode image'));
      };
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b_${key++}`} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c_${key++}`}
          className="font-mono text-[0.9em] px-1 py-0.5 rounded bg-black/10 dark:bg-white/10"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const FormattedMessageText: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul_${blocks.length}`} className="list-disc pl-4 space-y-1 my-1">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol_${blocks.length}`} className="list-decimal pl-4 space-y-1 my-1">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p_${blocks.length}`} className="leading-relaxed">
        {renderInlineMarkdown(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-1.5 text-xs sm:text-[13px]">{blocks}</div>;
};

export const FloatingAssistant: React.FC<FloatingAssistantProps> = ({
  isOpen,
  onOpenChange,
  activeTab,
  extractedCount,
  trayCount,
  seededImages = [],
  onClearSeeded,
  seededChatPrompt = null,
  onClearSeededChatPrompt,
  onSendPromptToImageGen,
  onNavigateToStudio,
  onNotify,
}) => {
  const [llmSettings, setLlmSettings] = useState<CustomLlmSettings>(() =>
    loadCustomLlmSettings()
  );
  const [onlineGeminiReady, setOnlineGeminiReady] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<AssistantDisplayMessage[]>([]);
  const [input, setInput] = useState<string>('');
  const [attachments, setAttachments] = useState<GemmaImageAttachment[]>([]);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [statusLine, setStatusLine] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [showDirectory, setShowDirectory] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const studioMeta = STUDIO_DIRECTORY_META[activeTab];
  const quickPrompts = useMemo(() => getAssistantQuickPrompts(activeTab), [activeTab]);

  useEffect(() => {
    const onSettingsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<CustomLlmSettings>).detail;
      if (detail) setLlmSettings(detail);
    };
    window.addEventListener(CUSTOM_LLM_SETTINGS_EVENT, onSettingsChanged);
    return () => window.removeEventListener(CUSTOM_LLM_SETTINGS_EVENT, onSettingsChanged);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void fetchOnlineGeminiVisionStatus().then((res) => {
      if (!cancelled) setOnlineGeminiReady(res.configured);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, llmSettings.provider]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText, isOpen]);

  const onClearSeededRef = useRef(onClearSeeded);
  useEffect(() => {
    onClearSeededRef.current = onClearSeeded;
  }, [onClearSeeded]);

  const onClearSeededChatPromptRef = useRef(onClearSeededChatPrompt);
  useEffect(() => {
    onClearSeededChatPromptRef.current = onClearSeededChatPrompt;
  }, [onClearSeededChatPrompt]);

  useEffect(() => {
    if (!seededChatPrompt) return;
    const seedText = seededChatPrompt.text.trim();
    const nextPrompt = seedText
      ? seededChatPrompt.imageDataUrl
        ? `Transform this reference image and write a rich AI Image Gen prompt expanding on: "${seedText}"`
        : `Write a vivid, art-directed image generation prompt expanding on: "${seedText}"`
      : seededChatPrompt.imageDataUrl
        ? 'Inspect this reference image and write a detailed Prompt, Negative prompt, and style ideas for AI Image Gen.'
        : 'Write a creative, detailed image generation prompt with matching FrameVault style presets.';

    setInput(nextPrompt);
    if (seededChatPrompt.imageDataUrl) {
      const refDataUrl = seededChatPrompt.imageDataUrl;
      setAttachments((prev) => {
        if (prev.some((item) => item.dataUrl === refDataUrl)) return prev;
        return [
          ...prev,
          {
            id: `seed-chat-${seededChatPrompt.id}`,
            filename: 'reference-image.jpg',
            dataUrl: refDataUrl,
          },
        ].slice(0, 6);
      });
    }
    setErrorMsg(null);
    onClearSeededChatPromptRef.current?.();
    const timer = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [seededChatPrompt]);

  useEffect(() => {
    if (!seededImages || seededImages.length === 0) return;
    let cancelled = false;

    void (async () => {
      const loaded: GemmaImageAttachment[] = [];
      for (const img of seededImages.slice(0, 4)) {
        const rawUrl = img.fullUrl || img.thumbnailUrl || '';
        const resolved = resolveSeededPreviewUrl(rawUrl, img.galleryUrl);
        if (!resolved) continue;
        try {
          const dataUrl = await ensureImageDataUrlInBrowser(resolved, 640);
          loaded.push({
            id: `att-${img.id}-${Math.random().toString(36).slice(2, 6)}`,
            filename: img.filename || 'image.jpg',
            dataUrl,
          });
        } catch {
          // ignore unreadable seeded preview
        }
      }
      if (cancelled) return;
      if (loaded.length > 0) {
        setAttachments((prev) => [...prev, ...loaded].slice(0, 6));
        setErrorMsg(null);
      }
      onClearSeededRef.current?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [seededImages]);

  const handleAttachFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) return;
    const added: GemmaImageAttachment[] = [];
    for (const file of arr.slice(0, 4)) {
      try {
        const dataUrl = await encodeFileToCompactJpeg(file, 640);
        added.push({
          id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          filename: file.name,
          dataUrl,
        });
      } catch {
        // skip invalid image
      }
    }
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, 6));
      setErrorMsg(null);
    }
  };

  const handlePasteFromClipboard = async () => {
    if (!navigator.clipboard?.read) {
      onNotify?.('Press Ctrl+V (or Cmd+V) inside the message box to paste an image.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          files.push(new File([blob], 'pasted-image.png', { type: imgType }));
        }
      }
      if (files.length > 0) {
        await handleAttachFiles(files);
      } else {
        setErrorMsg('No image found in clipboard.');
      }
    } catch {
      onNotify?.('Press Ctrl+V (or Cmd+V) inside the message box to paste an image.');
    }
  };

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      if (isStreaming) return;
      const rawText = (overridePrompt ?? input).trim();
      if (!rawText && attachments.length === 0) return;

      const outgoingImages = [...attachments];
      const userText =
        rawText ||
        (outgoingImages.length === 1
          ? 'Analyze this image and suggest useful next tools.'
          : `Compare these ${outgoingImages.length} images.`);

      const userTurn: AssistantDisplayMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        text: userText,
        images: outgoingImages.length > 0 ? outgoingImages : undefined,
      };

      const prevHistory: GemmaChatTurn[] = messages.map((m) => ({
        role: m.role,
        text: m.text,
        images: m.images,
      }));

      setMessages((prev) => [...prev, userTurn]);
      if (overridePrompt === undefined) setInput('');
      setAttachments([]);
      setErrorMsg(null);
      setStreamingText('');

      const appCtx = { activeTab, extractedCount, trayCount };
      const offlineGuide =
        outgoingImages.length === 0 ? answerAppGuideOffline(userText, appCtx) : null;

      // Instant built-in guidance path when Online Gemini isn't configured or Built-in Guide handles app-help directly
      const shouldUseOfflineFirst =
        Boolean(offlineGuide) &&
        ((isOnlineLlmProvider(llmSettings.provider) && onlineGeminiReady === false) ||
          llmSettings.provider === 'builtin');

      if (shouldUseOfflineFirst && offlineGuide) {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-${Date.now()}-a`,
            role: 'assistant',
            text: offlineGuide.reply,
            sourceLabel: 'App Guide',
            userPromptContext: userText,
          },
        ]);
        return;
      }

      const systemContextPrompt = [
        buildAssistantSystemPrompt(appCtx),
        llmSettings.systemPrompt.trim(),
      ]
        .filter(Boolean)
        .join('\n\n');

      setStatusLine(
        llmSettings.provider === 'builtin'
          ? 'Connecting to Gemma 4...'
          : `Asking ${getActiveEngineDisplayName(llmSettings)}...`
      );
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      let assembled = '';
      let usedSourceLabel = getActiveEngineDisplayName(llmSettings);

      const streamOnlineGemini = async (modelOverride?: string) => {
        const resp = await fetch('/api/ai/gemini/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'chat',
            model: modelOverride || llmSettings.model,
            history: prevHistory,
            userText,
            userImages: outgoingImages,
            systemPrompt: systemContextPrompt,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          throw new Error(errPayload?.error || `HTTP ${resp.status}`);
        }
        await consumeNdjsonStream(resp, (ev) => {
          if (ev.type === 'status' && typeof ev.message === 'string') {
            setStatusLine(ev.message);
          } else if (ev.type === 'delta' && typeof ev.text === 'string') {
            setStatusLine('');
            assembled += ev.text;
            setStreamingText(assembled);
          } else if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
            assembled = ev.reply;
          } else if (ev.type === 'error') {
            throw new Error(ev.error || 'Online Gemini request failed');
          }
        });
      };

      try {
        if (isOnlineLlmProvider(llmSettings.provider)) {
          await streamOnlineGemini();
        } else if (usesCustomEndpointLlm(llmSettings.provider)) {
          const effectiveSettings: CustomLlmSettings = {
            ...llmSettings,
            systemPrompt: systemContextPrompt,
          };
          const res = await runCustomLlmChatTurn(effectiveSettings, {
            history: prevHistory,
            userText,
            userImages: outgoingImages,
            signal: controller.signal,
            onDelta: (delta) => {
              setStatusLine('');
              assembled += delta;
              setStreamingText(assembled);
            },
          });
          if (res.reply.trim()) {
            assembled = res.reply;
          }
        } else {
          try {
            const resp = await fetch('/api/ai/gemma/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                history: prevHistory,
                userText,
                userImages: outgoingImages,
              }),
              signal: controller.signal,
            });
            if (!resp.ok) {
              const errPayload = await resp.json().catch(() => ({}));
              throw new Error(errPayload?.error || `HTTP ${resp.status}`);
            }
            await consumeNdjsonStream(resp, (ev) => {
              if (ev.type === 'status' && typeof ev.message === 'string') {
                setStatusLine(ev.message);
              } else if (ev.type === 'delta' && typeof ev.text === 'string') {
                setStatusLine('');
                assembled += ev.text;
                setStreamingText(assembled);
              } else if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
                assembled = ev.reply;
              } else if (ev.type === 'error') {
                throw new Error(ev.error || 'Chat request failed');
              }
            });
          } catch (gemmaErr: any) {
            if (gemmaErr?.name === 'AbortError') {
              throw gemmaErr;
            }
            const hasOnlineGemini =
              onlineGeminiReady === true
                ? true
                : (await fetchOnlineGeminiVisionStatus()).configured;
            if (!hasOnlineGemini) {
              throw gemmaErr;
            }
            assembled = '';
            setStreamingText('');
            setStatusLine('Switching to Online Gemini...');
            usedSourceLabel = 'Online · Gemini 4 Hydrogen';
            await streamOnlineGemini(DEFAULT_ONLINE_GEMINI_VISION_MODEL);
          }
        }

        if (assembled.trim()) {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now()}-a`,
              role: 'assistant',
              text: assembled.trim(),
              sourceLabel: usedSourceLabel,
              userPromptContext: userText,
              sourceAttachmentDataUrl: outgoingImages[0]?.dataUrl,
            },
          ]);
        } else {
          setErrorMsg('The AI model returned an empty response. Please try again.');
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          if (assembled.trim()) {
            setMessages((prev) => [
              ...prev,
              {
                id: `msg-${Date.now()}-a`,
                role: 'assistant',
                text: `${assembled.trim()} [stopped]`,
                sourceLabel: usedSourceLabel,
                userPromptContext: userText,
                sourceAttachmentDataUrl: outgoingImages[0]?.dataUrl,
              },
            ]);
          }
        } else if (offlineGuide) {
          // Graceful fallback to FrameVault App Guide whenever user asks a product question while LLM is offline
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now()}-a`,
              role: 'assistant',
              text: offlineGuide.reply,
              sourceLabel: 'App Guide',
              userPromptContext: userText,
            },
          ]);
        } else {
          setErrorMsg(
            err?.message ||
              'Could not reach an AI model. Check AI Engines in the header or ask a question about FrameVault studios.'
          );
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
        setStreamingText('');
        setStatusLine('');
      }
    },
    [
      isStreaming,
      input,
      attachments,
      messages,
      activeTab,
      extractedCount,
      trayCount,
      llmSettings,
      onlineGeminiReady,
    ]
  );

  const handleStudioJump = useCallback(
    (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => {
      onNavigateToStudio(tab, editorTool);
      setShowDirectory(false);
      if (typeof window !== 'undefined' && window.innerWidth < 640) {
        onOpenChange(false);
      }
    },
    [onNavigateToStudio, onOpenChange]
  );

  return (
    <>
      {/* Persistent Floating Chat Logo Trigger */}
      {!isOpen && (
        <motion.button
          type="button"
          data-testid="floating-assistant-trigger"
          aria-label="Open chat assistant"
          title="Chat & App Guide"
          aria-expanded={false}
          onClick={() => onOpenChange(true)}
          initial={{ opacity: 0, y: 10, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          whileHover={{ y: -2, scale: 1.04 }}
          whileTap={{ scale: 0.95 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-[46] w-12 h-12 rounded-full bg-[#111113] hover:bg-[#27272B] dark:bg-[#3B6CFF] dark:hover:bg-[#2F5EF0] text-white border border-black/15 dark:border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_14px_30px_-8px_rgba(17,17,19,0.42)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_16px_36px_-8px_rgba(59,108,255,0.5)] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6CFF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F6F4] dark:focus-visible:ring-offset-[#09090B]"
        >
          <ChatLogoIcon className="w-[22px] h-[22px]" />
          {attachments.length > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-[#111113] dark:bg-[#111114] dark:text-white border border-[#3B6CFF] text-[10px] font-mono tabular-nums font-bold flex items-center justify-center shadow-sm">
              {attachments.length}
            </span>
          )}
        </motion.button>
      )}

      {/* Floating Liquid Glass Chat Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="floating-assistant-scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => onOpenChange(false)}
            className="fixed inset-0 z-[47] bg-black/45 dark:bg-black/65 backdrop-blur-[3px] sm:hidden"
          />
        )}
        {isOpen && (
          <motion.section
              key="floating-assistant-panel"
              role="dialog"
              aria-modal="false"
              aria-label="FrameVault Chat Assistant"
              data-testid="floating-assistant-panel"
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className={`fixed inset-x-3 bottom-3 top-16 sm:inset-auto sm:bottom-5 sm:right-5 ${
                isExpanded ? 'sm:w-[540px]' : 'sm:w-[404px]'
              } sm:h-[576px] sm:max-h-[82vh] z-[48] bg-white/[0.94] dark:bg-[#131317]/[0.94] backdrop-blur-2xl border border-[#E2E2DF] dark:border-white/[0.12] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.28)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_28px_72px_-12px_rgba(0,0,0,0.8)] rounded-2xl flex flex-col overflow-hidden`}
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2 bg-[#F6F6F4]/85 dark:bg-[#18181D]/85">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-[#2F6BFF]/12 text-[#2F6BFF] dark:text-[#668FFF] flex items-center justify-center shrink-0">
                  <ChatLogoIcon className="w-[18px] h-[18px]" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-xs sm:text-sm font-bold text-[#111113] dark:text-white leading-tight truncate">
                    Chat &amp; Guide
                  </div>
                  <div className="text-[11px] text-[#64646D] dark:text-[#8E909C] truncate">
                    In {studioMeta.name}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDirectory((prev) => !prev)}
                  aria-pressed={showDirectory}
                  title="Browse all FrameVault studios"
                  className={`h-7 px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    showDirectory
                      ? 'bg-[#2F6BFF] text-white'
                      : 'text-[#52525B] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Guide</span>
                </button>

                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setErrorMsg(null);
                    }}
                    aria-label="Clear assistant conversation"
                    title="Clear conversation"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E909C] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsExpanded((prev) => !prev)}
                  aria-label={isExpanded ? 'Compact assistant width' : 'Expand assistant width'}
                  className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  {isExpanded ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close AI Assistant"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Optional Quick Studio Directory Drawer */}
            {showDirectory && (
              <div className="p-3 border-b border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#0C0C0F] max-h-56 overflow-y-auto space-y-1.5">
                <div className="text-[11px] font-medium text-[#64646D] dark:text-[#8E909C] px-1">
                  Jump to any studio
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(Object.keys(STUDIO_DIRECTORY_META) as WorkspaceTabId[]).map((tabId) => {
                    const meta = STUDIO_DIRECTORY_META[tabId];
                    const isHere = tabId === activeTab;
                    return (
                      <button
                        key={tabId}
                        type="button"
                        onClick={() => handleStudioJump(tabId)}
                        className={`p-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isHere
                            ? 'border-[#3B6CFF] bg-[#3B6CFF]/10 text-[#111113] dark:text-white'
                            : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#17171C] hover:border-[#C8C8C4] dark:hover:border-white/20 text-[#111113] dark:text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{meta.name}</div>
                          <div className="text-[11px] text-[#64646D] dark:text-[#8E909C] truncate">
                            {meta.summary}
                          </div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#8E909C] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Messages / Empty Welcome */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {messages.length === 0 ? (
                <div className="space-y-4 py-1">
                  <div className="p-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5">
                    <div className="text-xs font-semibold text-[#111113] dark:text-white">
                      Ask anything about FrameVault or inspect images
                    </div>
                    <p className="text-xs text-[#64646D] dark:text-[#989AA6] leading-relaxed">
                      Get step-by-step guidance for <strong className="text-[#111113] dark:text-slate-200">{studioMeta.name}</strong>, jump directly to editing or verification tools, or attach a photo for AI vision analysis.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#64646D] dark:text-[#8E909C] px-0.5">
                      Suggested questions for {studioMeta.name}
                    </div>
                    <div className="space-y-1.5">
                      {quickPrompts.map((qp) => (
                        <button
                          key={qp.id}
                          type="button"
                          onClick={() => void handleSend(qp.prompt)}
                          className="w-full px-3 py-2 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#17171C] hover:border-[#3B6CFF]/45 text-left text-xs font-medium text-[#111113] dark:text-slate-200 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate">{qp.label}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#5B85FF] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const canSendToImageGen =
                    !isUser &&
                    msg.sourceLabel !== 'App Guide' &&
                    Boolean(onSendPromptToImageGen);
                  const navActions = !isUser
                    ? suggestAssistantActions(
                        `${msg.userPromptContext || ''} ${msg.text}`,
                        activeTab
                      ).filter((act) => !(canSendToImageGen && act.tab === 'generate'))
                    : [];
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1.5`}
                    >
                      <div
                        className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                          isUser
                            ? 'bg-[#111113] dark:bg-[#3B6CFF] text-white'
                            : 'bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-slate-100'
                        }`}
                      >
                        {msg.images && msg.images.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mb-2">
                            {msg.images.map((att) => (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                key={att.id}
                                src={att.dataUrl}
                                alt={att.filename}
                                className="w-16 h-16 rounded-lg object-cover border border-white/20"
                              />
                            ))}
                          </div>
                        )}
                        <FormattedMessageText text={msg.text} />
                        {!isUser && msg.sourceLabel && (
                          <div className="mt-1.5 pt-1 border-t border-black/5 dark:border-white/[0.06] text-[10px] font-mono text-[#8E909C] dark:text-[#6C6E79]">
                            {msg.sourceLabel}
                          </div>
                        )}
                      </div>

                      {(canSendToImageGen || navActions.length > 0) && (
                        <div className="flex flex-wrap gap-1.5 max-w-[92%]">
                          {canSendToImageGen && onSendPromptToImageGen && (
                            <button
                              type="button"
                              data-testid="chat-use-in-image-gen-btn"
                              onClick={() => {
                                const extracted = extractImagePromptFromChatMessage(msg.text);
                                onSendPromptToImageGen({
                                  id: `chat-draft-${Date.now()}`,
                                  prompt: extracted.prompt,
                                  negativePrompt: extracted.negativePrompt || undefined,
                                  styleIds: extracted.styleIds,
                                  intensity: extracted.intensity,
                                  aspectRatio: extracted.aspectRatio,
                                  initImageDataUrl: msg.sourceAttachmentDataUrl,
                                  mode: msg.sourceAttachmentDataUrl ? 'img2img' : 'txt2img',
                                  rationale: extracted.rationale,
                                  sourceLabel: msg.sourceLabel || 'Chat & Guide',
                                });
                                if (typeof window !== 'undefined' && window.innerWidth < 640) {
                                  onOpenChange(false);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2F6BFF] hover:bg-[#2558DB] text-[11px] font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Wand2 className="w-3 h-3 shrink-0" />
                              <span>Use in AI Image Gen</span>
                            </button>
                          )}
                          {navActions.slice(0, 2).map((act) => (
                            <button
                              key={act.id}
                              type="button"
                              onClick={() => handleStudioJump(act.tab, act.editorTool)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#3B6CFF]/25 bg-[#3B6CFF]/8 hover:bg-[#3B6CFF]/15 text-[11px] font-semibold text-[#2F6BFF] dark:text-blue-300 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <span>{act.label}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {isStreaming && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[92%] rounded-2xl px-3.5 py-2.5 bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-slate-100">
                    {streamingText ? (
                      <FormattedMessageText text={streamingText} />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-[#64646D] dark:text-[#8E909C]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3B6CFF]" />
                        <span>{statusLine || 'Thinking...'}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-2.5 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

            {/* Composer Footer */}
            <div className="p-3 border-t border-[#E2E2DF] dark:border-white/[0.08] bg-white/80 dark:bg-[#111114]/80 space-y-2">
              {attachments.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative w-12 h-12 rounded-lg overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] shrink-0"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={att.dataUrl}
                        alt={att.filename}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        aria-label={`Remove ${att.filename}`}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) void handleAttachFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="rounded-2xl border border-[#E2E2DF] dark:border-white/[0.11] bg-[#F6F6F4] dark:bg-[#0D0D10] p-1.5 flex items-end gap-1 focus-within:ring-2 focus-within:ring-[#3B6CFF]/30 focus-within:border-[#3B6CFF]/60 transition-shadow">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach image to assistant"
                  title="Attach image"
                  className="h-8 w-8 rounded-xl text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  aria-label="Paste image from clipboard"
                  title="Paste image from clipboard"
                  className="h-8 w-8 rounded-xl text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <ClipboardPaste className="w-4 h-4" />
                </button>

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  onPaste={(e) => {
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    const imgFiles: File[] = [];
                    for (const item of Array.from(items)) {
                      if (item.type.startsWith('image/')) {
                        const f = item.getAsFile();
                        if (f) imgFiles.push(f);
                      }
                    }
                    if (imgFiles.length > 0) {
                      e.preventDefault();
                      void handleAttachFiles(imgFiles);
                    }
                  }}
                  placeholder="Ask anything or paste a photo..."
                  aria-label="Message AI Assistant"
                  className="flex-1 min-h-[32px] max-h-24 px-2 py-1.5 bg-transparent text-xs leading-5 text-[#111113] dark:text-white placeholder:text-[#8E909C] placeholder:truncate focus:outline-none resize-none"
                />

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    aria-label="Stop response"
                    className="h-8 w-8 rounded-xl bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!input.trim() && attachments.length === 0}
                    aria-label="Send message to AI Assistant"
                    className="h-8 w-8 rounded-xl bg-[#111113] hover:bg-[#27272B] dark:bg-[#3B6CFF] dark:hover:bg-[#2F5EF0] text-white disabled:opacity-35 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 text-[10px] text-[#8E909C] dark:text-[#6C6E79] px-0.5">
                <span className="min-w-0 truncate">
                  {getActiveEngineDisplayName(llmSettings)}
                </span>
                <span className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  <span>AI Engines</span>
                </span>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
};
