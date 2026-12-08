# 0005 — File-system Yjs snapshots for persistence

- Status: Accepted
- Date: 2026-10-14
- Supersedes: the in-memory-only decision in ADR 0004 (MongoDB/Docker/auth remain deferred)

## Context

ADR 0004 kept milestone 1 documents in memory to prove convergence with the fewest
moving parts. Data integrity is principle #1, so documents must survive a server
restart before any real use. The target machine has no Docker and no local
MongoDB, so a database-backed store is not yet available.

## Decision

Persist each collaborative document as a single binary **Yjs state update** on the
file system, wired through Hocuspocus's `onLoadDocument` / `onStoreDocument`
hooks (`packages/backend/src/collaboration/persistence.ts`).

- Location is configurable via `COLLAB_DATA_DIR` (default `.collabwrite-data`),
  which is git-ignored.
- Writes are atomic: encode → write to a temp file → rename over the target.
- The store is an object with `load(documentName)` / `store(documentName, doc)`,
  so a MongoDB-backed implementation can replace it later behind the same hooks
  without touching the client contract.
- Tests cover a real restart cycle: edit, wait for the store, restart the server,
  reconnect, and assert the content is restored
  (`packages/backend/test/persistence.test.ts`).

## Consequences

- Documents are durable across restarts on a single node. This is enough for
  self-hosting one server.
- Persistence is single-node only; horizontal scaling and conflict-free multi-node
  storage still require a shared backend (MongoDB/Redis).
- Snapshots overwrite the whole document per store; acceptable at current sizes.
  A later milestone can move to MongoDB and/or append-only update logs.
- Authentication and per-document access control are still deferred (ADR 0004)
  and must land before any multi-tenant deployment.
