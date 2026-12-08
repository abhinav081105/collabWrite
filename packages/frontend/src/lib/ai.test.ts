// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AiStreamEvent } from '@collabwrite/shared';
import { streamAi } from './ai';

function sseResponse(payload: string): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('streamAi', () => {
  it('forwards parsed stream events in order', async () => {
    const payload =
      'data: {"type":"reasoning","text":"hmm"}\n\n' +
      'data: {"type":"delta","text":"He"}\n\n' +
      'data: {"type":"delta","text":"llo"}\n\n' +
      'data: {"type":"done","text":"Hello","model":"google/gemma-4-31b-it:free","fallback":false}\n\n';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse(payload)));

    const events: AiStreamEvent[] = [];
    await streamAi({
      apiUrl: 'http://localhost:3001',
      role: 'writing',
      messages: [{ role: 'user', content: 'hi' }],
      onEvent: (event) => events.push(event),
    });

    expect(events.map((event) => event.type)).toEqual(['reasoning', 'delta', 'delta', 'done']);
    expect(events.at(-1)).toEqual({
      type: 'done',
      text: 'Hello',
      model: 'google/gemma-4-31b-it:free',
      fallback: false,
    });
  });

  it('ignores malformed frames and forwards error events', async () => {
    const payload =
      'data: not-json\n\n' +
      'data: {"type":"error","message":"boom"}\n\n';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse(payload)));

    const events: AiStreamEvent[] = [];
    await streamAi({
      apiUrl: 'http://localhost:3001',
      role: 'writing',
      messages: [{ role: 'user', content: 'hi' }],
      onEvent: (event) => events.push(event),
    });

    expect(events).toEqual([{ type: 'error', message: 'boom' }]);
  });

  it('forwards coded, retryable error events', async () => {
    const payload =
      'data: {"type":"error","message":"stream was interrupted","code":"stream_interrupted","retryable":true,"model":"google/gemma-4-31b-it:free"}\n\n';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse(payload)));

    const events: AiStreamEvent[] = [];
    await streamAi({
      apiUrl: 'http://localhost:3001',
      role: 'writing',
      messages: [{ role: 'user', content: 'hi' }],
      onEvent: (event) => events.push(event),
    });

    expect(events).toEqual([
      {
        type: 'error',
        message: 'stream was interrupted',
        code: 'stream_interrupted',
        retryable: true,
        model: 'google/gemma-4-31b-it:free',
      },
    ]);
  });

  it('rejects when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 503 })));

    await expect(
      streamAi({
        apiUrl: 'http://localhost:3001',
        role: 'writing',
        messages: [{ role: 'user', content: 'hi' }],
        onEvent: () => undefined,
      }),
    ).rejects.toThrow(/503/);
  });
});
