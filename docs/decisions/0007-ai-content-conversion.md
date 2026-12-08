# 0007 — Render AI output as structured document content

- Status: Accepted
- Date: 2026-10-14

## Context

The AI assistant returns text as Markdown, but the panel previously inserted it
verbatim: `textToParagraphs` split the raw string into plain paragraphs, so
`**bold**`, `### Heading`, and `- item` were written into the document as literal
characters instead of formatted nodes. There was also no Markdown parser in the
frontend, no structured writing guidance for the model, and no guard against
applying a partial or schema-invalid result.

## Decision

Convert model output into **schema-validated ProseMirror nodes** on the client,
where the editor schema lives, using the editor's own parser and serializer
rather than a hand-rolled HTML/DOM path.

- **Parser.** Add `markdown-it` (the parser `prosemirror-markdown` is built on),
  configured with `html: false`, `linkify: false`, `breaks: false`. Raw HTML in
  model output is therefore escaped, never executed.
- **Sanitization.** The generated HTML is additionally passed through an
  allow-list sanitizer (`packages/frontend/src/lib/markdown.ts`) that strips
  dropped tags (`script`, `style`, `iframe`, `svg`, …), removes every
  `on*`/unlisted attribute, and rejects unsafe URL schemes for `href`/`src`
  (only `http`, `https`, `mailto`, `tel`; images add `data:`).
- **Validation.** Sanitized HTML is parsed with `DOMParser.fromSchema(schema)`,
  so only nodes the schema actually defines can appear; anything unsupported is
  dropped by ProseMirror. The result is applied as node JSON, never as raw text.
- **Preview.** The proposal preview is produced with
  `DOMSerializer.fromSchema(schema)`, so what the user sees is what the schema
  will store. A provisional preview is shown while streaming; the apply actions
  are enabled only after a `done` event.
- **No partial application.** Output is applied only when the stream settled with
  a `done` event and the converted content is non-empty. Aborted or interrupted
  streams (ADR 0006) are never applied.
- **Localized apply with stale detection.** The panel captures the target range
  at request time and a document fingerprint at completion
  (`packages/frontend/src/lib/proposal.ts`). Applying uses a single transaction
  over the targeted range. If the document changed since completion, the panel
  warns and requires a second confirmation ("Apply anyway"); a replace range
  whose captured text is still intact stays valid. Replacing the entire document
  shows an explicit warning.
- **Structured prompt.** Writing guidance (`packages/frontend/src/lib/aiPrompts.ts`)
  asks for appropriate structure and explicitly forbids inventing facts or
  citations. No fixed template is forced.
- **Configurable styles.** Document typography is driven by CSS custom properties
  on `.cw-content` (`--cw-title-size`, `--cw-h1-size`, …) rather than being
  encoded in the prompt.

## Consequences

- Markdown from any role renders as real headings, lists, marks, links, and code,
  never as literal syntax.
- Unsupported or malformed output degrades safely (unsupported nodes dropped,
  empty result refused) instead of corrupting the document.
- The conversion is client-side, so the backend SSE contract is unchanged and the
  schema remains the single source of truth for allowed content.
- Cross-cutting concerns are explicit and tested: conversion, sanitization,
  range-apply, empty rejection, and stale detection all have unit tests.
- Known limitations: the writer-level Title block is not auto-inferred from `#`
  (a top-level `#` becomes a level-1 heading); tables and images depend on the
  installed schema extensions; Markdown reference-style or embed-only syntax not
  covered by the schema is dropped.
