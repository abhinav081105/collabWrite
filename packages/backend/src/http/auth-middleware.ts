import type { NextFunction, Request, Response } from 'express';
import { verifySessionToken } from '../auth/token.js';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function readBearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  if (!value || scheme?.toLowerCase() !== 'bearer') return null;
  return value.trim() || null;
}

export function resolveUserId(req: Request): string | null {
  return verifySessionToken(readBearerToken(req));
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const userId = resolveUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  req.userId = userId;
  next();
}
