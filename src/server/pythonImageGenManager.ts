import { ChildProcessWithoutNullStreams, spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import {
  DEFAULT_PYTHON_MODELS_DIR,
  DiscoveredPythonModelFile,
  formatModelFileSize,
  inspectModelFilename,
  pairCompanionModelFiles,
  PythonComputeDevice,
} from '../utils/localImageGenConfig';
import {
  getPreferredVenvPythonPath,
  getSystemPythonCandidates,
  getVenvCandidatePaths,
  probePythonInterpreter,
  PythonCommandSpec,
  stripOptionalQuotes,
} from './pythonEnvSetup';

export const ALLOWED_MODEL_EXTENSIONS = new Set([
  '.gguf',
  '.safetensors',
  '.ckpt',
  '.pt',
  '.bin',
]);

export interface GgufHeaderSummary {
  valid: boolean;
  version?: number;
  tensorCount?: number;
  architecture?: string;
  name?: string;
}

export interface PythonImageGenEngines {
  stableDiffusionCppPython: boolean;
  sdCliBinary: string | null;
  diffusers: boolean;
  torch: boolean;
  gguf: boolean;
  pillow: boolean;
}

export interface PythonImageGenRuntimeStatus {
  ok: boolean;
  ready: boolean;
  serverRunning: boolean;
  serverUrl: string;
  pythonExecutable: string | null;
  pythonVersion: string | null;
  isVenv: boolean;
  defaultModelsDir: string;
  engines: PythonImageGenEngines;
  acceleration: {
    cuda: boolean;
    mps: boolean;
  };
  error?: string | null;
}

export interface PythonModelScanResult {
  ok: boolean;
  scannedDir: string;
  defaultDirCreated: boolean;
  primaryModels: DiscoveredPythonModelFile[];
  textEncoders: DiscoveredPythonModelFile[];
  vaes: DiscoveredPythonModelFile[];
  recommendedPair: {
    modelPath: string;
    textEncoderPath: string;
    vaePath: string;
  } | null;
  error?: string;
}

export class PythonImageGenError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'PythonImageGenError';
    this.status = status;
  }
}

export function getDefaultImageGenModelsDir(rootDir = process.cwd()): string {
  return path.resolve(/*turbopackIgnore: true*/ rootDir, 'models', 'image-gen');
}

export function getPythonImageGenServerUrl(): { port: number; url: string } {
  const rawPort = Number(process.env.PYTHON_IMAGE_GEN_PORT || 8199);
  const port = Number.isFinite(rawPort) && rawPort >= 1024 && rawPort <= 65535 ? rawPort : 8199;
  return { port, url: `http://127.0.0.1:${port}` };
}

/**
 * Pure TypeScript binary GGUF header parser (reads only small prefix bytes).
 * Extracts general.architecture, general.name, version, and tensorCount in <2ms.
 */
export function parseGgufHeaderFromBuffer(buf: Buffer): GgufHeaderSummary {
  if (!Buffer.isBuffer(buf) || buf.length < 24) {
    return { valid: false };
  }
  if (buf.subarray(0, 4).toString('ascii') !== 'GGUF') {
    return { valid: false };
  }

  let offset = 4;
  const version = buf.readUInt32LE(offset);
  offset += 4;
  const tensorCount = Number(buf.readBigUInt64LE(offset));
  offset += 8;
  const kvCount = Number(buf.readBigUInt64LE(offset));
  offset += 8;

  const summary: GgufHeaderSummary = {
    valid: true,
    version,
    tensorCount,
  };

  const readStr = (): string | null => {
    if (offset + 8 > buf.length) return null;
    const len = Number(buf.readBigUInt64LE(offset));
    offset += 8;
    if (!Number.isFinite(len) || len < 0 || offset + len > buf.length) {
      return null;
    }
    const str = buf.subarray(offset, offset + Math.min(len, 1024)).toString('utf8');
    offset += len;
    return str;
  };

  const scalarSize = (vtype: number): number | null => {
    switch (vtype) {
      case 0: // UINT8
      case 1: // INT8
      case 7: // BOOL
        return 1;
      case 2: // UINT16
      case 3: // INT16
        return 2;
      case 4: // UINT32
      case 5: // INT32
      case 6: // FLOAT32
        return 4;
      case 10: // UINT64
      case 11: // INT64
      case 12: // FLOAT64
        return 8;
      default:
        return null;
    }
  };

  const skipValue = (vtype: number, depth = 0): unknown => {
    if (depth > 3) return null;
    const sz = scalarSize(vtype);
    if (sz !== null) {
      if (offset + sz > buf.length) return null;
      const val =
        vtype === 4
          ? buf.readUInt32LE(offset)
          : vtype === 6
            ? buf.readFloatLE(offset)
            : undefined;
      offset += sz;
      return val;
    }
    if (vtype === 8) {
      return readStr();
    }
    if (vtype === 9) {
      if (offset + 12 > buf.length) return null;
      const elemType = buf.readUInt32LE(offset);
      const count = Number(buf.readBigUInt64LE(offset + 4));
      offset += 12;
      if (!Number.isFinite(count) || count < 0 || count > 2_000_000) return null;
      const elemSz = scalarSize(elemType);
      if (elemSz !== null) {
        const total = elemSz * count;
        if (offset + total > buf.length) return null;
        offset += total;
        return `<array[${count}]>`;
      }
      for (let i = 0; i < count; i++) {
        if (skipValue(elemType, depth + 1) === null && offset >= buf.length) return null;
      }
      return `<array[${count}]>`;
    }
    return null;
  };

  const maxKv = Math.min(kvCount, 128);
  for (let i = 0; i < maxKv; i++) {
    const key = readStr();
    if (key === null || offset + 4 > buf.length) break;
    const vtype = buf.readUInt32LE(offset);
    offset += 4;
    const val = skipValue(vtype);
    if (offset > buf.length) break;
    if (key === 'general.architecture' && typeof val === 'string') {
      summary.architecture = val;
    } else if (key === 'general.name' && typeof val === 'string') {
      summary.name = val;
    }
  }

  return summary;
}

export function readGgufHeaderMetadata(filePath: string): GgufHeaderSummary {
  try {
    const fd = fs.openSync(/*turbopackIgnore: true*/ filePath, 'r');
    try {
      const buf = Buffer.alloc(256 * 1024);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      return parseGgufHeaderFromBuffer(buf.subarray(0, bytesRead));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return { valid: false };
  }
}

export function ensureDefaultModelsDirExists(rootDir = process.cwd()): {
  dir: string;
  created: boolean;
} {
  const dir = getDefaultImageGenModelsDir(rootDir);
  let created = false;
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
    created = true;
  }
  const readmePath = path.join(/*turbopackIgnore: true*/ dir, 'README.txt');
  if (!fs.existsSync(/*turbopackIgnore: true*/ readmePath)) {
    try {
      fs.writeFileSync(
        /*turbopackIgnore: true*/ readmePath,
        [
          'Drop your local AI image generation model files here, e.g.:',
          '  - MOSS-Image-Base-UD-Q5_K_XL.gguf (+ companion Qwen3.5 LLM GGUF & VAE)',
          '  - qwen_image_2.1_turbo_Q4_K_M.gguf (+ qwen_2.5_vl_7b & qwen_image_vae)',
          '  - FLUX / SDXL / SD1.5 (.gguf or .safetensors)',
          '',
          'You can organize companion files in subfolders like llm/, clip/, or vae/,',
          'or point the UI to any folder or file path on your disk.',
        ].join('\n'),
        'utf8'
      );
    } catch {
      // ignore non-writable readme failures
    }
  }
  return { dir, created };
}

export function resolveValidatedModelPath(
  rawPath: string,
  options?: { rootDir?: string; required?: boolean; label?: string }
): string {
  const rootDir = options?.rootDir || process.cwd();
  const label = options?.label || 'Model path';
  const clean = stripOptionalQuotes(String(rawPath || ''));
  if (!clean) {
    if (options?.required) {
      throw new PythonImageGenError(`${label} is required.`, 400);
    }
    return '';
  }
  if (clean.includes('\0')) {
    throw new PythonImageGenError(`Invalid characters in ${label}.`, 400);
  }

  const resolved = path.isAbsolute(clean)
    ? path.resolve(/*turbopackIgnore: true*/ clean)
    : path.resolve(/*turbopackIgnore: true*/ rootDir, clean);

  if (!fs.existsSync(/*turbopackIgnore: true*/ resolved)) {
    throw new PythonImageGenError(`${label} not found on disk: ${resolved}`, 404);
  }

  const stat = fs.statSync(/*turbopackIgnore: true*/ resolved);
  if (stat.isDirectory()) {
    const hasDiffusersIndex = fs.existsSync(
      /*turbopackIgnore: true*/ path.join(resolved, 'model_index.json')
    );
    if (!hasDiffusersIndex) {
      throw new PythonImageGenError(
        `${label} points to a directory without model_index.json. Select a .gguf or .safetensors model file.`,
        400
      );
    }
    return resolved;
  }

  if (!stat.isFile()) {
    throw new PythonImageGenError(`${label} must point to a model file.`, 400);
  }

  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_MODEL_EXTENSIONS.has(ext)) {
    throw new PythonImageGenError(
      `Unsupported ${label} extension "${ext || 'none'}". Supported formats: .gguf, .safetensors, .ckpt, .pt, .bin.`,
      400
    );
  }

  return resolved;
}

function buildDiscoveredModelEntry(
  fullPath: string,
  baseScanDir: string,
  sizeBytes: number
): DiscoveredPythonModelFile {
  const filename = path.basename(fullPath);
  const relativePath = path.relative(baseScanDir, fullPath) || filename;
  const isGguf = filename.toLowerCase().endsWith('.gguf');
  const ggufInfo = isGguf ? readGgufHeaderMetadata(fullPath) : null;
  const preset = inspectModelFilename(relativePath, ggufInfo?.architecture);

  const metaParts: string[] = [preset.familyLabel];
  if (preset.quantTag) metaParts.push(preset.quantTag);
  if (sizeBytes > 0) metaParts.push(formatModelFileSize(sizeBytes));

  return {
    id: fullPath,
    path: fullPath,
    relativePath,
    filename,
    label: `${filename} (${metaParts.join(' · ')})`,
    sizeBytes,
    role: preset.role,
    preset,
    ...(ggufInfo?.architecture ? { ggufArchitecture: ggufInfo.architecture } : {}),
    ...(ggufInfo?.name ? { ggufName: ggufInfo.name } : {}),
    ...(typeof ggufInfo?.tensorCount === 'number'
      ? { ggufTensorCount: ggufInfo.tensorCount }
      : {}),
  };
}

export function scanLocalImageGenModels(
  inputDirOrFile?: string,
  rootDir = process.cwd()
): PythonModelScanResult {
  const cleanInput = stripOptionalQuotes(String(inputDirOrFile || '').trim());
  const defaultDir = getDefaultImageGenModelsDir(rootDir);
  let defaultDirCreated = false;

  let targetPath: string;
  if (!cleanInput || cleanInput === DEFAULT_PYTHON_MODELS_DIR) {
    const ensured = ensureDefaultModelsDirExists(rootDir);
    targetPath = ensured.dir;
    defaultDirCreated = ensured.created;
  } else {
    targetPath = path.isAbsolute(cleanInput)
      ? path.resolve(/*turbopackIgnore: true*/ cleanInput)
      : path.resolve(/*turbopackIgnore: true*/ rootDir, cleanInput);
  }

  if (!fs.existsSync(/*turbopackIgnore: true*/ targetPath)) {
    return {
      ok: false,
      scannedDir: targetPath,
      defaultDirCreated: false,
      primaryModels: [],
      textEncoders: [],
      vaes: [],
      recommendedPair: null,
      error: `Model folder or file not found: ${targetPath}`,
    };
  }

  const stat = fs.statSync(/*turbopackIgnore: true*/ targetPath);
  const files: DiscoveredPythonModelFile[] = [];
  const seenPaths = new Set<string>();

  const pushFile = (filePath: string, baseDir: string, sizeBytes: number) => {
    const norm = process.platform === 'win32' ? filePath.toLowerCase() : filePath;
    if (seenPaths.has(norm)) return;
    seenPaths.add(norm);
    files.push(buildDiscoveredModelEntry(filePath, baseDir, sizeBytes));
  };

  if (stat.isFile()) {
    const ext = path.extname(targetPath).toLowerCase();
    if (!ALLOWED_MODEL_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        scannedDir: targetPath,
        defaultDirCreated: false,
        primaryModels: [],
        textEncoders: [],
        vaes: [],
        recommendedPair: null,
        error: `Unsupported model file extension "${ext}". Use .gguf, .safetensors, or .ckpt.`,
      };
    }
    const parentDir = path.dirname(targetPath);
    pushFile(targetPath, parentDir, stat.size);
    // Also scan sibling files in the parent folder to find companion VAEs & Text Encoders
    walkModelDirectory(parentDir, parentDir, 2, pushFile);
  } else if (stat.isDirectory()) {
    walkModelDirectory(targetPath, targetPath, 3, pushFile);
    // If scanning ./models/image-gen, also inspect sibling ./models/clip, ./models/llm, ./models/vae if present
    if (targetPath === defaultDir) {
      const modelsRoot = path.dirname(defaultDir);
      for (const sub of ['clip', 'llm', 'text_encoders', 'vae', 'unet', 'diffusion_models']) {
        const sibling = path.join(/*turbopackIgnore: true*/ modelsRoot, sub);
        if (fs.existsSync(/*turbopackIgnore: true*/ sibling)) {
          walkModelDirectory(sibling, modelsRoot, 2, pushFile);
        }
      }
    }
  }

  files.sort((a, b) => a.filename.localeCompare(b.filename));

  const primaryModels = files.filter(
    (f) => f.role === 'diffusion' || f.role === 'checkpoint'
  );
  const textEncoders = files.filter((f) => f.role === 'text_encoder');
  const vaes = files.filter((f) => f.role === 'vae');

  const firstPrimary = primaryModels[0];
  const recommendedPair = firstPrimary
    ? {
        modelPath: firstPrimary.path,
        ...pairCompanionModelFiles(firstPrimary.path, files),
      }
    : null;

  return {
    ok: true,
    scannedDir: targetPath,
    defaultDirCreated,
    primaryModels,
    textEncoders,
    vaes,
    recommendedPair,
  };
}

function walkModelDirectory(
  currentDir: string,
  baseDir: string,
  maxDepth: number,
  onFile: (fullPath: string, baseDir: string, sizeBytes: number) => void,
  depth = 0
): void {
  if (depth > maxDepth) return;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(/*turbopackIgnore: true*/ currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  // Check if directory itself is a Diffusers pipeline folder
  const hasModelIndex = entries.some((e) => e.isFile() && e.name === 'model_index.json');
  if (hasModelIndex && depth > 0) {
    onFile(currentDir, baseDir, 0);
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '__pycache__' || entry.name === 'gemma4') {
      continue;
    }
    const full = path.join(/*turbopackIgnore: true*/ currentDir, entry.name);
    if (entry.isDirectory()) {
      walkModelDirectory(full, baseDir, maxDepth, onFile, depth + 1);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_MODEL_EXTENSIONS.has(ext)) {
        try {
          const st = fs.statSync(/*turbopackIgnore: true*/ full);
          onFile(full, baseDir, st.size);
        } catch {
          // ignore unreadable entry
        }
      }
    }
  }
}

function resolveAnyWorkingPythonSpec(rootDir = process.cwd()): {
  spec: PythonCommandSpec | null;
  version: string | null;
  isVenv: boolean;
} {
  const candidates = [...getVenvCandidatePaths({ rootDir }), ...getSystemPythonCandidates()];
  for (const spec of candidates) {
    const probe = probePythonInterpreter(spec);
    if (probe.ok) {
      return {
        spec: {
          command: spec.isVenv && spec.argsPrefix.length === 0 ? spec.command : probe.executable,
          argsPrefix: [],
          label: spec.label,
          isVenv: probe.isVenv,
        },
        version: probe.version,
        isVenv: probe.isVenv,
      };
    }
  }
  return { spec: null, version: null, isVenv: false };
}

function runProcessAsync(
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs: number; onOutput?: (line: string) => void }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
        PIP_DISABLE_PIP_VERSION_CHECK: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error(`Command timed out after ${Math.round(options.timeoutMs / 1000)}s`));
    }, options.timeoutMs);

    const onChunk = (chunk: Buffer, isErr: boolean) => {
      const txt = chunk.toString('utf8');
      if (isErr) stderr += txt;
      else stdout += txt;
      if (options.onOutput) {
        for (const line of txt.split(/\r?\n/)) {
          const clean = line.trim();
          if (clean) options.onOutput(clean);
        }
      }
    };

    child.stdout.on('data', (c: Buffer) => onChunk(c, false));
    child.stderr.on('data', (c: Buffer) => onChunk(c, true));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) return;
      resolve({ code: typeof code === 'number' ? code : 1, stdout, stderr });
    });
  });
}

async function ensurePipForPython(
  venvPython: string,
  rootDir: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  const check = await runProcessAsync(venvPython, ['-m', 'pip', '--version'], {
    cwd: rootDir,
    timeoutMs: 15_000,
  }).catch(() => ({ code: 1, stdout: '', stderr: '' }));
  if (check.code === 0) return;

  const ensureRes = await runProcessAsync(venvPython, ['-m', 'ensurepip', '--upgrade'], {
    cwd: rootDir,
    timeoutMs: 60_000,
  }).catch(() => ({ code: 1, stdout: '', stderr: '' }));
  if (ensureRes.code === 0) return;

  onProgress?.('Downloading get-pip.py for .venv...');
  const getPipPath = path.join(os.tmpdir(), `fv-img-get-pip-${process.pid}.py`);
  try {
    const resp = await fetch('https://bootstrap.pypa.io/get-pip.py', {
      signal: AbortSignal.timeout(45_000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    fs.writeFileSync(getPipPath, await resp.text(), 'utf8');
    const res = await runProcessAsync(venvPython, [getPipPath, '--no-warn-script-location'], {
      cwd: rootDir,
      timeoutMs: 120_000,
    });
    if (res.code !== 0) {
      throw new Error(res.stderr.slice(-300) || res.stdout.slice(-300));
    }
  } finally {
    try {
      if (fs.existsSync(getPipPath)) fs.unlinkSync(getPipPath);
    } catch {
      // ignore
    }
  }
}

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

export function selectPrebuiltSdCliAsset(
  assets: GitHubReleaseAsset[],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): GitHubReleaseAsset | undefined {
  const sdArchives = assets.filter((a) => {
    const n = (a.name || '').toLowerCase();
    return (
      n.endsWith('.zip') &&
      !n.startsWith('cudart') &&
      !n.includes('cudart-') &&
      /(?:^|[-_])sd[-_]/.test(n)
    );
  });

  if (platform === 'win32') {
    return (
      sdArchives.find((a) => {
        const n = (a.name || '').toLowerCase();
        return n.includes('win') && n.includes('cpu') && !n.includes('cuda') && !n.includes('rocm');
      }) ||
      sdArchives.find((a) => {
        const n = (a.name || '').toLowerCase();
        return n.includes('win') && n.includes('avx2') && !n.includes('cuda') && !n.includes('rocm');
      }) ||
      sdArchives.find((a) => {
        const n = (a.name || '').toLowerCase();
        return n.includes('win') && n.includes('vulkan');
      }) ||
      sdArchives.find((a) => {
        const n = (a.name || '').toLowerCase();
        return n.includes('win') && !n.includes('cuda') && !n.includes('rocm');
      })
    );
  }

  if (platform === 'darwin') {
    const isArm = arch === 'arm64' || arch === 'aarch64';
    return (
      sdArchives.find((a) => {
        const n = (a.name || '').toLowerCase();
        return (
          (n.includes('macos') || n.includes('darwin')) &&
          (isArm ? n.includes('arm64') || n.includes('aarch64') : n.includes('x64') || n.includes('x86_64'))
        );
      }) ||
      sdArchives.find((a) => {
        const n = (a.name || '').toLowerCase();
        return n.includes('macos') || n.includes('darwin');
      })
    );
  }

  const isArm = arch === 'arm64' || arch === 'aarch64';
  const matchesLinuxArch = (n: string) =>
    isArm
      ? n.includes('arm64') || n.includes('aarch64')
      : n.includes('x64') || n.includes('x86_64') || (!n.includes('arm64') && !n.includes('aarch64'));

  return (
    sdArchives.find((a) => {
      const n = (a.name || '').toLowerCase();
      return (
        (n.includes('linux') || n.includes('ubuntu')) &&
        matchesLinuxArch(n) &&
        !n.includes('cuda') &&
        !n.includes('rocm') &&
        !n.includes('vulkan')
      );
    }) ||
    sdArchives.find((a) => {
      const n = (a.name || '').toLowerCase();
      return (n.includes('linux') || n.includes('ubuntu')) && matchesLinuxArch(n) && n.includes('vulkan');
    }) ||
    sdArchives.find((a) => {
      const n = (a.name || '').toLowerCase();
      return (n.includes('linux') || n.includes('ubuntu')) && !n.includes('cuda') && !n.includes('rocm');
    })
  );
}

async function downloadPrebuiltSdCliBinary(
  rootDir: string,
  onProgress?: (msg: string) => void
): Promise<string | null> {
  try {
    onProgress?.('Checking official stable-diffusion.cpp prebuilt release...');
    const releaseResp = await fetch(
      'https://api.github.com/repos/leejet/stable-diffusion.cpp/releases/latest',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'FrameVault-Local-ImageGen',
        },
        signal: AbortSignal.timeout(20_000),
      }
    );
    if (!releaseResp.ok) return null;
    const releaseJson = (await releaseResp.json()) as {
      assets?: GitHubReleaseAsset[];
    };
    const assets = Array.isArray(releaseJson.assets) ? releaseJson.assets : [];

    const candidate = selectPrebuiltSdCliAsset(assets, process.platform, process.arch);

    if (!candidate?.browser_download_url) return null;

    onProgress?.(`Downloading ${candidate.name} into python/bin/...`);
    const binResp = await fetch(candidate.browser_download_url, {
      signal: AbortSignal.timeout(180_000),
    });
    if (!binResp.ok) return null;

    const zipBuf = Buffer.from(await binResp.arrayBuffer());
    const zip = await JSZip.loadAsync(zipBuf);
    const binDir = path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'bin');
    fs.mkdirSync(/*turbopackIgnore: true*/ binDir, { recursive: true });

    let foundExePath: string | null = null;
    for (const [entryName, fileObj] of Object.entries(zip.files)) {
      if (fileObj.dir) continue;
      const base = path.basename(entryName);
      if (!base) continue;
      const outPath = path.join(/*turbopackIgnore: true*/ binDir, base);
      const data = await fileObj.async('nodebuffer');
      fs.writeFileSync(/*turbopackIgnore: true*/ outPath, data);
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(/*turbopackIgnore: true*/ outPath, 0o755);
        } catch {
          // ignore
        }
      }
      if (/^(?:sd-cli|sd)(?:\.exe)?$/i.test(base)) {
        foundExePath = outPath;
      }
    }
    return foundExePath;
  } catch {
    return null;
  }
}

export function hasSdCliBinaryOnDisk(rootDir = process.cwd()): boolean {
  const exeNames = process.platform === 'win32' ? ['sd-cli.exe', 'sd.exe'] : ['sd-cli', 'sd'];
  const searchDirs = [
    path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'bin'),
    path.resolve(/*turbopackIgnore: true*/ rootDir, 'models', 'bin'),
    path.resolve(/*turbopackIgnore: true*/ rootDir, 'models', 'image-gen', 'bin'),
  ];
  for (const dir of searchDirs) {
    for (const name of exeNames) {
      if (fs.existsSync(path.join(/*turbopackIgnore: true*/ dir, name))) {
        return true;
      }
    }
  }
  return false;
}

export function autoPairCompanionsForModel(
  resolvedModelPath: string,
  options?: {
    rootDir?: string;
    textEncoderPath?: string;
    vaePath?: string;
  }
): {
  textEncoderPath: string;
  vaePath: string;
} {
  const rootDir = options?.rootDir || process.cwd();
  let textEncoderPath = (options?.textEncoderPath || '').trim();
  let vaePath = (options?.vaePath || '').trim();
  if (textEncoderPath && vaePath) {
    return { textEncoderPath, vaePath };
  }

  const modelDir = path.dirname(resolvedModelPath);
  const localScan = scanLocalImageGenModels(modelDir, rootDir);
  const candidateFiles: DiscoveredPythonModelFile[] = [
    ...localScan.textEncoders,
    ...localScan.vaes,
  ];

  const defaultDir = getDefaultImageGenModelsDir(rootDir);
  if (path.resolve(/*turbopackIgnore: true*/ modelDir) !== defaultDir && fs.existsSync(/*turbopackIgnore: true*/ defaultDir)) {
    const defaultScan = scanLocalImageGenModels(defaultDir, rootDir);
    candidateFiles.push(...defaultScan.textEncoders, ...defaultScan.vaes);
  }

  if (candidateFiles.length > 0) {
    const paired = pairCompanionModelFiles(resolvedModelPath, candidateFiles);
    if (!textEncoderPath && paired.textEncoderPath) {
      textEncoderPath = paired.textEncoderPath;
    }
    if (!vaePath && paired.vaePath) {
      vaePath = paired.vaePath;
    }
  }

  return { textEncoderPath, vaePath };
}

class PythonImageGenManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private startPromise: Promise<string> | null = null;
  private stderrTail: string[] = [];
  private lastError: string | null = null;

  public async getStatus(rootDir = process.cwd()): Promise<PythonImageGenRuntimeStatus> {
    const { url } = getPythonImageGenServerUrl();
    const { dir } = ensureDefaultModelsDirExists(rootDir);
    const py = resolveAnyWorkingPythonSpec(rootDir);
    const scriptPath = path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'image_gen_server.py');

    // Fast path: check live server first
    try {
      const resp = await fetch(`${url}/health`, {
        signal: AbortSignal.timeout(1200),
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = await resp.json();
        return {
          ok: true,
          ready: Boolean(data?.ready),
          serverRunning: true,
          serverUrl: url,
          pythonExecutable: data?.pythonExecutable || py.spec?.command || null,
          pythonVersion: data?.pythonVersion || py.version,
          isVenv: py.isVenv,
          defaultModelsDir: dir,
          engines: data?.engines || {
            stableDiffusionCppPython: false,
            sdCliBinary: null,
            diffusers: false,
            torch: false,
            gguf: false,
            pillow: false,
          },
          acceleration: data?.acceleration || { cuda: false, mps: false },
          error: null,
        };
      }
    } catch {
      // Server not running yet; inspect via --check
    }

    if (!py.spec || !fs.existsSync(/*turbopackIgnore: true*/ scriptPath)) {
      return {
        ok: false,
        ready: false,
        serverRunning: false,
        serverUrl: url,
        pythonExecutable: py.spec?.command || null,
        pythonVersion: py.version,
        isVenv: py.isVenv,
        defaultModelsDir: dir,
        engines: {
          stableDiffusionCppPython: false,
          sdCliBinary: null,
          diffusers: false,
          torch: false,
          gguf: false,
          pillow: false,
        },
        acceleration: { cuda: false, mps: false },
        error: !py.spec
          ? 'Python 3.9+ interpreter not found on this system.'
          : 'python/image_gen_server.py not found.',
      };
    }

    const checkRes = spawnSync(py.spec.command, [...py.spec.argsPrefix, scriptPath, '--check'], {
      cwd: rootDir,
      encoding: 'utf8',
      timeout: 8000,
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });

    if (checkRes.status === 0 && checkRes.stdout) {
      try {
        const parsed = JSON.parse(checkRes.stdout.trim());
        return {
          ok: true,
          ready: Boolean(parsed?.ready),
          serverRunning: false,
          serverUrl: url,
          pythonExecutable: parsed?.pythonExecutable || py.spec.command,
          pythonVersion: parsed?.pythonVersion || py.version,
          isVenv: py.isVenv,
          defaultModelsDir: dir,
          engines: parsed?.engines,
          acceleration: parsed?.acceleration || { cuda: false, mps: false },
          error: this.lastError,
        };
      } catch {
        // fall through
      }
    }

    return {
      ok: false,
      ready: false,
      serverRunning: false,
      serverUrl: url,
      pythonExecutable: py.spec.command,
      pythonVersion: py.version,
      isVenv: py.isVenv,
      defaultModelsDir: dir,
      engines: {
        stableDiffusionCppPython: false,
        sdCliBinary: null,
        diffusers: false,
        torch: false,
        gguf: false,
        pillow: false,
      },
      acceleration: { cuda: false, mps: false },
      error: (checkRes.stderr || '').trim() || this.lastError,
    };
  }

  public async setupRuntime(options?: {
    rootDir?: string;
    includeDiffusers?: boolean;
    onProgress?: (stage: string) => void;
  }): Promise<PythonImageGenRuntimeStatus> {
    const rootDir = options?.rootDir || process.cwd();
    const onProgress = options?.onProgress;
    const venvDir = path.resolve(/*turbopackIgnore: true*/ rootDir, '.venv');

    let py = resolveAnyWorkingPythonSpec(rootDir);
    if (!py.spec) {
      throw new PythonImageGenError(
        'Python 3.9+ was not found on this machine. Install Python 3.10–3.12 first.',
        500
      );
    }

    let venvPython = getPreferredVenvPythonPath(venvDir);
    if (!fs.existsSync(/*turbopackIgnore: true*/ venvPython)) {
      onProgress?.(`Creating .venv virtual environment at ${venvDir}...`);
      let res = await runProcessAsync(
        py.spec.command,
        [...py.spec.argsPrefix, '-m', 'venv', venvDir],
        { cwd: rootDir, timeoutMs: 90_000 }
      );
      if (res.code !== 0) {
        res = await runProcessAsync(
          py.spec.command,
          [...py.spec.argsPrefix, '-m', 'venv', '--without-pip', venvDir],
          { cwd: rootDir, timeoutMs: 90_000 }
        );
        if (res.code !== 0) {
          throw new PythonImageGenError(
            `Failed to create .venv: ${res.stderr.slice(-300) || res.stdout.slice(-300)}`,
            500
          );
        }
      }
      venvPython = getPreferredVenvPythonPath(venvDir);
    }

    await ensurePipForPython(venvPython, rootDir, onProgress);

    onProgress?.('Installing Pillow & GGUF metadata reader into .venv...');
    await runProcessAsync(
      venvPython,
      ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', 'pillow>=10.0.0', 'gguf>=0.10.0'],
      {
        cwd: rootDir,
        timeoutMs: 180_000,
        onOutput: (line) => {
          if (/collecting|downloading|installing|successfully/i.test(line)) {
            onProgress?.(line.slice(0, 120));
          }
        },
      }
    );

    onProgress?.('Installing stable-diffusion-cpp-python (GGUF DiT/UNet engine)...');
    const sdcppRes = await runProcessAsync(
      venvPython,
      ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', 'stable-diffusion-cpp-python>=0.4.0'],
      {
        cwd: rootDir,
        timeoutMs: 420_000,
        onOutput: (line) => {
          if (/collecting|downloading|building|installing|successfully/i.test(line)) {
            onProgress?.(line.slice(0, 120));
          }
        },
      }
    ).catch((err) => ({ code: 1, stdout: '', stderr: String(err?.message || '') }));

    if (sdcppRes.code !== 0) {
      onProgress?.(
        'stable-diffusion-cpp-python wheel/build unavailable; fetching prebuilt sd-cli binary fallback...'
      );
      const binPath = await downloadPrebuiltSdCliBinary(rootDir, onProgress);
      if (!binPath) {
        throw new PythonImageGenError(
          `Could not install stable-diffusion-cpp-python (${sdcppRes.stderr.slice(-260)}) or download prebuilt sd-cli binary. Install cmake + C++ build tools locally or place sd-cli in python/bin/.`,
          500
        );
      }
    } else if (!hasSdCliBinaryOnDisk(rootDir)) {
      onProgress?.(
        'Fetching latest prebuilt sd-cli binary as companion fallback for newer GGUF models...'
      );
      await downloadPrebuiltSdCliBinary(rootDir, onProgress).catch(() => null);
    }

    if (options?.includeDiffusers) {
      onProgress?.('Installing optional diffusers + torch pipeline support...');
      await runProcessAsync(
        venvPython,
        ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', 'torch', 'diffusers', 'transformers', 'accelerate', 'safetensors'],
        {
          cwd: rootDir,
          timeoutMs: 600_000,
          onOutput: (line) => {
            if (/collecting|downloading|installing|successfully/i.test(line)) {
              onProgress?.(line.slice(0, 120));
            }
          },
        }
      );
    }

    // Restart server cleanly so new imports/binaries are picked up
    this.shutdown();
    await this.ensureServerRunning(rootDir);
    return this.getStatus(rootDir);
  }

  public async ensureServerRunning(rootDir = process.cwd()): Promise<string> {
    const { port, url } = getPythonImageGenServerUrl();

    try {
      const resp = await fetch(`${url}/health`, {
        signal: AbortSignal.timeout(1000),
        cache: 'no-store',
      });
      if (resp.ok) {
        this.lastError = null;
        return url;
      }
    } catch {
      // Not yet running
    }

    if (this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = (async () => {
      const scriptPath = path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'image_gen_server.py');
      if (!fs.existsSync(/*turbopackIgnore: true*/ scriptPath)) {
        throw new PythonImageGenError(`Python image server script missing at ${scriptPath}`, 500);
      }

      const py = resolveAnyWorkingPythonSpec(rootDir);
      if (!py.spec) {
        throw new PythonImageGenError(
          'Python 3.9+ interpreter not found. Install Python 3.10–3.12 first.',
          500
        );
      }

      this.stderrTail = [];
      this.lastError = null;

      const child = spawn(
        py.spec.command,
        [...py.spec.argsPrefix, scriptPath, '--host', '127.0.0.1', '--port', String(port)],
        {
          cwd: rootDir,
          windowsHide: true,
          env: {
            ...process.env,
            PYTHONUNBUFFERED: '1',
            PYTHONUTF8: '1',
            PYTHONIOENCODING: 'utf-8',
          },
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );

      const pushLog = (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim();
        if (!text) return;
        this.stderrTail.push(text);
        if (this.stderrTail.length > 25) this.stderrTail.shift();
      };
      child.stdout.on('data', pushLog);
      child.stderr.on('data', pushLog);
      child.on('exit', (code, signal) => {
        if (this.proc === child) this.proc = null;
        if (code !== 0 && code !== null) {
          this.lastError = `Built-in Python image server exited (code=${code}, signal=${signal ?? 'none'}): ${this.stderrTail.slice(-3).join(' | ')}`;
        }
      });
      child.on('error', (err) => {
        this.lastError = err.message;
        if (this.proc === child) this.proc = null;
      });
      this.proc = child;

      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        try {
          const check = await fetch(`${url}/health`, {
            signal: AbortSignal.timeout(800),
            cache: 'no-store',
          });
          if (check.ok) {
            return url;
          }
        } catch {
          // wait
        }
        if (!this.proc || this.proc.exitCode !== null) {
          throw new PythonImageGenError(
            this.lastError || 'Built-in Python image server failed to start.',
            500
          );
        }
        await new Promise((r) => setTimeout(r, 250));
      }

      throw new PythonImageGenError('Timed out waiting for built-in Python image server.', 504);
    })().finally(() => {
      this.startPromise = null;
    });

    return this.startPromise;
  }

  public async generate(options: {
    rootDir?: string;
    modelPath: string;
    textEncoderPath?: string;
    vaePath?: string;
    device?: PythonComputeDevice;
    clipOnCpu?: boolean;
    mode: 'txt2img' | 'img2img';
    prompt: string;
    negativePrompt?: string;
    width: number;
    height: number;
    steps: number;
    cfgScale: number;
    sampler: string;
    seed: number;
    batchCount: number;
    denoisingStrength?: number;
    initImageDataUrl?: string;
    signal?: AbortSignal;
  }): Promise<{
    images: string[];
    seed: number;
    durationMs: number;
    engineUsed: string;
  }> {
    const rootDir = options.rootDir || process.cwd();
    const resolvedModelPath = resolveValidatedModelPath(options.modelPath, {
      rootDir,
      required: true,
      label: 'Model file',
    });
    const explicitTextEncoder = resolveValidatedModelPath(options.textEncoderPath || '', {
      rootDir,
      required: false,
      label: 'Text Encoder / LLM file',
    });
    const explicitVae = resolveValidatedModelPath(options.vaePath || '', {
      rootDir,
      required: false,
      label: 'VAE file',
    });

    const autoPaired = autoPairCompanionsForModel(resolvedModelPath, {
      rootDir,
      textEncoderPath: explicitTextEncoder,
      vaePath: explicitVae,
    });
    const resolvedTextEncoder = autoPaired.textEncoderPath;
    const resolvedVae = autoPaired.vaePath;

    const preset = inspectModelFilename(resolvedModelPath);
    const serverUrl = await this.ensureServerRunning(rootDir);

    const postGenerate = async () => {
      const resp = await fetch(`${serverUrl}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelPath: resolvedModelPath,
          textEncoderPath: resolvedTextEncoder,
          vaePath: resolvedVae,
          device: options.device || 'auto',
          clipOnCpu: options.clipOnCpu !== false,
          flowShift: preset.recommendedShift,
          mode: options.mode,
          prompt: options.prompt,
          negativePrompt: options.negativePrompt || '',
          width: options.width,
          height: options.height,
          steps: options.steps,
          cfgScale: options.cfgScale,
          sampler: options.sampler,
          seed: options.seed,
          batchCount: options.batchCount,
          denoisingStrength: options.denoisingStrength ?? 0.65,
          initImageDataUrl: options.initImageDataUrl,
        }),
        signal: options.signal ?? AbortSignal.timeout(600_000),
      });
      const json = await resp.json().catch(() => ({}));
      return { resp, json };
    };

    let { resp, json } = await postGenerate();
    if (!resp.ok) {
      const errText = String(json?.error || '');
      const shouldAutoFetchSdCli =
        /null pointer|sd_ctx|diffusion_model_path/i.test(errText) &&
        !hasSdCliBinaryOnDisk(rootDir) &&
        !options.signal?.aborted;

      if (shouldAutoFetchSdCli) {
        const fetchedBin = await downloadPrebuiltSdCliBinary(rootDir).catch(() => null);
        if (fetchedBin) {
          ({ resp, json } = await postGenerate());
        }
      }

      if (!resp.ok) {
        throw new PythonImageGenError(
          json?.error || `Built-in Python image server failed (HTTP ${resp.status}).`,
          resp.status
        );
      }
    }

    const rawImages: string[] = Array.isArray(json?.images) ? json.images : [];
    const dataUrls = rawImages
      .filter((b64): b64 is string => typeof b64 === 'string' && b64.length > 0)
      .map((b64) => (b64.startsWith('data:image/') ? b64 : `data:image/png;base64,${b64}`));

    if (dataUrls.length === 0) {
      throw new PythonImageGenError('Built-in Python server completed without image output.', 500);
    }

    return {
      images: dataUrls,
      seed: typeof json?.seed === 'number' ? json.seed : options.seed,
      durationMs: typeof json?.durationMs === 'number' ? json.durationMs : 1000,
      engineUsed: String(json?.engineUsed || 'python-builtin'),
    };
  }

  public shutdown() {
    try {
      this.proc?.kill('SIGTERM');
    } catch {
      // ignore
    }
    this.proc = null;
  }
}

const globalPyImgGenKey = '__framevault_python_image_gen_manager__';
const globalScope = globalThis as typeof globalThis & {
  [globalPyImgGenKey]?: PythonImageGenManager;
};

export function getPythonImageGenManager(): PythonImageGenManager {
  if (!globalScope[globalPyImgGenKey]) {
    globalScope[globalPyImgGenKey] = new PythonImageGenManager();
  }
  return globalScope[globalPyImgGenKey];
}
