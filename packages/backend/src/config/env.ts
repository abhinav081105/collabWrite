import { z } from 'zod';
import { loadEnvFile } from './env-file.js';

loadEnvFile();

const booleanFromString = z
  .string()
  .default('false')
  .transform((value) => value === 'true' || value === '1');

const booleanTrueByDefault = z
  .string()
  .default('true')
  .transform((value) => value === 'true' || value === '1');

const AiProviderSchema = z.enum(['openrouter', 'nvidia']);
export type AiProvider = z.infer<typeof AiProviderSchema>;

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  COLLAB_PORT: z.coerce.number().int().positive().default(1234),
  /**
   * Run the API and the collaboration WebSocket server on `PORT`. Required on
   * platforms that expose only one public port, such as Render.
   */
  COLLAB_ON_API_PORT: booleanFromString,
  /** Serve the built frontend from the API server (single-service deploy). */
  SERVE_FRONTEND: booleanFromString,
  FRONTEND_DIST_DIR: z.string().min(1).default('packages/frontend/dist'),
  COLLAB_DATA_DIR: z.string().min(1).default('.collabwrite-data'),
  /**
   * Optional Upstash Redis REST credentials. When both are set, users,
   * documents, comments, and collaboration snapshots are persisted remotely so
   * they survive restarts/redeploys on hosts with ephemeral filesystems.
   */
  // Kept as plain strings here so a misplaced/invalid value falls back to local
  // storage with a warning instead of crashing the server at startup.
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  AI_ENABLED: booleanFromString,

  AUTH_SECRET: z.string().min(16).optional(),
  AUTH_TOKEN_TTL_MS: z.coerce.number().int().positive().default(1000 * 60 * 60 * 24 * 30),
  PASSWORD_RESET_TTL_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(1000 * 60 * 30),
  /** Public base URL used in emails (e.g. https://collabwrite.onrender.com). */
  APP_URL: z.string().optional(),

  /**
   * Outgoing mail for password resets. Works with Gmail using an App Password
   * (GMAIL_USER / GMAIL_APP_PASSWORD) or any SMTP provider (SMTP_*).
   */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  GMAIL_USER: z.string().optional(),
  GMAIL_APP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().optional(),

  AI_PROVIDER: AiProviderSchema.default('openrouter'),
  AI_PROVIDER_RESEARCH: AiProviderSchema.optional(),
  AI_PROVIDER_WRITING: AiProviderSchema.optional(),
  AI_PROVIDER_QUICK_EDIT: AiProviderSchema.optional(),
  AI_PROVIDER_NOTE: AiProviderSchema.optional(),
  AI_PROVIDER_VOICE: AiProviderSchema.optional(),

  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  // OpenRouter's free model catalog changes often; these defaults were verified
  // against the live streaming API for all four roles. Override via environment
  // when a different model or paid key is available.
  AI_MODEL_RESEARCH: z.string().min(1).default('nvidia/nemotron-3.5-super-vl:free'),
  AI_MODEL_WRITING: z.string().min(1).default('nvidia/nemotron-3.5-super-vl:free'),
  // Quick edits, inline suggestions, and ghost completions use the faster model.
  AI_MODEL_QUICK_EDIT: z.string().min(1).default('nvidia/nemotron-3.5-lightning:free'),
  AI_MODEL_NOTE: z.string().min(1).default('nvidia/nemotron-3.5-super-vl:free'),
  AI_MODEL_VOICE: z
    .string()
    .min(1)
    .default('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'),
  AI_MODEL_RESEARCH_FALLBACK: z.string().min(1).default('nvidia/nemotron-3.5-lightning:free'),
  AI_MODEL_WRITING_FALLBACK: z.string().min(1).default('nvidia/nemotron-3.5-lightning:free'),
  AI_MODEL_QUICK_EDIT_FALLBACK: z.string().min(1).default('nvidia/nemotron-3.5-lightning:free'),
  AI_MODEL_NOTE_FALLBACK: z.string().min(1).default('nvidia/nemotron-3.5-lightning:free'),
  AI_MODEL_VOICE_FALLBACK: z.string().min(1).default('nvidia/nemotron-3.5-lightning:free'),

  AI_KEY_RESEARCH: z.string().optional(),
  AI_KEY_WRITING: z.string().optional(),
  AI_KEY_QUICK_EDIT: z.string().optional(),
  AI_KEY_NOTE: z.string().optional(),
  AI_KEY_VOICE: z.string().optional(),
  AI_KEY_VOICE_FALLBACK: z.string().optional(),
  AI_KEY_RESEARCH_FALLBACK: z.string().optional(),
  AI_KEY_WRITING_FALLBACK: z.string().optional(),
  AI_KEY_QUICK_EDIT_FALLBACK: z.string().optional(),
  AI_KEY_NOTE_FALLBACK: z.string().optional(),

  NVIDIA_BASE_URL: z.string().url().default('https://integrate.api.nvidia.com/v1'),
  AI_MODEL_NVIDIA: z.string().min(1).default('nvidia/nemotron-3.5-super-vl-120b-a12b'),
  AI_KEY_NVIDIA: z.string().optional(),
  AI_NVIDIA_THINKING: booleanTrueByDefault,
  AI_NVIDIA_MAX_TOKENS: z.coerce.number().int().positive().default(16384),
  AI_NVIDIA_TEMPERATURE: z.coerce.number().min(0).max(2).default(1),
  AI_NVIDIA_TOP_P: z.coerce.number().min(0).max(1).default(0.95),
  AI_NVIDIA_SEED: z.coerce.number().int().default(42),

  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),
  AI_RETRY_BASE_MS: z.coerce.number().int().positive().default(500),
  AI_RETRY_MAX_MS: z.coerce.number().int().positive().default(8000),
  AI_RETRY_AFTER_CAP_MS: z.coerce.number().int().positive().default(30000),
  /** Per-attempt cap so a stalled upstream model cannot hang a request for minutes. */
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
});

export type Env = z.infer<typeof EnvSchema>;

/**
 * Hosting dashboards often pass unset secrets as empty strings (for example a
 * `sync: false` blueprint variable left blank). Treat blank values as unset so
 * defaults apply and optional variables do not fail validation at startup.
 */
function sanitizeSource(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed.length > 0) cleaned[key] = trimmed;
  }
  return cleaned;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return EnvSchema.parse(sanitizeSource(source));
}

export const env = loadEnv();

export const authConfig = {
  secret: env.AUTH_SECRET,
  tokenTtlMs: env.AUTH_TOKEN_TTL_MS,
} as const;

export interface AiModelConfig {
  id: string;
  apiKey?: string;
  /** Optional model used for eligible transient failures. */
  fallback?: { id: string; apiKey?: string };
}

export interface AiNvidiaConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
  thinking: boolean;
  maxTokens: number;
  temperature: number;
  topP: number;
  seed: number;
}

export interface AiRetrySettings {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  retryAfterCapMs: number;
}

/**
 * Resolved AI configuration. Keys are read from the server environment only and
 * are never exposed to the client. See
 * docs/decisions/0003-ai-optional-approval-gated.md and
 * docs/decisions/0010-multiple-ai-providers.md.
 */
export function resolveAiConfig(env: Env) {
  return {
    // AI is always on in the app; AI_ENABLED is still parsed for compatibility.
    enabled: true,
    baseUrl: env.OPENROUTER_BASE_URL,
    providers: {
      research: env.AI_PROVIDER_RESEARCH ?? env.AI_PROVIDER,
      writing: env.AI_PROVIDER_WRITING ?? env.AI_PROVIDER,
      'quick-edit': env.AI_PROVIDER_QUICK_EDIT ?? env.AI_PROVIDER,
      note: env.AI_PROVIDER_NOTE ?? env.AI_PROVIDER,
      voice: env.AI_PROVIDER_VOICE ?? env.AI_PROVIDER,
    } satisfies Record<string, AiProvider>,
    nvidia: {
      baseUrl: env.NVIDIA_BASE_URL,
      model: env.AI_MODEL_NVIDIA,
      apiKey: env.AI_KEY_NVIDIA,
      thinking: env.AI_NVIDIA_THINKING,
      maxTokens: env.AI_NVIDIA_MAX_TOKENS,
      temperature: env.AI_NVIDIA_TEMPERATURE,
      topP: env.AI_NVIDIA_TOP_P,
      seed: env.AI_NVIDIA_SEED,
    } satisfies AiNvidiaConfig,
    models: {
      research: {
        id: env.AI_MODEL_RESEARCH,
        apiKey: env.AI_KEY_RESEARCH ?? env.AI_KEY_WRITING,
        fallback: {
          id: env.AI_MODEL_RESEARCH_FALLBACK,
          apiKey: env.AI_KEY_RESEARCH_FALLBACK ?? env.AI_KEY_RESEARCH ?? env.AI_KEY_WRITING,
        },
      },
      writing: {
        id: env.AI_MODEL_WRITING,
        apiKey: env.AI_KEY_WRITING,
        fallback: {
          id: env.AI_MODEL_WRITING_FALLBACK,
          apiKey: env.AI_KEY_WRITING_FALLBACK ?? env.AI_KEY_WRITING,
        },
      },
      'quick-edit': {
        id: env.AI_MODEL_QUICK_EDIT,
        apiKey: env.AI_KEY_QUICK_EDIT ?? env.AI_KEY_WRITING,
        fallback: {
          id: env.AI_MODEL_QUICK_EDIT_FALLBACK,
          apiKey: env.AI_KEY_QUICK_EDIT_FALLBACK ?? env.AI_KEY_QUICK_EDIT ?? env.AI_KEY_WRITING,
        },
      },
      note: {
        id: env.AI_MODEL_NOTE,
        apiKey: env.AI_KEY_NOTE ?? env.AI_KEY_WRITING,
        fallback: {
          id: env.AI_MODEL_NOTE_FALLBACK,
          apiKey: env.AI_KEY_NOTE_FALLBACK ?? env.AI_KEY_NOTE ?? env.AI_KEY_WRITING,
        },
      },
      voice: {
        id: env.AI_MODEL_VOICE,
        apiKey: env.AI_KEY_VOICE ?? env.AI_KEY_WRITING,
        fallback: {
          id: env.AI_MODEL_VOICE_FALLBACK,
          apiKey: env.AI_KEY_VOICE_FALLBACK ?? env.AI_KEY_VOICE ?? env.AI_KEY_WRITING,
        },
      },
    } satisfies Record<string, AiModelConfig>,
    retry: {
      maxRetries: env.AI_MAX_RETRIES,
      baseDelayMs: env.AI_RETRY_BASE_MS,
      maxDelayMs: env.AI_RETRY_MAX_MS,
      retryAfterCapMs: env.AI_RETRY_AFTER_CAP_MS,
    } satisfies AiRetrySettings,
    requestTimeoutMs: env.AI_REQUEST_TIMEOUT_MS,
  } as const;
}

/** Resolved AI configuration for the running server process. */
export const aiConfig = resolveAiConfig(env);
