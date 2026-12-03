import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPromptDirectorSystemInstruction,
  buildPromptDirectorUserPrompt,
  extractImagePromptFromChatMessage,
  isCreativePromptRequest,
  parsePromptDirectorOutput,
} from './promptArchitectLogic';
import { IMAGE_GEN_STYLES } from './imageGenStyles';

test('buildPromptDirectorSystemInstruction lists valid IMAGE_GEN_STYLES IDs', () => {
  const sys = buildPromptDirectorSystemInstruction();
  for (const style of IMAGE_GEN_STYLES) {
    assert.ok(sys.includes(`"${style.id}"`), `Missing style id ${style.id}`);
  }
  assert.ok(sys.includes('"variations"'));
});

test('buildPromptDirectorUserPrompt formats expand, variations, and img2img-brief tasks clearly', () => {
  const expandMsg = buildPromptDirectorUserPrompt({
    action: 'expand',
    seedPrompt: 'neon noodle shop',
    mode: 'txt2img',
    selectedStyleIds: ['anamorphic-noir'],
    targetBackendLabel: 'Online · Gemini Nano Banana 2.1',
  });
  assert.ok(expandMsg.includes('neon noodle shop'));
  assert.ok(expandMsg.includes('Anamorphic Noir (anamorphic-noir)'));

  const varMsg = buildPromptDirectorUserPrompt({
    action: 'variations',
    seedPrompt: '',
    mode: 'txt2img',
  });
  assert.ok(varMsg.includes('3 distinct creative'));

  const imgMsg = buildPromptDirectorUserPrompt({
    action: 'img2img-brief',
    seedPrompt: 'change weather to winter snow',
    mode: 'img2img',
    hasReferenceImage: true,
  });
  assert.ok(imgMsg.includes('Image-to-Image'));
  assert.ok(imgMsg.includes('change weather to winter snow'));
});

test('parsePromptDirectorOutput parses fenced JSON, strips thoughts, and validates styleIds', () => {
  const raw = `<|channel>thought
Thinking about lighting...
<channel|>
\`\`\`json
{
  "prompt": "Rain-drenched midnight cobblestone street illuminated by warm amber ramen lanterns",
  "negativePrompt": "harsh daylight, cartoon watermark",
  "styleIds": ["anamorphic-noir", "non-existent-fake-style", "kodachrome-64"],
  "intensity": "bold",
  "aspectRatio": "16:9",
  "rationale": "Paired moody film lighting with warm analog grain.",
  "variations": [
    {
      "title": "Woodblock Twilight",
      "prompt": "Ink woodblock alley under indigo sky",
      "negativePrompt": "3d render",
      "styleIds": ["ukiyo-e-woodblock"],
      "intensity": "balanced",
      "aspectRatio": "3:4"
    }
  ]
}
\`\`\``;

  const parsed = parsePromptDirectorOutput(raw, { fallbackPrompt: 'fallback' });
  assert.equal(
    parsed.prompt,
    'Rain-drenched midnight cobblestone street illuminated by warm amber ramen lanterns'
  );
  assert.equal(parsed.negativePrompt, 'harsh daylight, cartoon watermark');
  assert.deepEqual(parsed.styleIds, ['anamorphic-noir', 'kodachrome-64']);
  assert.equal(parsed.intensity, 'bold');
  assert.equal(parsed.aspectRatio, '16:9');
  assert.equal(parsed.variations?.length, 1);
  assert.deepEqual(parsed.variations?.[0].styleIds, ['ukiyo-e-woodblock']);
});

test('extractImagePromptFromChatMessage pulls labeled Prompt, Negative, and matching styles from chat replies', () => {
  const chatReply = [
    'Here is a tailored generation prompt:',
    '**Prompt:** Sunlit botanical greenhouse filled with brass domes and morning mist, crisp medium format lens detail',
    '**Negative Prompt:** murky shadows, blurry focus, watermark',
  ].join('\n');

  const extracted = extractImagePromptFromChatMessage(chatReply);
  assert.equal(
    extracted.prompt,
    'Sunlit botanical greenhouse filled with brass domes and morning mist, crisp medium format lens detail'
  );
  assert.equal(extracted.negativePrompt, 'murky shadows, blurry focus, watermark');
  assert.ok(extracted.styleIds.includes('medium-format'));

  const blockquotedReply = [
    'Option 1: Epic & Dramatic',
    '> **Prompt**: Towering granite lighthouse lashed by silver Atlantic storm surf under volumetric lightning',
    '---',
    'Key elements used in these prompts:',
  ].join('\n');
  const blockquoteExtracted = extractImagePromptFromChatMessage(blockquotedReply);
  assert.equal(
    blockquoteExtracted.prompt,
    'Towering granite lighthouse lashed by silver Atlantic storm surf under volumetric lightning'
  );
});

test('isCreativePromptRequest distinguishes prompt writing requests from general app how-to questions', () => {
  assert.equal(isCreativePromptRequest('Write an image prompt for a cozy train station'), true);
  assert.equal(isCreativePromptRequest('Enhance my prompt for a cyberpunk owl'), true);
  assert.equal(isCreativePromptRequest('Turn this photo into an editorial prompt'), true);
  assert.equal(isCreativePromptRequest('How do Prompt Styles work in AI Image Gen?'), false);
  assert.equal(isCreativePromptRequest('Give me a tour of the app'), false);
});

test('extractImagePromptFromChatMessage and img2img brief support expanded styles and Qwen 2.1 work-order cues', () => {
  const synthReply = [
    '**Prompt:** Rain-slicked street racer drifting under cyberpunk neon signage and polaroid flash glow',
    '**Negative Prompt:** daylight, blurry',
  ].join('\n');
  const parsed = extractImagePromptFromChatMessage(synthReply);
  assert.ok(parsed.styleIds.includes('cyberpunk-neon'));
  assert.ok(parsed.styleIds.includes('polaroid-instant'));

  const animeReply = '**Prompt:** Ghibli hand-painted anime meadow with towering summer cumulus clouds';
  const animeParsed = extractImagePromptFromChatMessage(animeReply);
  assert.ok(animeParsed.styleIds.includes('painterly-anime'));

  const qwenEditBrief = buildPromptDirectorUserPrompt({
    action: 'img2img-brief',
    seedPrompt: 'remove the watermark',
    mode: 'img2img',
    hasReferenceImage: true,
    targetBackendLabel: 'ComfyUI · qwen_image_edit_2.1',
  });
  assert.match(qwenEditBrief, /Qwen-Image-Edit/i);
  assert.match(qwenEditBrief, /preservation lock/i);
});
