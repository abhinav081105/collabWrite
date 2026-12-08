import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTestApp } from './helpers.js';

describe('static frontend serving', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const staticDir = await mkdtemp(path.join(tmpdir(), 'collabwrite-static-'));
    await writeFile(path.join(staticDir, 'index.html'), '<!doctype html><title>CollabWrite smoke</title>');
    await mkdir(path.join(staticDir, 'assets'));
    await writeFile(path.join(staticDir, 'assets', 'app.js'), 'console.log("asset")');

    const { app } = await createTestApp(undefined, { staticDir });
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it('serves the SPA shell for the root and deep links', async () => {
    for (const pathname of ['/', '/?doc=abc']) {
      const response = await fetch(`${baseUrl}${pathname}`);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('CollabWrite smoke');
    }
  });

  it('serves static assets', async () => {
    const response = await fetch(`${baseUrl}/assets/app.js`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('asset');
  });

  it('does not swallow missing assets or unknown API routes', async () => {
    const missingAsset = await fetch(`${baseUrl}/assets/missing.js`);
    expect(missingAsset.status).toBe(404);

    const unknownApi = await fetch(`${baseUrl}/auth/nope`);
    expect(unknownApi.status).toBe(404);
    expect(await unknownApi.text()).not.toContain('CollabWrite smoke');
  });
});
