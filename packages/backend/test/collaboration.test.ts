import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { createCollaborationServer } from '../src/collaboration/server.js';

const PORT = 47311;
const DOCUMENT_NAME = `it-${Date.now()}`;
const WebSocketPolyfill = (globalThis as unknown as { WebSocket: unknown }).WebSocket;

type ProviderConfig = ConstructorParameters<typeof HocuspocusProvider>[0];

async function waitFor(condition: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function connect(): HocuspocusProvider {
  return new HocuspocusProvider({
    url: `ws://127.0.0.1:${PORT}`,
    name: DOCUMENT_NAME,
    WebSocketPolyfill,
  } as ProviderConfig);
}

describe('Hocuspocus collaboration', () => {
  const server = createCollaborationServer({ port: PORT });
  const providers: HocuspocusProvider[] = [];

  beforeAll(async () => {
    await server.listen();
  });

  afterAll(async () => {
    for (const provider of providers) provider.destroy();
    await server.destroy();
  }, 15000);

  it('syncs edits between two clients and converges concurrent changes', async () => {
    const clientA = connect();
    const clientB = connect();
    providers.push(clientA, clientB);

    await waitFor(() => clientA.isSynced && clientB.isSynced);

    clientA.document.getText('body').insert(0, 'hello');
    await waitFor(() => clientB.document.getText('body').toString() === 'hello');

    clientA.document.getText('body').insert(5, ' world');
    clientB.document.getText('body').insert(5, ' there');

    await waitFor(
      () => clientA.document.getText('body').toString() === clientB.document.getText('body').toString(),
    );

    const merged = clientA.document.getText('body').toString();
    expect(merged).toContain('world');
    expect(merged).toContain('there');
  }, 15000);
});
