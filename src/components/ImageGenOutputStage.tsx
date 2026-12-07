'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Download,
  FileArchive,
  Film,
  ImagePlus,
  Images,
  Layers,
  ListOrdered,
  Loader2,
  Maximize2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  generatedArtifactToScrapedImage,
  STARTER_IMAGE_PROMPTS,
  type GeneratedImageArtifact,
} from '../utils/localImageGenConfig';
import {
  IMAGE_GEN_QUICK_RECIPES,
  type ImageGenQuickRecipe,
  type QueuedGenJob,
} from '../utils/imageGenUxLogic';
import type { ScrapedImage } from '../utils/scraperLogic';

interface ImageGenOutputStageProps {
  showStage: boolean;
  isAdvancedMode?: boolean;
  activeArtifact: GeneratedImageArtifact | null;
  history: GeneratedImageArtifact[];
  compareMode: boolean;
  onCompareModeChange: React.Dispatch<React.SetStateAction<boolean>>;
  onSelectArtifactId: (id: string) => void;
  onApplyStarterPrompt: (prompt: string, negative: string) => void;
  onApplyRecipe?: (recipe: ImageGenQuickRecipe) => void;
  queuedJobs?: QueuedGenJob[];
  onCancelQueuedJob?: (jobId: string) => void;
  onDownloadSingle: (artifact: GeneratedImageArtifact) => void;
  onUseAsImg2Img: (artifact: GeneratedImageArtifact) => void;
  onReuseParameters: (artifact: GeneratedImageArtifact) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  onSendToImageEditor?: (targets: ScrapedImage[]) => void;
  onSendToGifMaker?: (targets: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (targets: ScrapedImage[]) => void;
  batchDoneCount: number;
  isExportingBatchZip: boolean;
  isExportingZip: boolean;
  onExportBatchZip: () => void;
  onExportSessionZip: () => void;
  onClearHistory: () => void;
}

export const ImageGenOutputStage: React.FC<ImageGenOutputStageProps> = React.memo(
  ({
    showStage,
    isAdvancedMode = true,
    activeArtifact,
    history,
    compareMode,
    onCompareModeChange,
    onSelectArtifactId,
    onApplyStarterPrompt,
    onApplyRecipe,
    queuedJobs = [],
    onCancelQueuedJob,
    onDownloadSingle,
    onUseAsImg2Img,
    onReuseParameters,
    onStageInTray,
    onSendToImageEditor,
    onSendToGifMaker,
    onSendToGemmaCaptioner,
    batchDoneCount,
    isExportingBatchZip,
    isExportingZip,
    onExportBatchZip,
    onExportSessionZip,
    onClearHistory,
  }) => {
    const [splitPercent, setSplitPercent] = useState<number>(50);
    const [lightboxArtifact, setLightboxArtifact] = useState<GeneratedImageArtifact | null>(null);

    useEffect(() => {
      if (!lightboxArtifact) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setLightboxArtifact(null);
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [lightboxArtifact]);

    return (
      <>
        {queuedJobs.length > 0 && (
          <div
            data-testid="img-gen-queue-strip"
            className="fv-surface border border-blue-600/30 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <ListOrdered className="w-3.5 h-3.5 shrink-0" />
              <span>Up Next ({queuedJobs.length})</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {queuedJobs.map((job, idx) => (
                <div
                  key={job.id}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-[11px] text-[#111113] dark:text-zinc-200 max-w-[200px]"
                >
                  <span className="font-mono text-[10px] text-zinc-400">#{idx + 1}</span>
                  <span className="truncate">{job.label}</span>
                  {onCancelQueuedJob && (
                    <button
                      type="button"
                      onClick={() => onCancelQueuedJob(job.id)}
                      aria-label={`Remove queued job ${job.label}`}
                      className="text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {showStage && (
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden">
            {activeArtifact ? (
              <div>
                {/* Crisp Dark/Light Calibrated Stage (with optional Img2Img Split Compare) */}
                <div className="relative bg-[#EEEEEC] dark:bg-[#09090B] flex items-center justify-center p-4 sm:p-6 min-h-[360px] max-h-[640px]">
                  {compareMode && activeArtifact.sourceInitDataUrl ? (
                    <div className="relative inline-block max-w-full max-h-[560px] rounded-lg overflow-hidden select-none shadow-sm">
                      {/* After: Generated Render */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeArtifact.dataUrl}
                        alt={`After: ${activeArtifact.prompt}`}
                        className="max-w-full max-h-[560px] w-auto h-auto object-contain block"
                      />
                      {/* Before: Img2Img Reference Clipped */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeArtifact.sourceInitDataUrl}
                          alt="Before reference input"
                          className="w-full h-full object-contain block"
                        />
                      </div>
                      {/* Divider Hairline */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.65)] pointer-events-none"
                        style={{ left: `${splitPercent}%` }}
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono text-white pointer-events-none">
                        Before (Input)
                      </span>
                      <span className="absolute top-2.5 right-12 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono text-white pointer-events-none">
                        After (Generated)
                      </span>
                      <input
                        type="range"
                        min={2}
                        max={98}
                        value={splitPercent}
                        onChange={(e) => setSplitPercent(Number(e.target.value))}
                        aria-label="Before and after split comparison position"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                      />
                    </div>
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={activeArtifact.dataUrl}
                      alt={activeArtifact.prompt}
                      onClick={() => setLightboxArtifact(activeArtifact)}
                      className="max-w-full max-h-[560px] w-auto h-auto rounded-lg object-contain shadow-sm cursor-zoom-in"
                    />
                  )}

                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    {activeArtifact.sourceInitDataUrl && (
                      <button
                        type="button"
                        onClick={() => onCompareModeChange((prev) => !prev)}
                        className={`h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                          compareMode
                            ? 'bg-blue-600 text-white'
                            : 'bg-black/60 hover:bg-black/80 text-white'
                        }`}
                      >
                        <SplitSquareHorizontal className="w-3.5 h-3.5" />
                        <span>{compareMode ? 'Single View' : 'Split Compare'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLightboxArtifact(activeArtifact)}
                      aria-label="Inspect full resolution"
                      className="w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Unboxed Inline Telemetry & Prompt Summary */}
                <div className="p-4 sm:p-5 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span>
                      {activeArtifact.backend === 'gemini'
                        ? `${activeArtifact.width}×${activeArtifact.height} · ${activeArtifact.mode === 'img2img' ? 'Online Edit' : 'Online Txt2Img'}${activeArtifact.sourceReferenceCount ? ` (+${activeArtifact.sourceReferenceCount} refs)` : ''} · ${(activeArtifact.durationMs / 1000).toFixed(1)}s`
                        : `${activeArtifact.width}×${activeArtifact.height} · ${activeArtifact.steps} steps · CFG ${activeArtifact.cfgScale} · Seed ${activeArtifact.seed}${activeArtifact.sourceReferenceCount ? ` · +${activeArtifact.sourceReferenceCount} refs` : ''} · ${(activeArtifact.durationMs / 1000).toFixed(1)}s`}
                    </span>
                    <span className="truncate max-w-[260px]">
                      {activeArtifact.model}
                    </span>
                  </div>

                  <p className="text-xs sm:text-[13px] text-[#111113] dark:text-zinc-200 leading-relaxed line-clamp-2">
                    {activeArtifact.prompt}
                  </p>

                  {/* Primary & Cross-Studio Action Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onDownloadSingle(activeArtifact)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-[#F4F4F6] dark:hover:bg-white text-white dark:text-[#111113] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PNG</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUseAsImg2Img(activeArtifact)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-zinc-300 dark:hover:border-white/20 text-xs font-semibold text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Use in AI Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onReuseParameters(activeArtifact)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-zinc-300 dark:hover:border-white/20 text-xs font-semibold text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reuse Prompt &amp; Seed</span>
                    </button>

                    {onStageInTray && (
                      <button
                        type="button"
                        onClick={() =>
                          onStageInTray([generatedArtifactToScrapedImage(activeArtifact)])
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-600/8 transition-colors cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>+ Tray</span>
                      </button>
                    )}

                    {onSendToImageEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendToImageEditor([generatedArtifactToScrapedImage(activeArtifact)])
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Edit Photo</span>
                      </button>
                    )}

                    {onSendToGifMaker && history.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendToGifMaker(
                            history.map((item) => generatedArtifactToScrapedImage(item))
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>GIF89a</span>
                      </button>
                    )}

                    {onSendToGemmaCaptioner && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendToGemmaCaptioner([generatedArtifactToScrapedImage(activeArtifact)])
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>AI Assistant</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Clean Empty Studio Canvas */
              <div className="p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[380px] space-y-6">
                <div className="w-12 h-12 rounded-2xl bg-[#F6F6F4] dark:bg-white/[0.05] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center text-blue-600 dark:text-blue-400">
                  <Images className="w-6 h-6" />
                </div>

                <div className="max-w-md space-y-1.5">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                    Ready for Online or Local AI Image Synthesis
                  </h2>
                  <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Generate images online with Gemini AI, or connect your local Automatic1111 / Forge, ComfyUI, OpenAI-compatible Images API, or custom REST server.
                  </p>
                </div>

                {isAdvancedMode && onApplyRecipe && (
                  <div className="w-full max-w-2xl space-y-2 text-left">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-1">
                      Quick Workflow Recipes
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {IMAGE_GEN_QUICK_RECIPES.map((recipe) => (
                        <button
                          key={recipe.id}
                          type="button"
                          data-testid={`img-gen-recipe-${recipe.id}`}
                          onClick={() => onApplyRecipe(recipe)}
                          className="p-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/45 text-left transition-colors cursor-pointer space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                              {recipe.title}
                            </span>
                            <span className="font-mono text-[10px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                              {recipe.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                            {recipe.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="w-full max-w-2xl space-y-2 text-left">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-1">
                    Starter Prompts
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {STARTER_IMAGE_PROMPTS.map((starter) => (
                      <button
                        key={starter.label}
                        type="button"
                        onClick={() => onApplyStarterPrompt(starter.prompt, starter.negative)}
                        className="p-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-left transition-colors cursor-pointer space-y-1"
                      >
                        <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                          {starter.label}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                          {starter.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Session Render History Filmstrip */}
        {history.length > 0 && (
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
                  Session Outputs
                </h2>
                <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {history.length} render{history.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {batchDoneCount > 0 && (
                  <button
                    type="button"
                    onClick={onExportBatchZip}
                    disabled={isExportingBatchZip}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-600/30 bg-blue-600/10 hover:bg-blue-600/15 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {isExportingBatchZip ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileArchive className="w-3.5 h-3.5" />
                    )}
                    <span>Download Batch ZIP ({batchDoneCount})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onExportSessionZip}
                  disabled={isExportingZip}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-zinc-300 dark:hover:border-white/20 text-xs font-semibold text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>Export ZIP</span>
                </button>

                <button
                  type="button"
                  onClick={onClearHistory}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-slate-500 hover:text-red-500 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {history.map((item) => {
                const isSelected = activeArtifact?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectArtifactId(item.id)}
                    className={`fv-card-contain group relative aspect-square rounded-xl overflow-hidden border text-left transition-all cursor-pointer bg-[#EEEEEC] dark:bg-[#09090B] ${
                      isSelected
                        ? 'border-blue-600 ring-2 ring-blue-600/40'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] hover:border-slate-400 dark:hover:border-white/25'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.dataUrl}
                      alt={item.prompt}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-[10px] font-mono tabular-nums text-white truncate">
                      #{item.seed} · {item.width}×{item.height}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Fullscreen Lightbox Inspection Modal */}
        {lightboxArtifact && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Inspect Generated Image"
            onClick={() => setLightboxArtifact(null)}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-5xl w-full max-h-full flex flex-col items-center gap-3"
            >
              <button
                type="button"
                onClick={() => setLightboxArtifact(null)}
                aria-label="Close inspection"
                className="self-end w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxArtifact.dataUrl}
                alt={lightboxArtifact.prompt}
                className="max-w-full max-h-[82vh] rounded-xl object-contain shadow-2xl"
              />
              <div className="text-xs font-mono tabular-nums text-slate-300 text-center">
                {lightboxArtifact.width}×{lightboxArtifact.height} · Seed {lightboxArtifact.seed} · {lightboxArtifact.model}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }
);