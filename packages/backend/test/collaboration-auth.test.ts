import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from '@hocuspocus/server';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { createCollaborationServer } from '../src/collaboration/server.js';
import { createDocumentRegistry } from '../src/store/document-registry.js';
import { createSessionToken } from '../src/auth/token.js';

const PORT = 47313;
const DOCUMENT_NAME = `auth-${Date.now()}`;
const WebSocketPolyfill = (globalThis as unknown as { WebSocket: unknown }).WebSocket;

type ProviderConfig = ConstructorParameters<typeof HocuspocusProvider>[0];

const ALICE = 'user-alice';
const BOB = 'user-bob';
const CAROL = 'user-carol';

function connect(token?: string): HocuspocusProvider {
  return new HocuspocusProvider({
    url: `ws://127.0.0.1:${PORT}`,
    name: DOCUMENT_NAME,
    token,
    WebSocketPolyfill,
  } as ProviderConfig);
}

async function waitFor(condition: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('collaboration authorization', () => {
  let server: Server;
  const providers: HocuspocusProvider[] = [];

  beforeAll(async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-auth-'));
    const registry = createDocumentRegistry(dataDir);
    await registry.ensure({ id: DOCUMENT_NAME, ownerId: ALICE });
    await registry.upsertMember(DOCUMENT_NAME, { userId: BOB, role: 'view' });
    await registry.upsertMember(DOCUMENT_NAME, { userId: CAROL, role: 'comment' });
    server = createCollaborationServer({ port: PORT, registry });
    await server.listen();
  });

  afterAll(async () => {
    for (const provider of providers) provider.destroy();
    await server.destroy();
  }, 15000);

  it('rejects a connection without valid credentials', async () => {
    const reason = await new Promise<string>((resolve) => {
      const provider = new HocuspocusProvider({
        url: `ws://127.0.0.1:${PORT}`,
        name: DOCUMENT_NAME,
        token: 'not-a-valid-token',
        WebSocketPolyfill,
        onAuthenticationFailed: ({ reason: failureReason }) => resolve(failureReason),
      } as ProviderConfig);
      providers.push(provider);
    });
    expect(reason).toBe('permission-denied');
  }, 15000);

  it('lets the owner write and prevents a viewer from writing', async () => {
    const alice = connect(createSessionToken(ALICE));
    const bob = connect(createSessionToken(BOB));
    providers.push(alice, bob);

    await waitFor(() => alice.isSynced && bob.isSynced);

    alice.document.getText('body').insert(0, 'hello');
    await waitFor(() => bob.document.getText('body').toString() === 'hello');

    bob.document.getText('body').insert(5, ' world');
    await delay(400);

    expect(alice.document.getText('body').toString()).toBe('hello');
  }, 15000);

  it('prevents a comment-only user from mutating document prose', async () => {
    const alice = connect(createSessionToken(ALICE));
    const carol = connect(createSessionToken(CAROL));
    providers.push(alice, carol);

    await waitFor(() => alice.isSynced && carol.isSynced);
    await waitFor(() => carol.document.getText('body').toString() === 'hello');

    carol.document.getText('body').insert(5, ' from carol');
    await delay(400);

    expect(alice.document.getText('body').toString()).toBe('hello');
  }, 15000);
});
