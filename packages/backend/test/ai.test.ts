import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AiRetrySettings } from '../src/config/env.js';

const PRIMARY_MODEL = 'google/gemma-4-31b-it:free';
const FALLBACK_MODEL = 'google/gemma-4-26b-a4b-it:free';

type OpenRouterModule = typeof import('../src/ai/openrouter.js');

let mod: OpenRouterModule;

const encoder = new TextEncoder();

function sseStream(frames: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
}

function contentFrames(text: string, model: string): string[] {
  return [
    `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}\n\n`,
    'data: [DONE]\n\n',
  ];
}

function okResponse(frames: string[]): Response {
  return new Response(sseStream(frames), { status: 200 });
}

function errorResponse(status: number, headers: Record<string, string> = {}): Response {
  return new Response('{"error":{"message":"upstream"}}', { status, headers });
}

const settings: AiRetrySettings = {
  maxRetries: 2,
  baseDelayMs: 1000,
  maxDelayMs: 8000,
  retryAfterCapMs: 30000,
};

function makeRuntime(overrides: Partial<AiRetrySettings> = {}) {
  const delays: number[] = [];
  const events: Array<{ event: string; fields: Record<string, unknown> }> = [];
  const runtime = {
    settings: { ...settings, ...overrides },
    random: () => 1,
    sleep: async (ms: number) => {
      delays.push(ms);
    },
    logger: (event: string, fields: Record<string, unknown>) => {
      events.push({ event, fields });
    },
  };
  return { runtime, delays, events };
}

function stubFetch(...responses: Array<Response | Error>): ReturnType<typeof vi.fn> {
  const mock = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) mock.mockRejectedValueOnce(response);
    else mock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', mock);
  return mock;
}

beforeAll(async () => {
  process.env.AI_ENABLED = 'true';
  process.env.AI_KEY_WRITING = 'test-writing-key';
  process.env.AI_KEY_WRITING_FALLBACK = 'test-fallback-key';
  process.env.AI_KEY_QUICK_EDIT = 'test-quick-key';
  process.env.AI_MODEL_WRITING = PRIMARY_MODEL;
  process.env.AI_MODEL_WRITING_FALLBACK = FALLBACK_MODEL;
  // Keep quick-edit single-model so retry/failure paths can be isolated.
  process.env.AI_MODEL_QUICK_EDIT = 'quick-edit-model';
  process.env.AI_MODEL_QUICK_EDIT_FALLBACK = 'quick-edit-model';
  mod = (await import('../src/ai/openrouter.js')) as OpenRouterModule;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('response classification', () => {
  it('marks 429 and 5xx as retryable transient failures', () => {
    expect(mod.classifyStatus(429)).toEqual({ code: 'rate_limited', retryable: true });
    expect(mod.classifyStatus(500)).toEqual({ code: 'provider_error', retryable: true });
    expect(mod.classifyStatus(503)).toEqual({ code: 'provider_error', retryable: true });
  });

  it('marks client errors as non-retryable', () => {
    expect(mod.classifyStatus(400).retryable).toBe(false);
    expect(mod.classifyStatus(401).retryable).toBe(false);
    expect(mod.classifyStatus(404).retryable).toBe(false);
  });
});

describe('retry timing', () => {
  it('parses Retry-After delay-seconds and HTTP-dates', () => {
    expect(mod.parseRetryAfter('2')).toBe(2000);
    expect(mod.parseRetryAfter(null)).toBeUndefined();
    expect(mod.parseRetryAfter('garbage')).toBeUndefined();
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(mod.parseRetryAfter('Thu, 01 Jan 2026 00:00:05 GMT', now)).toBe(5000);
  });

  it('prefers Retry-After, capped, and otherwise jitters within the exponential window', () => {
    const base: AiRetrySettings = {
      maxRetries: 2,
      baseDelayMs: 1000,
      maxDelayMs: 8000,
      retryAfterCapMs: 3000,
    };
    expect(mod.computeBackoffDelay(0, 10000, base, () => 1)).toBe(3000);
    expect(mod.computeBackoffDelay(0, undefined, base, () => 1)).toBe(1000);
    expect(mod.computeBackoffDelay(0, undefined, base, () => 0)).toBe(500);
    expect(mod.computeBackoffDelay(3, undefined, base, () => 1)).toBe(8000);
  });
});

describe('streamChat failure handling', () => {
  it('surfaces a retryable rate_limited error for 429 without retrying when disabled', async () => {
    stubFetch(errorResponse(429));
    const { runtime, delays } = makeRuntime({ maxRetries: 0 });

    await expect(
      mod.streamChat('quick-edit', [{ role: 'user', content: 'hi' }], { onDelta: () => undefined }, runtime),
    ).rejects.toMatchObject({ name: 'AiUpstreamError', code: 'rate_limited', retryable: true, status: 429 });

    expect(delays).toEqual([]);
  });

  it('retries a transient failure and succeeds', async () => {
    const fetchMock = stubFetch(errorResponse(429), okResponse(contentFrames('hello', 'quick-edit-model')));
    const { runtime, delays, events } = makeRuntime();

    const result = await mod.streamChat(
      'quick-edit',
      [{ role: 'user', content: 'hi' }],
      { onDelta: () => undefined },
      runtime,
    );

    expect(result.text).toBe('hello');
    expect(result.model).toBe('quick-edit-model');
    expect(result.fallback).toBe(false);
    expect(delays).toEqual([1000]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(events.some((entry) => entry.event === 'retrying')).toBe(true);
  });

  it('respects Retry-After when supplied', async () => {
    stubFetch(errorResponse(429, { 'retry-after': '2' }), okResponse(contentFrames('ok', 'quick-edit-model')));
    const { runtime, delays } = makeRuntime();

    await mod.streamChat('quick-edit', [{ role: 'user', content: 'hi' }], { onDelta: () => undefined }, runtime);

    expect(delays).toEqual([2000]);
  });

  it('falls back to the secondary model after transient primary failures', async () => {
    const fetchMock = stubFetch(
      errorResponse(429),
      errorResponse(503),
      okResponse(contentFrames('fallback text', FALLBACK_MODEL)),
    );
    const { runtime, delays, events } = makeRuntime({ maxRetries: 1 });

    const result = await mod.streamChat(
      'writing',
      [{ role: 'user', content: 'hi' }],
      { onDelta: () => undefined },
      runtime,
    );

    expect(result.text).toBe('fallback text');
    expect(result.model).toBe(FALLBACK_MODEL);
    expect(result.fallback).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([1000]);
    const fallbackLog = events.find((entry) => entry.event === 'fallback');
    expect(fallbackLog?.fields).toMatchObject({ from: PRIMARY_MODEL, to: FALLBACK_MODEL });
  });

  it('falls back without retrying when the primary model is retired (404)', async () => {
    const fetchMock = stubFetch(
      errorResponse(404),
      okResponse(contentFrames('fallback text', FALLBACK_MODEL)),
    );
    const { runtime, delays, events } = makeRuntime();

    const result = await mod.streamChat(
      'writing',
      [{ role: 'user', content: 'hi' }],
      { onDelta: () => undefined },
      runtime,
    );

    expect(result.text).toBe('fallback text');
    expect(result.fallback).toBe(true);
    expect(delays).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(events.some((entry) => entry.event === 'fallback')).toBe(true);
  });

  it('treats an in-stream provider error frame as a retryable upstream failure', async () => {
    const errorFrame =
      `data: ${JSON.stringify({
        model: 'unknown',
        choices: [],
        error: { code: 504, message: 'The operation was aborted', metadata: { error_type: 'timeout' } },
      })}\n\n`;
    const fetchMock = stubFetch(
      new Response(errorFrame, { status: 200 }),
      okResponse(contentFrames('recovered text', FALLBACK_MODEL)),
    );
    const { runtime, delays, events } = makeRuntime({ maxRetries: 0 });

    const result = await mod.streamChat(
      'writing',
      [{ role: 'user', content: 'hi' }],
      { onDelta: () => undefined },
      runtime,
    );

    expect(result.text).toBe('recovered text');
    expect(result.model).toBe(FALLBACK_MODEL);
    expect(result.fallback).toBe(true);
    expect(delays).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(events.some((entry) => entry.event === 'fallback')).toBe(true);
  });

  it('treats an empty completion as an eligible upstream failure', async () => {
    const empty = `data: ${JSON.stringify({ model: 'unknown', choices: [] })}\n\ndata: [DONE]\n\n`;
    const fetchMock = stubFetch(
      new Response(empty, { status: 200 }),
      okResponse(contentFrames('recovered text', FALLBACK_MODEL)),
    );
    const { runtime, delays } = makeRuntime({ maxRetries: 0 });

    const result = await mod.streamChat(
      'writing',
      [{ role: 'user', content: 'hi' }],
      { onDelta: () => undefined },
      runtime,
    );

    expect(result.text).toBe('recovered text');
    expect(result.fallback).toBe(true);
    expect(delays).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('caps a stalled provider attempt and falls back', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('The operation was aborted.', 'AbortError')),
            );
          }),
      )
      .mockResolvedValueOnce(okResponse(contentFrames('timely text', FALLBACK_MODEL)));
    vi.stubGlobal('fetch', fetchMock);
    const { runtime, delays } = makeRuntime({ maxRetries: 0 });

    const result = await mod.streamChat(
      'writing',
      [{ role: 'user', content: 'hi' }],
      { onDelta: () => undefined },
      { ...runtime, timeoutMs: 20 },
    );

    expect(result.text).toBe('timely text');
    expect(result.fallback).toBe(true);
    expect(delays).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports failure when both primary and fallback are unavailable', async () => {
    const fetchMock = stubFetch(errorResponse(429), errorResponse(429));
    const { runtime, events } = makeRuntime({ maxRetries: 0 });

    await expect(
      mod.streamChat('writing', [{ role: 'user', content: 'hi' }], { onDelta: () => undefined }, runtime),
    ).rejects.toMatchObject({ code: 'rate_limited', retryable: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(events.some((entry) => entry.event === 'fallback')).toBe(true);
  });

  it('does not retry or fall back after content has been delivered', async () => {
    let step = 0;
    const interrupted = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (step === 0) {
          step = 1;
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'partial' } }] })}\n\n`),
          );
        } else {
          controller.error(new Error('connection lost'));
        }
      },
    });
    const fetchMock = stubFetch(new Response(interrupted, { status: 200 }));
    const { runtime, delays } = makeRuntime();

    const deltas: string[] = [];
    await expect(
      mod.streamChat(
        'writing',
        [{ role: 'user', content: 'hi' }],
        { onDelta: (text) => deltas.push(text) },
        runtime,
      ),
    ).rejects.toMatchObject({ name: 'AiStreamInterruptedError', code: 'stream_interrupted', retryable: true });

    expect(deltas).toEqual(['partial']);
    expect(delays).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not log API keys or document contents', async () => {
    stubFetch(errorResponse(429), errorResponse(429));
    const { runtime, events } = makeRuntime({ maxRetries: 0 });

    await expect(
      mod.streamChat(
        'writing',
        [{ role: 'user', content: 'CONFIDENTIAL-DOCUMENT-TEXT' }],
        { onDelta: () => undefined },
        runtime,
      ),
    ).rejects.toBeDefined();

    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain('test-writing-key');
    expect(serialized).not.toContain('test-fallback-key');
    expect(serialized).not.toContain('CONFIDENTIAL-DOCUMENT-TEXT');
  });
});

describe('AI feature flag', () => {
  it('keeps AI enabled regardless of AI_ENABLED', async () => {
    const { loadEnv, resolveAiConfig } = await import('../src/config/env.js');
    expect(resolveAiConfig(loadEnv({ AI_ENABLED: 'false' })).enabled).toBe(true);
  });
});
