'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type {
  NotificationItem,
  NotificationVariant,
} from '../utils/notificationLogic';
import type { ArchiveDownloadProgress } from '../utils/archiveDownloader';
import type { ProgressiveDownloadProgress } from '../utils/progressiveDownloader';
import { ArchiveDownloadBar } from './ArchiveDownloadBar';
import { ProgressiveDownloadBar } from './ProgressiveDownloadBar';

interface NotificationDockProps {
  notifications: NotificationItem[];
  onDismissNotification: (id: string) => void;
  onClearAllNotifications?: () => void;
  archiveProgress: ArchiveDownloadProgress | null;
  onPauseArchiveDownload?: () => void;
  onResumeArchiveDownload?: () => void;
  onCancelArchiveDownload?: () => void;
  onDismissArchiveDownload?: () => void;
  onRetryMissingArchive?: () => void;
  onDownloadArchiveChecksum?: () => void;
  onOpenArchiveChecksumVerifier?: () => void;
  progressiveState: ProgressiveDownloadProgress | null;
  progressiveModeLabel?: string;
  onPauseDirectSave?: () => void;
  onResumeDirectSave?: () => void;
  onCancelDirectSave?: () => void;
  onRetryFailedDirectSave?: () => void;
  onDownloadDirectChecksum?: () => void;
  onOpenDirectChecksumVerifier?: () => void;
  onDismissDirectSave?: () => void;
}

const VARIANT_META: Record<
  NotificationVariant,
  {
    icon: React.FC<{ className?: string }>;
    iconClass: string;
    titleClass: string;
    barClass: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    titleClass: 'text-emerald-800 dark:text-emerald-300',
    barClass: 'bg-emerald-500/80',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-amber-600 dark:text-amber-400',
    titleClass: 'text-amber-800 dark:text-amber-300',
    barClass: 'bg-amber-500/80',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-rose-600 dark:text-rose-400',
    titleClass: 'text-rose-800 dark:text-rose-300',
    barClass: 'bg-rose-500/80',
  },
  info: {
    icon: Info,
    iconClass: 'text-blue-600 dark:text-blue-400',
    titleClass: 'text-blue-800 dark:text-blue-300',
    barClass: 'bg-blue-500/80',
  },
};

interface ToastCardProps {
  item: NotificationItem;
  onDismiss: (id: string) => void;
}

const ToastCard: React.FC<ToastCardProps> = ({ item, onDismiss }) => {
  const [isPaused, setIsPaused] = useState(false);
  const [progressFraction, setProgressFraction] = useState(1);
  const [remainingMs, setRemainingMs] = useState(item.durationMs);
  const remainingRef = useRef<number>(item.durationMs);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    remainingRef.current = item.durationMs;
    startedAtRef.current = Date.now();
    setRemainingMs(item.durationMs);
    setProgressFraction(1);
  }, [item.id, item.createdAt, item.durationMs]);

  useEffect(() => {
    if (item.sticky || item.durationMs <= 0 || isPaused) {
      return;
    }

    startedAtRef.current = Date.now();
    const waitMs = Math.max(250, remainingRef.current);
    const timer = setTimeout(() => {
      onDismiss(item.id);
    }, waitMs);

    return () => {
      clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      const nextRemaining = Math.max(0, remainingRef.current - elapsed);
      remainingRef.current = nextRemaining;
    };
  }, [item.id, item.sticky, item.durationMs, item.createdAt, isPaused, onDismiss]);

  const handlePause = () => {
    const elapsed = Date.now() - startedAtRef.current;
    const nextRemaining = Math.max(0, remainingRef.current - elapsed);
    remainingRef.current = nextRemaining;
    setRemainingMs(nextRemaining);
    if (item.durationMs > 0) {
      setProgressFraction(Math.max(0, Math.min(1, nextRemaining / item.durationMs)));
    }
    setIsPaused(true);
  };

  const handleResume = () => {
    setRemainingMs(remainingRef.current);
    if (item.durationMs > 0) {
      setProgressFraction(Math.max(0, Math.min(1, remainingRef.current / item.durationMs)));
    }
    setIsPaused(false);
  };

  const meta = VARIANT_META[item.variant];
  const Icon = meta.icon;

  return (
    <motion.div
      layout
      role={item.variant === 'error' || item.variant === 'warning' ? 'alert' : 'status'}
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      onMouseEnter={handlePause}
      onMouseLeave={handleResume}
      onFocusCapture={handlePause}
      onBlurCapture={handleResume}
      data-testid={`toast-${item.variant}`}
      className="pointer-events-auto relative overflow-hidden fv-glass rounded-xl px-3.5 py-3 text-xs sm:text-[13px] text-[#111113] dark:text-[#F4F4F6]"
    >
      <div className="flex items-start gap-2.5">
        <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${meta.iconClass}`} />

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className={`text-[11px] font-semibold tracking-tight ${meta.titleClass}`}>
              {item.title}
            </span>
            {item.count > 1 && (
              <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                ×{item.count}
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 break-words">
            {item.message}
          </p>
          {item.actions && item.actions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
              {item.actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    action.onClick();
                    onDismiss(item.id);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    action.variant === 'primary'
                      ? 'bg-blue-600 hover:bg-blue-700 text-white'
                      : 'bg-[#EEEEEC] dark:bg-white/[0.08] hover:bg-zinc-200 dark:hover:bg-white/[0.14] text-[#111113] dark:text-zinc-100 border border-[#E2E2DF] dark:border-white/[0.1]'
                  }`}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label={`Dismiss ${item.title} notification`}
          title="Dismiss"
          className="p-1 -mr-1 -mt-0.5 rounded-lg text-slate-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {!item.sticky && item.durationMs > 0 && (
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-[2px] bg-slate-200/70 dark:bg-white/[0.06]"
        >
          <motion.div
            key={`${item.id}-${item.createdAt}-${isPaused ? 'paused' : 'running'}`}
            initial={{ scaleX: progressFraction }}
            animate={{
              scaleX: isPaused ? progressFraction : 0,
            }}
            transition={{
              duration: isPaused ? 0 : Math.max(0.25, remainingMs / 1000),
              ease: 'linear',
            }}
            style={{ transformOrigin: 'left center' }}
            className={`h-full w-full ${meta.barClass}`}
          />
        </div>
      )}
    </motion.div>
  );
};

/**
 * Fixed floating corner dock for workspace notifications and active/resumable downloads.
 * Keeps `<main>` completely immune to vertical layout shift whenever messages or progress bars appear.
 */
export const NotificationDock: React.FC<NotificationDockProps> = ({
  notifications,
  onDismissNotification,
  onClearAllNotifications,
  archiveProgress,
  onPauseArchiveDownload,
  onResumeArchiveDownload,
  onCancelArchiveDownload,
  onDismissArchiveDownload,
  onRetryMissingArchive,
  onDownloadArchiveChecksum,
  onOpenArchiveChecksumVerifier,
  progressiveState,
  progressiveModeLabel,
  onPauseDirectSave,
  onResumeDirectSave,
  onCancelDirectSave,
  onRetryFailedDirectSave,
  onDownloadDirectChecksum,
  onOpenDirectChecksumVerifier,
  onDismissDirectSave,
}) => {
  const [isArchiveCollapsed, setIsArchiveCollapsed] = useState(false);
  const [isDirectCollapsed, setIsDirectCollapsed] = useState(false);

  const hasContent =
    notifications.length > 0 || Boolean(archiveProgress) || Boolean(progressiveState);

  if (!hasContent) return null;

  return (
    <aside
      aria-label="Workspace notifications and transfers"
      aria-live="polite"
      data-testid="notification-dock"
      className="fixed bottom-[4.75rem] right-2.5 left-2.5 sm:left-auto sm:bottom-20 sm:right-5 sm:w-[456px] z-[45] pointer-events-none flex flex-col gap-2.5 max-h-[72vh] overflow-y-auto p-1.5"
    >
      {/* Stack Clear Utility when 2+ toasts accumulate */}
      {notifications.length >= 2 && onClearAllNotifications && (
        <div className="flex justify-end pointer-events-none">
          <button
            type="button"
            onClick={onClearAllNotifications}
            className="pointer-events-auto px-2.5 py-1 rounded-lg fv-glass text-[11px] font-medium text-[#64646D] dark:text-slate-300 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
          >
            Clear all ({notifications.length})
          </button>
        </div>
      )}

      {/* Floating Download Progress Cards (zero document push + persists across studios) */}
      <AnimatePresence mode="popLayout">
        {archiveProgress && (
          <motion.div
            key="dock-archive-progress"
            layout
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto"
          >
            <ArchiveDownloadBar
              compact
              isCollapsed={isArchiveCollapsed}
              onToggleCollapse={() => setIsArchiveCollapsed((c) => !c)}
              className="shadow-xl"
              progress={archiveProgress}
              onPause={onPauseArchiveDownload}
              onResume={onResumeArchiveDownload}
              onCancel={onCancelArchiveDownload}
              onDismiss={onDismissArchiveDownload}
              onRetryMissing={onRetryMissingArchive}
              onDownloadChecksum={onDownloadArchiveChecksum}
              onOpenChecksumVerifier={onOpenArchiveChecksumVerifier}
            />
          </motion.div>
        )}

        {progressiveState && onCancelDirectSave && onRetryFailedDirectSave && onDismissDirectSave && (
          <motion.div
            key="dock-progressive-progress"
            layout
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto"
          >
            <ProgressiveDownloadBar
              compact
              isCollapsed={isDirectCollapsed}
              onToggleCollapse={() => setIsDirectCollapsed((c) => !c)}
              className="shadow-xl"
              progress={progressiveState}
              modeLabel={progressiveModeLabel}
              onPause={onPauseDirectSave}
              onResume={onResumeDirectSave}
              onCancel={onCancelDirectSave}
              onRetryFailed={onRetryFailedDirectSave}
              onDownloadChecksum={onDownloadDirectChecksum}
              onOpenChecksumVerifier={onOpenDirectChecksumVerifier}
              onDismiss={onDismissDirectSave}
            />
          </motion.div>
        )}

        {notifications.map((item) => (
          <ToastCard
            key={item.id}
            item={item}
            onDismiss={onDismissNotification}
          />
        ))}
      </AnimatePresence>
    </aside>
  );
};
