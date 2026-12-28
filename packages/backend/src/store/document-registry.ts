import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { DEFAULT_DOCUMENT_TITLE, type DocumentAccessLevel, type DocumentRole } from '@collabwrite/shared';
import { createTaskQueue, readJsonWithStorage, writeJsonWithStorage } from './json-file.js';
import type { JsonStorage } from './storage.js';

export interface MemberRecord {
  userId: string;
  role: DocumentRole;
  addedAt: string;
}

export interface LinkRecord {
  token: string;
  role: DocumentRole;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  ownerId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  members: MemberRecord[];
  links: LinkRecord[];
}

interface DocumentsFile {
  version: 1;
  documents: DocumentRecord[];
}

export class DuplicateDocumentError extends Error {
  constructor(id: string) {
    super(`Document ${id} already exists`);
    this.name = 'DuplicateDocumentError';
  }
}

export interface DocumentRegistry {
  get(id: string): Promise<DocumentRecord | null>;
  listForUser(userId: string): Promise<DocumentRecord[]>;
  create(input: { id: string; ownerId: string; title?: string }): Promise<DocumentRecord>;
  ensure(input: { id: string; ownerId: string; title?: string }): Promise<{ record: DocumentRecord; created: boolean }>;
  setTitle(id: string, title: string): Promise<DocumentRecord | null>;
  upsertMember(id: string, member: { userId: string; role: DocumentRole }): Promise<DocumentRecord | null>;
  removeMember(id: string, userId: string): Promise<DocumentRecord | null>;
  addLink(id: string, role: DocumentRole): Promise<{ record: DocumentRecord; link: LinkRecord } | null>;
  removeLink(id: string, token: string): Promise<DocumentRecord | null>;
  resolveUserRole(id: string, userId: string): Promise<DocumentAccessLevel | null>;
  resolveLinkRole(id: string, token: string): Promise<DocumentRole | null>;
}

export function createDocumentRegistry(dataDir: string, storage?: JsonStorage | null): DocumentRegistry {
  const file = path.join(dataDir, 'documents.json');
  const enqueue = createTaskQueue();
  let cache: DocumentsFile | null = null;

  async function load(): Promise<DocumentsFile> {
    if (!cache) {
      cache = await readJsonWithStorage<DocumentsFile>(
        file,
        { version: 1, documents: [] },
        storage,
      );
    }
    return cache;
  }

  async function persist(data: DocumentsFile): Promise<void> {
    await writeJsonWithStorage(file, data, storage);
  }

  function find(data: DocumentsFile, id: string): DocumentRecord | undefined {
    return data.documents.find((document) => document.id === id);
  }

  return {
    async get(id) {
      const data = await load();
      return find(data, id) ?? null;
    },

    async listForUser(userId) {
      const data = await load();
      return data.documents
        .filter(
          (document) =>
            document.ownerId === userId || document.members.some((member) => member.userId === userId),
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    create(input) {
      return enqueue(async () => {
        const data = await load();
        if (find(data, input.id)) throw new DuplicateDocumentError(input.id);
        const now = new Date().toISOString();
        const record: DocumentRecord = {
          id: input.id,
          ownerId: input.ownerId,
          title: input.title?.trim() || DEFAULT_DOCUMENT_TITLE,
          createdAt: now,
          updatedAt: now,
          members: [],
          links: [],
        };
        data.documents.push(record);
        await persist(data);
        return record;
      });
    },

    ensure(input) {
      return enqueue(async () => {
        const data = await load();
        const existing = find(data, input.id);
        if (existing) return { record: existing, created: false };
        const now = new Date().toISOString();
        const record: DocumentRecord = {
          id: input.id,
          ownerId: input.ownerId,
          title: input.title?.trim() || DEFAULT_DOCUMENT_TITLE,
          createdAt: now,
          updatedAt: now,
          members: [],
          links: [],
        };
        data.documents.push(record);
        await persist(data);
        return { record, created: true };
      });
    },

    setTitle(id, title) {
      return enqueue(async () => {
        const data = await load();
        const record = find(data, id);
        if (!record) return null;
        record.title = title.trim() || DEFAULT_DOCUMENT_TITLE;
        record.updatedAt = new Date().toISOString();
        await persist(data);
        return record;
      });
    },

    upsertMember(id, member) {
      return enqueue(async () => {
        const data = await load();
        const record = find(data, id);
        if (!record) return null;
        const existing = record.members.find((entry) => entry.userId === member.userId);
        if (existing) {
          existing.role = member.role;
        } else {
          record.members.push({ userId: member.userId, role: member.role, addedAt: new Date().toISOString() });
        }
        record.updatedAt = new Date().toISOString();
        await persist(data);
        return record;
      });
    },

    removeMember(id, userId) {
      return enqueue(async () => {
        const data = await load();
        const record = find(data, id);
        if (!record) return null;
        record.members = record.members.filter((member) => member.userId !== userId);
        record.updatedAt = new Date().toISOString();
        await persist(data);
        return record;
      });
    },

    addLink(id, role) {
      return enqueue(async () => {
        const data = await load();
        const record = find(data, id);
        if (!record) return null;
        const link: LinkRecord = {
          token: randomBytes(24).toString('base64url'),
          role,
          createdAt: new Date().toISOString(),
        };
        record.links.push(link);
        record.updatedAt = new Date().toISOString();
        await persist(data);
        return { record, link };
      });
    },

    removeLink(id, token) {
      return enqueue(async () => {
        const data = await load();
        const record = find(data, id);
        if (!record) return null;
        record.links = record.links.filter((link) => link.token !== token);
        record.updatedAt = new Date().toISOString();
        await persist(data);
        return record;
      });
    },

    async resolveUserRole(id, userId) {
      const data = await load();
      const record = find(data, id);
      if (!record) return null;
      if (record.ownerId === userId) return 'owner';
      return record.members.find((member) => member.userId === userId)?.role ?? null;
    },

    async resolveLinkRole(id, token) {
      const data = await load();
      const record = find(data, id);
      if (!record || !token) return null;
      return record.links.find((link) => link.token === token)?.role ?? null;
    },
  };
}
