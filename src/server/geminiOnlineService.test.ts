import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGeminiImageGenerationParts } from './geminiOnlineService';

const SAMPLE_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
const SAMPLE_JPG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQAB';

test('buildGeminiImageGenerationParts labels primary subject and multi-reference swap slots cleanly', () => {
  const parts = buildGeminiImageGenerationParts({
    mode: 'img2img',
    effectivePrompt: 'Dress the person in image 1 with image 2 outfit and image 3 shoes.',
    initImageDataUrl: SAMPLE_PNG_DATA_URL,
    extraReferences: [
      { label: 'Outfit', dataUrl: SAMPLE_JPG_DATA_URL },
      { label: 'Shoes', dataUrl: SAMPLE_PNG_DATA_URL },
    ],
  });

  assert.equal(parts.length, 7);
  assert.deepEqual(parts[0], { text: 'Image 1 (Primary Subject / Base Photo):' });
  assert.deepEqual(parts[1], {
    inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB' },
  });
  assert.deepEqual(parts[2], { text: 'Image 2 (Outfit Reference):' });
  assert.deepEqual(parts[3], {
    inlineData: { mimeType: 'image/jpeg', data: '/9j/4AAQSkZJRgABAQAAAQAB' },
  });
  assert.deepEqual(parts[4], { text: 'Image 3 (Shoes Reference):' });
  assert.equal(
    (parts[6] as { text: string }).text,
    'Dress the person in image 1 with image 2 outfit and image 3 shoes.'
  );
});

test('buildGeminiImageGenerationParts keeps single img2img compact when no extra references exist', () => {
  const parts = buildGeminiImageGenerationParts({
    mode: 'img2img',
    effectivePrompt: 'Remove watermark',
    initImageDataUrl: SAMPLE_PNG_DATA_URL,
  });

  assert.equal(parts.length, 2);
  assert.ok('inlineData' in parts[0]);
  assert.deepEqual(parts[1], { text: 'Remove watermark' });
});
