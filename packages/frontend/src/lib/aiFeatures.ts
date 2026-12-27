import { z } from 'zod';
import {
  AiCompleteRequestSchema,
  AiCompleteResponseSchema,
  AiRewriteRequestSchema,
  AiRewriteResponseSchema,
  AiVoiceRequestSchema,
  AiVoiceResponseSchema,
  type AiCompleteRequest,
  type AiCompleteResponse,
  type AiRewriteRequest,
  type AiRewriteResponse,
  type AiVoiceRequest,
  type AiVoiceResponse,
} from '@collabwrite/shared';

async function postAiJson<T>(
  apiUrl: string,
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`AI request failed (${response.status})${detail ? `: ${detail.slice(0, 180)}` : ''}`);
  }
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error('AI returned an unexpected response');
  return parsed.data;
}

export function requestRewrite(
  apiUrl: string,
  input: AiRewriteRequest,
  signal?: AbortSignal,
): Promise<AiRewriteResponse> {
  return postAiJson(apiUrl, '/ai/rewrite', AiRewriteRequestSchema.parse(input), AiRewriteResponseSchema, signal);
}

export function requestComplete(
  apiUrl: string,
  input: AiCompleteRequest,
  signal?: AbortSignal,
): Promise<AiCompleteResponse> {
  return postAiJson(apiUrl, '/ai/complete', AiCompleteRequestSchema.parse(input), AiCompleteResponseSchema, signal);
}

export function requestVoice(
  apiUrl: string,
  input: AiVoiceRequest,
  signal?: AbortSignal,
): Promise<AiVoiceResponse> {
  return postAiJson(apiUrl, '/ai/voice', AiVoiceRequestSchema.parse(input), AiVoiceResponseSchema, signal);
}
