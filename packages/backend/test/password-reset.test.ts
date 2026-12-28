import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AuthResponseSchema } from '@collabwrite/shared';
import { hashResetToken } from '../src/auth/reset-token.js';
import { createTestApp, type TestApp } from './helpers.js';

async function startTestServer(options?: Parameters<typeof createTestApp>[1]) {
  const testApp = await createTestApp({ collaboration: false, ai: false }, options);
  const server = testApp.app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { ...testApp, server, baseUrl };
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}

function makeClient(baseUrl: string) {
  const post = (path: string, body: unknown, token?: string) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  const register = async (email: string, password = 'oldpassword') => {
    const response = await post('/auth/register', { email, name: 'Test User', password });
    expect(response.status).toBe(201);
    return AuthResponseSchema.parse(await response.json());
  };
  const login = (email: string, password: string) => post('/auth/login', { email, password });
  return { post, register, login };
}

describe('forgot and reset password', () => {
  let server: Server;
  let baseUrl: string;
  let testApp: TestApp;
  let client: ReturnType<typeof makeClient>;

  beforeAll(async () => {
    ({ server, baseUrl, ...testApp } = await startTestServer({
      auth: {
        mailer: null,
        nodeEnv: 'test',
        appUrl: 'https://app.example.com',
        resetCooldownMs: 0,
      },
    }));
    client = makeClient(baseUrl);
  });

  afterAll(async () => {
    await closeServer(server);
  });

  it('returns a development reset link for existing accounts only', async () => {
    await client.register('reset-me@example.com');

    const existing = await client.post('/auth/forgot-password', { email: 'reset-me@example.com' });
    expect(existing.status).toBe(200);
    const existingBody = (await existing.json()) as { ok: boolean; resetUrl?: string };
    expect(existingBody.ok).toBe(true);
    expect(existingBody.resetUrl).toMatch(
      /^https:\/\/app\.example\.com\/reset-password\?token=[A-Za-z0-9_-]+$/,
    );

    const unknown = await client.post('/auth/forgot-password', { email: 'nobody@example.com' });
    expect(unknown.status).toBe(200);
    const unknownBody = (await unknown.json()) as { ok: boolean; resetUrl?: string };
    expect(unknownBody.ok).toBe(true);
    expect(unknownBody.resetUrl).toBeUndefined();
  });

  it('rejects malformed email addresses', async () => {
    const response = await client.post('/auth/forgot-password', { email: 'not-an-email' });
    expect(response.status).toBe(400);
  });

  it('resets the password with a single-use token', async () => {
    await client.register('forgot@example.com', 'oldpassword');
    const forgot = await client.post('/auth/forgot-password', { email: 'forgot@example.com' });
    const { resetUrl } = (await forgot.json()) as { resetUrl: string };
    const token = new URL(resetUrl).searchParams.get('token');
    expect(token).toBeTruthy();

    const tooShort = await client.post('/auth/reset-password', { token, password: 'short' });
    expect(tooShort.status).toBe(400);

    const reset = await client.post('/auth/reset-password', { token, password: 'newpassword' });
    expect(reset.status).toBe(200);

    const oldLogin = await client.login('forgot@example.com', 'oldpassword');
    expect(oldLogin.status).toBe(401);
    const newLogin = await client.login('forgot@example.com', 'newpassword');
    expect(newLogin.status).toBe(200);

    // The token is consumed and cannot be reused.
    const reuse = await client.post('/auth/reset-password', { token, password: 'anotherpassword' });
    expect(reuse.status).toBe(400);

    const invalid = await client.post('/auth/reset-password', {
      token: 'not-a-valid-token',
      password: 'anotherpassword',
    });
    expect(invalid.status).toBe(400);
  });

  it('rejects an expired reset token', async () => {
    const auth = await client.register('expired@example.com', 'oldpassword');
    await testApp.users.createPasswordReset(
      auth.user.id,
      hashResetToken('expired-token'),
      new Date(Date.now() - 60_000).toISOString(),
    );
    const response = await client.post('/auth/reset-password', {
      token: 'expired-token',
      password: 'newpassword',
    });
    expect(response.status).toBe(400);
  });
});

describe('change password', () => {
  let server: Server;
  let baseUrl: string;
  let client: ReturnType<typeof makeClient>;

  beforeAll(async () => {
    ({ server, baseUrl } = await startTestServer({
      auth: { mailer: null, nodeEnv: 'test', appUrl: 'https://app.example.com' },
    }));
    client = makeClient(baseUrl);
  });

  afterAll(async () => {
    await closeServer(server);
  });

  it('requires authentication', async () => {
    const response = await client.post('/auth/change-password', {
      currentPassword: 'oldpassword',
      newPassword: 'newpassword',
    });
    expect(response.status).toBe(401);
  });

  it('verifies the current password and updates the password', async () => {
    const auth = await client.register('change@example.com', 'oldpassword');

    const wrong = await client.post(
      '/auth/change-password',
      { currentPassword: 'incorrect', newPassword: 'newpassword' },
      auth.token,
    );
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toMatch(/current password/i);

    const tooShort = await client.post(
      '/auth/change-password',
      { currentPassword: 'oldpassword', newPassword: 'short' },
      auth.token,
    );
    expect(tooShort.status).toBe(400);

    const ok = await client.post(
      '/auth/change-password',
      { currentPassword: 'oldpassword', newPassword: 'newpassword' },
      auth.token,
    );
    expect(ok.status).toBe(200);

    expect((await client.login('change@example.com', 'oldpassword')).status).toBe(401);
    expect((await client.login('change@example.com', 'newpassword')).status).toBe(200);
  });
});

describe('password reset email delivery', () => {
  const mailer = {
    configured: true,
    sendPasswordReset: vi.fn(async () => undefined),
  };

  it('sends the reset link and hides account existence', async () => {
    mailer.sendPasswordReset.mockClear();
    const { server, baseUrl } = await startTestServer({
      auth: { mailer, nodeEnv: 'production', appUrl: 'https://collabwrite.example.com', resetCooldownMs: 0 },
    });
    try {
      const client = makeClient(baseUrl);
      await client.register('mail@example.com');

      const response = await client.post('/auth/forgot-password', { email: 'mail@example.com' });
      expect(response.status).toBe(200);
      const body = (await response.json()) as { ok: boolean; message: string; resetUrl?: string };
      expect(body.ok).toBe(true);
      expect(body.resetUrl).toBeUndefined();
      expect(body.message).toMatch(/if an account exists/i);

      expect(mailer.sendPasswordReset).toHaveBeenCalledTimes(1);
      const [to, resetUrl] = mailer.sendPasswordReset.mock.calls[0] as unknown as [string, string];
      expect(to).toBe('mail@example.com');
      expect(resetUrl).toMatch(/^https:\/\/collabwrite\.example\.com\/reset-password\?token=/);

      const unknown = await client.post('/auth/forgot-password', { email: 'missing@example.com' });
      expect(unknown.status).toBe(200);
      expect(mailer.sendPasswordReset).toHaveBeenCalledTimes(1);
    } finally {
      await closeServer(server);
    }
  });

  it('returns 503 in production when email is not configured', async () => {
    const { server, baseUrl } = await startTestServer({
      auth: { mailer: null, nodeEnv: 'production' },
    });
    try {
      const response = await fetch(`${baseUrl}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'anyone@example.com' }),
      });
      expect(response.status).toBe(503);
      expect(((await response.json()) as { error: string }).error).toMatch(/not configured/i);
    } finally {
      await closeServer(server);
    }
  });

  it('still responds generically when sending fails', async () => {
    const failing = {
      configured: true,
      sendPasswordReset: vi.fn(async () => {
        throw new Error('SMTP down');
      }),
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { server, baseUrl } = await startTestServer({
      auth: { mailer: failing, nodeEnv: 'production', resetCooldownMs: 0 },
    });
    try {
      const client = makeClient(baseUrl);
      await client.register('failmail@example.com');
      const response = await client.post('/auth/forgot-password', { email: 'failmail@example.com' });
      expect(response.status).toBe(200);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
      await closeServer(server);
    }
  });
});
