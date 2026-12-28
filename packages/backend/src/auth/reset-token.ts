import { createHash, randomBytes } from 'node:crypto';

/** Generates a high-entropy, URL-safe password reset token. */
export function createResetToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Hashes a reset token before it is persisted so leaks of the data store do not grant resets. */
export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
