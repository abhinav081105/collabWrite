import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ServiceFeatures } from '@collabwrite/shared';
import { createApp } from '../src/app.js';
import type { AuthRouterOptions } from '../src/routes/auth.js';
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
  auth?: AuthRouterOptions;
}

export async function createTestApp(
  features: ServiceFeatures = { collaboration: true, ai: false },
  options: TestAppOptions = {},
): Promise<TestApp> {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-test-'));
  const users = createUserStore(dataDir);
  const registry = createDocumentRegistry(dataDir);
  const comments = createCommentStore(dataDir);
  const app = createApp({
    features,
    users,
    registry,
    comments,
    staticDir: options.staticDir,
    // Keep tests deterministic and independent of any real SMTP credentials in
    // the local environment unless a test supplies an explicit mailer.
    auth: options.auth ?? { mailer: null, appUrl: 'https://app.example.com' },
  });
  return { app, dataDir, users, registry, comments };
}
