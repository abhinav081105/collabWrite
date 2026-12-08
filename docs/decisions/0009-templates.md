# 0009 — Templates: upload, parse, and reuse

- Status: Accepted
- Date: 2026-10-14
- Relates to: ADR 0003 (AI is optional/approval-gated), ADR 0007 (AI content conversion)

## Context

Users want to start documents from an existing template and, separately, want the
AI assistant to follow a template's structure and tone. Requirements gathered:

- Support every format that fits: **Markdown, plain text, HTML, JSON (Tiptap doc),
  and DOCX**.
- Treat a template as an **outline / style guide** — not as a set of exact
  placeholders to fill verbatim.
- Templates must work with no AI (principle: No-AI mode is fully functional).

## Decision

- Templates are stored in the browser (`localStorage`, `collabwrite:templates`) as
  **canonical Tiptap JSON node arrays**, so they can be inserted directly into the
  editor and reused without re-parsing (`packages/frontend/src/lib/templates.ts`).
- Uploads are parsed by extension into that canonical form:
  - `md`/`markdown`/`txt` → `markdownToContent` (the ADR 0007 pipeline).
  - `html`/`htm` → `htmlToContent`, which reuses the same sanitizer and schema
    parser as the Markdown path.
  - `json` → validated as a Tiptap `doc`/array.
  - `docx` → `mammoth.convertToHtml` (browser build) → `htmlToContent`. Embedded
    images are inlined as data URIs, then subject to the image `src` allow-list.
  - Files are capped at 2 MB.
- Two uses:
  1. **New from template** — the dashboard creates a document, stashes the parsed
     content under `collabwrite:pending-template`, and navigates to it. The editor
     seeds the empty, synced document exactly once (guarded by a ref), never
     overwriting existing content.
  2. **AI style guide** — the AI panel lets you attach a saved template; its outline
     (`templateOutline`) is added to the request as *"follow this structure and
     tone"*. Generation still streams through the approval-gated proposal flow.
- `templateOutline` derives plain text from the JSON (headings prefixed with `#`)
  so the model gets a compact structural hint rather than the full document.

## Consequences

- Templates are local to the browser, consistent with the privacy-first stance; they
  are not yet synced across devices or shared between users.
- Adding one dependency, `mammoth` (pure JS), for DOCX import. It is dynamically
  imported so it is only loaded when a DOCX template is actually used.
- Seeding relies on an empty document; if two people open a template-created
  document simultaneously the seed runs once and any race is resolved by Yjs.
