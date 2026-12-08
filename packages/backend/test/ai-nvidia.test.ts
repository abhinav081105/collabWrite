import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AiRetrySettings } from '../src/config/env.js';

const encoder = new TextEncoder();

type OpenRouterModule = typeof import('../src/ai/openrouter.js');

let mod: OpenRouterModule;

function sseStream(frames: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
}

function reasoningContentFrames(reasoning: string, content: string, model: string): string[] {
  return [
    `data: ${JSON.stringify({ model, choices: [{ delta: { reasoning_content: reasoning } }] })}\n\n`,
    `data: ${JSON.stringify({ model, choices: [{ delta: { content } }] })}\n\n`,
    'data: [DONE]\n\n',
  ];
}

const settings: AiRetrySettings = {
  maxRetries: 0,
  baseDelayMs: 500,
  maxDelayMs: 8000,
  retryAfterCapMs: 30000,
};

beforeAll(async () => {
  vi.resetModules();
  process.env.AI_ENABLED = 'true';
  process.env.AI_PROVIDER_WRITING = 'nvidia';
  process.env.AI_KEY_NVIDIA = 'test-nvidia-key';
  process.env.AI_MODEL_NVIDIA = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
  process.env.NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
  process.env.AI_NVIDIA_THINKING = 'true';
  process.env.AI_MAX_RETRIES = '0';
  mod = (await import('../src/ai/openrouter.js')) as OpenRouterModule;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NVIDIA provider', () => {
  it('calls the NVIDIA base URL with thinking params and parses reasoning_content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        sseStream(reasoningContentFrames('think...', 'The sign is red.', 'nvidia/nemotron-3.5-super-vl-120b-a12b')),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const reasoning: string[] = [];
    const deltas: string[] = [];
    const result = await mod.streamChat(
      'writing',
      [{ role: 'user', content: 'hello' }],
      {
        onReasoning: (text) => reasoning.push(text),
        onDelta: (text) => deltas.push(text),
      },
      { settings },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(body.parallel_tool_calls).toBe(true);
    expect((init.headers as Record<string, string>)['HTTP-Referer']).toBeUndefined();
    expect(reasoning.join('')).toBe('think...');
    expect(deltas.join('')).toBe('The sign is red.');
    expect(result.fallback).toBe(false);
  });
});
