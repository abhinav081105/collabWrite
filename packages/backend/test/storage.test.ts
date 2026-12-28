import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { createUpstashStorage, createStorageFromEnv, type JsonStorage } from '../src/store/storage.js';
import { createUserStore } from '../src/store/user-store.js';
import { createDocumentRegistry } from '../src/store/document-registry.js';
import { createCommentStore } from '../src/store/comment-store.js';
import { createRemoteDocumentStore } from '../src/collaboration/persistence.js';
import { loadEnv } from '../src/config/env.js';

function memoryStorage(): JsonStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    async read(key) {
      return values.get(key) ?? null;
    },
    async write(key, value) {
      values.set(key, value);
    },
  };
}

describe('Upstash storage', () => {
  it('sends REST commands with auth and namespace prefix', async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const command = JSON.parse(String(init?.body)) as string[];
      if (command[0] === 'GET') return new Response(JSON.stringify({ result: 'stored-value' }));
      return new Response(JSON.stringify({ result: 'OK' }));
    });
    const storage = createUpstashStorage({
      url: 'https://example.upstash.io/',
      token: 'secret-token',
      prefix: 'app:',
      fetchImpl: fetchImpl as typeof fetch,
    });

    await storage.write('users.json', '{"users":[]}');
    const read = await storage.read('users.json');

    expect(read).toBe('stored-value');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://example.upstash.io');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer secret-token' });
    expect(JSON.parse(String(init?.body))).toEqual(['SET', 'app:users.json', '{"users":[]}']);
    expect(JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body))).toEqual([
      'GET',
      'app:users.json',
    ]);
  });

  it('returns null for missing keys and throws on storage errors', async () => {
    const missing = createUpstashStorage({
      url: 'https://example.upstash.io',
      token: 'token',
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ result: null }))) as unknown as typeof fetch,
    });
    await expect(missing.read('missing')).resolves.toBeNull();

    const failing = createUpstashStorage({
      url: 'https://example.upstash.io',
      token: 'token',
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ error: 'bad auth' }))) as unknown as typeof fetch,
    });
    await expect(failing.read('users.json')).rejects.toThrow('Storage error: bad auth');
  });

  it('requires both Upstash env variables', () => {
    expect(createStorageFromEnv({})).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(createStorageFromEnv({ UPSTASH_REDIS_REST_URL: 'https://example.upstash.io' })).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('treats blank env values as unset when loading configuration', () => {
    const env = loadEnv({
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '   ',
      AI_KEY_WRITING: '',
      AUTH_SECRET: '',
      PORT: '',
    });
    expect(env.UPSTASH_REDIS_REST_URL).toBeUndefined();
    expect(env.UPSTASH_REDIS_REST_TOKEN).toBeUndefined();
    expect(env.AI_KEY_WRITING).toBeUndefined();
    expect(env.AUTH_SECRET).toBeUndefined();
    expect(env.PORT).toBe(3001);
    expect(createStorageFromEnv(env)).toBeNull();
  });

  it('falls back to local storage when the Upstash URL is malformed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(
      createStorageFromEnv({
        UPSTASH_REDIS_REST_URL: 'not-a-url',
        UPSTASH_REDIS_REST_TOKEN: 'token',
      }),
    ).toBeNull();
    expect(
      createStorageFromEnv({
        UPSTASH_REDIS_REST_URL: 'redis://example.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: 'token',
      }),
    ).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('trims surrounding whitespace from env values', () => {
    const env = loadEnv({
      UPSTASH_REDIS_REST_URL: '  https://example.upstash.io  ',
      UPSTASH_REDIS_REST_TOKEN: ' token ',
    });
    expect(env.UPSTASH_REDIS_REST_URL).toBe('https://example.upstash.io');
    expect(env.UPSTASH_REDIS_REST_TOKEN).toBe('token');
  });
});

describe('remote persistence', () => {
  it('keeps user accounts across store instances (simulated restart)', async () => {
    const storage = memoryStorage();
    const first = createUserStore('/unused', storage);
    await first.create({ email: 'a@example.com', name: 'A', passwordHash: 'hash' });
    expect(storage.values.has('users.json')).toBe(true);

    const restarted = createUserStore('/unused', storage);
    const record = await restarted.findByEmail('A@Example.com');
    expect(record?.name).toBe('A');
    expect(record?.passwordHash).toBe('hash');
  });

  it('keeps documents and comments across store instances', async () => {
    const storage = memoryStorage();
    const registryA = createDocumentRegistry('/unused', storage);
    await registryA.create({ id: 'doc-1', ownerId: 'user-1', title: 'Persisted' });

    const registryB = createDocumentRegistry('/unused', storage);
    expect((await registryB.get('doc-1'))?.title).toBe('Persisted');

    const commentsA = createCommentStore('/unused', storage);
    await commentsA.create('doc-1', {
      authorId: 'user-1',
      authorName: 'A',
      body: 'Hello',
    });

    const commentsB = createCommentStore('/unused', storage);
    expect((await commentsB.list('doc-1')).map((thread) => thread.body)).toEqual(['Hello']);
  });

  it('round-trips Yjs updates through remote document storage', async () => {
    const storage = memoryStorage();
    const store = createRemoteDocumentStore(storage);
    const original = new Y.Doc();
    original.getText('body').insert(0, 'persistent text');
    await store.store('doc-1', original);

    expect(storage.values.has('doc:doc-1.ybin')).toBe(true);
    const loaded = await store.load('doc-1');
    expect(loaded).not.toBeNull();
    const restored = new Y.Doc();
    Y.applyUpdate(restored, loaded as Uint8Array);
    expect(restored.getText('body').toString()).toBe('persistent text');
  });
});
