import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  convertImageBufferWithSharp,
  parseConvertOptions,
} from './imageConvertService';

async function makeSamplePng(width = 32, height = 24, alpha = 255): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 37, g: 99, b: 235, alpha },
    },
  })
    .png()
    .toBuffer();
}

test('parseConvertOptions validates target formats and clamps numeric options', () => {
  assert.throws(() => parseConvertOptions({ format: 'xyz' }), /Unsupported target format/);

  const opts = parseConvertOptions({
    format: 'jpg',
    quality: 140,
    matteColor: '#112233',
    scalePercent: 50,
  });
  assert.equal(opts.targetFormat, 'jpeg');
  assert.equal(opts.quality, 100);
  assert.equal(opts.matteColor, '#112233');
  assert.equal(opts.scalePercent, 50);
});

test('convertImageBufferWithSharp converts PNG across WebP, AVIF, JPEG matte, TIFF, GIF, BMP, and ICO', async () => {
  const input = await makeSamplePng(40, 20, 0.5);

  const webpRes = await convertImageBufferWithSharp(input, {
    targetFormat: 'webp',
    quality: 85,
  });
  assert.equal(webpRes.format, 'webp');
  assert.equal(webpRes.mimeType, 'image/webp');
  assert.equal((await sharp(webpRes.buffer).metadata()).format, 'webp');

  const avifRes = await convertImageBufferWithSharp(input, {
    targetFormat: 'avif',
    quality: 70,
  });
  assert.equal(avifRes.format, 'avif');
  assert.equal(avifRes.mimeType, 'image/avif');
  assert.equal((await sharp(avifRes.buffer).metadata()).format, 'heif');

  const jpegRes = await convertImageBufferWithSharp(input, {
    targetFormat: 'jpeg',
    quality: 88,
    matteColor: '#FFFFFF',
    scalePercent: 50,
  });
  assert.equal(jpegRes.width, 20);
  assert.equal(jpegRes.height, 10);
  assert.equal((await sharp(jpegRes.buffer).metadata()).format, 'jpeg');

  const tiffRes = await convertImageBufferWithSharp(input, { targetFormat: 'tiff' });
  assert.equal((await sharp(tiffRes.buffer).metadata()).format, 'tiff');

  const gifRes = await convertImageBufferWithSharp(input, { targetFormat: 'gif' });
  assert.equal((await sharp(gifRes.buffer).metadata()).format, 'gif');

  const bmpRes = await convertImageBufferWithSharp(input, { targetFormat: 'bmp' });
  assert.equal(bmpRes.buffer[0], 0x42);
  assert.equal(bmpRes.buffer[1], 0x4d);

  const icoRes = await convertImageBufferWithSharp(input, {
    targetFormat: 'ico',
    icoSize: 64,
  });
  assert.equal(icoRes.width, 64);
  assert.equal(icoRes.height, 64);
  assert.equal(icoRes.buffer[6], 64);
  assert.equal(icoRes.buffer[7], 64);
});

test('parseConvertOptions and convertImageBufferWithSharp preserve original resolution or resize to custom dimensions', async () => {
  const originalOpts = parseConvertOptions({
    format: 'png',
    resolutionMode: 'original',
    customWidth: 640,
    customHeight: 480,
  });
  assert.equal(originalOpts.resolutionMode, 'original');
  assert.equal(originalOpts.customWidth, 640);
  assert.equal(originalOpts.customHeight, 480);

  const input = await makeSamplePng(40, 20, 1);

  const keptOriginal = await convertImageBufferWithSharp(input, {
    targetFormat: 'png',
    resolutionMode: 'original',
    scalePercent: 50,
    customWidth: 100,
    customHeight: 100,
  });
  assert.equal(keptOriginal.width, 40);
  assert.equal(keptOriginal.height, 20);
  assert.equal(keptOriginal.sourceWidth, 40);
  assert.equal(keptOriginal.sourceHeight, 20);

  const customSized = await convertImageBufferWithSharp(input, {
    targetFormat: 'webp',
    resolutionMode: 'custom',
    customWidth: 64,
    customHeight: 48,
  });
  assert.equal(customSized.width, 64);
  assert.equal(customSized.height, 48);

  const singleAxis = await convertImageBufferWithSharp(input, {
    targetFormat: 'png',
    resolutionMode: 'custom',
    customWidth: 80,
  });
  assert.equal(singleAxis.width, 80);
  assert.equal(singleAxis.height, 40);
});
