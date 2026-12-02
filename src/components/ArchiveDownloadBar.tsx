'use client';

import React from 'react';
import {
  FileArchive,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Pause,
  PauseCircle,
  Play,
  X,
  ShieldCheck,
  FileDown,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import type { ArchiveDownloadProgress } from '../utils/archiveDownloader';
import { formatBytes } from '../utils/progressiveDownloader';
import { formatShortSha256 } from '../utils/checksumUtils';

interface ArchiveDownloadBarProps {
  progress: ArchiveDownloadProgress | null;
  onPause?: () => void;
  onResume?: () => void;
  onCancel?: () => void;
  onDismiss?: () => void;
  onRetryMissing?: () => void;
  onDownloadChecksum?: () => void;
  onOpenChecksumVerifier?: () => void;
  compact?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  className?: string;
}

const STAGE_LABEL: Record<ArchiveDownloadProgress['stage'], string> = {
  connecting: 'Connecting',
  fetching: 'Fetching Images',
  compressing: 'Packaging Lossless Archive',
  downloading: 'Downloading File',
  verifying: 'Verifying Files',
  paused: 'Paused',
  complete: 'Completed',
  cancelled: 'Cancelled',
  error: 'Failed',
};

/**
 * Live progress HUD for `.ZIP` archive builds and HTTP Range downloads,
 * supporting Pause, Resume, Cancel, pre-finish verification status, Retry Missing, and Dismiss controls.
 */
export const ArchiveDownloadBar: React.FC<ArchiveDownloadBarProps> = ({
  progress,
  onPause,
  onResume,
  onCancel,
  onDismiss,
  onRetryMissing,
  onDownloadChecksum,
  onOpenChecksumVerifier,
  compact = false,
  isCollapsed = false,
  onToggleCollapse,
  className = '',
}) => {
  const [copiedSha, setCopiedSha] = React.useState(false);
  const [showMissingDetails, setShowMissingDetails] = React.useState(false);
  if (!progress) return null;

  const {
    format,
    filename,
    stage,
    percent,
    fetchedImages,
    validImages,
    verifiedImages,
    totalImages,
    bytesLoaded,
    bytesTotal,
    message,
    isRunning,
    isFallback,
    archiveSha256,
    checksumEntries,
    skippedCount,
    failedItems,
    reusedFromCacheCount,
  } = progress;

  const hasSkipped = (skippedCount ?? 0) > 0;
  const isSuccess = stage === 'complete';
  const isError = stage === 'error';
  const isPaused = stage === 'paused' || Boolean(progress.isPaused);
  const isCancelled = stage === 'cancelled';
  const verifiedDisplayCount = verifiedImages ?? validImages;

  const barColor = isError
    ? 'bg-rose-600'
    : isPaused || isCancelled || (isSuccess && hasSkipped)
      ? 'bg-amber-500'
      : isSuccess
        ? 'bg-emerald-600'
        : 'bg-blue-600';

  return (
    <section
      aria-label="Compressed archive download progress"
      data-testid="archive-download-bar"
      className={`bg-white/95 dark:bg-[#0E121B]/95 backdrop-blur-md rounded-xl border border-[#DCE1EB] dark:border-white/[0.12] transition-colors ${
        compact ? 'p-3' : 'p-4'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {isRunning ? (
            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
          ) : isPaused ? (
            <PauseCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : isSuccess && !hasSkipped ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                isError ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
              }`}
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap text-xs sm:text-sm font-medium text-zinc-950 dark:text-zinc-50">
              <span className="inline-flex items-center gap-1 font-semibold">
                <FileArchive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>.{format.toUpperCase()} Archive</span>
              </span>

              <span className="text-zinc-300 dark:text-zinc-700">·</span>

              <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 truncate max-w-[180px] sm:max-w-[240px]" title={filename}>
                {filename}
              </span>

              <span className="text-zinc-300 dark:text-zinc-700">·</span>

              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  isError
                    ? 'text-rose-600 dark:text-rose-400'
                    : isPaused || isCancelled || (isSuccess && hasSkipped)
                      ? 'text-amber-600 dark:text-amber-400'
                      : isSuccess
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-blue-600 dark:text-blue-400'
                }`}
              >
                {STAGE_LABEL[stage]}
              </span>

              {isFallback && (
                <>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    Browser fallback
                  </span>
                </>
              )}
            </div>

            {!isCollapsed && (
              <div className="flex items-center gap-2 flex-wrap text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
                <span className="truncate">{message}</span>
                {totalImages > 0 && stage === 'fetching' && (
                  <span>
                    ({fetchedImages}/{totalImages})
                  </span>
                )}
                {isSuccess && totalImages > 0 && (
                  <span
                    className={
                      hasSkipped
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    }
                  >
                    · {verifiedDisplayCount}/{totalImages}{' '}
                    {hasSkipped ? `verified · ${skippedCount} missing` : 'lossless verified'}
                  </span>
                )}
                {(reusedFromCacheCount ?? 0) > 0 && (
                  <span className="text-blue-600 dark:text-blue-400 font-semibold">
                    · {reusedFromCacheCount} cached
                  </span>
                )}
                {isSuccess && archiveSha256 && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(archiveSha256).then(() => {
                        setCopiedSha(true);
                        setTimeout(() => setCopiedSha(false), 1600);
                      });
                    }}
                    title={`Copy full SHA-256: ${archiveSha256}`}
                    className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                  >
                    <span>SHA-256: {formatShortSha256(archiveSha256)}</span>
                    {copiedSha ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                )}
                {bytesLoaded > 0 && (stage === 'downloading' || stage === 'paused') && bytesTotal && bytesTotal > 0 && (
                  <span>
                    ({formatBytes(bytesLoaded)} / {formatBytes(bytesTotal)})
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'w-full justify-between pt-0.5' : 'shrink-0'}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid="archive-download-percentage"
              className={`font-mono tabular-nums font-bold mr-1 ${
                compact ? 'text-sm' : 'text-base sm:text-lg'
              } ${
                isError
                  ? 'text-rose-600 dark:text-rose-400'
                  : isPaused || isCancelled || (isSuccess && hasSkipped)
                    ? 'text-amber-600 dark:text-amber-400'
                    : isSuccess
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-blue-600 dark:text-blue-400'
              }`}
            >
              {percent}%
            </span>

            {isRunning ? (
              <>
                {onPause && stage !== 'verifying' && (
                  <button
                    type="button"
                    data-testid="archive-pause-btn"
                    onClick={onPause}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause</span>
                  </button>
                )}
                {onCancel && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </>
            ) : (
              <>
                {isPaused && onResume && (
                  <button
                    type="button"
                    data-testid="archive-resume-btn"
                    onClick={onResume}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Resume</span>
                  </button>
                )}
                {isSuccess && hasSkipped && onRetryMissing && (
                  <button
                    type="button"
                    data-testid="archive-retry-missing-btn"
                    onClick={onRetryMissing}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer tabular-nums"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Missing ({skippedCount})</span>
                  </button>
                )}
                {isSuccess && hasSkipped && (failedItems?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowMissingDetails((prev) => !prev)}
                    aria-expanded={showMissingDetails}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 rounded-lg text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Details</span>
                    {showMissingDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                {isSuccess && (archiveSha256 || (checksumEntries?.length ?? 0) > 0) && onDownloadChecksum && (
                  <button
                    type="button"
                    data-testid="archive-download-checksum-btn"
                    onClick={onDownloadChecksum}
                    title={`Download ${filename}.sha256 verification file`}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>.sha256</span>
                  </button>
                )}
                {isSuccess && onOpenChecksumVerifier && (
                  <button
                    type="button"
                    data-testid="archive-verify-checksum-btn"
                    onClick={onOpenChecksumVerifier}
                    title="Inspect SHA-256 manifest or verify local files"
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verify Files</span>
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1 ml-auto shrink-0">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={isCollapsed ? 'Expand archive download details' : 'Minimize archive download details'}
                title={isCollapsed ? 'Expand details' : 'Minimize'}
                className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {isCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            )}
            {!isRunning && onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label={isPaused ? 'Discard paused archive download' : 'Dismiss compressed archive progress'}
                title={isPaused ? 'Discard paused download' : 'Dismiss'}
                className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Linear Progress Track */}
      <div
        role="progressbar"
        aria-label="Compressed archive download percentage"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`${isCollapsed ? 'mt-2' : 'mt-2.5'} w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden`}
      >
        <div
          className={`h-full transition-all duration-150 ${barColor}`}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>

      {/* Expandable Missing Archive Items List */}
      {!isCollapsed && showMissingDetails && (failedItems?.length ?? 0) > 0 && (
        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/70 max-h-40 overflow-y-auto">
          {failedItems!.map((item) => (
            <div
              key={`${item.id}-${item.filename}`}
              className="flex items-center justify-between gap-2 text-[11px] py-1.5"
            >
              <div className="min-w-0 flex items-center gap-2">
                <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200 truncate max-w-[180px]">
                  {item.filename}
                </span>
                <span className="text-amber-700 dark:text-amber-400 truncate">{item.reason}</span>
              </div>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline shrink-0 font-medium"
              >
                <span>Open URL</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
