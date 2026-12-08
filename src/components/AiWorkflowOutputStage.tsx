'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Maximize2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowStepItem,
  type AiWorkflowSummary,
} from '../utils/aiWorkflowPlanner';
import {
  generatedArtifactToScrapedImage,
  type GeneratedImageArtifact,
} from '../utils/localImageGenConfig';
import type { ScrapedImage } from '../utils/scraperLogic';

interface AiWorkflowOutputStageProps {
  plan: AiGalleryWorkflowPlan | null;
  items: AiWorkflowStepItem[];
  summary: AiWorkflowSummary;
  isRunningWorkflow: boolean;
  isExportingZip: boolean;
  anchorOutputDataUrl: string;
  onRunSingleItem: (item: AiWorkflowStepItem) => void;
  onExportWorkflowZip: () => void;
  onDownloadSingle: (artifact: GeneratedImageArtifact, filename?: string) => void;
  onUseAsImg2Img: (artifact: GeneratedImageArtifact) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  onSendToImageEditor?: (targets: ScrapedImage[]) => void;
  onSendToGifMaker?: (targets: ScrapedImage[]) => void;
}

export const AiWorkflowOutputStage: React.FC<AiWorkflowOutputStageProps> = React.memo(
  ({
    plan,
    items,
    summary,
    isRunningWorkflow,
    isExportingZip,
    anchorOutputDataUrl,
    onRunSingleItem,
    onExportWorkflowZip,
    onDownloadSingle,
    onUseAsImg2Img,
    onStageInTray,
    onSendToImageEditor,
    onSendToGifMaker,
  }) => {
    const [activeStageFilter, setActiveStageFilter] = useState<string>('all');
    const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);

    useEffect(() => {
      setActiveStageFilter('all');
    }, [plan?.id]);

    const filteredItems = useMemo(() => {
      if (activeStageFilter === 'all') return items;
      return items.filter((item) => item.stageId === activeStageFilter);
    }, [items, activeStageFilter]);

    const doneArtifacts = useMemo(
      () =>
        items
          .filter((item) => item.status === 'done' && item.outputArtifact)
          .map((item) => item.outputArtifact!),
      [items]
    );

    const lightboxItems = useMemo(
      () => items.filter((item) => item.status === 'done' && item.outputArtifact),
      [items]
    );

    const activeLightboxIdx = lightboxItemId
      ? lightboxItems.findIndex((it) => it.id === lightboxItemId)
      : -1;
    const activeLightboxItem = activeLightboxIdx >= 0 ? lightboxItems[activeLightboxIdx] : null;

    useEffect(() => {
      if (!activeLightboxItem) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setLightboxItemId(null);
        } else if (e.key === 'ArrowRight' && activeLightboxIdx < lightboxItems.length - 1) {
          setLightboxItemId(lightboxItems[activeLightboxIdx + 1].id);
        } else if (e.key === 'ArrowLeft' && activeLightboxIdx > 0) {
          setLightboxItemId(lightboxItems[activeLightboxIdx - 1].id);
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [activeLightboxItem, activeLightboxIdx, lightboxItems]);

    const handleBatchHandoff = (cb?: (targets: ScrapedImage[]) => void) => {
      if (!cb || doneArtifacts.length === 0) return;
      const mapped = doneArtifacts.map((art) => generatedArtifactToScrapedImage(art));
      cb(mapped);
    };

    if (!plan) {
      return (
        <div
          data-testid="ai-workflow-empty-stage"
          className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-8 sm:p-12 flex flex-col items-center justify-center text-center min-h-[420px] space-y-4"
        >
          <span className="w-12 h-12 rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Layers className="w-6 h-6" />
          </span>
          <div className="max-w-md space-y-1.5">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]">
              Prompt-Driven Gallery Workflow Automation
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Describe how many images you want and break them into chapters — for instance, 50 character images spanning illustrations, front turnarounds, profiles, close-ups, and full scenes — then compile and generate the whole organized gallery automatically.
            </p>
          </div>
        </div>
      );
    }

    return (
      <>
        <div data-testid="ai-workflow-output-stage" className="space-y-4 min-w-0">
          {/* Header & Export Toolbar */}
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                    {plan.galleryTitle}
                  </h2>
                  <span className="px-2 py-0.5 rounded-md bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 tabular-nums">
                    {summary.done}/{summary.total} Done
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-blue-600/10 text-blue-700 dark:text-blue-300 text-[10px] font-semibold">
                    {plan.plannerSource}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                  Subject Anchor:{' '}
                  <span className="font-medium text-[#111113] dark:text-zinc-200">
                    {plan.subjectAnchor}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {anchorOutputDataUrl && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Anchor #1 Locked</span>
                  </span>
                )}

                {summary.done > 0 && onStageInTray && (
                  <button
                    type="button"
                    onClick={() => handleBatchHandoff(onStageInTray)}
                    className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Stage All ({summary.done})</span>
                  </button>
                )}

                {summary.done > 0 && onSendToImageEditor && (
                  <button
                    type="button"
                    onClick={() => handleBatchHandoff(onSendToImageEditor)}
                    className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Photo Editor</span>
                  </button>
                )}

                {summary.done >= 2 && onSendToGifMaker && (
                  <button
                    type="button"
                    onClick={() => handleBatchHandoff(onSendToGifMaker)}
                    className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>GIF89a</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="wf-export-zip-btn"
                  disabled={summary.done === 0 || isExportingZip}
                  onClick={onExportWorkflowZip}
                  className="h-8 px-3 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed tabular-nums"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="w-3.5 h-3.5" />
                  )}
                  <span>Export Gallery .ZIP ({summary.done})</span>
                </button>
              </div>
            </div>

            {/* Stage Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter workflow gallery by stage"
              className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeStageFilter === 'all'}
                data-testid="wf-filter-all"
                onClick={() => setActiveStageFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer tabular-nums ${
                  activeStageFilter === 'all'
                    ? 'bg-[#111113] text-white dark:bg-blue-600'
                    : 'bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40'
                }`}
              >
                All ({items.length})
              </button>

              {plan.stages.map((stage, idx) => {
                const stageItems = items.filter((it) => it.stageId === stage.id);
                const stageDone = stageItems.filter((it) => it.status === 'done').length;
                const active = activeStageFilter === stage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`wf-filter-stage-${idx}`}
                    onClick={() => setActiveStageFilter(stage.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'bg-[#111113] text-white dark:bg-blue-600'
                        : 'bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40'
                    }`}
                  >
                    {idx + 1}. {stage.title} ({stageDone}/{stageItems.length})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Workflow Contact Sheet Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredItems.map((item) => {
              const artifact = item.outputArtifact;
              return (
                <div
                  key={item.id}
                  data-testid={`wf-slot-${item.globalNumber}`}
                  className={`fv-surface rounded-xl border overflow-hidden flex flex-col transition-colors ${
                    item.status === 'error'
                      ? 'border-red-500/40'
                      : item.status === 'processing'
                        ? 'border-blue-500/60'
                        : 'border-[#E2E2DF] dark:border-white/[0.08]'
                  }`}
                >
                  {/* Visual Preview Area */}
                  <div className="relative aspect-[4/5] bg-[#F6F6F4] dark:bg-[#09090B] flex items-center justify-center overflow-hidden group">
                    {item.status === 'done' && artifact ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={artifact.dataUrl}
                          alt={`#${item.globalNumber} ${item.stageTitle}`}
                          onClick={() => setLightboxItemId(item.id)}
                          className="w-full h-full object-cover cursor-pointer transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div className="absolute inset-x-2 bottom-2 flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            title="Fullscreen preview"
                            onClick={() => setLightboxItemId(item.id)}
                            className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black cursor-pointer"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Use in AI Edit"
                            onClick={() => onUseAsImg2Img(artifact)}
                            className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Download PNG"
                            onClick={() => onDownloadSingle(artifact, item.filename)}
                            className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    ) : item.status === 'processing' ? (
                      <div className="p-3 text-center space-y-2">
                        <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400 mx-auto" />
                        <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 tabular-nums">
                          Rendering #{String(item.globalNumber).padStart(3, '0')}...
                        </div>
                        <p className="text-[10px] text-zinc-500 dark:text-zinc-400 line-clamp-3">
                          {item.prompt}
                        </p>
                      </div>
                    ) : item.status === 'error' ? (
                      <div className="p-3 text-center space-y-2">
                        <AlertCircle className="w-5 h-5 text-red-500 mx-auto" />
                        <p className="text-[11px] text-red-600 dark:text-red-300 line-clamp-3">
                          {item.error || 'Generation error'}
                        </p>
                        {!isRunningWorkflow && (
                          <button
                            type="button"
                            onClick={() => onRunSingleItem(item)}
                            className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 w-full h-full flex flex-col justify-between">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                          <span>{item.aspectRatio}</span>
                          <span>
                            {item.width}×{item.height}
                          </span>
                        </div>
                        <div className="space-y-1.5 my-auto py-1">
                          {item.variationLabel && (
                            <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 leading-snug line-clamp-2">
                              {item.variationLabel}
                            </div>
                          )}
                          <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400 line-clamp-3">
                            {item.prompt}
                          </p>
                        </div>
                        {!isRunningWorkflow && (
                          <button
                            type="button"
                            data-testid={`wf-run-single-${item.globalNumber}`}
                            onClick={() => onRunSingleItem(item)}
                            className="w-full h-7 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] hover:border-blue-500/45 text-[10px] font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current text-blue-600 dark:text-blue-400" />
                            <span>Render Slot</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Top Number & Operation Badge */}
                    <div className="absolute top-2 left-2 flex items-center gap-1 pointer-events-none">
                      <span className="px-1.5 py-0.5 rounded bg-black/70 text-white font-mono text-[10px] font-semibold tabular-nums">
                        #{String(item.globalNumber).padStart(3, '0')}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-semibold uppercase ${
                          item.operation === 'edit'
                            ? 'bg-amber-500/85 text-black'
                            : 'bg-blue-600/85 text-white'
                        }`}
                      >
                        {item.operation === 'edit' ? 'Edit' : 'Gen'}
                      </span>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="p-2.5 border-t border-[#E2E2DF] dark:border-white/[0.06] space-y-0.5">
                    <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                      {item.stageTitle}
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                      {item.variationLabel || item.prompt}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Lightbox Preview Modal */}
        {activeLightboxItem && activeLightboxItem.outputArtifact && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Workflow image #${activeLightboxItem.globalNumber}`}
            className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
            onClick={() => setLightboxItemId(null)}
          >
            <div
              className="relative max-w-4xl w-full fv-surface rounded-2xl border border-white/10 overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6] truncate tabular-nums">
                    #{String(activeLightboxItem.globalNumber).padStart(3, '0')} ·{' '}
                    {activeLightboxItem.stageTitle}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {activeLightboxItem.prompt}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onDownloadSingle(
                        activeLightboxItem.outputArtifact!,
                        activeLightboxItem.filename
                      )
                    }
                    className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Close lightbox"
                    onClick={() => setLightboxItemId(null)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="relative bg-black flex items-center justify-center max-h-[75vh]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeLightboxItem.outputArtifact.dataUrl}
                  alt={activeLightboxItem.prompt}
                  className="max-h-[75vh] w-auto object-contain"
                />

                {activeLightboxIdx > 0 && (
                  <button
                    type="button"
                    aria-label="Previous generated image"
                    onClick={() => setLightboxItemId(lightboxItems[activeLightboxIdx - 1].id)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                {activeLightboxIdx < lightboxItems.length - 1 && (
                  <button
                    type="button"
                    aria-label="Next generated image"
                    onClick={() => setLightboxItemId(lightboxItems[activeLightboxIdx + 1].id)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }
);

AiWorkflowOutputStage.displayName = 'AiWorkflowOutputStage';
