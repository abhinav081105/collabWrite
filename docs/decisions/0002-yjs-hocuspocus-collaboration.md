# 0002 — Yjs + Hocuspocus for real-time collaboration

- Status: Accepted
- Date: 2026-10-14

## Context

Core principle #2: multiple users must edit simultaneously without ordinary
concurrent edits being lost. Operational-transform or naive last-write-wins both
risk data loss. The editor is Tiptap/ProseMirror.

## Decision

Use **Yjs** (CRDT) as the document model and **Hocuspocus** as the real-time
WebSocket sync server. Tiptap binds to the Yjs document through
`@tiptap/extension-collaboration`; awareness/cursors use
`@tiptap/extension-collaboration-caret` (renamed from
`@tiptap/extension-collaboration-cursor` in Tiptap v3).

Yjs guarantees deterministic convergence: any two clients that have exchanged
updates end in the same state regardless of order. This directly satisfies *no
lost concurrent edits*.

## Consequences

- `yjs`, `y-prosemirror`, `@tiptap/*` and Hocuspocus versions are coupled and
  must be upgraded together (see risk register). Pin them and add a convergence
  test (see `packages/backend/test/convergence.test.ts`).
- Tiptap's own history extension must be disabled when collaboration is active;
  Yjs supplies collaborative undo/redo (in v3 that is
  `StarterKit.configure({ undoRedo: false })`).
- We must persist both the Yjs update stream and periodic snapshots (deferred,
  see ADR 0004).
- The Hocuspocus provider is created inside a React effect and torn down in the
  effect cleanup, not during render. React `StrictMode` is intentionally not
  enabled in the frontend entry point for M1, because double-invoked rendering
  would open a throwaway WebSocket connection. Revisit alongside an idempotent
  provider factory.
- When a provider is given an external `websocketProvider`, it must be
  `attach()`ed manually; for the browser and tests we pass `url` instead so the
  provider owns and auto-attaches its socket.
