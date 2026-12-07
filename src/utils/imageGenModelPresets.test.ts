import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAutoTunedSummary,
  pickCompatibleSampler,
  resolveRecommendedModelSettings,
} from './imageGenModelPresets';

test('auto-selects optimal settings for Qwen Image 2.1 Turbo across ComfyUI and custom REST', () => {
  const comfyTurbo = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'qwen-image-2.1-turbo.safetensors',
  });
  assert.equal(comfyTurbo.profileId, 'qwen-image-2.1-turbo');
  assert.equal(comfyTurbo.label, 'Qwen Image 2.1 Turbo');
  assert.equal(comfyTurbo.steps, 8);
  assert.equal(comfyTurbo.cfgScale, 2.0);
  assert.equal(comfyTurbo.sampler, 'euler');
  assert.equal(comfyTurbo.scheduler, 'simple');
  assert.equal(comfyTurbo.comfyPipeline, 'qwen-image');
  assert.equal(comfyTurbo.isExplicitMatch, true);

  const fourStep = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'Qwen_Image_2.1_Turbo_4step_fp8.safetensors',
  });
  assert.equal(fourStep.steps, 4);
  assert.equal(fourStep.cfgScale, 2.0);
  assert.equal(fourStep.comfyPipeline, 'qwen-image');
});

test('distinguishes standard Qwen Image 2.1 from Qwen Image 2.1 Turbo', () => {
  const standardQwen = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'qwen_image_edit_fp8_e4m3fn.safetensors',
  });
  assert.equal(standardQwen.profileId, 'qwen-image-2.1');
  assert.equal(standardQwen.steps, 24);
  assert.equal(standardQwen.cfgScale, 4.0);
  assert.equal(standardQwen.sampler, 'euler');
  assert.equal(standardQwen.comfyPipeline, 'qwen-image');
});

test('auto-selects optimal settings for Flux Schnell, Flux Dev, SDXL Turbo, Lightning, SDXL, SD 1.5, and Gemini', () => {
  const fluxSchnell = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'flux1-schnell-Q4_K_M.gguf',
  });
  assert.equal(fluxSchnell.steps, 4);
  assert.equal(fluxSchnell.cfgScale, 1.0);
  assert.equal(fluxSchnell.comfyPipeline, 'flux-unet');

  const fluxDev = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'flux1-dev.safetensors',
  });
  assert.equal(fluxDev.steps, 20);
  assert.equal(fluxDev.cfgScale, 3.5);
  assert.equal(fluxDev.comfyPipeline, 'flux-unet');

  const sdxlTurbo = resolveRecommendedModelSettings({
    backend: 'a1111',
    model: 'sd_xl_turbo_1.0_fp16.safetensors',
    availableSamplers: ['DPM++ 2M Karras', 'Euler a', 'Euler'],
  });
  assert.equal(sdxlTurbo.steps, 4);
  assert.equal(sdxlTurbo.cfgScale, 1.5);
  assert.equal(sdxlTurbo.sampler, 'Euler a');

  const sdxlLightning4Step = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'sdxl_lightning_4step.safetensors',
  });
  assert.equal(sdxlLightning4Step.steps, 4);
  assert.equal(sdxlLightning4Step.cfgScale, 2.0);
  assert.equal(sdxlLightning4Step.sampler, 'dpmpp_2m');

  const sdxlLightningGeneric = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'sdxl_lightning.safetensors',
  });
  assert.equal(sdxlLightningGeneric.steps, 6);

  const sd15 = resolveRecommendedModelSettings({
    backend: 'a1111',
    model: 'v1-5-pruned-emaonly.safetensors',
  });
  assert.equal(sd15.steps, 25);
  assert.equal(sd15.cfgScale, 7.0);
  assert.equal(sd15.recommendedWidth, 512);
  assert.equal(sd15.recommendedHeight, 512);

  const geminiNano = resolveRecommendedModelSettings({
    backend: 'gemini',
    model: 'gemini-nano-banana-2.1',
  });
  assert.equal(geminiNano.sampler, 'auto');
  assert.equal(geminiNano.label, 'Nano Banana 2.1');
});

test('pickCompatibleSampler maps aliases cleanly and formats summary string', () => {
  assert.equal(
    pickCompatibleSampler('DPM++ 2M Karras', ['euler', 'dpmpp_2m', 'ddim'], 'comfyui'),
    'dpmpp_2m'
  );
  assert.equal(
    pickCompatibleSampler('euler_ancestral', ['DPM++ 2M', 'Euler a'], 'a1111'),
    'Euler a'
  );

  const profile = resolveRecommendedModelSettings({
    backend: 'comfyui',
    model: 'qwen-image-2.1-turbo.safetensors',
  });
  assert.equal(
    formatAutoTunedSummary(profile, 'comfyui'),
    'Qwen Image 2.1 Turbo · 8 steps · CFG 2.0 · euler'
  );
});
