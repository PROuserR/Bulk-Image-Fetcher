import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConvertedFilename,
  computeConverterTargetDimensions,
  computeFormatSizeDelta,
  detectImageFormatFromFilenameOrMime,
  doesFormatUseServerEngine,
  encodePngToIcoBytes,
  encodeRgbaToBmpBytes,
  fitSquareIconDimensions,
  normalizeTargetConvertFormat,
} from './imageConverterLogic';

test('normalizeTargetConvertFormat and detectImageFormatFromFilenameOrMime normalize extensions and MIMEs accurately', () => {
  assert.equal(normalizeTargetConvertFormat('.JPG'), 'jpeg');
  assert.equal(normalizeTargetConvertFormat('jpeg'), 'jpeg');
  assert.equal(normalizeTargetConvertFormat('tif'), 'tiff');
  assert.equal(normalizeTargetConvertFormat('avif'), 'avif');
  assert.equal(normalizeTargetConvertFormat('ico'), 'ico');
  assert.equal(normalizeTargetConvertFormat('bmp'), 'bmp');
  assert.equal(normalizeTargetConvertFormat('unknown'), null);

  assert.equal(detectImageFormatFromFilenameOrMime('photo.jpg', 'image/jpeg'), 'JPEG');
  assert.equal(detectImageFormatFromFilenameOrMime('render.webp'), 'WebP');
  assert.equal(detectImageFormatFromFilenameOrMime('scan.tiff'), 'TIFF');
  assert.equal(detectImageFormatFromFilenameOrMime('vector.svg', 'image/svg+xml'), 'SVG');
});

test('buildConvertedFilename replaces extension cleanly and sanitizes stem and suffix', () => {
  assert.equal(buildConvertedFilename('portrait.PNG', 'webp'), 'portrait.webp');
  assert.equal(buildConvertedFilename('/folder/DSC_0042.jpeg', 'avif', '_hdr'), 'DSC_0042_hdr.avif');
  assert.equal(buildConvertedFilename('favicon.png', 'ico'), 'favicon.ico');
  assert.equal(buildConvertedFilename('bad:name?.png', 'jpeg'), 'bad_name_.jpg');
});

test('computeFormatSizeDelta formats savings and increases accurately', () => {
  const smaller = computeFormatSizeDelta(1000, 400);
  assert.equal(smaller.direction, 'smaller');
  assert.equal(smaller.deltaBytes, -600);
  assert.equal(smaller.label, '-60.0%');

  const larger = computeFormatSizeDelta(1000, 1250);
  assert.equal(larger.direction, 'larger');
  assert.equal(larger.label, '+25.0%');

  const same = computeFormatSizeDelta(1000, 1000);
  assert.equal(same.direction, 'same');
  assert.equal(same.label, '0.0%');
});

test('fitSquareIconDimensions centers non-square artwork within square icon bounds', () => {
  assert.deepEqual(fitSquareIconDimensions(1200, 600, 256), {
    canvasSize: 256,
    drawWidth: 256,
    drawHeight: 128,
    offsetX: 0,
    offsetY: 64,
  });

  assert.deepEqual(fitSquareIconDimensions(500, 1000, 64), {
    canvasSize: 64,
    drawWidth: 32,
    drawHeight: 64,
    offsetX: 16,
    offsetY: 0,
  });
});

test('encodeRgbaToBmpBytes outputs a valid 32-bit bottom-up BGRA Windows BMP header and pixels', () => {
  // 2x2 image: top row Red, Green; bottom row Blue, White
  const rgba = new Uint8ClampedArray([
    255, 0, 0, 255,   0, 255, 0, 255,
    0, 0, 255, 255,   255, 255, 255, 128,
  ]);

  const bmp = encodeRgbaToBmpBytes(rgba, 2, 2);
  const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);

  // Magic 'BM'
  assert.equal(bmp[0], 0x42);
  assert.equal(bmp[1], 0x4d);
  assert.equal(view.getUint32(2, true), 54 + 16);
  assert.equal(view.getUint32(10, true), 54);
  assert.equal(view.getInt32(18, true), 2);
  assert.equal(view.getInt32(22, true), 2);
  assert.equal(view.getUint16(28, true), 32);

  // Bottom-up row 0 in BMP corresponds to original bottom row: Blue (B=255,G=0,R=0,A=255)
  assert.deepEqual(Array.from(bmp.slice(54, 58)), [255, 0, 0, 255]);
  // Bottom-up row 1 in BMP corresponds to original top row: Red (B=0,G=0,R=255,A=255)
  assert.deepEqual(Array.from(bmp.slice(62, 66)), [0, 0, 255, 255]);
});

test('encodePngToIcoBytes creates a standard ICONDIR + ICONDIRENTRY container wrapping PNG payload', () => {
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ico = encodePngToIcoBytes(fakePng, 256, 256);
  const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);

  assert.equal(ico.length, 22 + fakePng.length);
  assert.equal(view.getUint16(0, true), 0); // reserved
  assert.equal(view.getUint16(2, true), 1); // type = 1 (icon)
  assert.equal(view.getUint16(4, true), 1); // count = 1
  assert.equal(ico[6], 0); // 256 encodes as 0
  assert.equal(ico[7], 0);
  assert.equal(view.getUint16(12, true), 32); // 32bpp
  assert.equal(view.getUint32(14, true), fakePng.length);
  assert.equal(view.getUint32(18, true), 22);
  assert.deepEqual(Array.from(ico.slice(22)), Array.from(fakePng));

  const ico32 = encodePngToIcoBytes(fakePng, 32, 32);
  assert.equal(ico32[6], 32);
  assert.equal(ico32[7], 32);
});

test('doesFormatUseServerEngine routes AVIF/TIFF/GIF and TIFF/HEIC inputs to sharp server engine', () => {
  assert.equal(doesFormatUseServerEngine('png', 'photo.jpg'), false);
  assert.equal(doesFormatUseServerEngine('webp', 'photo.png'), false);
  assert.equal(doesFormatUseServerEngine('bmp', 'photo.png'), false);
  assert.equal(doesFormatUseServerEngine('ico', 'photo.png'), false);

  assert.equal(doesFormatUseServerEngine('avif', 'photo.png'), true);
  assert.equal(doesFormatUseServerEngine('tiff', 'photo.png'), true);
  assert.equal(doesFormatUseServerEngine('gif', 'photo.png'), true);
  assert.equal(doesFormatUseServerEngine('png', 'raw_scan.tiff'), true);
  assert.equal(doesFormatUseServerEngine('jpeg', 'iphone.heic'), true);
});

test('computeConverterTargetDimensions handles original, scale percent, custom WxH, single-axis ratio lock, and capping', () => {
  assert.deepEqual(
    computeConverterTargetDimensions({
      sourceWidth: 1920,
      sourceHeight: 1080,
      resolutionMode: 'original',
      scalePercent: 50,
      customWidth: 800,
      customHeight: 600,
    }),
    { width: 1920, height: 1080 }
  );

  assert.deepEqual(
    computeConverterTargetDimensions({
      sourceWidth: 1920,
      sourceHeight: 1080,
      resolutionMode: 'custom',
      customWidth: 1280,
      customHeight: 720,
    }),
    { width: 1280, height: 720 }
  );

  assert.deepEqual(
    computeConverterTargetDimensions({
      sourceWidth: 1600,
      sourceHeight: 800,
      resolutionMode: 'custom',
      customWidth: 800,
    }),
    { width: 800, height: 400 }
  );

  assert.deepEqual(
    computeConverterTargetDimensions({
      sourceWidth: 1600,
      sourceHeight: 800,
      scalePercent: 50,
    }),
    { width: 800, height: 400 }
  );

  assert.deepEqual(
    computeConverterTargetDimensions({
      sourceWidth: 1600,
      sourceHeight: 800,
      resolutionMode: 'custom',
      customWidth: 10000,
      customHeight: 5000,
      maxDimension: 4096,
    }),
    { width: 4096, height: 2048 }
  );
});
