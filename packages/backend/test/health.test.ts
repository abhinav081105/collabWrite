import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HealthResponseSchema } from '@collabwrite/shared';
import { createTestApp } from './helpers.js';

describe('GET /health', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const { app } = await createTestApp();
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it('reports a valid health payload', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.status).toBe(200);

    const body: unknown = await response.json();
    const parsed = HealthResponseSchema.parse(body);

    expect(parsed.status).toBe('ok');
    expect(parsed.features.ai).toBe(false);
    expect(parsed.features.collaboration).toBe(true);
  });
});
