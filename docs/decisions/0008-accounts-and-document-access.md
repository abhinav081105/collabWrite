# 0008 — Accounts, sessions, and per-document access control

- Status: Accepted
- Date: 2026-10-14
- Relates to: ADR 0004 (auth was deferred), ADR 0005 (file-system persistence)

## Context

Documents were reachable by anyone who knew (or guessed) a document id: there was
no identity and no access control. The template-upload feature required deciding how
sharing should work. The chosen model is **full accounts with sign-in**, not
anonymous capability links, so that membership can be revoked and attributed.

The deployment target has no Docker and no external database (ADR 0004/0005), so
accounts and ACLs must persist on the file system alongside document snapshots.

## Decision

### Identity

- Users register/log in with **email + password**. Passwords are hashed with
  `scrypt` (N=16384, r=8, p=1) and stored as
  `scrypt$N$r$p$saltB64$hashB64` (`packages/backend/src/auth/password.ts`).
- Sessions are **stateless HMAC-SHA256 tokens** (base64url payload `sub/iat/exp`),
  signed with `AUTH_SECRET` and valid for `AUTH_TOKEN_TTL_MS` (default 30 days)
  (`packages/backend/src/auth/token.ts`). When `AUTH_SECRET` is unset the server
  uses an ephemeral per-process secret and warns; sessions do not survive restart.
- Auth endpoints: `POST /auth/register`, `POST /auth/login`, `GET /auth/me`.
  Login always runs the hash comparison (dummy hash for unknown emails) to avoid
  timing-based account enumeration.

### Access model

- Per-document **roles**: `view` < `comment` < `edit`, plus the implicit `owner`.
  Ordering lives in `DOCUMENT_ROLE_RANK` / `roleAtLeast` in
  `@collabwrite/shared`.
- A **document registry** (`packages/backend/src/store/document-registry.ts`)
  stores owner, members, and share links on the file system next to the user store.
- `GET /documents/:id/access` resolves the caller's role. Passing `?share=<token>`
  accepts a share link by adding the caller as a member at the link's role, then
  grants that role. This is the mechanism a shared URL uses to join.
- Management (add/remove members, create/delete links, rename) is **owner-only**;
  renaming a document body requires `edit`.

### Enforcement

- **HTTP**: every `/documents` route requires a Bearer token; role checks gate
  each operation (`packages/backend/src/routes/documents.ts`).
- **Real-time edits (the security boundary)**: the Hocuspocus `onAuthenticate`
  hook resolves the token to a role and sets `connectionConfig.readOnly = true`
  for `view`. Hocuspocus then refuses to apply `SyncStep2`/`Update` messages from
  read-only connections server-side — this is the authoritative write block, not a
  client-side guard. Unknown documents reject with `permission-denied`.
- **Comments** are tagged with the author name and gated in the UI: `view` users
  can read but not post/resolve/delete. Comment moderation is not server-enforced
  (comments live inside the Yjs document, which `comment` users may edit).

### Migration of pre-existing documents

Opening an unregistered id as an authenticated user claims it (the first user to
open it becomes owner via `POST /documents { id }`), preserving hard-coded links
such as `?doc=demo`.

## Consequences

- Sharing is revocable and attributable; there are no bearer-URLs that silently
  grant access without an account.
- Tokens cannot be revoked before expiry (no server-side session table). Acceptable
  for self-hosting; a revocation list can be added later.
- ACL data is single-node file storage, consistent with ADR 0005.
- The `comment` role is advisory in the UI; only `view` is hard-enforced. Stronger
  comment enforcement would require moving comments out of the shared document.
