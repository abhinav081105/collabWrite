export interface JsonStorage {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
}

export interface UpstashStorageConfig {
  url: string;
  token: string;
  prefix?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_PREFIX = 'collabwrite:';
const DEFAULT_TIMEOUT_MS = 10000;

interface UpstashResponse {
  result?: unknown;
  error?: string;
}

/**
 * Minimal Upstash Redis REST client used as a durable, free-tier persistence
 * layer for deployments (such as Render's free plan) whose local filesystem is
 * ephemeral. Values are stored as strings under a namespace prefix.
 */
export function createUpstashStorage(config: UpstashStorageConfig): JsonStorage {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  const prefix = config.prefix ?? DEFAULT_PREFIX;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const endpoint = config.url.replace(/\/+$/, '');

  async function command(args: string[]): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(args),
          signal: controller.signal,
        });
      } catch (error) {
        throw new Error(
          `Storage request failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (!response.ok) {
        throw new Error(`Storage request failed with status ${response.status}`);
      }
      let payload: UpstashResponse;
      try {
        payload = (await response.json()) as UpstashResponse;
      } catch {
        throw new Error('Storage returned an invalid response');
      }
      if (payload.error) throw new Error(`Storage error: ${payload.error}`);
      return payload.result;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async read(key) {
      const result = await command(['GET', `${prefix}${key}`]);
      return typeof result === 'string' ? result : null;
    },

    async write(key, value) {
      const result = await command(['SET', `${prefix}${key}`, value]);
      if (result !== 'OK') throw new Error('Storage write was not acknowledged');
    },
  };
}

export function createStorageFromEnv(env: {
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}): JsonStorage | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url && !token) return null;
  if (!url || !token) {
    console.warn(
      '[storage] Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required; using local files.',
    );
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    console.warn('[storage] UPSTASH_REDIS_REST_URL is not a valid URL; using local files.');
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    console.warn(
      '[storage] UPSTASH_REDIS_REST_URL must be the https:// REST URL from Upstash; using local files.',
    );
    return null;
  }
  return createUpstashStorage({ url, token });
}
