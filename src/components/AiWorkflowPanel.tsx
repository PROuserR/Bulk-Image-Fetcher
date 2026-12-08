'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Layers,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AI_WORKFLOW_CONSISTENCY_OPTIONS,
  AI_WORKFLOW_TEMPLATES,
  type AiGalleryWorkflowPlan,
  type AiWorkflowAspectRatio,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowStageOperation,
  type AiWorkflowSummary,
  type AiWorkflowTemplate,
  clampWorkflowCount,
} from '../utils/aiWorkflowPlanner';

interface AiWorkflowPanelProps {
  briefPrompt: string;
  onBriefPromptChange: (value: string) => void;
  consistencyMode: AiWorkflowConsistencyMode;
  onConsistencyModeChange: (mode: AiWorkflowConsistencyMode) => void;
  referenceImageDataUrl: string;
  onReferenceImageChange: (dataUrl: string) => void;
  onPasteReferenceFromClipboard: () => void;
  plan: AiGalleryWorkflowPlan | null;
  summary: AiWorkflowSummary;
  isPlanning: boolean;
  planningStatus: string;
  isRunningWorkflow: boolean;
  workflowProgressText: string;
  workflowError: string | null;
  activeEngineLabel: string;
  anchorOutputDataUrl: string;
  onCompileWorkflow: () => void;
  onApplyTemplate: (template: AiWorkflowTemplate) => void;
  onUpdateStage: (stageId: string, patch: Partial<AiWorkflowStage>) => void;
  onAddStage: () => void;
  onRemoveStage: (stageId: string) => void;
  onRunWorkflow: () => void;
  onStopWorkflow: () => void;
  onResetWorkflowQueue: () => void;
  onRetryFailedWorkflow: () => void;
}

export const AiWorkflowPanel: React.FC<AiWorkflowPanelProps> = React.memo(
  ({
    briefPrompt,
    onBriefPromptChange,
    consistencyMode,
    onConsistencyModeChange,
    referenceImageDataUrl,
    onReferenceImageChange,
    onPasteReferenceFromClipboard,
    plan,
    summary,
    isPlanning,
    planningStatus,
    isRunningWorkflow,
    workflowProgressText,
    workflowError,
    activeEngineLabel,
    anchorOutputDataUrl,
    onCompileWorkflow,
    onApplyTemplate,
    onUpdateStage,
    onAddStage,
    onRemoveStage,
    onRunWorkflow,
    onStopWorkflow,
    onResetWorkflowQueue,
    onRetryFailedWorkflow,
  }) => {
    const refUploadInputRef = useRef<HTMLInputElement | null>(null);

    const handleFileUpload = (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onReferenceImageChange(reader.result);
        }
      };
      reader.readAsDataURL(file);
    };

    const showReferenceUploader =
      consistencyMode === 'reference-edit' || Boolean(referenceImageDataUrl);

    return (
      <div data-testid="ai-workflow-panel" className="space-y-4">
        {/* Quick Workflow Templates */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Workflow Starters
            </span>
            <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
              Up to 100 images
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AI_WORKFLOW_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                data-testid={`wf-template-${tpl.id}`}
                disabled={isRunningWorkflow || isPlanning}
                onClick={() => onApplyTemplate(tpl)}
                className="px-2.5 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/45 text-[11px] font-medium text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>{tpl.label}</span>
                <span className="ml-1.5 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                  {tpl.badge}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Natural-Language Workflow Brief */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="wf-brief-prompt"
              className="text-xs font-semibold text-[#111113] dark:text-zinc-200"
            >
              Describe Your Entire Gallery Workflow
            </label>
            {briefPrompt && !isRunningWorkflow && (
              <button
                type="button"
                onClick={() => onBriefPromptChange('')}
                className="text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <textarea
            id="wf-brief-prompt"
            data-testid="wf-brief-prompt"
            rows={4}
            disabled={isRunningWorkflow}
            value={briefPrompt}
            onChange={(e) => onBriefPromptChange(e.target.value)}
            placeholder="Example: Generate 50 images about a blonde woman character: first 10 images are illustration concepts, next 10 are front view studio portraits, next 10 are side profiles, and so on..."
            className="w-full p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs leading-relaxed text-[#111113] dark:text-[#F4F4F6] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y disabled:opacity-60"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="wf-compile-btn"
              disabled={isPlanning || isRunningWorkflow || !briefPrompt.trim()}
              onClick={onCompileWorkflow}
              className="flex-1 h-9 px-3 rounded-xl border border-blue-600/35 bg-blue-600/10 hover:bg-blue-600/15 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isPlanning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{planningStatus || 'Planning stages...'}</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{plan ? 'Re-Compile Workflow Stages' : 'Compile Workflow Plan'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Character / Reference Consistency Strategy */}
        <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
              Subject Consistency
            </span>
            <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              Engine: {activeEngineLabel}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Workflow Subject Consistency"
            className="grid grid-cols-3 gap-1"
          >
            {AI_WORKFLOW_CONSISTENCY_OPTIONS.map((opt) => {
              const active = consistencyMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`wf-consistency-${opt.id}`}
                  disabled={isRunningWorkflow}
                  onClick={() => onConsistencyModeChange(opt.id)}
                  title={opt.shortDesc}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold leading-tight text-center transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'border-blue-600 bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'border-[#E2E2DF] dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
            {AI_WORKFLOW_CONSISTENCY_OPTIONS.find((o) => o.id === consistencyMode)?.shortDesc}
          </p>

          {/* Optional or Required Reference Image Uploader */}
          {(showReferenceUploader || consistencyMode === 'chain-first-output') && (
            <div className="pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                  {consistencyMode === 'reference-edit'
                    ? 'Reference Photo (AI Edit Source)'
                    : 'Optional Anchor Photo (Seed #1)'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isRunningWorkflow}
                    onClick={onPasteReferenceFromClipboard}
                    className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Paste</span>
                  </button>
                  {referenceImageDataUrl && !isRunningWorkflow && (
                    <button
                      type="button"
                      onClick={() => onReferenceImageChange('')}
                      className="text-[11px] text-zinc-500 hover:text-red-500 font-medium cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <input
                ref={refUploadInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = '';
                }}
              />

              {referenceImageDataUrl ? (
                <div className="flex items-center gap-2.5 p-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={referenceImageDataUrl}
                    alt="Workflow reference subject"
                    className="w-11 h-11 rounded-md object-cover shrink-0 border border-[#E2E2DF] dark:border-white/[0.08]"
                  />
                  <span className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-snug">
                    {consistencyMode === 'reference-edit'
                      ? 'Attached as AI Edit anchor for all workflow items.'
                      : 'Image #1 will start from this photo and pass its output forward.'}
                  </span>
                </div>
              ) : consistencyMode === 'chain-first-output' && anchorOutputDataUrl ? (
                <div className="flex items-center gap-2.5 p-2 rounded-lg bg-emerald-500/8 border border-emerald-500/25">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={anchorOutputDataUrl}
                    alt="Locked Image #1 anchor"
                    className="w-11 h-11 rounded-md object-cover shrink-0"
                  />
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-snug">
                    Generated Image #1 locked as character reference for subsequent shots.
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isRunningWorkflow}
                  onClick={() => refUploadInputRef.current?.click()}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-zinc-300 dark:border-white/[0.15] hover:border-blue-500/50 text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Reference Image (optional)</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Editable Compiled Stage Pipeline */}
        {plan && (
          <div data-testid="wf-stages-editor" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200">
                  Workflow Stages
                </span>
                <span
                  data-testid="wf-total-badge"
                  className="px-1.5 py-0.5 rounded bg-blue-600/12 text-blue-700 dark:text-blue-300 font-mono text-[10px] font-bold tabular-nums"
                >
                  {summary.total} images
                </span>
              </div>

              {!isRunningWorkflow && (
                <button
                  type="button"
                  data-testid="wf-add-stage-btn"
                  onClick={onAddStage}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Stage</span>
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
              {plan.stages.map((stage, stageIdx) => (
                <div
                  key={stage.id}
                  data-testid={`wf-stage-card-${stageIdx}`}
                  className="p-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] space-y-2"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400 shrink-0 tabular-nums">
                      #{String(stageIdx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      aria-label={`Stage ${stageIdx + 1} title`}
                      disabled={isRunningWorkflow}
                      value={stage.title}
                      onChange={(e) => onUpdateStage(stage.id, { title: e.target.value })}
                      className="flex-1 min-w-0 h-7 px-2 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        aria-label={`Stage ${stageIdx + 1} count`}
                        min={1}
                        max={100}
                        disabled={isRunningWorkflow}
                        value={stage.count}
                        onChange={(e) =>
                          onUpdateStage(stage.id, {
                            count: clampWorkflowCount(Number(e.target.value)),
                          })
                        }
                        className="w-12 h-7 px-1.5 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs tabular-nums text-center text-[#111113] dark:text-[#F4F4F6]"
                      />
                      <span className="text-[10px] text-zinc-400">img</span>
                    </div>
                    {plan.stages.length > 1 && !isRunningWorkflow && (
                      <button
                        type="button"
                        aria-label={`Remove stage ${stage.title}`}
                        onClick={() => onRemoveStage(stage.id)}
                        className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={`Stage ${stageIdx + 1} operation`}
                      disabled={isRunningWorkflow}
                      value={stage.operation}
                      onChange={(e) =>
                        onUpdateStage(stage.id, {
                          operation: e.target.value as AiWorkflowStageOperation,
                        })
                      }
                      className="h-7 px-2 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-[#111113] dark:text-[#F4F4F6]"
                    >
                      <option value="generate">Generate (Text to Image)</option>
                      <option value="edit">Edit (Anchor / Reference)</option>
                    </select>

                    <select
                      aria-label={`Stage ${stageIdx + 1} aspect ratio`}
                      disabled={isRunningWorkflow}
                      value={stage.aspectRatio}
                      onChange={(e) =>
                        onUpdateStage(stage.id, {
                          aspectRatio: e.target.value as AiWorkflowAspectRatio,
                        })
                      }
                      className="h-7 px-2 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6]"
                    >
                      <option value="3:4">3:4 Portrait</option>
                      <option value="1:1">1:1 Square</option>
                      <option value="4:3">4:3 Editorial</option>
                      <option value="16:9">16:9 Wide</option>
                      <option value="9:16">9:16 Vertical</option>
                    </select>
                  </div>

                  <textarea
                    rows={2}
                    aria-label={`Stage ${stageIdx + 1} prompt template`}
                    disabled={isRunningWorkflow}
                    value={stage.promptTemplate}
                    onChange={(e) => onUpdateStage(stage.id, { promptTemplate: e.target.value })}
                    className="w-full p-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] leading-snug text-[#111113] dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-blue-600 resize-y"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error Feedback */}
        {workflowError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{workflowError}</span>
          </div>
        )}

        {/* Execution Controls */}
        <div className="pt-1 space-y-2">
          {isRunningWorkflow ? (
            <div className="space-y-2">
              <button
                type="button"
                data-testid="wf-stop-btn"
                onClick={onStopWorkflow}
                className="w-full h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span className="tabular-nums">
                  Pause Workflow ({Math.min(summary.total, summary.done + summary.error + 1)}/{summary.total})
                </span>
              </button>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">{workflowProgressText || 'Running workflow...'}</span>
                  <span className="font-mono tabular-nums">{summary.completedPercent}%</span>
                </div>
                <progress
                  max={100}
                  value={Math.max(4, summary.completedPercent)}
                  aria-label="Workflow completion progress"
                  className="w-full h-1.5 rounded-full overflow-hidden accent-blue-600 [&::-webkit-progress-bar]:bg-[#EEEEEC] dark:[&::-webkit-progress-bar]:bg-white/[0.08] [&::-webkit-progress-value]:bg-blue-600"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                data-testid="wf-run-btn"
                disabled={isPlanning || !plan || summary.total === 0}
                onClick={onRunWorkflow}
                className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {summary.done > 0 && summary.pending > 0 ? (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span className="tabular-nums">
                      Resume Workflow ({summary.pending} Remaining)
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span className="tabular-nums">
                      {summary.done === summary.total && summary.total > 0
                        ? `Re-Run Entire Gallery (${summary.total} Images)`
                        : `Generate Workflow Gallery (${summary.total} Images)`}
                    </span>
                  </>
                )}
              </button>

              {(summary.done > 0 || summary.error > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {summary.error > 0 && (
                    <button
                      type="button"
                      onClick={onRetryFailedWorkflow}
                      className="flex-1 h-8 px-3 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry Failed ({summary.error})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onResetWorkflowQueue}
                    className="h-8 px-3 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-red-500/40 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset Outputs</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

AiWorkflowPanel.displayName = 'AiWorkflowPanel';
