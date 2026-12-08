import { z } from 'zod';

/**
 * A comment is anchored to a range of document text. Positions are ProseMirror
 * positions captured at creation time; the `quote` plus the surrounding
 * `prefix`/`suffix` let clients re-discover the range after edits move it.
 *
 * Anchors are deliberately stored outside the document CRDT: users with
 * `comment` access are read-only over the collaboration socket, so they must
 * still be able to create comments without mutating document prose.
 */
export const CommentAnchorSchema = z
  .object({
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    quote: z.string().min(1).max(2000),
    prefix: z.string().max(200).optional(),
    suffix: z.string().max(200).optional(),
  })
  .refine((anchor) => anchor.to > anchor.from, {
    message: 'Anchor end must be after its start',
    path: ['to'],
  });
export type CommentAnchor = z.infer<typeof CommentAnchorSchema>;

export const CommentReplySchema = z.object({
  id: z.string().min(1),
  authorId: z.string().min(1),
  authorName: z.string(),
  body: z.string().min(1).max(10000),
  createdAt: z.string(),
});
export type CommentReply = z.infer<typeof CommentReplySchema>;

export const CommentThreadSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  authorId: z.string().min(1),
  authorName: z.string(),
  body: z.string().min(1).max(10000),
  anchor: CommentAnchorSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  resolved: z.boolean(),
  resolvedByName: z.string().nullable(),
  replies: z.array(CommentReplySchema),
});
export type CommentThread = z.infer<typeof CommentThreadSchema>;

export const CommentThreadListSchema = z.object({
  comments: z.array(CommentThreadSchema),
});
export type CommentThreadList = z.infer<typeof CommentThreadListSchema>;

export const CreateCommentThreadRequestSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(10000),
  anchor: CommentAnchorSchema.nullable().optional(),
});
export type CreateCommentThreadRequest = z.infer<typeof CreateCommentThreadRequestSchema>;

export const CreateCommentReplyRequestSchema = z.object({
  body: z.string().trim().min(1).max(10000),
});
export type CreateCommentReplyRequest = z.infer<typeof CreateCommentReplyRequestSchema>;

export const UpdateCommentThreadRequestSchema = z.object({
  resolved: z.boolean(),
});
export type UpdateCommentThreadRequest = z.infer<typeof UpdateCommentThreadRequestSchema>;
