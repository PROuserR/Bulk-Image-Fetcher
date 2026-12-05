import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInpaintPromptInstruction,
  buildOutpaintPromptInstruction,
  clampInpaintBrushSize,
  clampMaskBlur,
  clampOutpaintPad,
  computeAlphaMaskCoverageStats,
  computeOutpaintGeometry,
  computeOutpaintPresetPadding,
  mapClientPointToImageCoords,
  normalizeDragRect,
} from './inpaintOutpaintLogic';
import { buildA1111Payload, buildComfyPromptPayload } from './localImageGenConfig';

test('normalizeDragRect clamps coordinates inside image bounds in any drag direction', () => {
  const rect = normalizeDragRect(420, 310, 120, -15, 400, 300);
  assert.deepEqual(rect, {
    x: 120,
    y: 0,
    width: 280,
    height: 300,
  });
});

test('mapClientPointToImageCoords translates scaled viewport coordinates into natural image pixels', () => {
  const pt = mapClientPointToImageCoords({
    clientX: 250,
    clientY: 175,
    rectLeft: 100,
    rectTop: 100,
    rectWidth: 300,
    rectHeight: 150,
    imageWidth: 1200,
    imageHeight: 600,
  });
  assert.deepEqual(pt, { x: 600, y: 300 });
});

test('clamp helpers snap padding to multiples of 8 and enforce sane bounds', () => {
  assert.equal(clampOutpaintPad(130), 128);
  assert.equal(clampOutpaintPad(-40), 0);
  assert.equal(clampInpaintBrushSize(2), 4);
  assert.equal(clampMaskBlur(120), 64);
});

test('computeOutpaintGeometry computes target dimensions, source placement, and edge mask rects', () => {
  const geo = computeOutpaintGeometry(1024, 768, {
    top: 64,
    bottom: 64,
    left: 128,
    right: 128,
  });

  assert.equal(geo.hasExpansion, true);
  assert.equal(geo.targetWidth, 1280);
  assert.equal(geo.targetHeight, 896);
  assert.equal(geo.sourceX, 128);
  assert.equal(geo.sourceY, 64);
  assert.equal(geo.maskRects.length, 4);
  assert.deepEqual(geo.maskRects[0], { x: 0, y: 0, width: 1280, height: 64 });
  assert.deepEqual(geo.maskRects[1], { x: 0, y: 832, width: 1280, height: 64 });
  assert.deepEqual(geo.maskRects[2], { x: 0, y: 64, width: 128, height: 768 });
  assert.deepEqual(geo.maskRects[3], { x: 1152, y: 64, width: 128, height: 768 });
});

test('computeOutpaintPresetPadding converts a 1:1 square image into 16:9 without shrinking content', () => {
  const pad = computeOutpaintPresetPadding(1024, 1024, '16:9');
  assert.equal(pad.top, 0);
  assert.equal(pad.bottom, 0);
  assert.ok(pad.left > 350 && pad.right > 350);
  const geo = computeOutpaintGeometry(1024, 1024, pad);
  const ratio = geo.targetWidth / geo.targetHeight;
  assert.ok(Math.abs(ratio - 16 / 9) < 0.03);
});

test('computeAlphaMaskCoverageStats computes exact coverage percentage and bounding box', () => {
  // 4x4 RGBA buffer, paint a 2x2 box at (1,1)..(2,2)
  const buf = new Uint8ClampedArray(4 * 4 * 4);
  for (let y = 1; y <= 2; y++) {
    for (let x = 1; x <= 2; x++) {
      const idx = (y * 4 + x) * 4;
      buf[idx] = 255;
      buf[idx + 3] = 200;
    }
  }
  const stats = computeAlphaMaskCoverageStats(buf, 4, 4);
  assert.equal(stats.maskedPixelCount, 4);
  assert.equal(stats.totalPixels, 16);
  assert.equal(stats.coveragePercent, 25);
  assert.deepEqual(stats.bounds, { x: 1, y: 1, width: 2, height: 2 });
});

test('Gemini inpaint and outpaint prompt instructions clearly preserve unmasked content', () => {
  const inpaint = buildInpaintPromptInstruction({
    userPrompt: 'Replace the sunglasses with round gold glasses',
    invertMask: false,
    extraRefCount: 1,
  });
  assert.match(inpaint, /WHITE painted region shown in Image 2/i);
  assert.match(inpaint, /Image 3\.\.3/);
  assert.match(inpaint, /Replace the sunglasses/i);

  const outpaint = buildOutpaintPromptInstruction({
    userPrompt: 'Extend the sunlit coastal cliffside',
    padding: { left: 256, right: 256 },
  });
  assert.match(outpaint, /left \(\+256px\), right \(\+256px\)/);
  assert.match(outpaint, /Outpaint Mask/i);
});

test('buildA1111Payload and buildComfyPromptPayload include mask settings for inpainting', () => {
  const a1111 = buildA1111Payload(
    {
      mode: 'img2img',
      img2imgSubMode: 'inpaint',
      prompt: 'golden crown',
      negativePrompt: 'blurry',
      width: 1024,
      height: 1024,
      steps: 25,
      cfgScale: 7,
      sampler: 'DPM++ 2M',
      seed: 123,
      batchCount: 1,
      denoisingStrength: 0.75,
      initImageDataUrl: 'data:image/png;base64,AAA',
      maskDataUrl: 'data:image/png;base64,BBB',
      inpaintMaskBlur: 12,
      inpaintingFill: 0,
      inpaintFullRes: true,
      inpaintFullResPadding: 48,
      inpaintInvertMask: true,
    },
    'sdxl.safetensors'
  );
  assert.equal(a1111.mask, 'data:image/png;base64,BBB');
  assert.equal(a1111.mask_blur, 12);
  assert.equal(a1111.inpainting_fill, 0);
  assert.equal(a1111.inpaint_full_res, 1);
  assert.equal(a1111.inpaint_full_res_padding, 48);
  assert.equal(a1111.inpainting_mask_invert, 1);

  const comfy = buildComfyPromptPayload({
    params: {
      mode: 'img2img',
      img2imgSubMode: 'inpaint',
      prompt: 'golden crown',
      negativePrompt: '',
      width: 1024,
      height: 1024,
      steps: 20,
      cfgScale: 7,
      sampler: 'euler',
      seed: 42,
      batchCount: 1,
      denoisingStrength: 0.8,
      initImageDataUrl: 'data:image/png;base64,AAA',
      maskDataUrl: 'data:image/png;base64,BBB',
    },
    model: 'sd15.safetensors',
    comfyPipeline: 'checkpoint',
    uploadedInitFilename: 'uip-init-1.png',
    uploadedMaskFilename: 'uip-mask-1.png',
  });
  const nodes = comfy.prompt as Record<string, any>;
  assert.equal(nodes['9'].class_type, 'LoadImage');
  assert.equal(nodes['9'].inputs.image, 'uip-mask-1.png');
  assert.equal(nodes['10'].class_type, 'ImageToMask');
  assert.equal(nodes['12'].class_type, 'SetLatentNoiseMask');
  assert.deepEqual(nodes['6'].inputs.latent_image, ['12', 0]);
});
