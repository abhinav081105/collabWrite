import { Router, type Request } from 'express';
import {
  ChangePasswordRequestSchema,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
} from '@collabwrite/shared';
import { createResetToken, hashResetToken } from '../auth/reset-token.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { createSessionToken } from '../auth/token.js';
import { env, type Env } from '../config/env.js';
import {
  createPasswordResetMailerFromEnv,
  type PasswordResetMailer,
} from '../email/mailer.js';
import { requireAuth } from '../http/auth-middleware.js';
import { EmailInUseError, type UserStore } from '../store/user-store.js';

const DUMMY_HASH = ['scrypt', 16384, 8, 1, 'AAAAAAAAAAAAAAAAAAAAAA==', 'AA=='].join('$');
const DEFAULT_RESET_COOLDOWN_MS = 60_000;

export interface AuthRouterOptions {
  /** Mailer used to deliver reset links. Pass `null` to disable email explicitly. */
  mailer?: PasswordResetMailer | null;
  nodeEnv?: Env['NODE_ENV'];
  resetTtlMs?: number;
  appUrl?: string;
  resetCooldownMs?: number;
  now?: () => number;
}

function resolvePublicUrl(req: Request, configured?: string): string {
  const explicit = configured?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const headerOrigin = req.get('origin')?.trim();
  if (headerOrigin && /^https?:\/\//i.test(headerOrigin)) return headerOrigin.replace(/\/+$/, '');
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)?.split(',')[0]?.trim() ||
    req.protocol;
  const host = req.get('host');
  return host ? `${proto}://${host}` : '';
}

export function createAuthRouter(users: UserStore, options: AuthRouterOptions = {}): Router {
  const router = Router();
  const mailer =
    options.mailer !== undefined ? options.mailer : createPasswordResetMailerFromEnv(env);
  const nodeEnv = options.nodeEnv ?? env.NODE_ENV;
  const resetTtlMs = options.resetTtlMs ?? env.PASSWORD_RESET_TTL_MS;
  const appUrl = options.appUrl ?? env.APP_URL;
  const resetCooldownMs = options.resetCooldownMs ?? DEFAULT_RESET_COOLDOWN_MS;
  const now = options.now ?? (() => Date.now());
  const recentResetRequests = new Map<string, number>();

  router.post('/register', async (req, res) => {
    const parsed = RegisterRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration', details: parsed.error.issues });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    try {
      const record = await users.create({
        email: parsed.data.email,
        name: parsed.data.name,
        passwordHash,
      });
      res.status(201).json({ token: createSessionToken(record.id), user: users.toPublic(record) });
    } catch (error) {
      if (error instanceof EmailInUseError) {
        res.status(409).json({ error: 'Email already registered' });
        return;
      }
      throw error;
    }
  });

  router.post('/login', async (req, res) => {
    const parsed = LoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login request' });
      return;
    }

    const record = await users.findByEmail(parsed.data.email);
    const valid = await verifyPassword(parsed.data.password, record?.passwordHash ?? DUMMY_HASH);
    if (!record || !valid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    res.json({ token: createSessionToken(record.id), user: users.toPublic(record) });
  });

  router.post('/forgot-password', async (req, res) => {
    const parsed = ForgotPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }

    const emailConfigured = Boolean(mailer?.configured);
    if (!emailConfigured && nodeEnv === 'production') {
      res.status(503).json({
        error: 'Password reset email is not configured on the server. Contact the site administrator.',
      });
      return;
    }

    const genericMessage =
      'If an account exists for that email, a password reset link has been sent.';
    const record = await users.findByEmail(parsed.data.email);
    if (!record) {
      res.json({ ok: true, message: genericMessage });
      return;
    }

    const timestamp = now();
    for (const [userId, requestedAt] of recentResetRequests) {
      if (timestamp - requestedAt >= resetCooldownMs) recentResetRequests.delete(userId);
    }
    const lastRequest = recentResetRequests.get(record.id);
    if (lastRequest !== undefined && timestamp - lastRequest < resetCooldownMs) {
      res.json({ ok: true, message: genericMessage });
      return;
    }

    const token = createResetToken();
    const expiresAt = new Date(timestamp + resetTtlMs).toISOString();
    await users.createPasswordReset(record.id, hashResetToken(token), expiresAt);
    recentResetRequests.set(record.id, timestamp);

    const baseUrl = resolvePublicUrl(req, appUrl);
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;

    if (!mailer?.configured) {
      // Development/test convenience when no SMTP credentials are configured.
      console.warn(`[auth] password reset link for ${record.email} (email not configured): ${resetUrl}`);
      res.json({
        ok: true,
        message: 'Email delivery is not configured. Use the reset link below (development mode only).',
        resetUrl,
      });
      return;
    }

    try {
      await mailer.sendPasswordReset(record.email, resetUrl);
    } catch (error) {
      console.error(
        '[auth] failed to send password reset email:',
        error instanceof Error ? error.message : error,
      );
    }
    res.json({ ok: true, message: genericMessage });
  });

  router.post('/reset-password', async (req, res) => {
    const parsed = ResetPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid reset request. The new password must be at least 8 characters.',
      });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const record = await users.consumePasswordReset(hashResetToken(parsed.data.token), passwordHash);
    if (!record) {
      res.status(400).json({ error: 'This reset link is invalid or has expired. Request a new one.' });
      return;
    }

    res.json({ ok: true, message: 'Password updated. You can now sign in.' });
  });

  router.post('/change-password', requireAuth, async (req, res) => {
    const parsed = ChangePasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid password change. The new password must be at least 8 characters.',
      });
      return;
    }

    const record = await users.findById(req.userId as string);
    if (!record) {
      res.status(401).json({ error: 'Unknown user' });
      return;
    }

    const valid = await verifyPassword(parsed.data.currentPassword, record.passwordHash);
    if (!valid) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    await users.updatePassword(record.id, passwordHash);
    res.json({ ok: true, message: 'Password changed successfully.' });
  });

  router.get('/me', requireAuth, async (req, res) => {
    const record = await users.findById(req.userId as string);
    if (!record) {
      res.status(401).json({ error: 'Unknown user' });
      return;
    }
    res.json({ user: users.toPublic(record) });
  });

  return router;
}
