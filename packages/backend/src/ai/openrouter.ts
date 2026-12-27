import type { AiChatRole, AiStreamErrorCode } from '@collabwrite/shared';

export interface OpenAIChatMessage {
  role: 'system' | 'user' | 'assistant';
  /** Plain text, or OpenAI-compatible multimodal parts (e.g. `input_audio`). */
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'input_audio'; input_audio: { data: string; format: string } }
      >;
}
import { aiConfig, type AiModelConfig, type AiProvider, type AiRetrySettings } from '../config/env.js';

export interface StreamChatHandlers {
  onDelta: (text: string) => void;
  onReasoning?: (text: string) => void;
  signal?: AbortSignal;
}

export type AiLogger = (event: string, fields: Record<string, unknown>) => void;

export interface StreamChatRuntime {
  settings?: AiRetrySettings;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  logger?: AiLogger;
  /** Disable reasoning tokens for low-latency structured calls (OpenRouter only). */
  reasoning?: boolean;
  /** Cap generated tokens for short responses such as ghost completions. */
  maxTokens?: number;
}

export interface StreamChatResult {
  text: string;
  reasoning?: string;
  usage?: unknown;
  /** Model that actually served the response. */
  model: string;
  /** True when a configured fallback model served the response. */
  fallback: boolean;
}

export class AiConfigError extends Error {
  readonly code = 'config_error' as const;
  constructor(message: string) {
    super(message);
    this.name = 'AiConfigError';
  }
}

interface AiUpstreamErrorOptions {
  status?: number;
  code: AiStreamErrorCode;
  retryable: boolean;
  retryAfterMs?: number;
  model?: string;
}

export class AiUpstreamError extends Error {
  readonly status?: number;
  readonly code: AiStreamErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly model?: string;

  constructor(message: string, options: AiUpstreamErrorOptions) {
    super(message);
    this.name = 'AiUpstreamError';
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable;
    this.retryAfterMs = options.retryAfterMs;
    this.model = options.model;
  }
}

/**
 * Thrown when the upstream stream fails after some output was already delivered
 * to the client. Retrying would concatenate a second response, so the client
 * must restart the request explicitly (see ADR 0006).
 */
export class AiStreamInterruptedError extends AiUpstreamError {
  constructor(model?: string) {
    super('AI stream was interrupted after partial output was delivered', {
      code: 'stream_interrupted',
      retryable: true,
      model,
    });
    this.name = 'AiStreamInterruptedError';
  }
}

export function classifyStatus(status: number): { code: AiStreamErrorCode; retryable: boolean } {
  if (status === 429) return { code: 'rate_limited', retryable: true };
  if (status === 408) return { code: 'provider_error', retryable: true };
  if (status >= 500 && status <= 599) return { code: 'provider_error', retryable: true };
  if (status === 400 || status === 422) return { code: 'bad_request', retryable: false };
  return { code: 'unknown', retryable: false };
}

/** Parses a `Retry-After` header (delay-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfter(value: string | null, nowMs = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(value);
  if (!Number.isNaN(date)) return Math.max(0, date - nowMs);
  return undefined;
}

/**
 * Bounded exponential backoff with jitter. A supplied `Retry-After` wins (up to
 * `retryAfterCapMs`); otherwise the delay is drawn from the top half of the
 * exponential window `[base/2, min(base*2^attempt, max)]`.
 */
export function computeBackoffDelay(
  attempt: number,
  retryAfterMs: number | undefined,
  settings: AiRetrySettings,
  random: () => number = Math.random,
): number {
  if (retryAfterMs !== undefined && retryAfterMs > 0) {
    return Math.min(retryAfterMs, settings.retryAfterCapMs);
  }
  const ceiling = Math.min(settings.baseDelayMs * 2 ** attempt, settings.maxDelayMs);
  const floor = ceiling / 2;
  return Math.round(floor + (ceiling - floor) * random());
}

const defaultLogger: AiLogger = (event, fields) => {
  console.warn(`[ai] ${event}`, fields);
};

function abortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError');
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

async function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw abortError();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(abortError());
      },
      { once: true },
    );
  });
}

interface ResolvedModel {
  provider: AiProvider;
  id: string;
  apiKey: string;
  baseUrl: string;
  fallback?: { provider: AiProvider; id: string; apiKey: string; baseUrl: string };
}

function resolveModel(role: AiChatRole): ResolvedModel {
  const provider = aiConfig.providers[role] ?? 'openrouter';

  if (provider === 'nvidia') {
    const nvidia = aiConfig.nvidia;
    if (!nvidia.apiKey) {
      throw new AiConfigError(`No NVIDIA API key configured for AI role "${role}"`);
    }
    return { provider: 'nvidia', id: nvidia.model, apiKey: nvidia.apiKey, baseUrl: nvidia.baseUrl };
  }

  const model = aiConfig.models[role] as AiModelConfig | undefined;
  if (!model || !model.apiKey) {
    throw new AiConfigError(`No API key configured for AI role "${role}"`);
  }
  const fallback =
    model.fallback?.apiKey !== undefined && model.fallback.apiKey.length > 0
      ? {
          provider: 'openrouter' as const,
          id: model.fallback.id,
          apiKey: model.fallback.apiKey,
          baseUrl: aiConfig.baseUrl,
        }
      : undefined;
  return { provider: 'openrouter', id: model.id, apiKey: model.apiKey, baseUrl: aiConfig.baseUrl, fallback };
}

interface AttemptTarget {
  provider: AiProvider;
  id: string;
  apiKey: string;
  baseUrl: string;
}

function buildRequestBody(
  target: AttemptTarget,
  messages: OpenAIChatMessage[],
  reasoning = true,
  maxTokens?: number,
): Record<string, unknown> {
  if (target.provider === 'nvidia') {
    const { thinking, maxTokens: defaultMaxTokens, temperature, topP, seed } = aiConfig.nvidia;
    return {
      model: target.id,
      messages,
      stream: true,
      temperature,
      top_p: topP,
      max_tokens: maxTokens ?? defaultMaxTokens,
      seed,
      parallel_tool_calls: true,
      ...(thinking ? { chat_template_kwargs: { enable_thinking: true } } : {}),
    };
  }

  return {
    model: target.id,
    messages,
    stream: true,
    reasoning: { enabled: reasoning },
    ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
  };
}

function buildHeaders(target: AttemptTarget): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${target.apiKey}`,
    'Content-Type': 'application/json',
  };
  if (target.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/collabwrite';
    headers['X-Title'] = 'CollabWrite';
  }
  return headers;
}

interface AttemptState {
  /** Set true once any token has been handed to the client. */
  delivered: boolean;
}

interface AttemptResult {
  text: string;
  reasoning?: string;
  usage?: unknown;
  model: string;
}

interface ChatCompletionChunk {
  model?: string;
  choices?: Array<{
    delta?: { content?: string | null; reasoning?: string | null; reasoning_content?: string | null };
  }>;
  usage?: unknown;
  /** OpenRouter can report provider timeouts inside a 200 SSE stream. */
  error?: { code?: number | string; message?: string; metadata?: { error_type?: string } };
}

async function runAttempt(
  target: AttemptTarget,
  messages: OpenAIChatMessage[],
  handlers: StreamChatHandlers,
  state: AttemptState,
  timeoutMs: number,
  enableReasoning: boolean,
  maxTokens: number | undefined,
): Promise<AttemptResult> {
  const attemptController = new AbortController();
  const onAbort = (): void => attemptController.abort();
  handlers.signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => attemptController.abort(), timeoutMs);
  const normalizeError = (error: unknown, model: string): unknown => {
    if (isAbort(error)) {
      if (handlers.signal?.aborted) return error;
      return new AiUpstreamError('AI provider request timed out', {
        code: 'provider_error',
        retryable: true,
        model,
      });
    }
    if (error instanceof AiUpstreamError) return error;
    return new AiUpstreamError('AI stream was interrupted', {
      code: 'stream_interrupted',
      retryable: true,
      model,
    });
  };

  try {
    let response: Response;
    try {
      response = await fetch(`${target.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: buildHeaders(target),
        body: JSON.stringify(buildRequestBody(target, messages, enableReasoning, maxTokens)),
        signal: attemptController.signal,
      });
    } catch (error) {
      throw normalizeError(error, target.id);
    }

    if (!response.ok || !response.body) {
      const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
      await response.text().catch(() => '');
      const { code, retryable } = classifyStatus(response.status);
      throw new AiUpstreamError(`AI provider request failed with status ${response.status}`, {
        status: response.status,
        code,
        retryable,
        retryAfterMs,
        model: target.id,
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let reasoning = '';
    let usage: unknown;
    let servedModel = target.id;

    const handleLine = (rawLine: string): void => {
      const line = rawLine.trim();
      if (line.length === 0 || line.startsWith(':')) return;
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return;

      let chunk: ChatCompletionChunk;
      try {
        chunk = JSON.parse(payload) as ChatCompletionChunk;
      } catch {
        return;
      }

      // OpenRouter sometimes sends a provider error inside a 200 SSE stream
      // (e.g. a 504 timeout from the upstream model with model: "unknown").
      if (chunk.error) {
        const status = typeof chunk.error.code === 'number' ? chunk.error.code : undefined;
        const classified = status !== undefined ? classifyStatus(status) : undefined;
        throw new AiUpstreamError(
          chunk.error.message || `AI provider stream error${status ? ` (${status})` : ''}`,
          {
            status,
            code: classified?.code ?? 'provider_error',
            retryable: classified?.retryable ?? true,
            model: target.id,
          },
        );
      }

      if (
        typeof chunk.model === 'string' &&
        chunk.model.length > 0 &&
        chunk.model !== 'unknown'
      ) {
        servedModel = chunk.model;
      }

      const delta = chunk.choices?.[0]?.delta;
      const reasoningDelta = delta?.reasoning ?? delta?.reasoning_content;
      if (reasoningDelta) {
        reasoning += reasoningDelta;
        state.delivered = true;
        handlers.onReasoning?.(reasoningDelta);
      }
      if (delta?.content) {
        text += delta.content;
        state.delivered = true;
        handlers.onDelta(delta.content);
      }
      if (chunk.usage) usage = chunk.usage;
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newline = buffer.indexOf('\n');
        while (newline !== -1) {
          handleLine(buffer.slice(0, newline));
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
        }
      }
      if (buffer.length > 0) handleLine(buffer);
    } catch (error) {
      throw normalizeError(error, servedModel);
    }

    if (text.trim().length === 0) {
      throw new AiUpstreamError('AI provider returned an empty response', {
        code: 'empty_response',
        retryable: true,
        model: servedModel,
      });
    }

    return { text, reasoning: reasoning || undefined, usage, model: servedModel };
  } finally {
    clearTimeout(timer);
    handlers.signal?.removeEventListener('abort', onAbort);
  }
}

async function withRetries(
  role: AiChatRole,
  target: AttemptTarget,
  messages: OpenAIChatMessage[],
  handlers: StreamChatHandlers,
  state: AttemptState,
  settings: AiRetrySettings,
  runtime: StreamChatRuntime,
  isFallback: boolean,
  timeoutMs: number,
  reasoning: boolean,
  maxTokens: number | undefined,
): Promise<AttemptResult> {
  const sleep = runtime.sleep ?? defaultSleep;
  const random = runtime.random ?? Math.random;
  const logger = runtime.logger ?? defaultLogger;
  let lastError: unknown;

  for (let attempt = 0; attempt <= settings.maxRetries; attempt += 1) {
    try {
      return await runAttempt(target, messages, handlers, state, timeoutMs, reasoning, maxTokens);
    } catch (error) {
      lastError = error;
      if (isAbort(error)) throw error;

      if (state.delivered) {
        throw new AiStreamInterruptedError(error instanceof AiUpstreamError ? error.model : target.id);
      }

      const retryable = error instanceof AiUpstreamError && error.retryable;
      if (!retryable || attempt >= settings.maxRetries) throw error;

      const delayMs = computeBackoffDelay(
        attempt,
        error instanceof AiUpstreamError ? error.retryAfterMs : undefined,
        settings,
        random,
      );
      logger('retrying', {
        role,
        model: target.id,
        fallback: isFallback,
        attempt: attempt + 1,
        status: error instanceof AiUpstreamError ? error.status : undefined,
        code: error instanceof AiUpstreamError ? error.code : 'unknown',
        retryAfterMs: error instanceof AiUpstreamError ? error.retryAfterMs : undefined,
        delayMs,
      });
      await sleep(delayMs, handlers.signal);
    }
  }

  throw lastError;
}

/**
 * Streams an OpenRouter chat completion, retrying eligible transient failures
 * with bounded backoff and falling back to a configured secondary model before
 * any output is delivered. Once tokens have reached the client the stream is
 * never retried or concatenated (see ADR 0006).
 */
export async function streamChat(
  role: AiChatRole,
  messages: OpenAIChatMessage[],
  handlers: StreamChatHandlers,
  runtime: StreamChatRuntime = {},
): Promise<StreamChatResult> {
  const resolved = resolveModel(role);
  const settings = runtime.settings ?? aiConfig.retry;
  const logger = runtime.logger ?? defaultLogger;
  const timeoutMs = runtime.timeoutMs ?? aiConfig.requestTimeoutMs;
  const reasoning = runtime.reasoning !== false;
  const maxTokens = runtime.maxTokens;
  const state: AttemptState = { delivered: false };
  const primary: AttemptTarget = {
    provider: resolved.provider,
    id: resolved.id,
    apiKey: resolved.apiKey,
    baseUrl: resolved.baseUrl,
  };

  try {
    const result = await withRetries(
      role,
      primary,
      messages,
      handlers,
      state,
      settings,
      runtime,
      false,
      timeoutMs,
      reasoning,
      maxTokens,
    );
    return {
      text: result.text,
      reasoning: result.reasoning,
      usage: result.usage,
      model: result.model,
      fallback: false,
    };
  } catch (error) {
    if (isAbort(error) || state.delivered) throw error;

    // Fall back on transient provider failures and on 404 (a free model being
    // retired or temporarily unserved), while keeping 404 non-retryable so the
    // same model is never retried with backoff.
    const eligible =
      error instanceof AiUpstreamError && (error.retryable || error.status === 404);
    const fallback = resolved.fallback;
    if (!fallback || fallback.id === resolved.id || !eligible) throw error;

    logger('fallback', {
      role,
      from: resolved.id,
      to: fallback.id,
      code: error instanceof AiUpstreamError ? error.code : 'unknown',
      status: error instanceof AiUpstreamError ? error.status : undefined,
    });

    const result = await withRetries(
      role,
      {
        provider: fallback.provider,
        id: fallback.id,
        apiKey: fallback.apiKey,
        baseUrl: fallback.baseUrl,
      },
      messages,
      handlers,
      state,
      settings,
      runtime,
      true,
      timeoutMs,
      reasoning,
      maxTokens,
    );
    return {
      text: result.text,
      reasoning: result.reasoning,
      usage: result.usage,
      model: result.model,
      fallback: true,
    };
  }
}
