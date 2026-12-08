# 0003 — AI stays off the critical path and is approval-gated

- Status: Accepted
- Date: 2026-10-14

## Context

Core principles #3 and #4: AI is optional and transparent; every proposed edit
must be previewed and approved; No-AI mode must remain fully functional.

## Decision

- AI is behind an explicit feature flag (`AI_ENABLED`, default `false`).
- The backend never writes AI output directly into a document. AI responses are
  returned as **proposals** (`AiEditProposal`) that the client previews.
- An approved proposal is applied by the client as a single, reversible Yjs
  transaction, so it can be rejected or undone like any user edit.
- With AI disabled, no AI code path executes and the editor behaves identically.

Model IDs (e.g. `nvidia/nemotron-3-ultra-550b-a55b:free`, `google/gemma-4-31b-it:free`,
`google/gemma-4-26b-a4b-it:free`) and free-tier limits are **configurable and
must be verified at runtime**, never hard-coded into control flow.

## Implementation

- `POST /ai/stream` (backend) proxies OpenRouter's OpenAI-compatible streaming
  endpoint over Server-Sent Events. API keys stay server-side; the client sends
  only `{ role, messages }` and receives `reasoning` / `delta` / `done` / `error`
  events (`AiStreamEventSchema` in `packages/shared`). The route returns `503`
  when `AI_ENABLED` is false.
- The client (`packages/frontend/src/lib/ai.ts`, `components/AiPanel.tsx`)
  accumulates the stream into a preview. Nothing touches the document until the
  user clicks **Insert** or **Replace selection**; **Discard** drops it. Approved
  output is converted from Markdown into schema-validated nodes before it is
  applied; see ADR 0007.
- Provider failures (429/5xx/stream drops) are absorbed by a bounded
  retry-and-fallback layer; see ADR 0006. The gateway still only emits proposals.

## Consequences

- The document-editing path has zero AI dependency; a provider outage degrades
  to No-AI mode rather than breaking editing. Upstream failures surface as an
  inline error in the panel, not a broken editor.
- The proposal type lives in `packages/shared` so front and back agree on the
  approval contract before any model integration is written.
