# 0006 — Resilient AI provider failure handling (retry + fallback)

- Status: Accepted
- Date: 2026-10-14

## Context

The writing role uses a free-tier model (`google/gemma-4-31b-it:free`) that
intermittently returns HTTP 429 ("temporarily rate-limited upstream") from the
provider. A single 429 previously surfaced directly to the user even though the
condition is transient. We need the gateway to absorb these transient failures
without ever corrupting an in-progress response.

The failure is in the upstream free tier. This ADR does **not** fix the provider;
it defines how the application handles it reliably.

## Decision

Add a resilience layer in `packages/backend/src/ai/openrouter.ts` in front of the
OpenRouter call:

- **Transient classification.** `429`, `408`, and `5xx` are retryable; other
  `4xx` are not. Classification lives in `classifyStatus`.
- **Bounded retry with backoff + jitter.** Retries are bounded by
  `AI_MAX_RETRIES` (default 2). A supplied `Retry-After` header wins (capped by
  `AI_RETRY_AFTER_CAP_MS`); otherwise the delay is drawn from the top half of the
  exponential window `[base/2, min(base*2^attempt, max)]`
  (`AI_RETRY_BASE_MS`, `AI_RETRY_MAX_MS`).
- **Configurable fallback.** The `writing` role falls back to
  `AI_MODEL_WRITING_FALLBACK` (default `google/gemma-4-26b-a4b-it:free`) after
  retries are exhausted, but only for eligible transient failures.
- **No retry or fallback after delivery.** Once any token (reasoning or content)
  has been handed to the client, the stream is never retried and the provider is
  never switched — that would silently concatenate a second response. Instead an
  `AiStreamInterruptedError` (`code: "stream_interrupted"`, `retryable: true`) is
  returned so the client can restart the request explicitly.
- **Model attribution.** Every `done` event carries the `model` that served it and
  a `fallback` flag; `AiEditProposal` requires a `model`. Errors carry the
  associated `model` and a `retryable` flag.
- **Safe diagnostics.** Failures are logged with role, model, attempt, status,
  code, `Retry-After`, and computed delay only. API keys and message/document
  contents are never logged.

Preview-and-approval (ADR 0003) is unchanged: the gateway still only ever emits
proposals; nothing is applied to a document automatically.

## Consequences

- A transient 429 on the primary writing model is usually absorbed by a retry,
  and otherwise by the fallback model, without user-visible failure.
- When both models are unavailable the client receives a clear, coded, retryable
  error and retains any partial output for an explicit restart.
- The retry/fallback tuning is configuration, not code; new roles can opt in by
  adding a `fallback` to their model config.
- The underlying free-tier rate limit remains a provider condition; this layer
  bounds and surfaces it rather than eliminating it.
