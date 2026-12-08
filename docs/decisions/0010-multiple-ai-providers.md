# 0010 — Multiple AI providers (OpenRouter + NVIDIA NIM)

- Status: Accepted
- Date: 2026-10-14
- Relates to: ADR 0003 (AI optional/approval-gated), ADR 0006 (provider failure handling)

## Context

The app shipped with OpenRouter only. Users want to run models from NVIDIA NIM
(`integrate.api.nvidia.com/v1`), including agentic/vision models such as
`nvidia/nemotron-3.5-super-vl-120b-a12b`. NVIDIA's API is OpenAI-compatible but
differs in request defaults (`temperature`/`top_p`/`max_tokens`/`seed`),
tool-parallelism, and reasoning is exposed as `delta.reasoning_content` with
`chat_template_kwargs.enable_thinking`.

## Decision

- Add a provider abstraction to the AI runtime (`packages/backend/src/ai/openrouter.ts`)
  while keeping OpenRouter behavior byte-compatible for existing tests and
  deployments.
- Configuration (`packages/backend/src/config/env.ts`):
  - `AI_PROVIDER` global default `openrouter`; per-role overrides
    `AI_PROVIDER_RESEARCH|WRITING|QUICK_EDIT|NOTE`.
  - NVIDIA: `NVIDIA_BASE_URL`, `AI_MODEL_NVIDIA`, `AI_KEY_NVIDIA`,
    `AI_NVIDIA_THINKING` (default true), `AI_NVIDIA_MAX_TOKENS` (16384),
    `AI_NVIDIA_TEMPERATURE` (1), `AI_NVIDIA_TOP_P` (0.95), `AI_NVIDIA_SEED` (42).
- Request construction is provider-specific (headers, body shape).
- Reasoning parsing accepts both `delta.reasoning` (OpenRouter) and
  `delta.reasoning_content` (NVIDIA).
- Fallback to a secondary model is supported only for OpenRouter paths (unchanged);
  NVIDIA roles have no configured fallback.
- The API surface to the client (`/ai/stream` SSE events) remains unchanged.

## Consequences

- Self-hosters can mix providers by role or switch globally without client changes.
- NVIDIA keys are server-only like OpenRouter keys.
- Provider-specific tuning is centralized in env/config.
- When using a vision model, the existing text-only message schema is still
  accepted; image-capable requests can be added later if needed.
