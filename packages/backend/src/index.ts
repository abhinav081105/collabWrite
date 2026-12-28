import { existsSync } from 'node:fs';
import type { Server as HttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createCollaborationServer } from './collaboration/server.js';
import { createCommentStore } from './store/comment-store.js';
import { createUserStore } from './store/user-store.js';
import { createDocumentRegistry } from './store/document-registry.js';
import { createStorageFromEnv } from './store/storage.js';

async function main(): Promise<void> {
  // AI is always on; there is no runtime on/off switch.
  const features = { collaboration: true, ai: true };

  const storage = createStorageFromEnv(env);
  if (storage) {
    console.log('[storage] using Upstash Redis for persistent data');
  } else {
    console.log(`[storage] persisting data in ${env.COLLAB_DATA_DIR}`);
  }
  const users = createUserStore(env.COLLAB_DATA_DIR, storage);
  const registry = createDocumentRegistry(env.COLLAB_DATA_DIR, storage);
  const comments = createCommentStore(env.COLLAB_DATA_DIR, storage);

  const backendRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const repoRoot = path.resolve(backendRoot, '..', '..');
  const frontendDir = path.resolve(repoRoot, env.FRONTEND_DIST_DIR);
  const frontendIndex = path.join(frontendDir, 'index.html');
  // Production deployments normally serve the built SPA from the same process
  // (single-service Render setup). `SERVE_FRONTEND` can force it on in other
  // environments, and a missing build is reported clearly in the logs.
  // Render sets RENDER=true; treat that as production too so copying a local
  // .env with NODE_ENV=development to the host cannot silently disable the UI.
  const runningOnRender = process.env.RENDER === 'true';
  const serveFrontendRequested =
    env.SERVE_FRONTEND || env.NODE_ENV === 'production' || runningOnRender;
  const serveFrontend = serveFrontendRequested && existsSync(frontendIndex);
  if (serveFrontendRequested && !serveFrontend) {
    console.warn(`[api] frontend build not found at ${frontendIndex}; serving the API only.`);
  }

  const app = createApp({
    features,
    users,
    registry,
    comments,
    staticDir: serveFrontend ? frontendDir : undefined,
  });

  // Hosted single-port deployments (Render) must serve WebSockets on the same
  // port as the API. Do not rely on COLLAB_ON_API_PORT surviving env edits.
  const sharedPort =
    env.COLLAB_ON_API_PORT ||
    env.COLLAB_PORT === env.PORT ||
    env.SERVE_FRONTEND ||
    env.NODE_ENV === 'production' ||
    runningOnRender;
  const collaborationServer = createCollaborationServer({
    port: sharedPort ? env.PORT : env.COLLAB_PORT,
    dataDir: env.COLLAB_DATA_DIR,
    storage,
    registry,
  });

  let httpServer: HttpServer;

  if (sharedPort) {
    // Platforms such as Render expose a single public port, so the API and the
    // collaboration WebSocket server share one HTTP server. Hocuspocus owns the
    // server (and its upgrade handler); Express handles the HTTP requests.
    httpServer = collaborationServer.httpServer;
    httpServer.removeAllListeners('request');
    httpServer.on('request', app);

    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        httpServer.off('error', onError);
        reject(error);
      };
      httpServer.once('error', onError);
      httpServer.listen(env.PORT, '0.0.0.0', () => {
        httpServer.off('error', onError);
        resolve();
      });
    });

    console.log(`[api] listening on http://localhost:${env.PORT}`);
    console.log(`[collab] sharing the API port on ws://localhost:${env.PORT}`);
  } else {
    httpServer = await new Promise<HttpServer>((resolve) => {
      const server = app.listen(env.PORT, '0.0.0.0', () => resolve(server));
    });
    console.log(`[api] listening on http://localhost:${env.PORT}`);

    await collaborationServer.listen(env.COLLAB_PORT);
    console.log(`[collab] listening on ws://localhost:${env.COLLAB_PORT}`);
  }

  console.log(
    storage
      ? '[collab] persisting documents in Upstash Redis'
      : `[collab] persisting documents in ${env.COLLAB_DATA_DIR}`,
  );
  if (serveFrontend) console.log(`[api] serving the frontend from ${frontendDir}`);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[api] received ${signal}, shutting down`);
    await collaborationServer.destroy();
    if (sharedPort) {
      // destroy() already closed the shared HTTP server.
      process.exit(0);
    }
    httpServer.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  console.error('[api] failed to start', error);
  process.exit(1);
});
