import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AuthResponseSchema, UserSchema } from '@collabwrite/shared';
import { createTestApp } from './helpers.js';

describe('auth routes', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const { app } = await createTestApp();
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const post = (path: string, body: unknown, token?: string) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });

  it('registers a user and returns a usable session token', async () => {
    const response = await post('/auth/register', {
      email: 'Alice@Example.com',
      name: 'Alice',
      password: 'supersecret',
    });
    expect(response.status).toBe(201);

    const auth = AuthResponseSchema.parse(await response.json());
    expect(auth.user.email).toBe('alice@example.com');
    expect(auth.user.name).toBe('Alice');

    const me = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${auth.token}` },
    });
    expect(me.status).toBe(200);
    const parsed = UserSchema.parse(((await me.json()) as { user: unknown }).user);
    expect(parsed.id).toBe(auth.user.id);
  });

  it('rejects a duplicate email', async () => {
    await post('/auth/register', { email: 'bob@example.com', name: 'Bob', password: 'supersecret' });
    const response = await post('/auth/register', {
      email: 'bob@example.com',
      name: 'Bob again',
      password: 'supersecret',
    });
    expect(response.status).toBe(409);
  });

  it('rejects a short password', async () => {
    const response = await post('/auth/register', { email: 'x@example.com', name: 'X', password: 'short' });
    expect(response.status).toBe(400);
  });

  it('logs in with valid credentials and rejects invalid ones', async () => {
    await post('/auth/register', { email: 'carol@example.com', name: 'Carol', password: 'supersecret' });

    const ok = await post('/auth/login', { email: 'carol@example.com', password: 'supersecret' });
    expect(ok.status).toBe(200);
    AuthResponseSchema.parse(await ok.json());

    const bad = await post('/auth/login', { email: 'carol@example.com', password: 'wrong-password' });
    expect(bad.status).toBe(401);

    const missing = await post('/auth/login', { email: 'nobody@example.com', password: 'supersecret' });
    expect(missing.status).toBe(401);
  });

  it('requires a token for /auth/me', async () => {
    const response = await fetch(`${baseUrl}/auth/me`);
    expect(response.status).toBe(401);
  });
});
