import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import {
  ensurePythonRuntimeReady,
  getPreferredVenvPythonPath,
  getSystemPythonCandidates,
  getVenvCandidatePaths,
  PythonCommandSpec,
  resolveBestExistingPython,
} from './pythonEnvSetup.ts';

export interface PythonWorkerResponse<T = unknown> {
  id: string;
  ok: boolean;
  data?: T;
  error?: string;
}

export class OfflineClassifierError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'OfflineClassifierError';
    this.status = status;
  }
}

export function resolvePythonExecutable(rootDir = process.cwd()): string {
  const discovery = resolveBestExistingPython(rootDir);
  if (discovery.readySpec?.command) {
    return discovery.readySpec.command;
  }
  if (discovery.firstWorkingProbe?.executable) {
    return discovery.firstWorkingProbe.executable;
  }

  const venvCandidates = getVenvCandidatePaths({ rootDir });
  if (venvCandidates.length > 0) {
    return venvCandidates[0].command;
  }

  const preferredVenv = getPreferredVenvPythonPath(path.resolve(/*turbopackIgnore: true*/ rootDir, '.venv'));
  if (fs.existsSync(/*turbopackIgnore: true*/ preferredVenv)) {
    return preferredVenv;
  }

  const sysCandidates = getSystemPythonCandidates();
  return sysCandidates[0]?.command || (process.platform === 'win32' ? 'python' : 'python3');
}

export function resolveClassifierScriptPath(rootDir = process.cwd()): string {
  return path.resolve(/*turbopackIgnore: true*/ rootDir, 'python', 'human_classifier.py');
}

interface PendingJob {
  id: string;
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class PythonClassifierWorkerManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private pending: PendingJob | null = null;
  private stderrTail: string[] = [];
  private tailPromise: Promise<void> = Promise.resolve();
  private reqCounter = 0;
  private resolvedSpec: PythonCommandSpec | null = null;

  private async ensureReadyPythonSpec(): Promise<PythonCommandSpec> {
    if (this.resolvedSpec && fs.existsSync(/*turbopackIgnore: true*/ this.resolvedSpec.command)) {
      return this.resolvedSpec;
    }

    const rootDir = process.cwd();
    const discovery = resolveBestExistingPython(rootDir);
    if (discovery.readySpec) {
      this.resolvedSpec = discovery.readySpec;
      return discovery.readySpec;
    }

    // Automatically bootstrap `.venv`, install `python/requirements.txt`, and prepare offline weights
    const status = await ensurePythonRuntimeReady({ rootDir });
    if (!status.pythonExecutable) {
      throw new OfflineClassifierError(
        status.error ||
          'Offline Python AI runtime could not be prepared. Run `npm run setup:python` or set HUMAN_CLASSIFIER_PYTHON.',
        500
      );
    }

    const spec: PythonCommandSpec = {
      command: status.pythonExecutable,
      argsPrefix: [],
      label: status.isVenv ? '.venv' : 'python',
      isVenv: status.isVenv,
    };
    this.resolvedSpec = spec;
    return spec;
  }

  private async ensureProcess(): Promise<ChildProcessWithoutNullStreams> {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc;
    }

    const scriptPath = resolveClassifierScriptPath();
    if (!fs.existsSync(/*turbopackIgnore: true*/ scriptPath)) {
      throw new OfflineClassifierError(
        `Offline Python classifier script not found at ${scriptPath}.`,
        500
      );
    }

    const pythonSpec = await this.ensureReadyPythonSpec();
    const spawnArgs = [...pythonSpec.argsPrefix, scriptPath, '--worker'];

    const child = spawn(pythonSpec.command, spawnArgs, {
      cwd: process.cwd(),
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
        OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || '2',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.stderrTail = [];
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim();
      if (text) {
        this.stderrTail.push(text);
        if (this.stderrTail.length > 20) this.stderrTail.shift();
      }
    });

    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('{')) return;
      const active = this.pending;
      if (!active) return;

      try {
        const parsed = JSON.parse(trimmed) as PythonWorkerResponse;
        if (parsed.id && parsed.id !== active.id) return;
        this.pending = null;
        clearTimeout(active.timer);
        if (parsed.ok) {
          active.resolve(parsed.data);
        } else {
          active.reject(
            new OfflineClassifierError(
              parsed.error || 'Offline Python AI worker returned an error.',
              500
            )
          );
        }
      } catch {
        // Ignore non-JSON diagnostic stdout from native C++ libraries
      }
    });

    const handleExit = (code: number | null, signal: NodeJS.Signals | null) => {
      const active = this.pending;
      if (active) {
        this.pending = null;
        clearTimeout(active.timer);
        const detail = this.stderrTail.slice(-4).join(' | ');
        active.reject(
          new OfflineClassifierError(
            `Offline Python AI worker exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'})${detail ? `: ${detail}` : ''}`,
            500
          )
        );
      }
      this.cleanup();
    };

    child.on('error', (err) => {
      const active = this.pending;
      if (active) {
        this.pending = null;
        clearTimeout(active.timer);
        active.reject(
          new OfflineClassifierError(
            `Failed to launch offline Python AI runtime (${pythonSpec.command}): ${err.message}`,
            500
          )
        );
      }
      this.cleanup();
    });

    child.on('exit', handleExit);

    this.proc = child;
    this.rl = rl;
    return child;
  }

  private cleanup() {
    try {
      this.rl?.close();
    } catch {
      // ignore
    }
    this.rl = null;
    this.proc = null;
  }

  private async executeOnce<T = any>(
    cmd: 'analyze-batch' | 'cluster' | 'ping',
    payload: Record<string, unknown>,
    timeoutMs: number
  ): Promise<T> {
    // Bootstrap / launch before starting the inference timeout timer
    const proc = await this.ensureProcess();

    return new Promise<T>((resolve, reject) => {
      if (proc.killed || proc.exitCode !== null) {
        reject(
          new OfflineClassifierError(
            'Offline Python AI worker terminated before receiving request.',
            500
          )
        );
        return;
      }

      const id = `py_${++this.reqCounter}`;
      const timer = setTimeout(() => {
        if (this.pending?.id === id) {
          this.pending = null;
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
          this.cleanup();
          reject(
            new OfflineClassifierError(
              `Offline Python AI worker timed out after ${Math.round(timeoutMs / 1000)}s.`,
              504
            )
          );
        }
      }, timeoutMs);

      this.pending = { id, resolve, reject, timer };
      try {
        proc.stdin.write(`${JSON.stringify({ id, cmd, payload })}\n`);
      } catch (err: any) {
        this.pending = null;
        clearTimeout(timer);
        reject(
          new OfflineClassifierError(
            `Failed writing request to offline Python AI worker: ${err?.message || 'stdin error'}`,
            500
          )
        );
      }
    });
  }

  public runCommand<T = any>(
    cmd: 'analyze-batch' | 'cluster' | 'ping',
    payload: Record<string, unknown>,
    timeoutMs = 180_000
  ): Promise<T> {
    const job = this.tailPromise.then(async () => {
      try {
        return await this.executeOnce<T>(cmd, payload, timeoutMs);
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (/ModuleNotFoundError|No module named/i.test(msg)) {
          // Force-repair `.venv` packages once if the interpreter lost modules or changed
          this.resolvedSpec = null;
          this.shutdown();
          await ensurePythonRuntimeReady({ rootDir: process.cwd(), forceReinstall: true });
          return this.executeOnce<T>(cmd, payload, timeoutMs);
        }
        throw err;
      }
    });

    this.tailPromise = job.then(
      () => undefined,
      () => undefined
    );
    return job;
  }

  public invalidateCache() {
    this.resolvedSpec = null;
    this.shutdown();
  }

  public shutdown() {
    try {
      this.proc?.kill('SIGTERM');
    } catch {
      // ignore
    }
    this.cleanup();
  }
}

const globalWorkerKey = '__fullres_python_classifier_worker__';
const globalScope = globalThis as typeof globalThis & {
  [globalWorkerKey]?: PythonClassifierWorkerManager;
};

export function getPythonClassifierWorker(): PythonClassifierWorkerManager {
  if (!globalScope[globalWorkerKey]) {
    globalScope[globalWorkerKey] = new PythonClassifierWorkerManager();
  }
  return globalScope[globalWorkerKey];
}
