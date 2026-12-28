import { Server, type onAuthenticatePayload, type onLoadDocumentPayload, type onStoreDocumentPayload } from '@hocuspocus/server';
import * as Y from 'yjs';
import { roleAtLeast } from '@collabwrite/shared';
import { verifySessionToken } from '../auth/token.js';
import type { DocumentRegistry } from '../store/document-registry.js';
import type { JsonStorage } from '../store/storage.js';
import { createFileStore, createRemoteDocumentStore, type DocumentStore } from './persistence.js';

export interface CollaborationServerOptions {
  port: number;
  /** Directory for document persistence. Omit to keep documents in memory only. */
  dataDir?: string;
  /** Remote storage (e.g. Upstash Redis); takes precedence over `dataDir`. */
  storage?: JsonStorage | null;
  debounce?: number;
  maxDebounce?: number;
  /**
   * Access-control registry. When provided, connections must authenticate and
   * carry a role; `view` connections are downgraded to read-only. See
   * docs/decisions/0008-accounts-and-document-access.md.
   */
  registry?: DocumentRegistry;
}

/**
 * Hocuspocus collaboration server. When a `dataDir` is provided, documents are
 * persisted to disk between sessions; otherwise they live in memory only.
 */
export function createCollaborationServer(options: CollaborationServerOptions): Server {
  const store: DocumentStore | null = options.storage
    ? createRemoteDocumentStore(options.storage)
    : options.dataDir
      ? createFileStore(options.dataDir)
      : null;
  const registry = options.registry;

  return new Server({
    port: options.port,
    debounce: options.debounce ?? 2000,
    maxDebounce: options.maxDebounce ?? 10000,

    async onAuthenticate({
      token,
      documentName,
      requestParameters,
      connectionConfig,
    }: onAuthenticatePayload): Promise<void> {
      if (!registry) return;

      const userId = verifySessionToken(token);
      let role = userId ? await registry.resolveUserRole(documentName, userId) : null;

      if (!role) {
        const shareToken = requestParameters.get('share');
        if (shareToken) role = await registry.resolveLinkRole(documentName, shareToken);
      }

      if (!role) {
        throw Object.assign(new Error('permission-denied'), { reason: 'permission-denied' });
      }

      // Comment-only users may add comments through the REST API, but they must
      // never be able to mutate document prose over the collaboration socket.
      if (!roleAtLeast(role, 'edit')) connectionConfig.readOnly = true;
    },

    async onLoadDocument({ document, documentName }: onLoadDocumentPayload): Promise<Y.Doc> {
      if (store) {
        const persisted = await store.load(documentName);
        if (persisted) Y.applyUpdate(document, persisted);
      }
      return document;
    },

    async onStoreDocument({ document, documentName }: onStoreDocumentPayload): Promise<void> {
      if (store) await store.store(documentName, document);
    },
  });
}
