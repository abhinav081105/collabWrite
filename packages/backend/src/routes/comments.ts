import { Router } from 'express';
import {
  CreateCommentReplyRequestSchema,
  CreateCommentThreadRequestSchema,
  UpdateCommentThreadRequestSchema,
  roleAtLeast,
  type DocumentAccessLevel,
} from '@collabwrite/shared';
import { requireAuth } from '../http/auth-middleware.js';
import type { CommentStore } from '../store/comment-store.js';
import { DuplicateCommentError } from '../store/comment-store.js';
import type { DocumentRegistry } from '../store/document-registry.js';
import type { UserStore } from '../store/user-store.js';

interface CommentAccess {
  userId: string;
  role: DocumentAccessLevel;
  userName: string;
}

export interface CommentsRouterDeps {
  registry: DocumentRegistry;
  comments: CommentStore;
  users: UserStore;
}

/**
 * REST endpoints for document comments. Comments live outside the Yjs document
 * so that `comment` users — who are read-only over the collaboration socket —
 * can still create threads and replies.
 */
export function createCommentsRouter({ registry, comments, users }: CommentsRouterDeps): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  async function authorize(
    documentId: string | undefined,
    userId: string,
    required: DocumentAccessLevel,
  ): Promise<CommentAccess | null> {
    if (!documentId) return null;
    const role = await registry.resolveUserRole(documentId, userId);
    if (!role || !roleAtLeast(role, required)) return null;
    const user = await users.findById(userId);
    return { userId, role, userName: user?.name ?? 'Unknown user' };
  }

  router.get('/', async (req, res) => {
    const documentId = (req.params as { id?: string }).id;
    const access = await authorize(documentId, req.userId as string, 'view');
    if (!access || !documentId) {
      res.status(403).json({ error: 'You do not have access to this document' });
      return;
    }

    res.json({ comments: await comments.list(documentId) });
  });

  router.post('/', async (req, res) => {
    const documentId = (req.params as { id?: string }).id;
    const access = await authorize(documentId, req.userId as string, 'comment');
    if (!access || !documentId) {
      res.status(403).json({ error: 'Commenting on this document requires comment access' });
      return;
    }

    const parsed = CreateCommentThreadRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.error.issues });
      return;
    }

    try {
      const thread = await comments.create(documentId, {
        id: parsed.data.id,
        authorId: access.userId,
        authorName: access.userName,
        body: parsed.data.body,
        anchor: parsed.data.anchor ?? null,
      });
      res.status(201).json({ comment: thread });
    } catch (error) {
      if (error instanceof DuplicateCommentError) {
        res.status(409).json({ error: 'That comment already exists' });
        return;
      }
      throw error;
    }
  });

  router.post('/:threadId/replies', async (req, res) => {
    const documentId = (req.params as { id?: string }).id;
    const threadId = (req.params as { threadId?: string }).threadId;
    const access = await authorize(documentId, req.userId as string, 'comment');
    if (!access || !documentId || !threadId) {
      res.status(403).json({ error: 'Replying requires comment access' });
      return;
    }

    const parsed = CreateCommentReplyRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.error.issues });
      return;
    }

    const thread = await comments.addReply(documentId, threadId, {
      authorId: access.userId,
      authorName: access.userName,
      body: parsed.data.body,
    });
    if (!thread) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }
    res.status(201).json({ comment: thread });
  });

  router.patch('/:threadId', async (req, res) => {
    const documentId = (req.params as { id?: string }).id;
    const threadId = (req.params as { threadId?: string }).threadId;
    const access = await authorize(documentId, req.userId as string, 'comment');
    if (!access || !documentId || !threadId) {
      res.status(403).json({ error: 'Resolving comments requires comment access' });
      return;
    }

    const parsed = UpdateCommentThreadRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.error.issues });
      return;
    }

    const thread = await comments.setResolved(documentId, threadId, {
      resolved: parsed.data.resolved,
      actorName: access.userName,
    });
    if (!thread) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }
    res.json({ comment: thread });
  });

  router.delete('/:threadId', async (req, res) => {
    const documentId = (req.params as { id?: string }).id;
    const threadId = (req.params as { threadId?: string }).threadId;
    const access = await authorize(documentId, req.userId as string, 'comment');
    if (!access || !documentId || !threadId) {
      res.status(403).json({ error: 'Deleting comments requires comment access' });
      return;
    }

    const thread = await comments.get(documentId, threadId);
    if (!thread) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }

    if (thread.authorId !== access.userId && access.role !== 'owner') {
      res.status(403).json({ error: 'Only the author or the document owner can delete this comment' });
      return;
    }

    await comments.remove(documentId, threadId);
    res.status(204).end();
  });

  return router;
}
