import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearNotificationsByVariant,
  dismissNotification,
  enqueueNotification,
  inferNotificationVariant,
  NotificationItem,
} from './notificationLogic';

test('inferNotificationVariant classifies success, warning, error, and info messages', () => {
  assert.equal(inferNotificationVariant('Loaded 10 sample images across 2 subfolders.'), 'success');
  assert.equal(inferNotificationVariant('Staged 4 image(s) in Working Tray.'), 'success');
  assert.equal(inferNotificationVariant('ZIP archive download cancelled.'), 'warning');
  assert.equal(inferNotificationVariant('Could not open folder picker: Permission denied.'), 'error');
  assert.equal(inferNotificationVariant('Batch download failed: HTTP 500'), 'error');
  assert.equal(inferNotificationVariant('Scanning directory metadata...'), 'info');
});

test('enqueueNotification deduplicates matching messages and bumps repeat count', () => {
  let queue: NotificationItem[] = [];
  queue = enqueueNotification(queue, 'Staged 2 image(s) in Working Tray.', 1000);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 1);
  assert.equal(queue[0].variant, 'success');
  assert.equal(queue[0].sticky, false);

  queue = enqueueNotification(queue, 'Staged 2 image(s) in Working Tray.', 2500);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 2);
  assert.equal(queue[0].createdAt, 2500);
});

test('enqueueNotification caps visible stack size and keeps errors sticky by default', () => {
  let queue: NotificationItem[] = [];
  queue = enqueueNotification(queue, 'Loaded 1', 100, 3);
  queue = enqueueNotification(queue, 'Loaded 2', 200, 3);
  queue = enqueueNotification(queue, 'Loaded 3', 300, 3);
  queue = enqueueNotification(queue, { variant: 'error', message: 'Network timeout' }, 400, 3);

  assert.equal(queue.length, 3);
  assert.equal(queue[0].message, 'Loaded 2');
  assert.equal(queue[2].message, 'Network timeout');
  assert.equal(queue[2].sticky, true);
  assert.equal(queue[2].durationMs, 0);
});

test('dismissNotification and clearNotificationsByVariant remove targeted items', () => {
  let queue: NotificationItem[] = [];
  queue = enqueueNotification(queue, 'Saved archive', 100);
  queue = enqueueNotification(queue, { variant: 'error', message: 'Failed fetch' }, 200);
  queue = enqueueNotification(queue, { variant: 'warning', message: 'Geo-blocked host' }, 300);

  const firstId = queue[0].id;
  queue = dismissNotification(queue, firstId);
  assert.equal(queue.length, 2);

  queue = clearNotificationsByVariant(queue, 'error');
  assert.equal(queue.length, 1);
  assert.equal(queue[0].variant, 'warning');
});

test('enqueueNotification preserves optional action chips for smart studio handoffs', () => {
  let called = false;
  const queue = enqueueNotification([], {
    variant: 'success',
    message: 'Extracted 12 images',
    actions: [
      {
        id: 'to-editor',
        label: 'Photo Editor',
        variant: 'primary',
        onClick: () => {
          called = true;
        },
      },
    ],
  });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].actions?.length, 1);
  assert.equal(queue[0].actions?.[0].label, 'Photo Editor');
  queue[0].actions?.[0].onClick();
  assert.equal(called, true);
});

