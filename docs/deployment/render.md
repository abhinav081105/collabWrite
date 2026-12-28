# Deploying CollabWrite on Render

CollabWrite ships a Render Blueprint (`render.yaml` at the repo root) that runs
the whole app as **one web service**:

- `/` serves the built frontend
- `/auth`, `/documents`, `/ai`, `/health` serve the API
- WebSocket upgrades on the same port serve Yjs collaboration
- `AUTH_SECRET` is generated once by Render and kept across deploys

## 1. Push the repository

Render deploys from Git. Push this repository to GitHub, GitLab, or Bitbucket
and make sure the branch you want to deploy contains `render.yaml`.

## 2. Create the Blueprint

1. Sign in at <https://dashboard.render.com>.
2. Click **New → Blueprint**.
3. Connect the repository and select the branch.
4. Render detects `render.yaml`; click **Apply**.

The first deploy runs:

```text
npm ci --include=dev && npm run build
```

and starts:

```text
npm start -w @collabwrite/backend
```

When the deploy is live, open the service URL
(`https://<service-name>.onrender.com`).

## Free instance caveats

The Blueprint uses Render's **free** compute plan. This is fine for a demo, but
read this before putting real documents in it:

- **No persistent disk.** The filesystem is ephemeral. Accounts, documents,
  comments, and collaboration snapshots are lost whenever the service
  restarts, redeploys, or **spins down after 15 minutes of inactivity**.
- **Cold starts.** The first request after a spin-down can take about a minute.
- **Single instance only.** Free services cannot scale horizontally.

If you only want to show the app to someone, keep the tab open or have an
external uptime pinger hit `/health` every 10 minutes. That prevents idle
spin-down but does **not** protect against restarts or deploys; those still
erase data.

## Free persistent storage with Upstash Redis (recommended on free plan)

The backend supports **Upstash Redis** over its REST API as an optional durable
store, so accounts, documents, comments, and collaboration snapshots survive
Render spin-downs and redeploys without paying for a disk.

1. Create a free database at <https://upstash.com> (Redis → Create Database).
2. Open the database → **REST API** and copy the **REST URL** and **REST token**.
3. In Render → your service → **Environment**, set:

   ```text
   UPSTASH_REDIS_REST_URL=https://your-db.upstash.io
   UPSTASH_REDIS_REST_TOKEN=your-token
   ```

   (Or let the Blueprint sync prompt for them — both are declared `sync: false`
   in `render.yaml`.)
4. Deploy/restart the service. The startup log should say
   `[storage] using Upstash Redis for persistent data` and
   `[collab] persisting documents in Upstash Redis`.

Only data written after Upstash is enabled is persisted; accounts created while
the app was using ephemeral storage cannot be recovered — register once after
enabling it. Without both variables the app falls back to local files under
`COLLAB_DATA_DIR` (fine locally, ephemeral on Render free).

## Upgrade to persistent storage (recommended for real use)

A Render persistent disk requires a paid compute plan (the Starter plan is
`0.5c-512mb`, currently $7/month, plus $0.25/GB/month for the disk).

1. Change the plan in `render.yaml`:

   ```yaml
   plan: 0.5c-512mb
   ```

2. Change the data directory:

   ```yaml
   - key: COLLAB_DATA_DIR
     value: /var/data
   ```

3. Attach a disk to the service:

   ```yaml
   disk:
     name: collabwrite-data
     mountPath: /var/data
     sizeGB: 1
   ```

4. Commit and push. Render syncs the Blueprint and redeploys.

Only data under `/var/data` survives; do not point `COLLAB_DATA_DIR` anywhere
else once the disk is attached.

## Password reset emails (Gmail App Password)

The **Forgot password?** flow emails a single-use reset link (valid for 30
minutes). On Render, configure a Google account as the sender:

1. Enable **2-Step Verification** on the Google account.
2. Open **Google Account → Security → App passwords** and create one (name it
   e.g. `CollabWrite`). Copy the 16-character password (spaces are fine).
3. In Render → your service → **Environment**, set:

   ```text
   GMAIL_USER=you@gmail.com
   GMAIL_APP_PASSWORD=your-app-password
   ```

   (The Blueprint declares both with `sync: false`. Blank values are ignored.)
   Generic SMTP providers are supported with `SMTP_HOST`, `SMTP_PORT`,
   `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM`.

4. Redeploy/restart. Reset links use the request origin automatically; set
   `APP_URL=https://<your-service>.onrender.com` if you use a custom domain or
   want to force a specific origin.

If email is **not** configured in production, `POST /auth/forgot-password`
returns `503` with a clear error instead of silently failing. Locally
(`NODE_ENV` not `production`) the reset link is logged and returned in the
response so you can test the flow without SMTP.

## AI configuration

AI is always enabled in the application (there is no on/off switch or status
badge). `render.yaml` declares `AI_KEY_WRITING` and `AI_KEY_VOICE` with
`sync: false`. On Blueprint sync Render prompts for those two values;
`AI_KEY_WRITING` is the shared OpenRouter key for all roles (research, writing,
quick edit, notes) and `AI_KEY_VOICE` is optional for voice assistance (it falls
back to `AI_KEY_WRITING`).

To configure an existing service manually, use **Dashboard → your service →
Environment**:

```text
AI_PROVIDER=openrouter        # or nvidia
# OpenRouter: one key is enough; per-role overrides are optional.
AI_KEY_WRITING=sk-or-v1-...
AI_KEY_VOICE=sk-or-v1-...     # optional; defaults to AI_KEY_WRITING
# NVIDIA (if AI_PROVIDER=nvidia):
# AI_KEY_NVIDIA=nvapi-...
```

After changing environment variables, trigger **Manual Deploy → Deploy latest
commit** (no rebuild strictly needed for env-only changes, but a restart is).
`/health` always reports `features.ai: true`.

Keys are read server-side only. Never put them in `render.yaml` values or any
`VITE_*` variable.

Model IDs default to free OpenRouter models that were verified against the
live streaming `/chat/completions` API, with a fallback for each role. Render
environment variables override these defaults, so if you previously set
`AI_MODEL_*` (for example `google/gemma-4-31b-it:free` or
`nvidia/nemotron-3-ultra-550b-a55b:free`), delete those overrides or update
them to the current defaults from `.env.example`. Stale model IDs produce
`404`, `429`, or in-stream `504` errors in the AI panel.

Each attempt is capped by `AI_REQUEST_TIMEOUT_MS` (default 45 s). Provider
errors delivered inside a 200 SSE stream and empty completions are treated as
upstream failures rather than successful responses, so the request retries or
moves to the configured fallback and surfaces a coded error if all attempts
fail. To check which models are live, send a request to `POST /ai/stream` with
`{"role":"writing","messages":[{"role":"user","content":"hi"}]}`; a healthy
response ends with a `done` event containing non-empty `text` and a real
`model` name (never `"unknown"`).

## Optional: custom domain

Add the domain in **Dashboard → your service → Settings → Custom Domains**,
then create the DNS records Render shows. TLS is provisioned automatically.
No application changes are needed because the frontend uses the page origin
for API and WebSocket URLs.

## Environment variables used by the deployment

| Variable | Value | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `production` | Makes Vite emit a production bundle (React prod build, same-origin API/WebSocket URLs). |
| `COLLAB_ON_API_PORT` | `true` | Run API + collaboration WebSocket on `PORT`. |
| `SERVE_FRONTEND` | `true` | Force serving the built frontend. In production the backend serves it automatically whenever `packages/frontend/dist/index.html` exists. |
| `COLLAB_DATA_DIR` | `/tmp/collabwrite-data` (free) or `/var/data` (disk) | Where JSON stores and `.ybin` snapshots live when Upstash is not configured. |
| `UPSTASH_REDIS_REST_URL` | set in dashboard (optional) | Upstash Redis REST URL for durable storage on the free plan. |
| `UPSTASH_REDIS_REST_TOKEN` | set in dashboard (optional) | Upstash Redis REST token paired with the URL. |
| `AUTH_SECRET` | generated by Render | Signs session tokens; keeps users signed in across restarts. |
| `GMAIL_USER` | set in dashboard (optional) | Gmail address that sends password reset emails. |
| `GMAIL_APP_PASSWORD` | set in dashboard (optional) | 16-character Google App Password for `GMAIL_USER`. |
| `APP_URL` | optional | Public origin placed in reset links; auto-derived from requests when unset. |
| `AI_KEY_WRITING` | set in dashboard | Shared server-side OpenRouter key for all AI roles. |
| `AI_KEY_VOICE` | set in dashboard | Optional key for voice (Nemotron 3 Nano Omni); falls back to `AI_KEY_WRITING`. |

`PORT` is provided by Render (default `10000`). Do not hardcode it in the
application; the service reads it from the environment.

## Troubleshooting

- **"Could not reach the server" / sign-in fails on phones** — the deployed
  frontend was built with `NODE_ENV` unset or `development`, so Vite compiled
  `PROD` to `false` and the app called `http://localhost:3001`. The app now
  chooses the page origin whenever the hostname is not `localhost`, and
  `vite.config.ts` forces a production build. Make sure `NODE_ENV=production`
  is set for the service, then redeploy with **Clear build cache & deploy**.
  The built bundle should be ~1.7 MB, not ~1.9 MB.
- **`Cannot GET /` or 404 on `/`** — only `/health` and API routes respond.
  The backend is running without serving the built frontend. Check:
  1. The build command is `npm ci --include=dev && npm run build` (the root
     build compiles shared, backend, and frontend; `packages/frontend/dist/index.html`
     must exist at runtime).
  2. `NODE_ENV=production` and `SERVE_FRONTEND=true` are set on the service.
     Do **not** copy your local `.env` verbatim into Render: it contains
     `NODE_ENV=development`, `PORT=3001`, `COLLAB_PORT=1234`, and
     `COLLAB_DATA_DIR=.collabwrite-data`, all of which are wrong for Render.
     Set only the server-side keys (`AI_KEY_WRITING`, optionally `AI_KEY_VOICE`)
     in the dashboard; leave the rest to `render.yaml`.
  3. The startup log says `[api] serving the frontend from .../packages/frontend/dist`.
     If it says `frontend build not found`, the frontend build step did not run
     or failed.
- **Build runs out of memory on the free plan.** Vite plus TypeScript can be
  tight in 512 MB. Upgrade the plan to `1c-2g`, or build the frontend in a
  separate step/service.
- **WebSocket will not connect.** Confirm the URL is `wss://` in production
  (the app derives this automatically). A proxy or custom domain must allow
  WebSocket upgrades; Render does by default.
- **Everyone is signed out after a deploy.** `AUTH_SECRET` must stay stable.
  The Blueprint uses `generateValue: true`, which Render preserves. If you
  deleted and recreated the service, the secret changes.
- **Data disappeared.** On the free plan this is expected. Move to a paid
  instance with the disk configuration above.
- **Health check fails.** `GET /health` should return JSON with
  `"status":"ok"`. Check the service logs for startup errors.
- **AI says `rate_limited`, `404`, `empty_response`, or times out.** The model
  configured in the Render environment is retired, overloaded, or its free pool
  is exhausted. Remove stale `AI_MODEL_*` overrides or set them to the working
  defaults in `.env.example`, then redeploy. Verify with `POST /ai/stream`; a
  working response ends with a `done` event containing non-empty `text` and
  `model`.

## Alternative: split frontend and backend

If you prefer a Render Static Site for the frontend:

1. Deploy the backend as a web service with `COLLAB_ON_API_PORT=true` and
   `SERVE_FRONTEND=false` (set `COLLAB_DATA_DIR` to disk or `/tmp`).
2. Create a **Static Site** with build command:

   ```text
   npm ci --include=dev && npm run build -w @collabwrite/shared && npm run build -w @collabwrite/frontend
   ```

   and publish directory `packages/frontend/dist`.
3. Add build-time environment variables:

   ```text
   VITE_API_URL=https://<backend-host>
   VITE_COLLAB_URL=wss://<backend-host>
   ```

4. Add the static site origin to CORS if you ever tighten it (the backend
   currently allows all origins).
