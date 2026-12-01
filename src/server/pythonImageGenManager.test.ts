import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {
  autoPairCompanionsForModel,
  hasSdCliBinaryOnDisk,
  parseGgufHeaderFromBuffer,
  resolveValidatedModelPath,
  scanLocalImageGenModels,
  selectPrebuiltSdCliAsset,
} from './pythonImageGenManager';
import { addDirectoryToZip } from './scrapeRouteHelpers';

function buildSyntheticGgufHeader(options: {
  architecture: string;
  name: string;
  tensorCount?: number;
}): Buffer {
  const parts: Buffer[] = [];
  const pushStr = (s: string) => {
    const b = Buffer.from(s, 'utf8');
    const lenBuf = Buffer.alloc(8);
    lenBuf.writeBigUInt64LE(BigInt(b.length), 0);
    parts.push(lenBuf, b);
  };
  const pushU32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n, 0);
    parts.push(b);
  };
  const pushU64 = (n: number) => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(n), 0);
    parts.push(b);
  };

  parts.push(Buffer.from('GGUF', 'ascii'));
  pushU32(3); // GGUF v3
  pushU64(options.tensorCount ?? 320);
  pushU64(2); // 2 KV entries

  pushStr('general.architecture');
  pushU32(8); // STRING
  pushStr(options.architecture);

  pushStr('general.name');
  pushU32(8); // STRING
  pushStr(options.name);

  return Buffer.concat(parts);
}

test('parseGgufHeaderFromBuffer extracts architecture, name, version, and tensorCount cleanly', () => {
  const mossBuf = buildSyntheticGgufHeader({
    architecture: 'moss_image',
    name: 'MOSS-Image-Base-UD-Q5_K_XL',
    tensorCount: 412,
  });
  const parsed = parseGgufHeaderFromBuffer(mossBuf);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.version, 3);
  assert.equal(parsed.tensorCount, 412);
  assert.equal(parsed.architecture, 'moss_image');
  assert.equal(parsed.name, 'MOSS-Image-Base-UD-Q5_K_XL');

  assert.equal(parseGgufHeaderFromBuffer(Buffer.from('NOTGGUF12345678901234567')).valid, false);
});

test('scanLocalImageGenModels classifies MOSS-Image, Qwen-Image-2.1-Turbo, text encoders, and VAEs cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-py-models-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'llm'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'vae'), { recursive: true });

    fs.writeFileSync(
      path.join(tmpDir, 'MOSS-Image-Base-UD-Q5_K_XL.gguf'),
      buildSyntheticGgufHeader({ architecture: 'moss_image', name: 'MOSS-Image-Base' })
    );
    fs.writeFileSync(
      path.join(tmpDir, 'qwen_image_2.1_turbo_Q4_K_M.gguf'),
      buildSyntheticGgufHeader({ architecture: 'qwen_image', name: 'Qwen-Image-2.1-Turbo' })
    );
    fs.writeFileSync(
      path.join(tmpDir, 'llm', 'Qwen3.5-9B-Q8_0.gguf'),
      buildSyntheticGgufHeader({ architecture: 'qwen3', name: 'Qwen3.5-9B' })
    );
    fs.writeFileSync(
      path.join(tmpDir, 'llm', 'qwen_2.5_vl_7b_fp8_scaled.safetensors'),
      Buffer.from('safetensors-stub')
    );
    fs.writeFileSync(
      path.join(tmpDir, 'vae', 'qwen_image_vae.safetensors'),
      Buffer.from('vae-stub')
    );
    fs.writeFileSync(path.join(tmpDir, 'notes.txt'), 'ignored');

    const scan = scanLocalImageGenModels(tmpDir);
    assert.equal(scan.ok, true);
    assert.equal(scan.primaryModels.length, 2);
    assert.equal(scan.textEncoders.length, 2);
    assert.equal(scan.vaes.length, 1);

    const moss = scan.primaryModels.find((m) => m.filename.includes('MOSS-Image'));
    assert.ok(moss);
    assert.equal(moss.preset.family, 'moss-image');
    assert.equal(moss.preset.quantTag, 'UD-Q5_K_XL');
    assert.equal(moss.ggufArchitecture, 'moss_image');

    const qwenTurbo = scan.primaryModels.find((m) => m.filename.includes('qwen_image_2.1_turbo'));
    assert.ok(qwenTurbo);
    assert.equal(qwenTurbo.preset.family, 'qwen-image-turbo');
    assert.equal(qwenTurbo.preset.isTurbo, true);
    assert.equal(qwenTurbo.preset.recommendedSteps, 8);
    assert.equal(qwenTurbo.preset.recommendedCfg, 1.5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveValidatedModelPath rejects missing files, unsupported extensions, and null bytes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-py-val-'));
  try {
    const validGguf = path.join(tmpDir, 'qwen_image_2.1_turbo_Q4_K_M.gguf');
    const badExt = path.join(tmpDir, 'payload.sh');
    fs.writeFileSync(validGguf, 'GGUF');
    fs.writeFileSync(badExt, 'echo hi');

    assert.equal(resolveValidatedModelPath(validGguf, { required: true }), validGguf);
    assert.throws(() => resolveValidatedModelPath('', { required: true }), /required/i);
    assert.throws(() => resolveValidatedModelPath(badExt, { required: true }), /Unsupported/i);
    assert.throws(() => resolveValidatedModelPath('/nonexistent/model.gguf', { required: true }), /not found/i);
    assert.throws(() => resolveValidatedModelPath('bad\0path.gguf', { required: true }), /Invalid/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('addDirectoryToZip preserves src/app/api/ai/local-image-gen/python/models while excluding root models weights', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-zip-test-'));
  try {

    fs.mkdirSync(path.join(tmpDir, 'models', 'image-gen'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'models', 'image-gen', 'huge.gguf'), 'GGUF');
    fs.mkdirSync(path.join(tmpDir, 'python', 'models', 'insightface'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'python', 'models', 'insightface', 'w.onnx'), 'onnx');
    fs.mkdirSync(path.join(tmpDir, 'src', 'app', 'api', 'ai', 'local-image-gen', 'python', 'models'), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(tmpDir, 'src', 'app', 'api', 'ai', 'local-image-gen', 'python', 'models', 'route.ts'),
      'export const runtime = "nodejs";'
    );

    const zip = new JSZip();
    addDirectoryToZip(
      tmpDir,
      zip,
      new Set(['node_modules', '.next', '__pycache__']),
      new Set(['models', 'python/models'])
    );

    const keys = Object.keys(zip.files);
    assert.ok(keys.includes('src/app/api/ai/local-image-gen/python/models/route.ts'));
    assert.equal(keys.some((k) => k.startsWith('models/')), false);
    assert.equal(keys.some((k) => k.startsWith('python/models/')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('autoPairCompanionsForModel auto-binds companion LLM and VAE for manual model paths', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-py-autopair-'));
  try {
    const modelsDir = path.join(tmpDir, 'models', 'image-gen');
    fs.mkdirSync(path.join(modelsDir, 'llm'), { recursive: true });
    fs.mkdirSync(path.join(modelsDir, 'vae'), { recursive: true });

    const qwenModel = path.join(modelsDir, 'qwen_image_2.1_turbo_Q4_K_M.gguf');
    const qwenTe = path.join(modelsDir, 'llm', 'qwen_2.5_vl_7b_fp8.safetensors');
    const qwenVae = path.join(modelsDir, 'vae', 'qwen_image_vae.safetensors');
    fs.writeFileSync(qwenModel, 'GGUF');
    fs.writeFileSync(qwenTe, 'TE');
    fs.writeFileSync(qwenVae, 'VAE');

    const paired = autoPairCompanionsForModel(qwenModel, { rootDir: tmpDir });
    assert.equal(paired.textEncoderPath, qwenTe);
    assert.equal(paired.vaePath, qwenVae);

    const customTe = path.join(tmpDir, 'custom-te.gguf');
    fs.writeFileSync(customTe, 'TE2');
    const preserved = autoPairCompanionsForModel(qwenModel, {
      rootDir: tmpDir,
      textEncoderPath: customTe,
    });
    assert.equal(preserved.textEncoderPath, customTe);
    assert.equal(preserved.vaePath, qwenVae);

    assert.equal(hasSdCliBinaryOnDisk(tmpDir), false);
    const binName = process.platform === 'win32' ? 'sd-cli.exe' : 'sd-cli';
    fs.mkdirSync(path.join(tmpDir, 'python', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'python', 'bin', binName), 'bin');
    assert.equal(hasSdCliBinaryOnDisk(tmpDir), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('selectPrebuiltSdCliAsset excludes cudart DLL packs and picks runnable sd-cli archives per OS', () => {
  const realReleaseAssets = [
    { name: 'cudart-sd-bin-win-cu12-x64.zip', browser_download_url: 'https://example.com/cudart.zip' },
    { name: 'sd-master-0915ceb-bin-Darwin-macOS-26.7.2-arm64.zip', browser_download_url: 'https://example.com/mac.zip' },
    { name: 'sd-master-0915ceb-bin-Linux-Ubuntu-24.04-x86_64-rocm-10.1.0.zip', browser_download_url: 'https://example.com/lin-rocm.zip' },
    { name: 'sd-master-0915ceb-bin-Linux-Ubuntu-26.04-x86_64-vulkan.zip', browser_download_url: 'https://example.com/lin-vulkan.zip' },
    { name: 'sd-master-0915ceb-bin-Linux-Ubuntu-26.04-x86_64.zip', browser_download_url: 'https://example.com/lin-cpu.zip' },
    { name: 'sd-master-0915ceb-bin-win-cpu-x64.zip', browser_download_url: 'https://example.com/win-cpu.zip' },
    { name: 'sd-master-0915ceb-bin-win-cuda12-x64.zip', browser_download_url: 'https://example.com/win-cuda.zip' },
    { name: 'sd-master-0915ceb-bin-win-vulkan-x64.zip', browser_download_url: 'https://example.com/win-vulkan.zip' },
  ];

  assert.equal(
    selectPrebuiltSdCliAsset(realReleaseAssets, 'win32', 'x64')?.name,
    'sd-master-0915ceb-bin-win-cpu-x64.zip'
  );
  assert.equal(
    selectPrebuiltSdCliAsset(realReleaseAssets, 'linux', 'x64')?.name,
    'sd-master-0915ceb-bin-Linux-Ubuntu-26.04-x86_64.zip'
  );
  assert.equal(
    selectPrebuiltSdCliAsset(realReleaseAssets, 'darwin', 'arm64')?.name,
    'sd-master-0915ceb-bin-Darwin-macOS-26.7.2-arm64.zip'
  );
});
