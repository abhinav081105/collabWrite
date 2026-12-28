import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AiStreamEvent } from '@collabwrite/shared';

const PRIMARY_MODEL = 'google/gemma-4-31b-it:free';
const FALLBACK_MODEL = 'google/gemma-4-26b-a4b-it:free';

const realFetch = globalThis.fetch;
const encoder = new TextEncoder();

let server: Server;
let baseUrl: string;

function sseBody(frames: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

function contentFrames(text: string, model: string): string[] {
  return [
    `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}\n\n`,
    'data: [DONE]\n\n',
  ];
}

function parseEvents(body: string): AiStreamEvent[] {
  return body
    .split('\n\n')
    .map((frame) => frame.trim())
    .filter((frame) => frame.startsWith('data:'))
    .map((frame) => JSON.parse(frame.slice(5).trim()) as AiStreamEvent);
}

async function postStream(role: string): Promise<{ status: number; events: AiStreamEvent[] }> {
  const response = await realFetch(`${baseUrl}/ai/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, messages: [{ role: 'user', content: 'hi' }] }),
  });
  const body = await response.text();
  return { status: response.status, events: parseEvents(body) };
}

beforeAll(async () => {
  process.env.AI_ENABLED = 'true';
  process.env.AI_KEY_WRITING = 'test-writing-key';
  process.env.AI_KEY_WRITING_FALLBACK = 'test-fallback-key';
  process.env.AI_KEY_QUICK_EDIT = 'test-quick-key';
  process.env.AI_MODEL_WRITING = PRIMARY_MODEL;
  process.env.AI_MODEL_WRITING_FALLBACK = FALLBACK_MODEL;
  process.env.AI_MODEL_QUICK_EDIT = 'quick-edit-model';
  process.env.AI_MODEL_QUICK_EDIT_FALLBACK = 'quick-edit-model';
  process.env.AI_MAX_RETRIES = '0';

  const { createApp } = await import('../src/app.js');
  const { createCommentStore } = await import('../src/store/comment-store.js');
  const { createUserStore } = await import('../src/store/user-store.js');
  const { createDocumentRegistry } = await import('../src/store/document-registry.js');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const dataDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-ai-'));
  const app = createApp({
    features: { collaboration: true, ai: true },
    users: createUserStore(dataDir),
    registry: createDocumentRegistry(dataDir),
    comments: createCommentStore(dataDir),
  });
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /ai/stream', () => {
  it('emits a done event carrying model attribution', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(sseBody(contentFrames('generated text', PRIMARY_MODEL))),
    );

    const { status, events } = await postStream('writing');

    expect(status).toBe(200);
    expect(events.at(-1)).toEqual({
      type: 'done',
      text: 'generated text',
      model: PRIMARY_MODEL,
      fallback: false,
    });
  });

  it('emits a fallback-attributed done event when the primary keeps failing', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('{}', { status: 429 }))
        .mockResolvedValueOnce(sseBody(contentFrames('fallback text', FALLBACK_MODEL))),
    );

    const { events } = await postStream('writing');

    expect(events.at(-1)).toEqual({
      type: 'done',
      text: 'fallback text',
      model: FALLBACK_MODEL,
      fallback: true,
    });
  });

  it('emits a retryable, coded error instead of done for a transient failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 429 })),
    );

    const { status, events } = await postStream('quick-edit');

    expect(status).toBe(200);
    expect(events.some((event) => event.type === 'done')).toBe(false);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      code: 'rate_limited',
      retryable: true,
      model: 'quick-edit-model',
    });
  });

  it('rejects an invalid request body', async () => {
    const response = await realFetch(`${baseUrl}/ai/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'nope' }),
    });
    expect(response.status).toBe(400);
  });

  it('grounds time-sensitive requests with live search results', async () => {
    let chatBody: { messages?: Array<{ role: string; content: string }> } | undefined;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('news.google.com') || url.includes('bing.com/search') || url.includes('bing.com/news')) {
        return new Response(
          '<rss><channel><item><title>Live 2026 update</title>' +
            '<link>https://news.example.com/live</link>' +
            '<description>Fresh details from the event.</description></item></channel></rss>',
          { status: 200 },
        );
      }
      chatBody = JSON.parse(String(init?.body)) as typeof chatBody;
      return sseBody(contentFrames('Grounded answer with [source](https://news.example.com/live).', PRIMARY_MODEL));
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await realFetch(`${baseUrl}/ai/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'writing',
        messages: [{ role: 'user', content: 'What are the latest 2026 event updates?' }],
      }),
    });
    const events = parseEvents(await response.text());

    expect(response.status).toBe(200);
    expect(events.at(-1)).toMatchObject({ type: 'done' });
    const systemContents = (chatBody?.messages ?? [])
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n');
    expect(systemContents).toContain('https://news.example.com/live');
    expect(systemContents).toContain('Fresh details from the event.');
  });
});
