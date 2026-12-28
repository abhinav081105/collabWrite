import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { User } from '@collabwrite/shared';
import { createTaskQueue, readJsonWithStorage, writeJsonWithStorage } from './json-file.js';
import type { JsonStorage } from './storage.js';

export interface UserRecord extends User {
  passwordHash: string;
}

export interface PasswordResetRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
}

interface UsersFile {
  version: 1;
  users: UserRecord[];
  passwordResets?: PasswordResetRecord[];
}

export class EmailInUseError extends Error {
  constructor() {
    super('Email already registered');
    this.name = 'EmailInUseError';
  }
}

export interface UserStore {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(input: { email: string; name: string; passwordHash: string }): Promise<UserRecord>;
  /** Stores a hashed, single-use reset token, replacing any earlier tokens for the user. */
  createPasswordReset(userId: string, tokenHash: string, expiresAt: string): Promise<void>;
  /** Atomically validates a reset token, updates the password, and consumes all tokens for that user. */
  consumePasswordReset(tokenHash: string, passwordHash: string): Promise<UserRecord | null>;
  /** Updates the password hash directly (e.g. after verifying the current password). */
  updatePassword(userId: string, passwordHash: string): Promise<boolean>;
  toPublic(record: UserRecord): User;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createUserStore(dataDir: string, storage?: JsonStorage | null): UserStore {
  const file = path.join(dataDir, 'users.json');
  const enqueue = createTaskQueue();
  let cache: UsersFile | null = null;

  async function load(): Promise<UsersFile> {
    if (!cache) {
      cache = await readJsonWithStorage<UsersFile>(file, { version: 1, users: [] }, storage);
    }
    return cache;
  }

  return {
    async findByEmail(email) {
      const data = await load();
      const key = normalizeEmail(email);
      return data.users.find((user) => user.email === key) ?? null;
    },

    async findById(id) {
      const data = await load();
      return data.users.find((user) => user.id === id) ?? null;
    },

    create(input) {
      return enqueue(async () => {
        const data = await load();
        const key = normalizeEmail(input.email);
        if (data.users.some((user) => user.email === key)) throw new EmailInUseError();
        const record: UserRecord = {
          id: `user-${randomUUID()}`,
          email: key,
          name: input.name.trim(),
          createdAt: new Date().toISOString(),
          passwordHash: input.passwordHash,
        };
        data.users.push(record);
        await writeJsonWithStorage(file, data, storage);
        return record;
      });
    },

    createPasswordReset(userId, tokenHash, expiresAt) {
      return enqueue(async () => {
        const data = await load();
        const now = new Date().toISOString();
        const resets = (data.passwordResets ?? []).filter(
          (reset) => reset.userId !== userId && reset.expiresAt > now,
        );
        resets.push({ tokenHash, userId, expiresAt, createdAt: now });
        data.passwordResets = resets;
        await writeJsonWithStorage(file, data, storage);
      });
    },

    consumePasswordReset(tokenHash, passwordHash) {
      return enqueue(async () => {
        const data = await load();
        const now = new Date().toISOString();
        const resets = data.passwordResets ?? [];
        const match = resets.find((reset) => reset.tokenHash === tokenHash && reset.expiresAt > now);
        if (!match) {
          // Prune expired tokens so stale entries do not accumulate forever.
          const active = resets.filter((reset) => reset.expiresAt > now);
          if (active.length !== resets.length) {
            data.passwordResets = active;
            await writeJsonWithStorage(file, data, storage);
          }
          return null;
        }
        const record = data.users.find((user) => user.id === match.userId);
        if (!record) {
          data.passwordResets = resets.filter((reset) => reset.tokenHash !== tokenHash);
          await writeJsonWithStorage(file, data, storage);
          return null;
        }
        record.passwordHash = passwordHash;
        // Single-use: invalidate every outstanding reset token for this account.
        data.passwordResets = resets.filter((reset) => reset.userId !== record.id);
        await writeJsonWithStorage(file, data, storage);
        return record;
      });
    },

    updatePassword(userId, passwordHash) {
      return enqueue(async () => {
        const data = await load();
        const record = data.users.find((user) => user.id === userId);
        if (!record) return false;
        record.passwordHash = passwordHash;
        data.passwordResets = (data.passwordResets ?? []).filter((reset) => reset.userId !== userId);
        await writeJsonWithStorage(file, data, storage);
        return true;
      });
    },

    toPublic(record) {
      return {
        id: record.id,
        email: record.email,
        name: record.name,
        createdAt: record.createdAt,
      };
    },
  };
}
