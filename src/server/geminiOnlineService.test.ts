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

test('buildGeminiImageGenerationParts structures Image 1 + Image 2 Mask for inpainting and outpainting', () => {
  const inpaintParts = buildGeminiImageGenerationParts({
    mode: 'img2img',
    img2imgSubMode: 'inpaint',
    effectivePrompt: 'Add aviator sunglasses',
    initImageDataUrl: SAMPLE_PNG_DATA_URL,
    maskDataUrl: SAMPLE_PNG_DATA_URL,
    extraReferences: [{ label: 'Accessory', dataUrl: SAMPLE_JPG_DATA_URL }],
  });

  assert.equal(inpaintParts.length, 7);
  assert.match((inpaintParts[2] as { text: string }).text, /Binary Inpaint Mask/i);
  assert.match((inpaintParts[4] as { text: string }).text, /Image 3 \(Accessory Reference\)/i);
  assert.match((inpaintParts[6] as { text: string }).text, /Edit ONLY the WHITE painted region/i);

  const outpaintParts = buildGeminiImageGenerationParts({
    mode: 'img2img',
    img2imgSubMode: 'outpaint',
    effectivePrompt: 'Continue the misty pine forest',
    initImageDataUrl: SAMPLE_PNG_DATA_URL,
    maskDataUrl: SAMPLE_PNG_DATA_URL,
    outpaintPadding: { left: 128, right: 128 },
  });

  assert.equal(outpaintParts.length, 5);
  assert.match((outpaintParts[0] as { text: string }).text, /Expanded Outpaint Canvas/i);
  assert.match((outpaintParts[2] as { text: string }).text, /Binary Outpaint Mask/i);
  assert.match((outpaintParts[4] as { text: string }).text, /Outpaint Task:/i);
});
