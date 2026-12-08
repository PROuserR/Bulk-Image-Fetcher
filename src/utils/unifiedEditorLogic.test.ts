import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNIFIED_EDITOR_TOOLS,
  WORKSPACE_TABS,
  SIDEBAR_PARTITION_GROUPS,
  WORKSPACE_SIDEBAR_GROUP_BY_TAB,
  resolveWorkspaceTabFromUrlParam,
  isMarkupEditorTool,
  mapUnifiedToolToEditorMode,
  mapEditorModeToUnifiedTool,
  mergeEditorPhotoQueues,
} from './unifiedEditorLogic';
import type { ScrapedImage } from './scraperLogic';

function makeImage(id: string, filename: string, url: string): ScrapedImage {
  return {
    id,
    filename,
    fullUrl: url,
    thumbnailUrl: url,
    format: 'jpg',
    width: 1200,
    height: 800,
    isUnshrunk: true,
    unshrinkMethod: 'Test',
    resolutionTier: 'hd',
    altText: filename,
  };
}

test('UNIFIED_EDITOR_TOOLS exposes all 7 gallery editing tools in order', () => {
  assert.deepEqual(
    UNIFIED_EDITOR_TOOLS.map((t) => t.id),
    ['rotate', 'paint', 'text', 'stickers', 'crop', 'filters', 'convert']
  );
});

test('resolveWorkspaceTabFromUrlParam routes ?tab=crop, ?tab=filters, and ?tab=convert into unified editor', () => {
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('crop'), {
    tab: 'editor',
    editorTool: 'crop',
  });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('filters'), {
    tab: 'editor',
    editorTool: 'filters',
  });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('convert'), {
    tab: 'editor',
    editorTool: 'convert',
  });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('gemma'), {
    tab: 'scraper',
    openAssistant: true,
  });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('assistant'), {
    tab: 'scraper',
    openAssistant: true,
  });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('editor'), { tab: 'editor' });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('gallery'), { tab: 'gallery' });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('smb'), { tab: 'smb' });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('settings'), { tab: 'settings' });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam('unknown'), { tab: 'scraper' });
  assert.deepEqual(resolveWorkspaceTabFromUrlParam(null), { tab: 'scraper' });
});

test('isMarkupEditorTool and mode mapping helpers align markup tools cleanly', () => {
  assert.equal(isMarkupEditorTool('rotate'), true);
  assert.equal(isMarkupEditorTool('paint'), true);
  assert.equal(isMarkupEditorTool('text'), true);
  assert.equal(isMarkupEditorTool('stickers'), true);
  assert.equal(isMarkupEditorTool('crop'), false);
  assert.equal(isMarkupEditorTool('filters'), false);
  assert.equal(isMarkupEditorTool('convert'), false);

  assert.equal(mapUnifiedToolToEditorMode('rotate'), 'select');
  assert.equal(mapUnifiedToolToEditorMode('paint'), 'brush');
  assert.equal(mapUnifiedToolToEditorMode('text'), 'text');
  assert.equal(mapUnifiedToolToEditorMode('stickers'), 'sticker');

  assert.equal(mapEditorModeToUnifiedTool('brush'), 'paint');
  assert.equal(mapEditorModeToUnifiedTool('eraser'), 'paint');
  assert.equal(mapEditorModeToUnifiedTool('text'), 'text');
  assert.equal(mapEditorModeToUnifiedTool('sticker'), 'stickers');
  assert.equal(mapEditorModeToUnifiedTool('select', 'crop'), 'rotate');
});

test('mergeEditorPhotoQueues deduplicates by fullUrl + filename without mutating inputs', () => {
  const a = makeImage('1', 'one.jpg', 'https://example.com/1.jpg');
  const b = makeImage('2', 'two.jpg', 'https://example.com/2.jpg');
  const aDup = makeImage('99', 'one.jpg', 'https://example.com/1.jpg');
  const merged = mergeEditorPhotoQueues([a], [aDup, b]);
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((m) => m.filename),
    ['one.jpg', 'two.jpg']
  );
});

test('SIDEBAR_PARTITION_GROUPS partitions every studio into Web Scrapper, Gallery, Tools, Documentation, and Settings', () => {
  assert.deepEqual([...SIDEBAR_PARTITION_GROUPS], [
    'Web Scrapper',
    'Gallery',
    'Tools',
    'Documentation',
    'Settings',
  ]);
  for (const tab of WORKSPACE_TABS) {
    assert.ok(SIDEBAR_PARTITION_GROUPS.includes(WORKSPACE_SIDEBAR_GROUP_BY_TAB[tab]));
  }
  for (const group of SIDEBAR_PARTITION_GROUPS) {
    const count = WORKSPACE_TABS.filter((t) => WORKSPACE_SIDEBAR_GROUP_BY_TAB[t] === group).length;
    assert.ok(count >= 1, `Expected partition ${group} to contain at least 1 studio`);
  }
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.scraper, 'Web Scrapper');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.gallery, 'Gallery');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.smb, 'Gallery');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.editor, 'Tools');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.gif, 'Tools');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.classifier, 'Tools');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.generate, 'Tools');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.docs, 'Documentation');
  assert.equal(WORKSPACE_SIDEBAR_GROUP_BY_TAB.settings, 'Settings');
});
