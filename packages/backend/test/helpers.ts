import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ServiceFeatures } from '@collabwrite/shared';
import { createApp } from '../src/app.js';
import { createCommentStore, type CommentStore } from '../src/store/comment-store.js';
import { createUserStore, type UserStore } from '../src/store/user-store.js';
import { createDocumentRegistry, type DocumentRegistry } from '../src/store/document-registry.js';

export interface TestApp {
  app: ReturnType<typeof createApp>;
  dataDir: string;
  users: UserStore;
  registry: DocumentRegistry;
  comments: CommentStore;
}

export interface TestAppOptions {
  staticDir?: string;
}

export async function createTestApp(
  features: ServiceFeatures = { collaboration: true, ai: false },
  options: TestAppOptions = {},
): Promise<TestApp> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-test-'));
  const users = createUserStore(dataDir);
  const registry = createDocumentRegistry(dataDir);
  const comments = createCommentStore(dataDir);
  const app = createApp({ features, users, registry, comments, staticDir: options.staticDir });
  return { app, dataDir, users, registry, comments };
}
