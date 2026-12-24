import { z } from 'zod';

/**
 * AI output is never applied directly to a document. It is returned as a
 * proposal that the client previews and the user explicitly approves. See
 * docs/decisions/0003-ai-optional-approval-gated.md.
 */
export const AiProposalStatusSchema = z.enum(['pending', 'approved', 'rejected']);
export type AiProposalStatus = z.infer<typeof AiProposalStatusSchema>;

export const AiEditProposalSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  instruction: z.string().min(1),
  rationale: z.string().optional(),
  /** Model that produced the proposal. Attribution is always preserved. */
  model: z.string().min(1),
  /** True when a configured fallback model produced the output. */
  fallback: z.boolean().optional(),
  status: AiProposalStatusSchema,
  createdAt: z.string(),
});
export type AiEditProposal = z.infer<typeof AiEditProposalSchema>;

/** Model slots available to the client. Mirrors the server's `aiConfig.models`. */
export const AiChatRoleSchema = z.enum(['research', 'writing', 'quick-edit', 'note']);
export type AiChatRole = z.infer<typeof AiChatRoleSchema>;

export const AiChatMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string(),
});
export type AiChatMessage = z.infer<typeof AiChatMessageSchema>;

/** Body of `POST /ai/stream`. */
export const AiStreamRequestSchema = z.object({
  role: AiChatRoleSchema,
  messages: z.array(AiChatMessageSchema).min(1),
});
export type AiStreamRequest = z.infer<typeof AiStreamRequestSchema>;

/**
 * Machine-readable failure reasons. `stream_interrupted` means content was
 * already delivered and the client must restart explicitly rather than have a
 * second provider response concatenated onto the first (see ADR 0006).
 */
export const AiStreamErrorCodeSchema = z.enum([
  'rate_limited',
  'provider_error',
  'network_error',
  'stream_interrupted',
  'empty_response',
  'config_error',
  'bad_request',
  'unknown',
]);
export type AiStreamErrorCode = z.infer<typeof AiStreamErrorCodeSchema>;

/**
 * Server-sent events emitted by `POST /ai/stream`. The client accumulates
 * `delta`/`reasoning` chunks and only touches the document after the user
 * approves the final `done` text (see ADR 0003).
 */
export const AiStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reasoning'), text: z.string() }),
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({
    type: z.literal('done'),
    text: z.string(),
    /** Model that actually served the response. */
    model: z.string().min(1),
    /** True when a configured fallback model served the response. */
    fallback: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
    code: AiStreamErrorCodeSchema.optional(),
    /** Model associated with the failure, when known. */
    model: z.string().optional(),
    /** True when the client may safely retry the whole request. */
    retryable: z.boolean().optional(),
  }),
]);
export type AiStreamEvent = z.infer<typeof AiStreamEventSchema>;
