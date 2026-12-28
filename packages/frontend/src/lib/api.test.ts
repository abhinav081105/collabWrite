import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  changePassword,
  forgotPassword,
  listDocuments,
  login,
  register,
  resetPassword,
} from './api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('api client', () => {
  it('registers and parses the auth response', async () => {
    const body = {
      token: 't',
      user: { id: 'u1', email: 'a@example.com', name: 'A', createdAt: '2026-01-01T00:00:00.000Z' },
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(body, 201));
    const auth = await register('http://api', { email: 'a@example.com', name: 'A', password: 'supersecret' });
    expect(auth.token).toBe('t');
    expect(auth.user.id).toBe('u1');
  });

  it('throws ApiError with the server message on failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ error: 'Invalid email or password' }, 401));
    await expect(login('http://api', { email: 'a@example.com', password: 'x' })).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });
  });

  it('sends the bearer token when listing documents', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ documents: [] }));
    await listDocuments('http://api', 'secret');
    const [, init] = fetchSpy.mock.calls[0]!;
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer secret');
  });

  it('reports network failures as ApiError status 0', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
    const error = await listDocuments('http://api', 't').catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
  });

  it('requests a password reset email', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ ok: true, message: 'Check your email' }));
    const result = await forgotPassword('http://api', 'a@example.com');
    expect(result.ok).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('http://api/auth/forgot-password');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'a@example.com' });
  });

  it('resets a password with a token', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ ok: true, message: 'Password updated' }));
    await resetPassword('http://api', 'reset-token', 'newpassword');
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('http://api/auth/reset-password');
    expect(JSON.parse(String(init?.body))).toEqual({ token: 'reset-token', password: 'newpassword' });
  });

  it('changes the password with the bearer token', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ ok: true, message: 'Password changed' }));
    await changePassword('http://api', 'session-token', {
      currentPassword: 'oldpassword',
      newPassword: 'newpassword',
    });
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('http://api/auth/change-password');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer session-token');
    expect(JSON.parse(String(init?.body))).toEqual({
      currentPassword: 'oldpassword',
      newPassword: 'newpassword',
    });
  });
});
