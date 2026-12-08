import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answerAppGuideOffline,
  buildAssistantSystemPrompt,
  getAssistantQuickPrompts,
  STUDIO_DIRECTORY_META,
  suggestAssistantActions,
} from './assistantGuideLogic';
import { WORKSPACE_TABS } from './unifiedEditorLogic';

test('STUDIO_DIRECTORY_META covers every active WorkspaceTabId cleanly', () => {
  for (const tab of WORKSPACE_TABS) {
    const meta = STUDIO_DIRECTORY_META[tab];
    assert.ok(meta, `Missing directory metadata for tab: ${tab}`);
    assert.ok(meta.name.trim().length > 0);
    assert.ok(meta.summary.trim().length > 20);
    assert.ok(meta.keyActions.length >= 2);
  }
});

test('getAssistantQuickPrompts returns tailored starter questions for every studio', () => {
  for (const tab of WORKSPACE_TABS) {
    const prompts = getAssistantQuickPrompts(tab);
    assert.ok(prompts.length >= 2, `Expected quick prompts for ${tab}`);
    for (const p of prompts) {
      assert.ok(p.label.trim().length > 0);
      assert.ok(p.prompt.trim().length > 10);
    }
  }
});

test('buildAssistantSystemPrompt includes current studio name, tray counts, and shortcuts', () => {
  const prompt = buildAssistantSystemPrompt({
    activeTab: 'generate',
    extractedCount: 14,
    trayCount: 3,
  });
  assert.match(prompt, /AI Image Gen/);
  assert.match(prompt, /Extracted images in session: 14/);
  assert.match(prompt, /Items staged in Working Tray: 3/);
  assert.match(prompt, /Cmd\/Ctrl\+K/);
});

test('answerAppGuideOffline resolves common FrameVault workflows cleanly', () => {
  const ctx = { activeTab: 'scraper' as const, extractedCount: 0, trayCount: 0 };

  const editorAns = answerAppGuideOffline('Where can I rotate an image and add stickers?', ctx);
  assert.ok(editorAns);
  assert.equal(editorAns.matchedTopic, 'photo-editor');
  assert.match(editorAns.reply, /Photo Editor/);

  const downloadAns = answerAppGuideOffline('Why did my ZIP miss images and how do I verify checksums?', ctx);
  assert.ok(downloadAns);
  assert.equal(downloadAns.matchedTopic, 'capture-lossless');
  assert.match(downloadAns.reply, /SHA-256/);

  const styleAns = answerAppGuideOffline('How do Prompt Styles and Surprise Mix work?', ctx);
  assert.ok(styleAns);
  assert.equal(styleAns.matchedTopic, 'image-gen');
  assert.match(styleAns.reply, /Prompt Styles/);

  const tourAns = answerAppGuideOffline('Give me a tour of the app', ctx);
  assert.ok(tourAns);
  assert.equal(tourAns.matchedTopic, 'tour');
  assert.match(tourAns.reply, /8 studios/);

  const smbAns = answerAppGuideOffline('How do I discover an SMB NAS device on my LAN?', ctx);
  assert.ok(smbAns);
  assert.equal(smbAns.matchedTopic, 'smb-gallery');
  assert.match(smbAns.reply, /Online SMB Gallery/);
});

test('suggestAssistantActions proposes actionable studio jumps without redundant current-tab clutter', () => {
  const actionsFromScraper = suggestAssistantActions(
    'Open Photo Editor to crop or add stickers, or generate styles in AI Image Gen.',
    'scraper'
  );
  assert.ok(actionsFromScraper.some((a) => a.tab === 'editor'));
  assert.ok(actionsFromScraper.some((a) => a.tab === 'generate'));
  assert.ok(!actionsFromScraper.some((a) => a.tab === 'scraper'));

  const cropSpecific = suggestAssistantActions(
    'Use Crop & Resize inside Photo Editor.',
    'editor'
  );
  assert.equal(cropSpecific[0]?.editorTool, 'crop');
  assert.equal(cropSpecific[0]?.label, 'Jump to Crop');
});
