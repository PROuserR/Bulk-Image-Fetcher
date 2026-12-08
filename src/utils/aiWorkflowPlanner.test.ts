/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_WORKFLOW_TEMPLATES,
  buildWorkflowStepRequestParams,
  compileWorkflowPromptFallback,
  expandWorkflowPlanToItems,
  parseAiWorkflowPlanJson,
  summarizeWorkflowItems,
} from './aiWorkflowPlanner';
import { DEFAULT_IMAGE_GEN_SETTINGS } from './localImageGenConfig';

test('compileWorkflowPromptFallback compiles exact user 50-image blonde woman character prompt cleanly', () => {
  const prompt =
    'generate 50 images about a blonde woman character the first 10 images are illustration images about the character and the next 10 to 20 images are front view of the character and so on';

  const plan = compileWorkflowPromptFallback(prompt);

  assert.equal(plan.totalTargetImages, 50);
  assert.ok(plan.subjectAnchor.toLowerCase().includes('blonde woman character'));
  assert.ok(plan.stages.length >= 4);

  const stageSum = plan.stages.reduce((acc, s) => acc + s.count, 0);
  assert.equal(stageSum, 50);

  // Stage 1: first 10 illustration concepts
  assert.equal(plan.stages[0].count, 10);
  assert.match(plan.stages[0].title, /illustrat/i);
  assert.match(plan.stages[0].promptTemplate, /illustrat/i);

  // Stage 2: next 10 to 20 front view (10 images)
  assert.equal(plan.stages[1].count, 10);
  assert.match(plan.stages[1].title, /front\s*view/i);

  // Expanded items produce exactly 50 unique-prompt items with stage-folder ZIP paths
  const items = expandWorkflowPlanToItems(plan);
  assert.equal(items.length, 50);
  assert.equal(items[0].globalNumber, 1);
  assert.equal(items[49].globalNumber, 50);
  assert.match(items[0].zipPath, /^01-.*\/001_01-.*\.png$/);
  assert.match(items[10].zipPath, /^02-.*\/011_02-.*\.png$/);

  const uniquePromptsInStage1 = new Set(items.slice(0, 10).map((it) => it.prompt));
  assert.equal(uniquePromptsInStage1.size, 10);
});

test('compileWorkflowPromptFallback supports reference-edit prompts and templates', () => {
  const editPrompt =
    'Edit 12 consistent photos from the reference subject: first 4 black leather jacket studio shots, next 4 pastel sweater coffee shop photos, last 4 twilight rooftop looks';

  const plan = compileWorkflowPromptFallback(editPrompt, {
    hasReferenceImage: true,
    consistencyMode: 'reference-edit',
  });

  assert.equal(plan.totalTargetImages, 12);
  assert.equal(plan.consistencyMode, 'reference-edit');
  assert.ok(plan.stages.every((s) => s.operation === 'edit'));
  assert.equal(
    plan.stages.reduce((acc, s) => acc + s.count, 0),
    12
  );

  for (const tpl of AI_WORKFLOW_TEMPLATES) {
    const tplPlan = compileWorkflowPromptFallback(tpl.prompt, {
      consistencyMode: tpl.consistencyMode,
    });
    const expanded = expandWorkflowPlanToItems(tplPlan);
    assert.equal(expanded.length, tplPlan.totalTargetImages);
  }
});

test('parseAiWorkflowPlanJson validates, normalizes, and preserves exact total counts', () => {
  const rawJson = `\`\`\`json
  {
    "galleryTitle": "Blonde Heroine Dataset",
    "subjectAnchor": "athletic blonde woman in cobalt trench coat",
    "totalTargetImages": 24,
    "stages": [
      {
        "title": "Illustration Concepts",
        "count": 8,
        "operation": "generate",
        "aspectRatio": "3:4",
        "promptTemplate": "concept sheet illustration of athletic blonde woman in cobalt trench coat",
        "variationHints": ["ink and wash", "painterly rim light"]
      },
      {
        "title": "Front Views",
        "count": 10,
        "operation": "generate",
        "aspectRatio": "3:4",
        "promptTemplate": "front view studio portrait of athletic blonde woman in cobalt trench coat"
      }
    ]
  }
  \`\`\``;

  const plan = parseAiWorkflowPlanJson(
    rawJson,
    'Generate 24 images of an athletic blonde woman in cobalt trench coat'
  );

  assert.equal(plan.galleryTitle, 'Blonde Heroine Dataset');
  assert.equal(plan.totalTargetImages, 24);
  assert.equal(
    plan.stages.reduce((acc, s) => acc + s.count, 0),
    24
  );

  const items = expandWorkflowPlanToItems(plan);
  assert.equal(items.length, 24);
  assert.equal(summarizeWorkflowItems(items).pending, 24);
});

test('buildWorkflowStepRequestParams handles txt2img, chain-first-output anchor locking, and reference-edit', () => {
  const plan = compileWorkflowPromptFallback(
    'Generate 6 images of a blonde character: first 3 front views, next 3 outdoor scenes',
    { consistencyMode: 'chain-first-output' }
  );
  const items = expandWorkflowPlanToItems(plan);

  // Item 0 has no anchor yet -> runs txt2img
  const firstReq = buildWorkflowStepRequestParams({
    item: items[0],
    consistencyMode: 'chain-first-output',
    settings: DEFAULT_IMAGE_GEN_SETTINGS,
    steps: 8,
    cfgScale: 2,
    sampler: 'euler',
    denoisingStrength: 0.72,
    baseSeed: 100,
  });
  assert.equal(firstReq.mode, 'txt2img');
  assert.equal(firstReq.seed, 100);
  assert.equal(firstReq.initImageDataUrl, undefined);

  // Item 1 once image #1 exists -> chains anchor as img2img
  const chainedReq = buildWorkflowStepRequestParams({
    item: items[1],
    consistencyMode: 'chain-first-output',
    anchorOutputDataUrl: 'data:image/png;base64,ANCHOR1',
    settings: DEFAULT_IMAGE_GEN_SETTINGS,
    steps: 8,
    cfgScale: 2,
    sampler: 'euler',
    denoisingStrength: 0.72,
    baseSeed: 100,
  });
  assert.equal(chainedReq.mode, 'img2img');
  assert.equal(chainedReq.initImageDataUrl, 'data:image/png;base64,ANCHOR1');
  assert.equal(chainedReq.seed, 101);
});
