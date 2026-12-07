import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  USER_MANUAL_CHAPTERS,
  USER_MANUAL_PLAYBOOKS,
  filterUserManualChapters,
} from './userManualContent.ts';

describe('userManualContent', () => {
  it('covers every core studio and avoids outdated img2img jargon', () => {
    assert.ok(USER_MANUAL_CHAPTERS.length >= 7);
    assert.ok(USER_MANUAL_PLAYBOOKS.length >= 3);

    const combinedText = USER_MANUAL_CHAPTERS.map((c) =>
      `${c.title} ${c.summary} ${c.bestResultsTips.map((t) => `${t.title} ${t.detail}`).join(' ')}`
    ).join(' ');

    assert.match(combinedText, /Capture Studio/);
    assert.match(combinedText, /Folder Gallery/);
    assert.match(combinedText, /Photo Editor/);
    assert.match(combinedText, /GIF89a/);
    assert.match(combinedText, /Face & ID Sort/);
    assert.match(combinedText, /AI Edit/);
    assert.match(combinedText, /Qwen Image 2\.1 Turbo/i);
    assert.doesNotMatch(combinedText, /\bimg2img\b/i);
  });

  it('filters manual chapters cleanly by category and search query', () => {
    const all = filterUserManualChapters('all', '');
    assert.equal(all.length, USER_MANUAL_CHAPTERS.length);

    const bestPractices = filterUserManualChapters('best-practices', '');
    assert.ok(bestPractices.length >= 1);
    assert.ok(bestPractices.every((c) => c.category === 'best-practices'));

    const qwenHits = filterUserManualChapters('all', 'Qwen');
    assert.ok(qwenHits.some((c) => c.id === 'ai-image-gen'));

    const empty = filterUserManualChapters('studios', 'xyznonexistenttoken999');
    assert.equal(empty.length, 0);
  });
});
