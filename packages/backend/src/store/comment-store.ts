import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { CommentReply, CommentThread } from '@collabwrite/shared';
import { createTaskQueue, readJsonWithStorage, writeJsonWithStorage } from './json-file.js';
import type { JsonStorage } from './storage.js';

interface CommentsFile {
  version: 1;
  threads: CommentThread[];
}

export class DuplicateCommentError extends Error {
  constructor(id: string) {
    super(`Comment ${id} already exists`);
    this.name = 'DuplicateCommentError';
  }
}

export interface CreateCommentInput {
  id?: string;
  authorId: string;
  authorName: string;
  body: string;
  anchor?: CommentThread['anchor'];
}

export interface CommentStore {
  list(documentId: string): Promise<CommentThread[]>;
  get(documentId: string, threadId: string): Promise<CommentThread | null>;
  create(documentId: string, input: CreateCommentInput): Promise<CommentThread>;
  addReply(
    documentId: string,
    threadId: string,
    input: { authorId: string; authorName: string; body: string },
  ): Promise<CommentThread | null>;
  setResolved(
    documentId: string,
    threadId: string,
    input: { resolved: boolean; actorName: string },
  ): Promise<CommentThread | null>;
  remove(documentId: string, threadId: string): Promise<boolean>;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
}

export function createCommentStore(dataDir: string, storage?: JsonStorage | null): CommentStore {
  const file = path.join(dataDir, 'comments.json');
  const enqueue = createTaskQueue();
  let cache: CommentsFile | null = null;

  async function load(): Promise<CommentsFile> {
    if (!cache) {
      cache = await readJsonWithStorage<CommentsFile>(
        file,
        { version: 1, threads: [] },
        storage,
      );
    }
    return cache;
  }

  async function persist(data: CommentsFile): Promise<void> {
    await writeJsonWithStorage(file, data, storage);
  }

  function find(data: CommentsFile, documentId: string, threadId: string): CommentThread | undefined {
    return data.threads.find((thread) => thread.documentId === documentId && thread.id === threadId);
  }

  return {
    async list(documentId) {
      const data = await load();
      return data.threads
        .filter((thread) => thread.documentId === documentId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },

    async get(documentId, threadId) {
      const data = await load();
      return find(data, documentId, threadId) ?? null;
    },

    create(documentId, input) {
      return enqueue(async () => {
        const data = await load();
        const id = input.id ?? createId('thread');
        if (find(data, documentId, id)) throw new DuplicateCommentError(id);
        const now = new Date().toISOString();
        const thread: CommentThread = {
          id,
          documentId,
          authorId: input.authorId,
          authorName: input.authorName,
          body: input.body,
          anchor: input.anchor ?? null,
          createdAt: now,
          updatedAt: now,
          resolved: false,
          resolvedByName: null,
          replies: [],
        };
        data.threads.push(thread);
        await persist(data);
        return thread;
      });
    },

    addReply(documentId, threadId, input) {
      return enqueue(async () => {
        const data = await load();
        const thread = find(data, documentId, threadId);
        if (!thread) return null;
        const reply: CommentReply = {
          id: createId('reply'),
          authorId: input.authorId,
          authorName: input.authorName,
          body: input.body,
          createdAt: new Date().toISOString(),
        };
        thread.replies.push(reply);
        thread.updatedAt = reply.createdAt;
        await persist(data);
        return thread;
      });
    },

    setResolved(documentId, threadId, input) {
      return enqueue(async () => {
        const data = await load();
        const thread = find(data, documentId, threadId);
        if (!thread) return null;
        thread.resolved = input.resolved;
        thread.resolvedByName = input.resolved ? input.actorName : null;
        thread.updatedAt = new Date().toISOString();
        await persist(data);
        return thread;
      });
    },

    remove(documentId, threadId) {
      return enqueue(async () => {
        const data = await load();
        const index = data.threads.findIndex(
          (thread) => thread.documentId === documentId && thread.id === threadId,
        );
        if (index === -1) return false;
        data.threads.splice(index, 1);
        await persist(data);
        return true;
      });
    },
  };
}
