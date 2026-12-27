import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const QUICK_MODEL = 'nvidia/nemotron-3.5-lightning:free';
const VOICE_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free';
const realFetch = globalThis.fetch;
const encoder = new TextEncoder();

let server: Server;
let baseUrl: string;

function sseJson(text: string, model: string): Response {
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

async function post(path: string, body: unknown) {
  const response = await realFetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

beforeAll(async () => {
  process.env.AI_ENABLED = 'true';
  process.env.AI_KEY_WRITING = 'test-writing-key';
  process.env.AI_MODEL_QUICK_EDIT = QUICK_MODEL;
  process.env.AI_MODEL_VOICE = VOICE_MODEL;
  process.env.AI_MAX_RETRIES = '0';

  const { createApp } = await import('../src/app.js');
  const { createCommentStore } = await import('../src/store/comment-store.js');
  const { createUserStore } = await import('../src/store/user-store.js');
  const { createDocumentRegistry } = await import('../src/store/document-registry.js');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const dataDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-actions-'));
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

describe('POST /ai/rewrite', () => {
  it('returns the rewritten selection from the fast model', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseJson('  She doesn\'t like apples.  ', QUICK_MODEL));
    vi.stubGlobal('fetch', fetchMock);

    const { status, json } = await post('/ai/rewrite', {
      action: 'fix-grammar',
      text: 'She dont like apples.',
      role: 'quick-edit',
    });

    expect(status).toBe(200);
    expect(json).toEqual({ text: "She doesn't like apples.", model: QUICK_MODEL, fallback: false });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ model: QUICK_MODEL, reasoning: { enabled: false } });
  });

  it('rejects an unknown action', async () => {
    expect((await post('/ai/rewrite', { action: 'do-magic', text: 'hello' })).status).toBe(400);
  });
});

describe('POST /ai/complete', () => {
  it('cleans continuation text and caps generated tokens', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseJson('```text\n"and then they opened the door."\n```', QUICK_MODEL),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { status, json } = await post('/ai/complete', {
      text: 'The corridor was dark,',
      maxTokens: 48,
      role: 'quick-edit',
    });

    expect(status).toBe(200);
    expect(json).toMatchObject({ text: 'and then they opened the door.', model: QUICK_MODEL });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ max_tokens: 48, reasoning: { enabled: false } });
  });

  it('strips a repeated prompt tail from the continuation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        sseJson('The corridor was dark, and the lights flickered.', QUICK_MODEL),
      ),
    );
    const { json } = await post('/ai/complete', { text: 'The corridor was dark, and' });
    expect(json.text).toBe('the lights flickered.');
  });
});

describe('POST /ai/voice', () => {
  it('sends audio to the Omni model and parses dictate output', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseJson('{"transcript":"Hello team, please review the draft.","intent":"dictate"}', VOICE_MODEL),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { status, json } = await post('/ai/voice', {
      audio: 'UklGRg==',
      format: 'webm',
    });

    expect(status).toBe(200);
    expect(json).toMatchObject({
      transcript: 'Hello team, please review the draft.',
      intent: 'dictate',
      model: VOICE_MODEL,
      fallback: false,
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe(VOICE_MODEL);
    expect(body.messages[1].content).toEqual(
      expect.arrayContaining([
        { type: 'input_audio', input_audio: { data: 'UklGRg==', format: 'webm' } },
      ]),
    );
  });

  it('parses voice commands and returns a coded error on bad JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        sseJson('{"transcript":"Make this shorter","intent":"command","instruction":"shorten"}', VOICE_MODEL),
      ),
    );
    const command = await post('/ai/voice', { audio: 'UklGRg==', format: 'wav' });
    expect(command.status).toBe(200);
    expect(command.json).toMatchObject({ intent: 'command', instruction: 'shorten' });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseJson('I cannot transcribe that.', VOICE_MODEL)));
    const invalid = await post('/ai/voice', { audio: 'UklGRg==', format: 'wav' });
    expect(invalid.status).toBe(502);
    expect(invalid.json).toMatchObject({ code: 'bad_output' });
  });
});
