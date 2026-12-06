/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type NotificationVariant = 'success' | 'error' | 'warning' | 'info';

export interface NotificationAction {
  id: string;
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'default';
}

export interface NotificationInput {
  message: string;
  variant?: NotificationVariant;
  title?: string;
  durationMs?: number;
  sticky?: boolean;
  actions?: NotificationAction[];
}

export interface NotificationItem {
  id: string;
  variant: NotificationVariant;
  title: string;
  message: string;
  createdAt: number;
  durationMs: number;
  sticky: boolean;
  count: number;
  actions?: NotificationAction[];
}

export const MAX_VISIBLE_NOTIFICATIONS = 4;

export const DEFAULT_DURATION_MS: Record<NotificationVariant, number> = {
  success: 4200,
  info: 4200,
  warning: 6500,
  error: 0,
};

export const DEFAULT_VARIANT_TITLES: Record<NotificationVariant, string> = {
  success: 'Completed',
  info: 'Notice',
  warning: 'Warning',
  error: 'Error',
};

/**
 * Infers a semantic notification variant from plain-text studio messages when an
 * explicit variant isn't provided by `onNotify(message)`.
 */
export function inferNotificationVariant(message: string): NotificationVariant {
  const lower = message.trim().toLowerCase();
  if (!lower) return 'info';

  if (
    /\b(failed|error|rejected|could not|unable to|exception|crash|denied)\b/.test(lower)
  ) {
    return 'error';
  }

  if (
    /\b(cancelled|canceled|paused|blocked|missing|warning|expired|skipped|no additional|no matching)\b/.test(
      lower
    )
  ) {
    return 'warning';
  }

  if (
    /\b(loaded|saved|downloaded|exported|copied|staged|resolved|completed|verified|cleared|applied|generated|extracted|finished)\b/.test(
      lower
    )
  ) {
    return 'success';
  }

  return 'info';
}

let notificationSeq = 0;

function nextNotificationId(now: number): string {
  notificationSeq = (notificationSeq + 1) % 100000;
  return `notif-${now}-${notificationSeq}`;
}

/**
 * Enqueues a floating toast notification without disturbing document layout.
 * Identical consecutive or existing messages refresh and increment a repeat counter
 * instead of flooding the stack, and the stack stays capped at `maxItems`.
 */
export function enqueueNotification(
  queue: NotificationItem[],
  input: NotificationInput | string,
  now: number = Date.now(),
  maxItems: number = MAX_VISIBLE_NOTIFICATIONS
): NotificationItem[] {
  const normalized: NotificationInput =
    typeof input === 'string' ? { message: input } : input;

  const trimmedMessage = normalized.message.trim();
  if (!trimmedMessage) return queue;

  const variant: NotificationVariant =
    normalized.variant ?? inferNotificationVariant(trimmedMessage);
  const title = normalized.title?.trim() || DEFAULT_VARIANT_TITLES[variant];
  const durationMs =
    typeof normalized.durationMs === 'number'
      ? Math.max(0, normalized.durationMs)
      : DEFAULT_DURATION_MS[variant];
  const sticky =
    typeof normalized.sticky === 'boolean'
      ? normalized.sticky
      : durationMs === 0;

  const existingIndex = queue.findIndex(
    (item) => item.variant === variant && item.message === trimmedMessage
  );

  if (existingIndex !== -1) {
    const existing = queue[existingIndex];
    const updated: NotificationItem = {
      ...existing,
      title,
      createdAt: now,
      durationMs,
      sticky,
      count: existing.count + 1,
      actions: normalized.actions ?? existing.actions,
    };
    const withoutExisting = queue.filter((_, idx) => idx !== existingIndex);
    return [...withoutExisting, updated].slice(-maxItems);
  }

  const nextItem: NotificationItem = {
    id: nextNotificationId(now),
    variant,
    title,
    message: trimmedMessage,
    createdAt: now,
    durationMs,
    sticky,
    count: 1,
    actions: normalized.actions,
  };

  return [...queue, nextItem].slice(-maxItems);
}

/**
 * Removes a single notification by ID.
 */
export function dismissNotification(
  queue: NotificationItem[],
  id: string
): NotificationItem[] {
  return queue.filter((item) => item.id !== id);
}

/**
 * Removes all notifications of a specific semantic variant (e.g., clearing prior errors before retry).
 */
export function clearNotificationsByVariant(
  queue: NotificationItem[],
  variant: NotificationVariant
): NotificationItem[] {
  return queue.filter((item) => item.variant !== variant);
}
