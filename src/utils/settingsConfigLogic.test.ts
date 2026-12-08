import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTURE_RELAY_URL_STORAGE_KEY,
  SETTINGS_SECTIONS,
  filterSettingsSections,
  getStorageFootprintSummary,
  readCaptureRelayUrlPreference,
  resetSettingsScope,
  writeCaptureRelayUrlPreference,
} from './settingsConfigLogic';
import { STUDIO_THEME_STORAGE_KEY } from './studioThemes';
import {
  IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY,
  IMAGE_GEN_UI_MODE_STORAGE_KEY,
} from './imageGenUxLogic';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem(key: string): string | null {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, val: string): void {
      store.set(key, val);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

test('filterSettingsSections matches by section filter and keyword query', () => {
  assert.equal(filterSettingsSections('all', '').length, SETTINGS_SECTIONS.length);

  const aiOnly = filterSettingsSections('ai-engines', '');
  assert.equal(aiOnly.length, 1);
  assert.equal(aiOnly[0]?.id, 'ai-engines');

  const ollamaHits = filterSettingsSections('all', 'Ollama');
  assert.ok(ollamaHits.some((s) => s.id === 'ai-engines'));

  const presetHits = filterSettingsSections('all', 'webp');
  assert.ok(presetHits.some((s) => s.id === 'export-presets'));

  const noHits = filterSettingsSections('appearance', 'comfyui');
  assert.equal(noHits.length, 0);
});

test('readCaptureRelayUrlPreference and writeCaptureRelayUrlPreference roundtrip and clear cleanly', () => {
  const storage = createMemoryStorage();
  assert.equal(readCaptureRelayUrlPreference(storage), '');

  writeCaptureRelayUrlPreference(storage, '  https://relay.example.com/proxy  ');
  assert.equal(storage.getItem(CAPTURE_RELAY_URL_STORAGE_KEY), 'https://relay.example.com/proxy');
  assert.equal(readCaptureRelayUrlPreference(storage), 'https://relay.example.com/proxy');

  writeCaptureRelayUrlPreference(storage, '   ');
  assert.equal(storage.getItem(CAPTURE_RELAY_URL_STORAGE_KEY), null);
});

test('getStorageFootprintSummary and resetSettingsScope inspect and reset scopes selectively', () => {
  const storage = createMemoryStorage({
    [STUDIO_THEME_STORAGE_KEY]: JSON.stringify({ themeId: 'amber-darkroom' }),
    [IMAGE_GEN_UI_MODE_STORAGE_KEY]: 'pro',
    [IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY]: JSON.stringify([
      { id: '1', prompt: 'A glass greenhouse', negativePrompt: '', styleIds: [], styleIntensity: 'balanced', seed: 1, mode: 'txt2img', backend: 'gemini', createdAt: 100 },
    ]),
    [CAPTURE_RELAY_URL_STORAGE_KEY]: 'https://relay.local',
  });

  const before = getStorageFootprintSummary(storage);
  const themeEntry = before.find((e) => e.scope === 'theme');
  const historyEntry = before.find((e) => e.scope === 'history');
  const workspaceEntry = before.find((e) => e.scope === 'workspace');
  assert.equal(themeEntry?.hasCustomValue, true);
  assert.equal(historyEntry?.hasCustomValue, true);
  assert.match(historyEntry?.detail || '', /1 recent prompt/);
  assert.equal(workspaceEntry?.hasCustomValue, true);

  resetSettingsScope(storage, 'history');
  assert.equal(storage.getItem(IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY), null);

  resetSettingsScope(storage, 'workspace');
  assert.equal(storage.getItem(IMAGE_GEN_UI_MODE_STORAGE_KEY), 'simple');
  assert.equal(storage.getItem(CAPTURE_RELAY_URL_STORAGE_KEY), null);
});
