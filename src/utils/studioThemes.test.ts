import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  STUDIO_THEME_PRESETS,
  readStudioThemeConfig,
  resolveEffectiveStudioTheme,
  resolveStudioThemePreset,
  sanitizeStudioThemeConfig,
  toggleLightDarkThemeConfig,
  writeStudioThemeConfig,
} from './studioThemes';

test('STUDIO_THEME_PRESETS includes both darkroom and daylight studio themes', () => {
  const darkCount = STUDIO_THEME_PRESETS.filter((p) => p.mode === 'dark').length;
  const lightCount = STUDIO_THEME_PRESETS.filter((p) => p.mode === 'light').length;
  assert.ok(darkCount >= 3);
  assert.ok(lightCount >= 2);
});

test('resolveEffectiveStudioTheme emits accent, typography, radius, and palette CSS tokens', () => {
  const resolved = resolveEffectiveStudioTheme({
    themeId: 'amber-darkroom',
    accentId: 'emerald',
    fontId: 'editorial-serif',
    radius: 'sharp',
    density: 'compact',
  });

  assert.equal(resolved.mode, 'dark');
  assert.equal(resolved.preset.name, 'Safelight Darkroom');
  assert.equal(resolved.accent.id, 'emerald');
  assert.equal(resolved.fontPairing.id, 'editorial-serif');
  assert.equal(resolved.cssVars['--fv-radius-surface'], '0.5rem');
  assert.equal(resolved.cssVars['--color-blue-600'], resolved.accent.c600);
  assert.ok(resolved.cssVars['--fv-font-display'].includes('Fraunces'));
});

test('toggleLightDarkThemeConfig preserves paired editorial aesthetic and custom dials', () => {
  const flippedToLight = toggleLightDarkThemeConfig({
    themeId: 'amber-darkroom',
    accentId: 'preset',
    fontId: 'editorial-serif',
    radius: 'editorial',
    density: 'compact',
  });
  assert.equal(flippedToLight.themeId, 'gallery-monograph');
  assert.equal(flippedToLight.fontId, 'editorial-serif');
  assert.equal(flippedToLight.radius, 'editorial');
  assert.equal(resolveStudioThemePreset(flippedToLight.themeId).mode, 'light');

  const flippedBackDark = toggleLightDarkThemeConfig(flippedToLight);
  assert.equal(flippedBackDark.themeId, 'amber-darkroom');
});

test('sanitizeStudioThemeConfig and storage roundtrip gracefully handle corrupted values', () => {
  const sanitized = sanitizeStudioThemeConfig({
    themeId: 'nonexistent',
    accentId: 'crimson',
    fontId: 'bad-font',
    radius: 'sharp',
    density: 'invalid',
  });
  assert.equal(sanitized.themeId, DEFAULT_STUDIO_THEME_CONFIG.themeId);
  assert.equal(sanitized.accentId, 'crimson');
  assert.equal(sanitized.fontId, 'preset');
  assert.equal(sanitized.radius, 'sharp');
  assert.equal(sanitized.density, 'studio');

  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  writeStudioThemeConfig(mockStorage, {
    themeId: 'gallery-monograph',
    accentId: 'cobalt',
    fontId: 'swiss-geometric',
    radius: 'editorial',
    density: 'compact',
  });
  assert.equal(mockStorage.getItem('theme'), 'light');
  const restored = readStudioThemeConfig(mockStorage);
  assert.equal(restored.themeId, 'gallery-monograph');
  assert.equal(restored.accentId, 'cobalt');
  assert.equal(restored.fontId, 'swiss-geometric');
});
