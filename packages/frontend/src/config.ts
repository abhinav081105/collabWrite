export interface AppConfig {
  apiUrl: string;
  collabUrl: string;
}

export interface AppConfigSources {
  apiUrl?: string;
  collabUrl?: string;
  production: boolean;
  origin: string;
  /** Current page hostname, when running in a browser. */
  hostname?: string;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalHostname(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname) || hostname.endsWith('.localhost');
}

/**
 * Resolves API/WebSocket URLs for the app.
 *
 * In development the Vite dev server and the backend run on different ports.
 * Hosted deployments (e.g. a single-service Render setup) are served by the
 * backend itself, so they default to the page origin and need no URL
 * configuration.
 *
 * The hosted/local decision is based on the page hostname rather than the
 * build-time `PROD` flag: a bundler run with `NODE_ENV` unset (or set to
 * `development`) would otherwise compile the deployed app to call
 * `http://localhost:3001`, which fails on every device except the one running
 * the server. Explicit `VITE_API_URL`, `VITE_COLLAB_URL`, or `VITE_WS_URL`
 * variables always win.
 */
export function resolveAppConfig({
  apiUrl,
  collabUrl,
  production,
  origin,
  hostname,
}: AppConfigSources): AppConfig {
  const local = hostname === undefined ? !production : isLocalHostname(hostname);
  const fallbackApi = local ? 'http://localhost:3001' : origin;
  const fallbackCollab = local ? 'ws://localhost:1234' : origin.replace(/^http/, 'ws');
  return {
    apiUrl: apiUrl || fallbackApi,
    collabUrl: collabUrl || fallbackCollab,
  };
}

export function getAppConfig(): AppConfig {
  return resolveAppConfig({
    apiUrl: import.meta.env.VITE_API_URL,
    collabUrl: import.meta.env.VITE_COLLAB_URL ?? import.meta.env.VITE_WS_URL,
    production: import.meta.env.PROD,
    origin: typeof window === 'undefined' ? '' : window.location.origin,
    hostname: typeof window === 'undefined' ? undefined : window.location.hostname,
  });
}
