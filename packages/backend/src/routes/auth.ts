import { Router } from 'express';
import { LoginRequestSchema, RegisterRequestSchema } from '@collabwrite/shared';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { createSessionToken } from '../auth/token.js';
import { requireAuth } from '../http/auth-middleware.js';
import { EmailInUseError, type UserStore } from '../store/user-store.js';

const DUMMY_HASH = ['scrypt', 16384, 8, 1, 'AAAAAAAAAAAAAAAAAAAAAA==', 'AA=='].join('$');

export function createAuthRouter(users: UserStore): Router {
  const router = Router();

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
