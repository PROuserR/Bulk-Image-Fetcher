import test from 'node:test';
import assert from 'node:assert/strict';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
  CURATED_SURPRISE_MIXES,
  filterImageGenStyles,
  getImageGenStyleById,
  getSelectedStylePresets,
  IMAGE_GEN_STYLE_CATEGORIES,
  IMAGE_GEN_STYLES,
  MAX_ACTIVE_IMAGE_STYLES,
  rollSurprisePromptAndStyles,
  toggleStyleSelection,
} from './imageGenStyles';

test('style catalog covers all non-all categories with unique IDs and 3 color swatches', () => {
  const seenIds = new Set<string>();
  const nonAllCategories = IMAGE_GEN_STYLE_CATEGORIES.filter((c) => c.id !== 'all').map(
    (c) => c.id
  );

  assert.ok(IMAGE_GEN_STYLES.length >= 30, `Expected expanded catalog >= 30 styles, got ${IMAGE_GEN_STYLES.length}`);
  assert.ok(nonAllCategories.includes('digital-fantasy'));

  for (const style of IMAGE_GEN_STYLES) {
    assert.equal(seenIds.has(style.id), false, `Duplicate style id: ${style.id}`);
    seenIds.add(style.id);
    assert.equal(style.swatches.length, 3);
    assert.ok(style.promptDescriptors.length >= 3);
    assert.ok(nonAllCategories.includes(style.category));
  }

  for (const category of nonAllCategories) {
    const count = IMAGE_GEN_STYLES.filter((s) => s.category === category).length;
    assert.ok(count >= 4, `Category ${category} should have at least 4 styles, got ${count}`);
  }
});

test('filterImageGenStyles filters by category and search query across popular styles', () => {
  assert.equal(filterImageGenStyles('all', '').length, IMAGE_GEN_STYLES.length);

  const cyber = filterImageGenStyles('all', 'cyberpunk');
  assert.ok(cyber.some((s) => s.id === 'cyberpunk-neon'));

  const anime = filterImageGenStyles('illustration', 'anime');
  assert.ok(anime.some((s) => s.id === 'cel-anime'));
  assert.ok(anime.some((s) => s.id === 'painterly-anime'));

  const sciFiOnly = filterImageGenStyles('digital-fantasy', 'watercolor');
  assert.equal(sciFiOnly.length, 0);
});

test('toggleStyleSelection adds, removes, ignores unknown IDs, and caps FIFO at maxStyles', () => {
  let active = toggleStyleSelection([], 'kodachrome-64');
  assert.deepEqual(active, ['kodachrome-64']);

  active = toggleStyleSelection(active, 'anamorphic-noir');
  assert.deepEqual(active, ['kodachrome-64', 'anamorphic-noir']);

  active = toggleStyleSelection(active, 'risograph-duotone');
  assert.deepEqual(active, ['kodachrome-64', 'anamorphic-noir', 'risograph-duotone']);

  // Adding a 4th drops oldest (FIFO) while preserving cap
  active = toggleStyleSelection(active, 'ukiyo-e-woodblock', MAX_ACTIVE_IMAGE_STYLES);
  assert.deepEqual(active, ['anamorphic-noir', 'risograph-duotone', 'ukiyo-e-woodblock']);

  // Clicking already-selected style toggles it off cleanly
  active = toggleStyleSelection(active, 'risograph-duotone');
  assert.deepEqual(active, ['anamorphic-noir', 'ukiyo-e-woodblock']);

  // Unknown IDs do not pollute active list
  active = toggleStyleSelection(active, 'non-existent-style');
  assert.deepEqual(active, ['anamorphic-noir', 'ukiyo-e-woodblock']);
});

test('composeStyledPrompt keeps blank prompts empty and plain prompts unmodified when no style is active', () => {
  assert.equal(composeStyledPrompt('   ', ['kodachrome-64'], 'balanced'), '');
  assert.equal(
    composeStyledPrompt('A quiet cabin in snow,   ', [], 'bold'),
    'A quiet cabin in snow'
  );
});

test('composeStyledPrompt composes single and blended styles calibrated by intensity without duplicating clauses', () => {
  const base = 'A lighthouse on a rocky cliff';
  const subtle = composeStyledPrompt(base, ['ukiyo-e-woodblock'], 'subtle');
  const balanced = composeStyledPrompt(base, ['ukiyo-e-woodblock'], 'balanced');
  const bold = composeStyledPrompt(base, ['ukiyo-e-woodblock'], 'bold');

  assert.ok(subtle.startsWith(base));
  assert.ok(balanced.startsWith(base));
  assert.ok(bold.startsWith(base));
  assert.ok(bold.length > balanced.length);
  assert.ok(balanced.length > subtle.length);

  // Blending multiple styles adds cohesive blend clause and preserves both style names
  const blended = composeStyledPrompt(base, ['anamorphic-noir', 'risograph-duotone'], 'balanced');
  assert.match(blended, /Anamorphic Noir blended with Risograph Print/);
  assert.match(blended, /halftone dot screen/i);
  assert.match(blended, /chiaroscuro/i);

  // Existing phrase inside user prompt is not repeated needlessly
  const withExisting = composeStyledPrompt(
    'A portrait featuring 35mm analog film photography',
    ['kodachrome-64'],
    'balanced'
  );
  const occurrences = withExisting.toLowerCase().split('35mm analog film photography').length - 1;
  assert.equal(occurrences, 1);
});

test('composeStyledNegativePrompt merges user tokens and style negatives case-insensitively', () => {
  const merged = composeStyledNegativePrompt(
    'blurry, Photorealistic, watermark',
    ['ukiyo-e-woodblock', 'botanical-watercolor']
  );
  const parts = merged.split(',').map((s) => s.trim().toLowerCase());
  assert.equal(parts.filter((p) => p === 'photorealistic').length, 1);
  assert.ok(parts.includes('3d render'));
  assert.ok(parts.includes('neon vector'));
});

test('rollSurprisePromptAndStyles returns valid preset mixes and avoids immediate repeat', () => {
  assert.ok(CURATED_SURPRISE_MIXES.length >= 5);
  for (const mix of CURATED_SURPRISE_MIXES) {
    assert.ok(mix.prompt.trim().length > 10);
    assert.ok(mix.styleIds.length >= 1);
    const resolved = getSelectedStylePresets(mix.styleIds);
    assert.equal(resolved.length, mix.styleIds.length);
    for (const id of mix.styleIds) {
      assert.ok(getImageGenStyleById(id));
    }
  }

  const first = rollSurprisePromptAndStyles(undefined, 0);
  const second = rollSurprisePromptAndStyles(first.prompt, 0);
  assert.notEqual(first.prompt, second.prompt);
});
