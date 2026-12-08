import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { createCollaborationServer } from '../src/collaboration/server.js';

const PORT = 47312;
const WebSocketPolyfill = (globalThis as unknown as { WebSocket: unknown }).WebSocket;
type ProviderConfig = ConstructorParameters<typeof HocuspocusProvider>[0];

async function waitFor(condition: () => boolean | Promise<boolean>, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!(await condition())) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function connect(name: string): HocuspocusProvider {
  return new HocuspocusProvider({
    url: `ws://127.0.0.1:${PORT}`,
    name,
    WebSocketPolyfill,
  } as ProviderConfig);
}

describe('collaboration persistence', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      try {
        await cleanups.pop()?.();
      } catch {
        // ignore teardown errors (resources may already be destroyed)
      }
    }
  }, 15000);

  it('persists a document and restores it after a restart', async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'cw-collab-'));
    const documentName = `persist-${Date.now()}`;

    const serverA = createCollaborationServer({ port: PORT, dataDir, debounce: 50, maxDebounce: 200 });
    const clientA = connect(documentName);
    cleanups.push(async () => {
      clientA.destroy();
      await serverA.destroy();
      await rm(dataDir, { recursive: true, force: true });
    });

    await serverA.listen();
    await waitFor(() => clientA.isSynced);

    clientA.document.getText('body').insert(0, 'persisted content');

    await waitFor(async () => {
      if (clientA.hasUnsyncedChanges) return false;
      const files = await readdir(dataDir).catch(() => []);
      return files.some((file) => file.endsWith('.ybin'));
    });

    clientA.destroy();
    await serverA.destroy();

    const serverB = createCollaborationServer({ port: PORT, dataDir, debounce: 50, maxDebounce: 200 });
    const clientB = connect(documentName);
    cleanups.push(async () => {
      clientB.destroy();
      await serverB.destroy();
    });

    await serverB.listen();
    await waitFor(() => clientB.isSynced);
    await waitFor(() => clientB.document.getText('body').toString() === 'persisted content');

    expect(clientB.document.getText('body').toString()).toBe('persisted content');
  }, 20000);
});
