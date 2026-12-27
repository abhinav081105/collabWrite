import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AiSuggestResponse } from '@collabwrite/shared';

const MODEL = 'nvidia/nemotron-3.5-lightning:free';
const realFetch = globalThis.fetch;
const encoder = new TextEncoder();

let server: Server;
let baseUrl: string;
let normalizeSuggestions: typeof import('../src/ai/suggest.js').normalizeSuggestions;

function sseJson(text: string, model = MODEL): Response {
  const frame = `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`;
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    }),
    { status: 200 },
  );
}

async function postSuggest(body: unknown): Promise<{ status: number; json: AiSuggestResponse | { error?: string; code?: string } }> {
  const response = await realFetch(`${baseUrl}/ai/suggest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as never };
}

beforeAll(async () => {
  process.env.AI_ENABLED = 'true';
  process.env.AI_KEY_WRITING = 'test-writing-key';
  process.env.AI_MODEL_WRITING = MODEL;
  process.env.AI_MAX_RETRIES = '0';

  ({ normalizeSuggestions } = await import('../src/ai/suggest.js'));
  const { createApp } = await import('../src/app.js');
  const { createCommentStore } = await import('../src/store/comment-store.js');
  const { createUserStore } = await import('../src/store/user-store.js');
  const { createDocumentRegistry } = await import('../src/store/document-registry.js');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const dataDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-suggest-'));
  const app = createApp({
    features: { collaboration: true, ai: true },
    users: createUserStore(dataDir),
    registry: createDocumentRegistry(dataDir),
    comments: createCommentStore(dataDir),
  });
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeSuggestions', () => {
  const text = 'She dont like teh apples, and he dont either.';

  it('anchors exact ranges, applies the document offset, and drops bad items', () => {
    const result = normalizeSuggestions(
      {
        suggestions: [
          { from: 4, to: 8, original: 'dont', replacement: "don't", category: 'grammar', explanation: 'Contraction' },
          { from: 0, to: 99, original: 'teh', replacement: 'the', category: 'spelling', explanation: 'Typo' },
          { from: 4, to: 8, original: 'dont', replacement: 'dont', category: 'grammar', explanation: 'No-op' },
          { from: 32, to: 36, original: 'absent', replacement: 'present', category: 'style', explanation: 'Hallucinated' },
          { from: 4, to: 8, original: 'dont', replacement: 'does not', category: 'style', explanation: 'Overlap' },
        ],
      },
      { text, offset: 10 },
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ from: 14, to: 18, original: 'dont', replacement: "don't" });
    expect(result[1]).toMatchObject({ from: 24, to: 27, original: 'teh', replacement: 'the' });
  });
});

describe('POST /ai/suggest', () => {
  it('returns validated suggestions with model attribution and disables reasoning', async () => {
    const payload = JSON.stringify({
      suggestions: [
        { from: 4, to: 8, original: 'dont', replacement: "don't", category: 'grammar', explanation: 'Missing apostrophe.' },
      ],
    });
    const fetchMock = vi.fn().mockResolvedValue(sseJson(payload));
    vi.stubGlobal('fetch', fetchMock);

    const { status, json } = await postSuggest({ text: 'She dont like apples.', offset: 0, role: 'quick-edit' });

    expect(status).toBe(200);
    expect(json).toMatchObject({
      model: MODEL,
      fallback: false,
      suggestions: [{ from: 4, to: 8, original: 'dont', replacement: "don't", category: 'grammar' }],
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ reasoning: { enabled: false }, stream: true });
  });

  it('accepts clean text with zero suggestions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseJson('```json\n{"suggestions":[]}\n```')));

    const { status, json } = await postSuggest({ text: 'This sentence is clean and correct.' });

    expect(status).toBe(200);
    expect(json).toMatchObject({ suggestions: [], model: MODEL });
  });

  it('returns a coded 502 when the model output is not valid JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseJson('Sorry, I cannot do that.')));

    const { status, json } = await postSuggest({ text: 'She dont like apples.' });

    expect(status).toBe(502);
    expect(json).toMatchObject({ code: 'bad_output' });
  });

  it('rejects an invalid request body', async () => {
    const { status } = await postSuggest({ text: '' });
    expect(status).toBe(400);
  });
});
