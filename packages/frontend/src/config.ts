export interface AppConfig {
  apiUrl: string;
  collabUrl: string;
}

export interface AppConfigSources {
  apiUrl?: string;
  collabUrl?: string;
  production: boolean;
  origin: string;
}

/**
 * Resolves API/WebSocket URLs for the app.
 *
 * In development the Vite dev server and the backend run on different ports.
 * Production builds served by the backend itself (e.g. a single-service Render
 * deployment) default to the page origin, so no build-time URL configuration
 * is required. Explicit `VITE_API_URL`, `VITE_COLLAB_URL`, or `VITE_WS_URL`
 * variables always win.
 */
export function resolveAppConfig({ apiUrl, collabUrl, production, origin }: AppConfigSources): AppConfig {
  const fallbackApi = production ? origin : 'http://localhost:3001';
  const fallbackCollab = production ? origin.replace(/^http/, 'ws') : 'ws://localhost:1234';
  return {
    apiUrl: apiUrl ?? fallbackApi,
    collabUrl: collabUrl ?? fallbackCollab,
  };
}

export function getAppConfig(): AppConfig {
  return resolveAppConfig({
    apiUrl: import.meta.env.VITE_API_URL,
    collabUrl: import.meta.env.VITE_COLLAB_URL ?? import.meta.env.VITE_WS_URL,
    production: import.meta.env.PROD,
    origin: typeof window === 'undefined' ? '' : window.location.origin,
  });
}
