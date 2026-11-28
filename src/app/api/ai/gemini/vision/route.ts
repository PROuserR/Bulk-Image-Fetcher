/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  captionSingleImageWithGeminiOnline,
  isGeminiApiKeyConfigured,
  mapGeminiOnlineError,
  resolveAllowedVisionModel,
  runGeminiVisionChatTurn,
} from '@/server/geminiOnlineService';
import { fetchRemoteImageAsDataUrl } from '@/server/gemmaChatService';
import { ONLINE_GEMINI_VISION_MODELS } from '@/utils/customLlmConfig';
import {
  CaptionedImageResult,
  CaptionStyle,
  GemmaChatTurn,
  GemmaImageAttachment,
} from '@/utils/gemmaCaptionLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeStyle(raw: unknown): CaptionStyle {
  if (raw === 'concise' || raw === 'structured' || raw === 'alt_text') {
    return raw;
  }
  return 'detailed';
}

export async function GET() {
  return NextResponse.json({
    configured: isGeminiApiKeyConfigured(),
    models: ONLINE_GEMINI_VISION_MODELS,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || 'chat');
  const model = resolveAllowedVisionModel(body?.model);

  const encoder = new TextEncoder();

  if (action === 'caption') {
    const { images = [], style = 'detailed', customPrompt = '' } = body || {};
    const captionStyle = normalizeStyle(style);

    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };

        try {
          if (!isGeminiApiKeyConfigured()) {
            send({
              type: 'error',
              error:
                'Online AI requires GEMINI_API_KEY. Please configure or select an API key in Settings > Secrets.',
              status: 400,
            });
            controller.close();
            return;
          }

          if (!Array.isArray(images) || images.length === 0) {
            send({ type: 'error', error: 'Select at least one image to caption.', status: 400 });
            controller.close();
            return;
          }

          const safeItems = images.slice(0, 120);
          send({
            type: 'status',
            message: `Connecting to Online ${model}...`,
            total: safeItems.length,
          });

          const results: CaptionedImageResult[] = [];
          for (let i = 0; i < safeItems.length; i++) {
            if (req.signal?.aborted) break;
            const item = safeItems[i] || {};
            const id = String(item.id || `img_${i + 1}`);
            const filename = String(item.filename || `image_${i + 1}.jpg`);
            const relativePath = String(item.relativePath || filename);

            send({
              type: 'progress',
              current: i + 1,
              total: safeItems.length,
              filename,
            });

            let dataUrl = typeof item.dataUrl === 'string' ? item.dataUrl : '';
            if (
              !dataUrl &&
              typeof item.remoteUrl === 'string' &&
              item.remoteUrl.startsWith('http')
            ) {
              try {
                dataUrl = await fetchRemoteImageAsDataUrl(
                  item.remoteUrl,
                  typeof item.referer === 'string' ? item.referer : undefined,
                  768
                );
              } catch (fetchErr: any) {
                const errResult: CaptionedImageResult = {
                  id,
                  filename,
                  relativePath,
                  style: captionStyle,
                  caption: '',
                  detailedDescription: '',
                  subjects: [],
                  tags: [],
                  setting: '',
                  durationMs: 0,
                  error: fetchErr?.message || 'Failed to download image',
                };
                results.push(errResult);
                send({ type: 'item', index: i, total: safeItems.length, result: errResult });
                continue;
              }
            }

            if (!dataUrl) {
              const missingResult: CaptionedImageResult = {
                id,
                filename,
                relativePath,
                style: captionStyle,
                caption: '',
                detailedDescription: '',
                subjects: [],
                tags: [],
                setting: '',
                durationMs: 0,
                error: 'Missing image payload',
              };
              results.push(missingResult);
              send({ type: 'item', index: i, total: safeItems.length, result: missingResult });
              continue;
            }

            const captioned = await captionSingleImageWithGeminiOnline({
              model,
              id,
              filename,
              relativePath,
              dataUrl,
              style: captionStyle,
              customPrompt: typeof customPrompt === 'string' ? customPrompt : undefined,
            });

            results.push(captioned);
            send({ type: 'item', index: i, total: safeItems.length, result: captioned });
          }

          send({ type: 'done', results });
        } catch (err) {
          const mapped = mapGeminiOnlineError(err);
          send({ type: 'error', error: mapped.message, status: mapped.status });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  }

  // Default: streaming multimodal chat
  const { history = [], userText = '', userImages = [], systemPrompt } = body || {};

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      try {
        const cleanText = String(userText || '').trim();
        const incomingImages = Array.isArray(userImages) ? userImages.slice(0, 6) : [];

        if (!cleanText && incomingImages.length === 0) {
          send({
            type: 'error',
            error: 'Please enter a message or attach at least one image.',
            status: 400,
          });
          controller.close();
          return;
        }

        send({ type: 'status', message: `Sending to Online ${model}...` });

        const resolvedImages: GemmaImageAttachment[] = [];
        for (let idx = 0; idx < incomingImages.length; idx++) {
          const item = incomingImages[idx] || {};
          const filename = String(item.filename || `image_${idx + 1}.jpg`);
          const id = String(item.id || `att_${idx + 1}`);
          if (typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:')) {
            resolvedImages.push({ id, filename, dataUrl: item.dataUrl });
          } else if (typeof item.remoteUrl === 'string' && item.remoteUrl.startsWith('http')) {
            const dataUrl = await fetchRemoteImageAsDataUrl(
              item.remoteUrl,
              typeof item.referer === 'string' ? item.referer : undefined,
              1024
            );
            resolvedImages.push({ id, filename, dataUrl });
          }
        }

        const safeHistory: GemmaChatTurn[] = Array.isArray(history)
          ? history
              .filter(
                (t: any) =>
                  t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string'
              )
              .map((t: any) => ({
                role: t.role,
                text: t.text,
                images: Array.isArray(t.images)
                  ? t.images
                      .filter(
                        (img: any) =>
                          img && typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:')
                      )
                      .slice(0, 4)
                  : undefined,
              }))
          : [];

        const result = await runGeminiVisionChatTurn({
          model,
          history: safeHistory,
          userText: cleanText,
          userImages: resolvedImages,
          systemPrompt: typeof systemPrompt === 'string' ? systemPrompt : undefined,
          signal: req.signal,
          onDelta: (delta) => {
            send({ type: 'delta', text: delta });
          },
        });

        send({
          type: 'done',
          reply: result.reply,
          durationMs: result.durationMs,
          model: result.model,
        });
      } catch (err) {
        const mapped = mapGeminiOnlineError(err);
        send({ type: 'error', error: mapped.message, status: mapped.status });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
