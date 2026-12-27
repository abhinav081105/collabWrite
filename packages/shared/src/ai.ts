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
export const AiChatRoleSchema = z.enum(['research', 'writing', 'quick-edit', 'note', 'voice']);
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

/** Categories of inline writing suggestions produced by `POST /ai/suggest`. */
export const AiSuggestionCategorySchema = z.enum([
  'grammar',
  'spelling',
  'clarity',
  'style',
  'formatting',
]);
export type AiSuggestionCategory = z.infer<typeof AiSuggestionCategorySchema>;

/**
 * An inline edit anchored to character offsets in the document's plain text.
 * Offsets are absolute within the extracted document text, so the client can
 * verify the quoted `original` before applying the replacement.
 */
export const AiSuggestionSchema = z.object({
  id: z.string().min(1),
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  original: z.string(),
  replacement: z.string(),
  category: AiSuggestionCategorySchema,
  explanation: z.string(),
});
export type AiSuggestion = z.infer<typeof AiSuggestionSchema>;

/** Body of `POST /ai/suggest`. */
export const AiSuggestRequestSchema = z.object({
  /** Editable chunk, at most 8000 characters. */
  text: z.string().min(1).max(8000),
  /** Character offset of `text` within the full document plain text. */
  offset: z.number().int().min(0).default(0),
  /** Surrounding text for tone/context only; never edited. */
  contextBefore: z.string().max(4000).optional(),
  contextAfter: z.string().max(4000).optional(),
  role: AiChatRoleSchema.default('quick-edit'),
});
export type AiSuggestRequest = z.infer<typeof AiSuggestRequestSchema>;

export const AiSuggestResponseSchema = z.object({
  suggestions: z.array(AiSuggestionSchema),
  model: z.string().min(1),
  fallback: z.boolean().optional(),
});
export type AiSuggestResponse = z.infer<typeof AiSuggestResponseSchema>;

/** Quick actions offered on selected text. */
export const AiRewriteActionSchema = z.enum([
  'fix-grammar',
  'improve-clarity',
  'shorten',
  'format',
  'expand',
]);
export type AiRewriteAction = z.infer<typeof AiRewriteActionSchema>;

export const AiRewriteRequestSchema = z.object({
  action: AiRewriteActionSchema,
  text: z.string().min(1).max(8000),
  contextBefore: z.string().max(4000).optional(),
  contextAfter: z.string().max(4000).optional(),
  role: AiChatRoleSchema.default('quick-edit'),
});
export type AiRewriteRequest = z.infer<typeof AiRewriteRequestSchema>;

export const AiRewriteResponseSchema = z.object({
  text: z.string(),
  model: z.string().min(1),
  fallback: z.boolean().optional(),
});
export type AiRewriteResponse = z.infer<typeof AiRewriteResponseSchema>;

/** Body of `POST /ai/complete` (continue-writing ghost text). */
export const AiCompleteRequestSchema = z.object({
  text: z.string().min(1).max(2000),
  contextAfter: z.string().max(1000).optional(),
  role: AiChatRoleSchema.default('quick-edit'),
  maxTokens: z.number().int().min(16).max(256).default(64),
});
export type AiCompleteRequest = z.infer<typeof AiCompleteRequestSchema>;

export const AiCompleteResponseSchema = z.object({
  text: z.string(),
  model: z.string().min(1),
  fallback: z.boolean().optional(),
});
export type AiCompleteResponse = z.infer<typeof AiCompleteResponseSchema>;

/** Body of `POST /ai/voice` (Omni audio transcription + intent). */
export const AiVoiceRequestSchema = z.object({
  audio: z.string().min(1).max(8_000_000),
  format: z.enum(['wav', 'mp3', 'webm', 'ogg', 'flac', 'm4a']),
  instruction: z.string().max(1000).optional(),
});
export type AiVoiceRequest = z.infer<typeof AiVoiceRequestSchema>;

export const AiVoiceIntentSchema = z.enum(['dictate', 'command']);
export type AiVoiceIntent = z.infer<typeof AiVoiceIntentSchema>;

export const AiVoiceResponseSchema = z.object({
  transcript: z.string(),
  intent: AiVoiceIntentSchema,
  instruction: z.string().optional(),
  role: AiChatRoleSchema.optional(),
  model: z.string().min(1),
  fallback: z.boolean().optional(),
});
export type AiVoiceResponse = z.infer<typeof AiVoiceResponseSchema>;
