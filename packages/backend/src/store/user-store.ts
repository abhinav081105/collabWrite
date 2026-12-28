import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { User } from '@collabwrite/shared';
import { createTaskQueue, readJsonWithStorage, writeJsonWithStorage } from './json-file.js';
import type { JsonStorage } from './storage.js';

export interface UserRecord extends User {
  passwordHash: string;
}

interface UsersFile {
  version: 1;
  users: UserRecord[];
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
