import { z } from 'zod';
import {
  AuthMessageResponseSchema,
  AuthResponseSchema,
  CommentThreadSchema,
  DocumentAccessResponseSchema,
  DocumentDetailSchema,
  DocumentSummarySchema,
  UserSchema,
  type AuthMessageResponse,
  type AuthResponse,
  type ChangePasswordRequest,
  type CommentThread,
  type CreateCommentReplyRequest,
  type CreateCommentThreadRequest,
  type CreateDocumentRequest,
  type DocumentAccessResponse,
  type DocumentDetail,
  type DocumentRole,
  type DocumentSummary,
  type LoginRequest,
  type RegisterRequest,
  type User,
} from '@collabwrite/shared';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(
  apiUrl: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown; schema: z.ZodType<T> },
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server');
  }

  const text = await response.text();
  const json: unknown = text ? safeParse(text) : null;

  if (!response.ok) {
    const message =
      json && typeof json === 'object' && typeof (json as { error?: unknown }).error === 'string'
        ? (json as { error: string }).error
        : `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }

  const parsed = options.schema.safeParse(json);
  if (!parsed.success) throw new ApiError(response.status, 'Unexpected server response');
  return parsed.data;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function register(apiUrl: string, input: RegisterRequest): Promise<AuthResponse> {
  return request(apiUrl, '/auth/register', { method: 'POST', body: input, schema: AuthResponseSchema });
}

export function login(apiUrl: string, input: LoginRequest): Promise<AuthResponse> {
  return request(apiUrl, '/auth/login', { method: 'POST', body: input, schema: AuthResponseSchema });
}

export function me(apiUrl: string, token: string): Promise<User> {
  return request(apiUrl, '/auth/me', {
    token,
    schema: z.object({ user: UserSchema }).transform((value) => value.user),
  });
}

export function forgotPassword(apiUrl: string, email: string): Promise<AuthMessageResponse> {
  return request(apiUrl, '/auth/forgot-password', {
    method: 'POST',
    body: { email },
    schema: AuthMessageResponseSchema,
  });
}

export function resetPassword(
  apiUrl: string,
  token: string,
  password: string,
): Promise<AuthMessageResponse> {
  return request(apiUrl, '/auth/reset-password', {
    method: 'POST',
    body: { token, password },
    schema: AuthMessageResponseSchema,
  });
}

export function changePassword(
  apiUrl: string,
  token: string,
  input: ChangePasswordRequest,
): Promise<AuthMessageResponse> {
  return request(apiUrl, '/auth/change-password', {
    method: 'POST',
    token,
    body: input,
    schema: AuthMessageResponseSchema,
  });
}

export function listDocuments(apiUrl: string, token: string): Promise<DocumentSummary[]> {
  return request(apiUrl, '/documents', {
    token,
    schema: z.object({ documents: z.array(DocumentSummarySchema) }).transform((value) => value.documents),
  });
}

export function createDocument(
  apiUrl: string,
  token: string,
  input: CreateDocumentRequest = {},
): Promise<DocumentDetail> {
  return request(apiUrl, '/documents', {
    method: 'POST',
    token,
    body: input,
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

export function getDocument(apiUrl: string, token: string, id: string): Promise<DocumentDetail> {
  return request(apiUrl, `/documents/${encodeURIComponent(id)}`, {
    token,
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

export function getDocumentAccess(
  apiUrl: string,
  token: string,
  id: string,
  share?: string,
): Promise<DocumentAccessResponse> {
  const query = share ? `?share=${encodeURIComponent(share)}` : '';
  return request(apiUrl, `/documents/${encodeURIComponent(id)}/access${query}`, {
    token,
    schema: DocumentAccessResponseSchema,
  });
}

export function updateDocumentTitle(
  apiUrl: string,
  token: string,
  id: string,
  title: string,
): Promise<DocumentDetail> {
  return request(apiUrl, `/documents/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: { title },
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

export function upsertMember(
  apiUrl: string,
  token: string,
  id: string,
  email: string,
  role: DocumentRole,
): Promise<DocumentDetail> {
  return request(apiUrl, `/documents/${encodeURIComponent(id)}/members`, {
    method: 'PUT',
    token,
    body: { email, role },
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

export function removeMember(apiUrl: string, token: string, id: string, memberId: string): Promise<DocumentDetail> {
  return request(apiUrl, `/documents/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
    token,
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

export function createShareLink(
  apiUrl: string,
  token: string,
  id: string,
  role: DocumentRole,
): Promise<DocumentDetail> {
  return request(apiUrl, `/documents/${encodeURIComponent(id)}/links`, {
    method: 'POST',
    token,
    body: { role },
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

export function removeShareLink(
  apiUrl: string,
  token: string,
  id: string,
  linkToken: string,
): Promise<DocumentDetail> {
  return request(apiUrl, `/documents/${encodeURIComponent(id)}/links/${encodeURIComponent(linkToken)}`, {
    method: 'DELETE',
    token,
    schema: z.object({ document: DocumentDetailSchema }).transform((value) => value.document),
  });
}

const CommentListSchema = z.object({
  comments: z.array(CommentThreadSchema),
});

const CommentResponseSchema = z.object({
  comment: CommentThreadSchema,
});

export function listComments(
  apiUrl: string,
  token: string,
  documentId: string,
): Promise<CommentThread[]> {
  return request(apiUrl, `/documents/${encodeURIComponent(documentId)}/comments`, {
    token,
    schema: CommentListSchema,
  }).then((value) => value.comments);
}

export function createComment(
  apiUrl: string,
  token: string,
  documentId: string,
  input: CreateCommentThreadRequest,
): Promise<CommentThread> {
  return request(apiUrl, `/documents/${encodeURIComponent(documentId)}/comments`, {
    method: 'POST',
    token,
    body: input,
    schema: CommentResponseSchema,
  }).then((value) => value.comment);
}

export function createCommentReply(
  apiUrl: string,
  token: string,
  documentId: string,
  threadId: string,
  input: CreateCommentReplyRequest,
): Promise<CommentThread> {
  return request(
    apiUrl,
    `/documents/${encodeURIComponent(documentId)}/comments/${encodeURIComponent(threadId)}/replies`,
    {
      method: 'POST',
      token,
      body: input,
      schema: CommentResponseSchema,
    },
  ).then((value) => value.comment);
}

export function updateCommentResolved(
  apiUrl: string,
  token: string,
  documentId: string,
  threadId: string,
  resolved: boolean,
): Promise<CommentThread> {
  return request(
    apiUrl,
    `/documents/${encodeURIComponent(documentId)}/comments/${encodeURIComponent(threadId)}`,
    {
      method: 'PATCH',
      token,
      body: { resolved },
      schema: CommentResponseSchema,
    },
  ).then((value) => value.comment);
}

export async function deleteComment(
  apiUrl: string,
  token: string,
  documentId: string,
  threadId: string,
): Promise<void> {
  await request(
    apiUrl,
    `/documents/${encodeURIComponent(documentId)}/comments/${encodeURIComponent(threadId)}`,
    {
      method: 'DELETE',
      token,
      schema: z.null(),
    },
  );
}
