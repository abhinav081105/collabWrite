import { describe, expect, it } from 'vitest';
import type { AiChatRole } from '@collabwrite/shared';
import { loadEnv, resolveAiConfig } from '../src/config/env.js';

describe('AI environment configuration', () => {
  it('uses AI_KEY_WRITING as the shared key for every role when role keys are unset', () => {
    const config = resolveAiConfig(loadEnv({ AI_KEY_WRITING: 'shared-key' }));
    const roles: AiChatRole[] = ['research', 'writing', 'quick-edit', 'note', 'voice'];
    for (const role of roles) {
      expect(config.models[role].apiKey).toBe('shared-key');
      expect(config.models[role].fallback?.apiKey).toBe('shared-key');
    }
  });

  it('prefers explicit per-role keys over the shared key', () => {
    const config = resolveAiConfig(
      loadEnv({ AI_KEY_WRITING: 'shared-key', AI_KEY_VOICE: 'voice-key' }),
    );
    expect(config.models.writing.apiKey).toBe('shared-key');
    expect(config.models.voice.apiKey).toBe('voice-key');
  });
});
