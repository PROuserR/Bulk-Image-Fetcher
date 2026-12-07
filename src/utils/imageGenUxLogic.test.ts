import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_GEN_QUICK_RECIPES,
  MAX_PROMPT_HISTORY_ENTRIES,
  pushPromptHistoryEntry,
  readImageGenUiMode,
  readPromptHistory,
  readSidebarCollapsedPreference,
  writeImageGenUiMode,
  writePromptHistory,
  writeSidebarCollapsedPreference,
} from './imageGenUxLogic';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

test('Simple/Pro UI mode defaults to simple (prompt-only) and persists pro preference safely', () => {
  const storage = createMemoryStorage();
  assert.equal(readImageGenUiMode(storage), 'simple');
  writeImageGenUiMode(storage, 'pro');
  assert.equal(readImageGenUiMode(storage), 'pro');
  writeImageGenUiMode(storage, 'simple');
  assert.equal(readImageGenUiMode(storage), 'simple');

  assert.equal(readSidebarCollapsedPreference(storage), false);
  writeSidebarCollapsedPreference(storage, true);
  assert.equal(readSidebarCollapsedPreference(storage), true);
});

test('pushPromptHistoryEntry deduplicates identical entries, ignores blanks, and caps at max length', () => {
  const storage = createMemoryStorage();
  let entries = readPromptHistory(storage);
  entries = pushPromptHistoryEntry(
    entries,
    {
      prompt: '   ',
      negativePrompt: '',
      styleIds: [],
      styleIntensity: 'balanced',
      seed: -1,
      mode: 'txt2img',
      backend: 'gemini',
    },
    100
  );
  assert.equal(entries.length, 0);

  entries = pushPromptHistoryEntry(
    entries,
    {
      prompt: 'Neon rainy alley',
      negativePrompt: 'blurry',
      styleIds: ['cyber-noir'],
      styleIntensity: 'balanced',
      seed: 42,
      mode: 'txt2img',
      backend: 'gemini',
    },
    200
  );

  entries = pushPromptHistoryEntry(
    entries,
    {
      prompt: 'Quiet Nordic cabin',
      negativePrompt: '',
      styleIds: [],
      styleIntensity: 'subtle',
      seed: 99,
      mode: 'txt2img',
      backend: 'comfyui',
    },
    300
  );

  // Pushing duplicate bumps it cleanly to the front without duplicating count
  entries = pushPromptHistoryEntry(
    entries,
    {
      prompt: 'Neon rainy alley',
      negativePrompt: 'blurry',
      styleIds: ['cyber-noir'],
      styleIntensity: 'balanced',
      seed: 42,
      mode: 'txt2img',
      backend: 'gemini',
    },
    400
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].prompt, 'Neon rainy alley');
  assert.equal(entries[0].createdAt, 400);

  for (let i = 0; i < MAX_PROMPT_HISTORY_ENTRIES + 5; i++) {
    entries = pushPromptHistoryEntry(
      entries,
      {
        prompt: `Prompt #${i}`,
        negativePrompt: '',
        styleIds: [],
        styleIntensity: 'balanced',
        seed: i,
        mode: 'txt2img',
        backend: 'gemini',
      },
      500 + i
    );
  }
  assert.equal(entries.length, MAX_PROMPT_HISTORY_ENTRIES);

  writePromptHistory(storage, entries);
  assert.equal(readPromptHistory(storage).length, MAX_PROMPT_HISTORY_ENTRIES);
});

test('IMAGE_GEN_QUICK_RECIPES covers Text to Image, AI Edit, and Outpaint', () => {
  assert.equal(IMAGE_GEN_QUICK_RECIPES.length, 3);
  assert.ok(IMAGE_GEN_QUICK_RECIPES.some((r) => r.mode === 'txt2img'));
  assert.ok(IMAGE_GEN_QUICK_RECIPES.some((r) => r.mode === 'img2img' && r.subMode === 'standard'));
  assert.ok(IMAGE_GEN_QUICK_RECIPES.some((r) => r.mode === 'img2img' && r.subMode === 'outpaint'));
});
