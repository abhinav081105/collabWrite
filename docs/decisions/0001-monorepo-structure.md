# 0001 — Monorepo with npm workspaces

- Status: Accepted
- Date: 2026-10-14

## Context

CollabWrite has a React frontend, a Node backend, and a real-time collaboration
server. All three share concepts (document shape, AI proposal shape, API
contracts). We need one repository with a single source of truth for shared
types, without paying for extra tooling.

## Decision

Use a single repository laid out as an npm-workspaces monorepo:

```
packages/shared    @collabwrite/shared     zero-runtime-dep types + Zod schemas
packages/backend   @collabwrite/backend    Express + Hocuspocus
packages/frontend  @collabwrite/frontend   React + Vite + Tiptap + Yjs
```

`packages/shared` is compiled to `dist/` with `tsc` and consumed through its
`package.json` `exports` map. It is a **CommonJS/ESM-neutral ESM package** built
with `NodeNext`, so both the bundler (Vite) and Node (backend) can import it.

We chose npm workspaces over pnpm/yarn because npm ships with the target Node
runtime and keeps the ₹0 / zero-extra-tooling constraint. (`corepack` remains an
option if pnpm is wanted later.)

## Consequences

- One `npm install`, one lockfile, atomic cross-package changes.
- `shared` must be built before `backend`/`frontend` typecheck or run. The root
  `predev` and `build` scripts enforce that ordering.
- If the monorepo grows, revisit Turborepo/Nx for caching — but that is not
  needed at this scale.
