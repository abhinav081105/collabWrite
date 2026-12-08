# 0004 — Defer MongoDB, Docker, and auth to later milestones

- Status: Accepted
- Date: 2026-10-14

## Context

The target machine has no Docker or local MongoDB, and we want the first
milestone to prove collaboration convergence with the fewest moving parts.
Reliable persistence is required eventually (principle #1) but should not block
proving the riskiest part (concurrent editing).

## Decision

Milestone 1 uses **in-memory** Hocuspocus persistence and requires no database.
MongoDB persistence, Docker Compose self-hosting, authentication, and document
access control are explicitly deferred.

## Consequences

- Documents vanish on server restart in M1 — acceptable for a walking skeleton.
  _Superseded by ADR 0005: documents are now persisted as file-system Yjs snapshots._
- The Hocuspocus `Database` extension will replace the in-memory store in a later
  milestone without changing the client contract.
- Auth/access control is a hard prerequisite before any multi-tenant deployment.
