import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { authConfig } from '../config/env.js';

interface TokenPayload {
  sub: string;
  iat: number;
  exp: number;
}

const secret = authConfig.secret ?? randomBytes(32).toString('hex');

if (!authConfig.secret) {
  console.warn('[auth] AUTH_SECRET is not set; using an ephemeral secret. Sessions will be invalidated on restart.');
}

function sign(data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function createSessionToken(userId: string, ttlMs: number = authConfig.tokenTtlMs): string {
  const now = Date.now();
  const payload: TokenPayload = { sub: userId, iat: now, exp: now + ttlMs };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const separator = token.indexOf('.');
  if (separator <= 0) return null;
  const body = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = sign(body);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<TokenPayload>;
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp < Date.now()) return null;
    return payload.sub;
  } catch {
    return null;
  }
}
