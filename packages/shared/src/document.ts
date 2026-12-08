import { z } from 'zod';

export const DocumentRoleSchema = z.enum(['view', 'comment', 'edit']);
export type DocumentRole = z.infer<typeof DocumentRoleSchema>;

export const DocumentAccessLevelSchema = z.enum(['view', 'comment', 'edit', 'owner']);
export type DocumentAccessLevel = z.infer<typeof DocumentAccessLevelSchema>;

/** Ordered lowest → highest privilege. */
export const DOCUMENT_ROLE_RANK: Record<DocumentAccessLevel, number> = {
  view: 0,
  comment: 1,
  edit: 2,
  owner: 3,
};

export function roleAtLeast(level: DocumentAccessLevel, required: DocumentAccessLevel): boolean {
  return DOCUMENT_ROLE_RANK[level] >= DOCUMENT_ROLE_RANK[required];
}

export const DocumentSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  ownerId: z.string().min(1),
  role: DocumentAccessLevelSchema,
});
export type DocumentSummary = z.infer<typeof DocumentSummarySchema>;

export const DocumentMemberSchema = z.object({
  userId: z.string().min(1),
  email: z.string().email(),
  name: z.string(),
  role: DocumentRoleSchema,
  addedAt: z.string(),
});
export type DocumentMember = z.infer<typeof DocumentMemberSchema>;

export const DocumentLinkSchema = z.object({
  token: z.string().min(1),
  role: DocumentRoleSchema,
  createdAt: z.string(),
});
export type DocumentLink = z.infer<typeof DocumentLinkSchema>;

export const DocumentOwnerSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  name: z.string(),
});
export type DocumentOwner = z.infer<typeof DocumentOwnerSchema>;

export const DocumentDetailSchema = DocumentSummarySchema.extend({
  owner: DocumentOwnerSchema,
  members: z.array(DocumentMemberSchema),
  links: z.array(DocumentLinkSchema),
});
export type DocumentDetail = z.infer<typeof DocumentDetailSchema>;

export const CreateDocumentRequestSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  title: z.string().max(200).optional(),
});
export type CreateDocumentRequest = z.infer<typeof CreateDocumentRequestSchema>;

export const UpdateDocumentRequestSchema = z.object({
  title: z.string().min(1).max(200),
});
export type UpdateDocumentRequest = z.infer<typeof UpdateDocumentRequestSchema>;

export const UpsertMemberRequestSchema = z.object({
  email: z.string().email().max(254),
  role: DocumentRoleSchema,
});
export type UpsertMemberRequest = z.infer<typeof UpsertMemberRequestSchema>;

export const CreateLinkRequestSchema = z.object({
  role: DocumentRoleSchema,
});
export type CreateLinkRequest = z.infer<typeof CreateLinkRequestSchema>;

export const DocumentAccessResponseSchema = z.object({
  documentId: z.string().min(1),
  role: DocumentAccessLevelSchema,
  title: z.string(),
  ownerId: z.string().min(1),
});
export type DocumentAccessResponse = z.infer<typeof DocumentAccessResponseSchema>;

export const DEFAULT_DOCUMENT_TITLE = 'Untitled document';
