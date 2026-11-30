#!/usr/bin/env node
import { spawnSync, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const VENV_DIR = path.resolve(ROOT_DIR, '.venv');
const REQ_PATH = path.resolve(ROOT_DIR, 'python', 'requirements.txt');
const SCRIPT_PATH = path.resolve(ROOT_DIR, 'python', 'human_classifier.py');

const REQUIRED_MODULES = [
  'cv2',
  'numpy',
  'PIL',
  'onnxruntime',
  'sklearn',
  'mediapipe',
  'insightface',
];

const forceReinstall = process.argv.includes('--force') || process.argv.includes('--reinstall');

function isWindowsStoreStub(exePath) {
  const norm = String(exePath || '').replace(/\//g, '\\').toLowerCase();
  return norm.includes('\\microsoft\\windowsapps\\python');
}

function getVenvPythonPath(venvDir = VENV_DIR) {
  if (process.platform === 'win32') {
    const winCandidates = [
      path.join(venvDir, 'Scripts', 'python.exe'),
      path.join(venvDir, 'Scripts', 'python3.exe'),
      path.join(venvDir, 'bin', 'python'),
    ];
    for (const c of winCandidates) {
      if (fs.existsSync(c)) return c;
    }
    return winCandidates[0];
  }
  const posixCandidates = [
    path.join(venvDir, 'bin', 'python3'),
    path.join(venvDir, 'bin', 'python'),
  ];
  for (const c of posixCandidates) {
    if (fs.existsSync(c)) return c;
  }
  return posixCandidates[0];
}

function getSystemCandidates() {
  const list = [];
  if (process.env.HUMAN_CLASSIFIER_PYTHON) {
    list.push({ cmd: process.env.HUMAN_CLASSIFIER_PYTHON.trim(), args: [] });
  }
  if (process.platform === 'win32') {
    list.push(
      { cmd: 'py', args: ['-3.12'] },
      { cmd: 'py', args: ['-3.11'] },
      { cmd: 'py', args: ['-3.10'] },
      { cmd: 'py', args: ['-3'] },
      { cmd: 'py', args: [] },
      { cmd: 'python', args: [] },
      { cmd: 'python.exe', args: [] },
      { cmd: 'python3', args: [] }
    );
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    for (const ver of ['Python312', 'Python311', 'Python310', 'Python39']) {
      if (localAppData) {
        const p = path.win32.join(localAppData, 'Programs', 'Python', ver, 'python.exe');
        if (fs.existsSync(p)) list.push({ cmd: p, args: [] });
      }
      const pf = path.win32.join(programFiles, ver, 'python.exe');
      if (fs.existsSync(pf)) list.push({ cmd: pf, args: [] });
    }
  } else if (process.platform === 'darwin') {
    list.push(
      { cmd: 'python3', args: [] },
      { cmd: 'python', args: [] },
      { cmd: '/opt/homebrew/bin/python3', args: [] },
      { cmd: '/usr/local/bin/python3', args: [] },
      { cmd: 'python3.12', args: [] },
      { cmd: 'python3.11', args: [] },
      { cmd: 'python3.10', args: [] }
    );
  } else {
    list.push(
      { cmd: 'python3', args: [] },
      { cmd: 'python', args: [] },
      { cmd: 'python3.12', args: [] },
      { cmd: 'python3.11', args: [] },
      { cmd: 'python3.10', args: [] },
      { cmd: '/usr/bin/python3', args: [] }
    );
  }
  return list;
}

function probePython(cmd, args = []) {
  const code = `import sys, importlib.util, json; mods=${JSON.stringify(REQUIRED_MODULES)}; missing=[m for m in mods if importlib.util.find_spec(m) is None]; print(json.dumps({"exe": sys.executable, "major": sys.version_info[0], "minor": sys.version_info[1], "ver": f"{sys.version_info[0]}.{sys.version_info[1]}.{sys.version_info[2]}", "missing": missing}))`;
  const res = spawnSync(cmd, [...args, '-c', code], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
    env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
  });
  if (res.error || res.status !== 0) return null;
  const line = (res.stdout || '').trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop();
  if (!line) return null;
  try {
    const parsed = JSON.parse(line);
    if (process.platform === 'win32' && isWindowsStoreStub(parsed.exe)) return null;
    if (parsed.major < 3 || (parsed.major === 3 && parsed.minor < 9)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function runStreaming(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
        PIP_DISABLE_PIP_VERSION_CHECK: '1',
      },
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Command exited with code ${code}: ${cmd} ${args.join(' ')}`));
    });
  });
}

async function ensurePip(venvPython) {
  const check = spawnSync(venvPython, ['-m', 'pip', '--version'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (check.status === 0) return;

  console.log('[setup:python] Bootstrapping pip inside .venv...');
  const ensure = spawnSync(venvPython, ['-m', 'ensurepip', '--upgrade'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (ensure.status === 0) return;

  console.log('[setup:python] Downloading get-pip.py...');
  const resp = await fetch('https://bootstrap.pypa.io/get-pip.py');
  if (!resp.ok) {
    throw new Error(`Failed to download get-pip.py (HTTP ${resp.status})`);
  }
  const tmpFile = path.join(os.tmpdir(), `framevault-get-pip-${process.pid}.py`);
  try {
    fs.writeFileSync(tmpFile, await resp.text(), 'utf8');
    await runStreaming(venvPython, [tmpFile, '--no-warn-script-location']);
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

async function main() {
  if (!fs.existsSync(REQ_PATH)) {
    throw new Error(`Missing requirements file: ${REQ_PATH}`);
  }

  let base = null;
  for (const cand of getSystemCandidates()) {
    const probed = probePython(cand.cmd, cand.args);
    if (probed) {
      base = { ...cand, ...probed };
      break;
    }
  }
  if (!base) {
    throw new Error(
      'No Python 3.9+ executable found. Install Python 3.10–3.12 (python3 on Linux/macOS or python/py on Windows).'
    );
  }

  console.log(`[setup:python] Found Python ${base.ver} (${base.exe})`);

  let venvPython = getVenvPythonPath(VENV_DIR);
  if (forceReinstall || !fs.existsSync(venvPython) || !probePython(venvPython)) {
    console.log(`[setup:python] Creating virtual environment at ${VENV_DIR}...`);
    const venvRes = spawnSync(base.cmd, [...base.args, '-m', 'venv', VENV_DIR], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (venvRes.status !== 0) {
      await runStreaming(base.cmd, [...base.args, '-m', 'venv', '--without-pip', VENV_DIR]);
    }
    venvPython = getVenvPythonPath(VENV_DIR);
  }

  const venvProbe = probePython(venvPython);
  if (forceReinstall || !venvProbe || venvProbe.missing.length > 0) {
    await ensurePip(venvPython);
    console.log('[setup:python] Installing Python AI packages from python/requirements.txt...');
    await runStreaming(venvPython, ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', '-r', REQ_PATH]);
  } else {
    console.log('[setup:python] All required Python modules already present in .venv.');
  }

  if (fs.existsSync(SCRIPT_PATH)) {
    console.log('[setup:python] Preparing offline InsightFace & MediaPipe model weights...');
    await runStreaming(venvPython, [SCRIPT_PATH, '--setup']);
  }

  const verified = probePython(venvPython);
  if (!verified || verified.missing.length > 0) {
    throw new Error(`Setup incomplete. Missing modules: ${verified?.missing?.join(', ') || 'unknown'}`);
  }

  console.log(`[setup:python] Ready! Using ${venvPython} (Python ${verified.ver})`);
}

main().catch((err) => {
  console.error(`[setup:python] ERROR: ${err.message}`);
  process.exit(1);
});
