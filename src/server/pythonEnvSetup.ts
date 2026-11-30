import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const REQUIRED_PYTHON_MODULES = [
  'cv2',
  'numpy',
  'PIL',
  'onnxruntime',
  'sklearn',
  'mediapipe',
  'insightface',
] as const;

export interface PythonCommandSpec {
  command: string;
  argsPrefix: string[];
  label: string;
  isVenv: boolean;
}

export interface PythonProbeResult {
  ok: boolean;
  executable: string;
  version: string;
  major: number;
  minor: number;
  isVenv: boolean;
  missingModules: string[];
  error?: string;
}

export interface PythonRuntimeStatus {
  ready: boolean;
  platform: NodeJS.Platform;
  pythonExecutable: string | null;
  pythonVersion: string | null;
  isVenv: boolean;
  venvDir: string;
  venvExists: boolean;
  missingModules: string[];
  modelsReady: boolean;
  missingModels: string[];
  basePythonAvailable: boolean;
  basePythonCommand: string | null;
  error: string | null;
}

export function stripOptionalQuotes(value: string): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isWindowsStoreStubPath(exePath: string): boolean {
  const normalized = (exePath || '').replace(/\//g, '\\').toLowerCase();
  return normalized.includes('\\microsoft\\windowsapps\\python');
}

export function getVenvPythonRelativeCandidates(
  platform: NodeJS.Platform = process.platform
): string[][] {
  if (platform === 'win32') {
    return [
      ['Scripts', 'python.exe'],
      ['Scripts', 'python3.exe'],
      ['bin', 'python.exe'],
      ['bin', 'python'],
    ];
  }
  return [
    ['bin', 'python3'],
    ['bin', 'python'],
    ['Scripts', 'python.exe'],
  ];
}

export function getPreferredVenvPythonPath(
  venvDir: string,
  platform: NodeJS.Platform = process.platform,
  existsFn: (p: string) => boolean = (p) => fs.existsSync(/*turbopackIgnore: true*/ p)
): string {
  const rels = getVenvPythonRelativeCandidates(platform);
  for (const parts of rels) {
    const candidate = path.resolve(/*turbopackIgnore: true*/ venvDir, ...parts);
    if (existsFn(candidate)) {
      return candidate;
    }
  }
  return platform === 'win32'
    ? path.resolve(/*turbopackIgnore: true*/ venvDir, 'Scripts', 'python.exe')
    : path.resolve(/*turbopackIgnore: true*/ venvDir, 'bin', 'python');
}

export function getVenvCandidatePaths(options: {
  rootDir: string;
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  existsFn?: (p: string) => boolean;
}): PythonCommandSpec[] {
  const {
    rootDir,
    platform = process.platform,
    env = process.env,
    existsFn = (p) => fs.existsSync(/*turbopackIgnore: true*/ p),
  } = options;

  const candidates: PythonCommandSpec[] = [];
  const seen = new Set<string>();
  const pushUnique = (exePath: string, label: string, isVenv: boolean) => {
    const clean = stripOptionalQuotes(exePath);
    if (!clean || !existsFn(clean)) return;
    const resolved = path.resolve(/*turbopackIgnore: true*/ clean);
    const key = platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({
      command: resolved,
      argsPrefix: [],
      label,
      isVenv,
    });
  };

  const envPython = stripOptionalQuotes(env.HUMAN_CLASSIFIER_PYTHON || '');
  if (envPython) {
    pushUnique(envPython, 'HUMAN_CLASSIFIER_PYTHON', envPython.toLowerCase().includes('venv'));
  }

  const virtualEnv = stripOptionalQuotes(env.VIRTUAL_ENV || '');
  if (virtualEnv) {
    for (const rel of getVenvPythonRelativeCandidates(platform)) {
      pushUnique(path.resolve(/*turbopackIgnore: true*/ virtualEnv, ...rel), 'VIRTUAL_ENV', true);
    }
  }

  const venvRoots = [
    path.resolve(/*turbopackIgnore: true*/ rootDir, '.venv'),
    path.resolve(/*turbopackIgnore: true*/ rootDir, 'venv'),
    path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', '.venv'),
    path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'venv'),
  ];

  for (const venvDir of venvRoots) {
    for (const rel of getVenvPythonRelativeCandidates(platform)) {
      pushUnique(path.resolve(/*turbopackIgnore: true*/ venvDir, ...rel), path.basename(venvDir), true);
    }
  }

  return candidates;
}

export function getSystemPythonCandidates(options?: {
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  existsFn?: (p: string) => boolean;
}): PythonCommandSpec[] {
  const {
    platform = process.platform,
    env = process.env,
    existsFn = (p) => fs.existsSync(/*turbopackIgnore: true*/ p),
  } = options || {};

  const out: PythonCommandSpec[] = [];
  const seen = new Set<string>();
  const add = (command: string, argsPrefix: string[] = []) => {
    const key = `${command}::${argsPrefix.join(' ')}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      command,
      argsPrefix,
      label: argsPrefix.length > 0 ? `${command} ${argsPrefix.join(' ')}` : command,
      isVenv: false,
    });
  };

  if (platform === 'win32') {
    add('py', ['-3.12']);
    add('py', ['-3.11']);
    add('py', ['-3.10']);
    add('py', ['-3']);
    add('py', []);
    add('python', []);
    add('python.exe', []);
    add('python3', []);

    const localAppData = env.LOCALAPPDATA || '';
    const programFiles = env.ProgramFiles || 'C:\\Program Files';
    const versions = ['Python312', 'Python311', 'Python310', 'Python39'];
    for (const ver of versions) {
      if (localAppData) {
        const p = path.win32.join(localAppData, 'Programs', 'Python', ver, 'python.exe');
        if (existsFn(p)) add(p, []);
      }
      const pf = path.win32.join(programFiles, ver, 'python.exe');
      if (existsFn(pf)) add(pf, []);
      const rootWin = path.win32.join('C:\\', ver, 'python.exe');
      if (existsFn(rootWin)) add(rootWin, []);
    }
    return out;
  }

  if (platform === 'darwin') {
    add('python3', []);
    add('python', []);
    add('/opt/homebrew/bin/python3', []);
    add('/usr/local/bin/python3', []);
    add('python3.12', []);
    add('python3.11', []);
    add('python3.10', []);
    add('/usr/bin/python3', []);
    return out;
  }

  // Linux & other POSIX
  add('python3', []);
  add('python', []);
  add('python3.12', []);
  add('python3.11', []);
  add('python3.10', []);
  add('python3.9', []);
  add('/usr/bin/python3', []);
  add('/usr/local/bin/python3', []);
  return out;
}

const PROBE_PY_CODE = [
  'import sys, importlib.util, json',
  `mods = ${JSON.stringify(REQUIRED_PYTHON_MODULES)}`,
  'missing = [m for m in mods if importlib.util.find_spec(m) is None]',
  'is_venv = (sys.prefix != getattr(sys, "base_prefix", sys.prefix)) or hasattr(sys, "real_prefix")',
  'print(json.dumps({"executable": sys.executable, "major": sys.version_info[0], "minor": sys.version_info[1], "version": f"{sys.version_info[0]}.{sys.version_info[1]}.{sys.version_info[2]}", "isVenv": bool(is_venv), "missing": missing}))',
].join('; ');

export function probePythonInterpreter(
  spec: PythonCommandSpec,
  timeoutMs = 8000
): PythonProbeResult {
  try {
    const res = spawnSync(spec.command, [...spec.argsPrefix, '-c', PROBE_PY_CODE], {
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
      },
    });

    if (res.error) {
      return {
        ok: false,
        executable: spec.command,
        version: '',
        major: 0,
        minor: 0,
        isVenv: spec.isVenv,
        missingModules: [...REQUIRED_PYTHON_MODULES],
        error: res.error.message,
      };
    }

    if (res.status !== 0) {
      const stderr = (res.stderr || '').trim();
      return {
        ok: false,
        executable: spec.command,
        version: '',
        major: 0,
        minor: 0,
        isVenv: spec.isVenv,
        missingModules: [...REQUIRED_PYTHON_MODULES],
        error: stderr || `Exited with code ${res.status}`,
      };
    }

    const line = (res.stdout || '')
      .trim()
      .split(/\r?\n/)
      .filter((l) => l.trim().startsWith('{'))
      .pop();
    if (!line) {
      return {
        ok: false,
        executable: spec.command,
        version: '',
        major: 0,
        minor: 0,
        isVenv: spec.isVenv,
        missingModules: [...REQUIRED_PYTHON_MODULES],
        error: 'No JSON probe output',
      };
    }

    const parsed = JSON.parse(line) as {
      executable?: string;
      major?: number;
      minor?: number;
      version?: string;
      isVenv?: boolean;
      missing?: string[];
    };

    const resolvedExe = parsed.executable || spec.command;
    if (process.platform === 'win32' && isWindowsStoreStubPath(resolvedExe)) {
      return {
        ok: false,
        executable: resolvedExe,
        version: '',
        major: 0,
        minor: 0,
        isVenv: false,
        missingModules: [...REQUIRED_PYTHON_MODULES],
        error: 'Windows Store Python alias stub skipped',
      };
    }

    const major = Number(parsed.major || 0);
    const minor = Number(parsed.minor || 0);
    const missing = Array.isArray(parsed.missing) ? parsed.missing : [...REQUIRED_PYTHON_MODULES];
    const versionOk = major > 3 || (major === 3 && minor >= 9);

    return {
      ok: versionOk,
      executable: resolvedExe,
      version: parsed.version || `${major}.${minor}`,
      major,
      minor,
      isVenv: Boolean(parsed.isVenv ?? spec.isVenv),
      missingModules: missing,
      error: versionOk ? undefined : `Python >= 3.9 required (found ${parsed.version || major})`,
    };
  } catch (err: any) {
    return {
      ok: false,
      executable: spec.command,
      version: '',
      major: 0,
      minor: 0,
      isVenv: spec.isVenv,
      missingModules: [...REQUIRED_PYTHON_MODULES],
      error: err?.message || 'Probe failed',
    };
  }
}

export function checkOfflineModelsPresence(rootDir: string): {
  modelsReady: boolean;
  missingModels: string[];
} {
  const modelsRoot = path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'models');
  const requiredPaths = [
    {
      label: 'InsightFace buffalo_l (det_10g.onnx)',
      filePath: path.join(modelsRoot, 'insightface', 'models', 'buffalo_l', 'det_10g.onnx'),
    },
    {
      label: 'InsightFace buffalo_l (w600k_r50.onnx)',
      filePath: path.join(modelsRoot, 'insightface', 'models', 'buffalo_l', 'w600k_r50.onnx'),
    },
    {
      label: 'MediaPipe Pose Landmarker (pose_landmarker_full.task)',
      filePath: path.join(modelsRoot, 'mediapipe', 'pose_landmarker_full.task'),
    },
  ];

  const missingModels = requiredPaths
    .filter((entry) => !fs.existsSync(/*turbopackIgnore: true*/ entry.filePath))
    .map((entry) => entry.label);

  return {
    modelsReady: missingModels.length === 0,
    missingModels,
  };
}

export function resolveBestExistingPython(rootDir = process.cwd()): {
  readySpec: PythonCommandSpec | null;
  readyProbe: PythonProbeResult | null;
  firstWorkingProbe: PythonProbeResult | null;
  basePythonSpec: PythonCommandSpec | null;
  basePythonProbe: PythonProbeResult | null;
} {
  const venvCandidates = getVenvCandidatePaths({ rootDir });
  const sysCandidates = getSystemPythonCandidates();

  let firstWorkingProbe: PythonProbeResult | null = null;
  let basePythonSpec: PythonCommandSpec | null = null;
  let basePythonProbe: PythonProbeResult | null = null;

  for (const spec of [...venvCandidates, ...sysCandidates]) {
    const probe = probePythonInterpreter(spec);
    if (!probe.ok) continue;

    if (!firstWorkingProbe) {
      firstWorkingProbe = probe;
    }
    if (!spec.isVenv && !probe.isVenv && !basePythonSpec) {
      basePythonSpec = spec;
      basePythonProbe = probe;
    }

    if (probe.missingModules.length === 0) {
      return {
        readySpec: {
          command: spec.isVenv && spec.argsPrefix.length === 0 ? spec.command : probe.executable,
          argsPrefix: [],
          label: spec.label,
          isVenv: probe.isVenv,
        },
        readyProbe: probe,
        firstWorkingProbe,
        basePythonSpec: basePythonSpec || spec,
        basePythonProbe: basePythonProbe || probe,
      };
    }
  }

  // If no non-venv system python was tracked yet (e.g. only venv existed), fall back to firstWorkingProbe
  if (!basePythonSpec && firstWorkingProbe) {
    basePythonSpec = {
      command: firstWorkingProbe.executable,
      argsPrefix: [],
      label: firstWorkingProbe.executable,
      isVenv: firstWorkingProbe.isVenv,
    };
    basePythonProbe = firstWorkingProbe;
  }

  return {
    readySpec: null,
    readyProbe: null,
    firstWorkingProbe,
    basePythonSpec,
    basePythonProbe,
  };
}

export function getPythonRuntimeStatus(rootDir = process.cwd()): PythonRuntimeStatus {
  const venvDir = path.resolve(/*turbopackIgnore: true*/ rootDir, '.venv');
  const venvExists = fs.existsSync(/*turbopackIgnore: true*/ venvDir);
  const { modelsReady, missingModels } = checkOfflineModelsPresence(rootDir);
  const discovery = resolveBestExistingPython(rootDir);

  if (discovery.readyProbe) {
    return {
      ready: modelsReady,
      platform: process.platform,
      pythonExecutable: discovery.readyProbe.executable,
      pythonVersion: discovery.readyProbe.version,
      isVenv: discovery.readyProbe.isVenv,
      venvDir,
      venvExists,
      missingModules: [],
      modelsReady,
      missingModels,
      basePythonAvailable: Boolean(discovery.basePythonProbe),
      basePythonCommand: discovery.basePythonProbe?.executable || null,
      error: modelsReady
        ? null
        : `Offline model weights missing (${missingModels.join(', ')}). Run setup to download them.`,
    };
  }

  const probe = discovery.firstWorkingProbe;
  return {
    ready: false,
    platform: process.platform,
    pythonExecutable: probe?.executable || null,
    pythonVersion: probe?.version || null,
    isVenv: Boolean(probe?.isVenv),
    venvDir,
    venvExists,
    missingModules: probe?.missingModules || [...REQUIRED_PYTHON_MODULES],
    modelsReady,
    missingModels,
    basePythonAvailable: Boolean(discovery.basePythonProbe),
    basePythonCommand: discovery.basePythonProbe?.executable || null,
    error: !probe
      ? 'Python 3.9+ was not found on this machine. Install Python 3.10–3.12 (with python3 on Linux/macOS or python/py on Windows) or set HUMAN_CLASSIFIER_PYTHON.'
      : `Missing Python packages in ${probe.isVenv ? '.venv' : 'system Python'}: ${probe.missingModules.join(', ')}`,
  };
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
      reject(new Error(`Command timed out after ${Math.round(options.timeoutMs / 1000)}s: ${command} ${args.join(' ')}`));
    }, options.timeoutMs);

    const handleChunk = (buf: Buffer, isErr: boolean) => {
      const text = buf.toString('utf8');
      if (isErr) stderr += text;
      else stdout += text;
      if (options.onOutput) {
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed) options.onOutput(trimmed);
        }
      }
    };

    child.stdout.on('data', (c: Buffer) => handleChunk(c, false));
    child.stderr.on('data', (c: Buffer) => handleChunk(c, true));

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) return;
      resolve({
        code: typeof code === 'number' ? code : 1,
        stdout,
        stderr,
      });
    });
  });
}

async function ensurePipInVenv(
  venvPython: string,
  rootDir: string,
  onProgress?: (stage: string) => void
): Promise<void> {
  const pipCheck = await runProcessAsync(venvPython, ['-m', 'pip', '--version'], {
    cwd: rootDir,
    timeoutMs: 15_000,
  }).catch(() => ({ code: 1, stdout: '', stderr: '' }));

  if (pipCheck.code === 0) return;

  onProgress?.('Bootstrapping pip inside .venv...');
  const ensurePipRes = await runProcessAsync(venvPython, ['-m', 'ensurepip', '--upgrade'], {
    cwd: rootDir,
    timeoutMs: 60_000,
  }).catch(() => ({ code: 1, stdout: '', stderr: '' }));

  if (ensurePipRes.code === 0) return;

  onProgress?.('Downloading get-pip.py for .venv...');
  const getPipPath = path.join(os.tmpdir(), `framevault-get-pip-${process.pid}.py`);
  try {
    const resp = await fetch('https://bootstrap.pypa.io/get-pip.py', {
      signal: AbortSignal.timeout(45_000),
    });
    if (!resp.ok) {
      throw new Error(`Failed to download get-pip.py (HTTP ${resp.status})`);
    }
    const scriptText = await resp.text();
    fs.writeFileSync(getPipPath, scriptText, 'utf8');

    const installPipRes = await runProcessAsync(
      venvPython,
      [getPipPath, '--no-warn-script-location'],
      {
        cwd: rootDir,
        timeoutMs: 120_000,
      }
    );
    if (installPipRes.code !== 0) {
      throw new Error(
        `pip bootstrap failed inside .venv: ${installPipRes.stderr.slice(-400) || installPipRes.stdout.slice(-400)}`
      );
    }
  } finally {
    try {
      if (fs.existsSync(getPipPath)) fs.unlinkSync(getPipPath);
    } catch {
      // ignore
    }
  }
}

const globalBootstrapKey = '__framevault_python_bootstrap_promise__';
const globalBootstrapScope = globalThis as typeof globalThis & {
  [globalBootstrapKey]?: Promise<PythonRuntimeStatus>;
};

export async function ensurePythonRuntimeReady(options?: {
  rootDir?: string;
  forceReinstall?: boolean;
  onProgress?: (stage: string) => void;
}): Promise<PythonRuntimeStatus> {
  const rootDir = options?.rootDir || process.cwd();
  const forceReinstall = Boolean(options?.forceReinstall);
  const onProgress = options?.onProgress;

  if (!forceReinstall) {
    const current = getPythonRuntimeStatus(rootDir);
    if (current.ready && current.pythonExecutable) {
      return current;
    }
  }

  if (globalBootstrapScope[globalBootstrapKey]) {
    return globalBootstrapScope[globalBootstrapKey];
  }

  const runSetup = async (): Promise<PythonRuntimeStatus> => {
    const venvDir = path.resolve(/*turbopackIgnore: true*/ rootDir, '.venv');
    const reqPath = path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'requirements.txt');
    const scriptPath = path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'human_classifier.py');

    if (!fs.existsSync(/*turbopackIgnore: true*/ reqPath)) {
      throw new Error(`Python requirements file missing at ${reqPath}`);
    }

    const discovery = resolveBestExistingPython(rootDir);
    if (!discovery.basePythonSpec) {
      throw new Error(
        'No Python 3.9+ interpreter found. On Linux install python3; on macOS install python3; on Windows install Python 3.10–3.12 (with python.exe / py launcher) or set HUMAN_CLASSIFIER_PYTHON.'
      );
    }

    let venvPython = getPreferredVenvPythonPath(venvDir);
    const venvProbe = fs.existsSync(/*turbopackIgnore: true*/ venvPython)
      ? probePythonInterpreter({
          command: venvPython,
          argsPrefix: [],
          label: '.venv',
          isVenv: true,
        })
      : null;

    if (!venvProbe || !venvProbe.ok) {
      onProgress?.(`Creating Python virtual environment at ${venvDir}...`);
      const venvArgs = [...discovery.basePythonSpec.argsPrefix, '-m', 'venv', venvDir];
      let createRes = await runProcessAsync(discovery.basePythonSpec.command, venvArgs, {
        cwd: rootDir,
        timeoutMs: 90_000,
      });

      if (createRes.code !== 0) {
        // Debian/Ubuntu often lacks python3-venv/ensurepip; --without-pip always succeeds
        const fallbackArgs = [
          ...discovery.basePythonSpec.argsPrefix,
          '-m',
          'venv',
          '--without-pip',
          venvDir,
        ];
        createRes = await runProcessAsync(discovery.basePythonSpec.command, fallbackArgs, {
          cwd: rootDir,
          timeoutMs: 90_000,
        });
        if (createRes.code !== 0) {
          throw new Error(
            `Failed to create .venv using ${discovery.basePythonSpec.label}: ${
              createRes.stderr.slice(-400) || createRes.stdout.slice(-400)
            }`
          );
        }
      }

      venvPython = getPreferredVenvPythonPath(venvDir);
    }

    const postVenvProbe = probePythonInterpreter({
      command: venvPython,
      argsPrefix: [],
      label: '.venv',
      isVenv: true,
    });

    if (forceReinstall || !postVenvProbe.ok || postVenvProbe.missingModules.length > 0) {
      await ensurePipInVenv(venvPython, rootDir, onProgress);

      onProgress?.('Installing Face & ID Sort Python packages inside .venv (first run may take 1–2 min)...');
      const pipRes = await runProcessAsync(
        venvPython,
        ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', '-r', reqPath],
        {
          cwd: rootDir,
          timeoutMs: 420_000,
          onOutput: (line) => {
            if (/collecting|downloading|installing|successfully installed/i.test(line)) {
              onProgress?.(line.slice(0, 140));
            }
          },
        }
      );

      if (pipRes.code !== 0) {
        throw new Error(
          `pip install failed inside .venv: ${pipRes.stderr.slice(-500) || pipRes.stdout.slice(-500)}`
        );
      }
    }

    const { modelsReady } = checkOfflineModelsPresence(rootDir);
    if (!modelsReady && fs.existsSync(/*turbopackIgnore: true*/ scriptPath)) {
      onProgress?.('Preparing local InsightFace & MediaPipe model weights inside python/models/...');
      const modelRes = await runProcessAsync(venvPython, [scriptPath, '--setup'], {
        cwd: rootDir,
        timeoutMs: 300_000,
      });
      if (modelRes.code !== 0) {
        throw new Error(
          `Offline model setup failed: ${modelRes.stderr.slice(-400) || modelRes.stdout.slice(-400)}`
        );
      }
    }

    const finalStatus = getPythonRuntimeStatus(rootDir);
    if (!finalStatus.ready) {
      throw new Error(
        finalStatus.error || 'Python runtime setup finished, but verification still failed.'
      );
    }
    return finalStatus;
  };

  globalBootstrapScope[globalBootstrapKey] = runSetup().finally(() => {
    delete globalBootstrapScope[globalBootstrapKey];
  });

  return globalBootstrapScope[globalBootstrapKey]!;
}
