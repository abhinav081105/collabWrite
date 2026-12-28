import path from 'node:path';
import express, { type Express } from 'express';
import cors from 'cors';
import type { ServiceFeatures } from '@collabwrite/shared';
import { createHealthRouter } from './routes/health.js';
import { createAiRouter } from './routes/ai.js';
import { createAuthRouter, type AuthRouterOptions } from './routes/auth.js';
import { createCommentsRouter } from './routes/comments.js';
import { createDocumentsRouter } from './routes/documents.js';
import type { CommentStore } from './store/comment-store.js';
import type { DocumentRegistry } from './store/document-registry.js';
import type { UserStore } from './store/user-store.js';

export interface CreateAppOptions {
  features: ServiceFeatures;
  users: UserStore;
  registry: DocumentRegistry;
  comments: CommentStore;
  /**
   * Absolute path to the built frontend. When set, static assets are served
   * and unknown browser routes fall back to `index.html` for client-side
   * routing.
   */
  staticDir?: string;
  /** Optional overrides for the auth router (mail delivery, reset TTL, etc.). */
  auth?: AuthRouterOptions;
}

const API_PREFIXES = ['/health', '/auth', '/documents', '/ai'];

function isApiPath(pathname: string): boolean {
  return API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));
  app.use('/health', createHealthRouter({ ...options.features, ai: true }));
  app.use('/auth', createAuthRouter(options.users, options.auth));
  app.use(
    '/documents/:id/comments',
    createCommentsRouter({
      registry: options.registry,
      comments: options.comments,
      users: options.users,
    }),
  );
  app.use('/documents', createDocumentsRouter({ registry: options.registry, users: options.users }));
  app.use('/ai', createAiRouter());

  if (options.staticDir) {
    const indexFile = path.join(options.staticDir, 'index.html');
    app.use(express.static(options.staticDir, { index: false }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (isApiPath(req.path)) return next();
      if (!req.accepts('html') || path.extname(req.path)) return next();
      res.sendFile(indexFile, (error) => {
        if (error) next(error);
      });
    });
  }

  return app;
}
