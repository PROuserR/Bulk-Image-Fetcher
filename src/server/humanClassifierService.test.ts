import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import JSZip from 'jszip';
import {
  analyzeHumanImageBatch,
  buildClassifiedDiskZip,
  buildDiskImageThumbnail,
  clusterHumanProfilesOffline,
  mapClassifierError,
  OfflineClassifierError,
  OfflineRunnerLike,
  writeClassifiedDiskFolders,
} from './humanClassifierService.ts';
import {
  checkOfflineModelsPresence,
  getPreferredVenvPythonPath,
  getPythonRuntimeStatus,
  getSystemPythonCandidates,
  getVenvCandidatePaths,
  isWindowsStoreStubPath,
  stripOptionalQuotes,
} from './pythonEnvSetup.ts';
import { resolvePythonExecutable } from './pythonClassifierWorker.ts';
import {
  HumanImageBiometricProfile,
  normalizeClusterAssignments,
} from '../utils/humanClassifierLogic.ts';

function sampleProfile(id: string, filename: string, shape: string): HumanImageBiometricProfile {
  return {
    imageId: id,
    filename,
    hasHuman: true,
    faceCount: 1,
    visibility: 'upper_body',
    apparentPresentation: 'adult',
    estimatedAgeRange: '25-35',
    facialStructure: {
      faceShape: shape,
      jawline: 'angular',
      cheekbones: 'high_prominent',
      foreheadHeight: 'medium',
      browAndEyes: 'straight brows',
      noseStructure: 'straight bridge',
      facialHairOrMarks: 'none',
    },
    bodyProportions: {
      somatotype: 'mesomorph',
      shoulderToHipRatio: 'broad_tapered',
      statureAndLimbRatio: 'medium_proportioned',
      buildSummary: 'Balanced athletic frame',
    },
    biometricSignature: `${shape} face, mesomorph frame`,
    confidence: 0.9,
  };
}

test('mapClassifierError classifies missing runtime/model and timeout errors clearly', () => {
  const errMissing = mapClassifierError(new Error('Offline InsightFace models missing'));
  assert.equal(errMissing.status, 500);
  assert.match(errMissing.message, /Offline Python AI runtime or model missing/i);

  const errTimeout = mapClassifierError(new Error('Worker timed out after 180s'));
  assert.equal(errTimeout.status, 504);

  const passthrough = new OfflineClassifierError('Custom error', 400);
  assert.equal(mapClassifierError(passthrough), passthrough);
});

test('analyzeHumanImageBatch & clusterHumanProfilesOffline work cleanly with offline runner interface', async () => {
  const mockWorker: OfflineRunnerLike = {
    runCommand: async (cmd) => {
      if (cmd === 'analyze-batch') {
        return {
          profiles: [
            sampleProfile('img_1', 'a1.jpg', 'oval'),
            sampleProfile('img_2', 'a2.jpg', 'oval'),
          ],
        } as any;
      }
      return {
        clusters: [
          {
            displayName: 'Person (oval, mesomorph)',
            dominantFaceShape: 'oval',
            dominantSomatotype: 'mesomorph',
            matchRationale: 'Matched offline via ArcFace embedding',
            confidence: 0.95,
            imageIds: ['img_1', 'img_2'],
          },
        ],
      } as any;
    },
  };

  const profs = await analyzeHumanImageBatch(
    [
      { imageId: 'img_1', filename: 'a1.jpg', mimeType: 'image/jpeg', base64Data: 'AAAA' },
      { imageId: 'img_2', filename: 'a2.jpg', mimeType: 'image/jpeg', base64Data: 'AAAA' },
    ],
    mockWorker
  );
  assert.equal(profs.length, 2);
  assert.equal(profs[0].facialStructure.faceShape, 'oval');

  const clustered = await clusterHumanProfilesOffline(profs, 'indexed', mockWorker);
  assert.equal(clustered.clusters.length, 1);
  assert.equal(clustered.clusters[0].folderName, 'person_01');
  assert.equal(clustered.manifest.uniqueHumansCount, 1);
});

test('writeClassifiedDiskFolders and buildClassifiedDiskZip organize each human into separate folders cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fullres-humans-'));
  const srcDir = path.join(tmpDir, 'source');
  const outDir = path.join(tmpDir, 'output');
  fs.mkdirSync(srcDir, { recursive: true });

  try {
    const imgABuf = await sharp({
      create: { width: 120, height: 160, channels: 3, background: { r: 40, g: 80, b: 140 } },
    })
      .jpeg()
      .toBuffer();
    const imgBBuf = await sharp({
      create: { width: 120, height: 160, channels: 3, background: { r: 160, g: 70, b: 50 } },
    })
      .jpeg()
      .toBuffer();

    fs.writeFileSync(path.join(srcDir, 'photo_a1.jpg'), imgABuf);
    fs.writeFileSync(path.join(srcDir, 'photo_a2.jpg'), imgABuf);
    fs.writeFileSync(path.join(srcDir, 'photo_b1.jpg'), imgBBuf);

    const thumb = await buildDiskImageThumbnail(path.join(srcDir, 'photo_a1.jpg'));
    assert.equal(thumb.mimeType, 'image/jpeg');
    assert.ok(thumb.base64Data.length > 50);

    const p1 = sampleProfile('id_a1', 'photo_a1.jpg', 'square');
    const p2 = sampleProfile('id_a2', 'photo_a2.jpg', 'square');
    const p3 = sampleProfile('id_b1', 'photo_b1.jpg', 'oval');
    const clusters = normalizeClusterAssignments(
      [p1, p2, p3],
      [
        { imageIds: ['id_a1', 'id_a2'], dominantFaceShape: 'square', dominantSomatotype: 'mesomorph' },
        { imageIds: ['id_b1'], dominantFaceShape: 'oval', dominantSomatotype: 'ectomorph' },
      ],
      'indexed'
    );

    const imageRelativePaths = {
      id_a1: 'photo_a1.jpg',
      id_a2: 'photo_a2.jpg',
      id_b1: 'photo_b1.jpg',
    };

    const writeRes = await writeClassifiedDiskFolders({
      sourceDir: srcDir,
      outputDir: outDir,
      clusters,
      profiles: [p1, p2, p3],
      imageRelativePaths,
    });

    assert.equal(writeRes.writtenFilesCount, 3);
    assert.equal(fs.existsSync(path.join(outDir, 'person_01', 'photo_a1.jpg')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'person_01', 'photo_a2.jpg')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'person_02', 'photo_b1.jpg')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'classification_manifest.json')), true);

    const zipBuf = await buildClassifiedDiskZip({
      sourceDir: srcDir,
      clusters,
      profiles: [p1, p2, p3],
      imageRelativePaths,
    });
    const loadedZip = await JSZip.loadAsync(zipBuf);
    assert.ok(loadedZip.file('person_01/photo_a1.jpg'));
    assert.ok(loadedZip.file('person_01/photo_a2.jpg'));
    assert.ok(loadedZip.file('person_02/photo_b1.jpg'));
    assert.ok(loadedZip.file('classification_manifest.json'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('cross-platform Python discovery helpers resolve Windows, macOS, and Linux layouts accurately', () => {
  assert.equal(stripOptionalQuotes('"C:\\Python311\\python.exe"'), 'C:\\Python311\\python.exe');
  assert.equal(stripOptionalQuotes("'/opt/venv/bin/python3'"), '/opt/venv/bin/python3');

  assert.equal(
    isWindowsStoreStubPath('C:\\Users\\Alice\\AppData\\Local\\Microsoft\\WindowsApps\\python3.exe'),
    true
  );
  assert.equal(
    isWindowsStoreStubPath('C:\\Users\\Alice\\AppData\\Local\\Programs\\Python\\Python311\\python.exe'),
    false
  );

  // Preferred venv layout per OS
  assert.match(getPreferredVenvPythonPath('/app/.venv', 'win32', () => false), /Scripts[\\/]python\.exe$/);
  assert.match(getPreferredVenvPythonPath('/app/.venv', 'linux', () => false), /bin[\\/]python$/);
  assert.match(getPreferredVenvPythonPath('/app/.venv', 'darwin', () => false), /bin[\\/]python$/);

  // Candidate paths honor HUMAN_CLASSIFIER_PYTHON, VIRTUAL_ENV, and .venv across platforms
  const winExisting = new Set([
    path.resolve('/custom/py.exe'),
    path.resolve('/my-venv', 'Scripts', 'python.exe'),
    path.resolve('/proj', '.venv', 'Scripts', 'python.exe'),
  ]);
  const winVenvs = getVenvCandidatePaths({
    rootDir: '/proj',
    platform: 'win32',
    env: {
      HUMAN_CLASSIFIER_PYTHON: ` "${path.resolve('/custom/py.exe')}" `,
      VIRTUAL_ENV: path.resolve('/my-venv'),
    },
    existsFn: (p) => winExisting.has(path.resolve(p)),
  });
  assert.deepEqual(
    winVenvs.map((c) => c.label),
    ['HUMAN_CLASSIFIER_PYTHON', 'VIRTUAL_ENV', '.venv']
  );

  const linuxExisting = new Set([
    path.resolve('/proj', '.venv', 'bin', 'python3'),
    path.resolve('/proj', 'venv', 'bin', 'python'),
  ]);
  const linuxVenvs = getVenvCandidatePaths({
    rootDir: '/proj',
    platform: 'linux',
    env: {},
    existsFn: (p) => linuxExisting.has(path.resolve(p)),
  });
  assert.equal(linuxVenvs.length, 2);
  assert.equal(linuxVenvs[0].command, path.resolve('/proj', '.venv', 'bin', 'python3'));

  // System Python candidates per OS
  const winSys = getSystemPythonCandidates({ platform: 'win32', env: {}, existsFn: () => false });
  assert.equal(winSys[0].command, 'py');
  assert.equal(winSys.some((c) => c.command === 'python'), true);
  assert.equal(winSys.some((c) => c.command === 'python.exe'), true);

  const macSys = getSystemPythonCandidates({ platform: 'darwin', env: {}, existsFn: () => false });
  assert.equal(macSys[0].command, 'python3');
  assert.equal(macSys.some((c) => c.command === '/opt/homebrew/bin/python3'), true);

  const linuxSys = getSystemPythonCandidates({ platform: 'linux', env: {}, existsFn: () => false });
  assert.equal(linuxSys[0].command, 'python3');
  assert.equal(linuxSys.some((c) => c.command === 'python'), true);
});

test('checkOfflineModelsPresence detects missing vs complete python/models weights', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fullres-models-'));
  try {
    const emptyCheck = checkOfflineModelsPresence(tmpDir);
    assert.equal(emptyCheck.modelsReady, false);
    assert.equal(emptyCheck.missingModels.length, 3);

    const buffaloDir = path.join(tmpDir, 'python', 'models', 'insightface', 'models', 'buffalo_l');
    const mpDir = path.join(tmpDir, 'python', 'models', 'mediapipe');
    fs.mkdirSync(buffaloDir, { recursive: true });
    fs.mkdirSync(mpDir, { recursive: true });
    fs.writeFileSync(path.join(buffaloDir, 'det_10g.onnx'), 'stub');
    fs.writeFileSync(path.join(buffaloDir, 'w600k_r50.onnx'), 'stub');
    fs.writeFileSync(path.join(mpDir, 'pose_landmarker_full.task'), 'stub');

    const readyCheck = checkOfflineModelsPresence(tmpDir);
    assert.equal(readyCheck.modelsReady, true);
    assert.equal(readyCheck.missingModels.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('active workspace resolves .venv Python with all required modules ready', (t) => {
  if (!fs.existsSync(path.join(process.cwd(), '.venv'))) {
    t.skip('Local .venv is not installed in this environment');
    return;
  }
  const status = getPythonRuntimeStatus(process.cwd());
  assert.equal(status.ready, true, `Expected ready .venv status, got error: ${status.error}`);
  assert.equal(status.isVenv, true);
  assert.deepEqual(status.missingModules, []);
  assert.equal(status.modelsReady, true);

  const resolvedExe = resolvePythonExecutable(process.cwd());
  assert.match(resolvedExe, /\.venv/);
});

