import { z } from 'zod';

export const AiRoleSchema = z.enum(['research', 'writing', 'quick-edit']);
export type AiRole = z.infer<typeof AiRoleSchema>;

export const ModelConfigSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: AiRoleSchema,
});
export type ModelConfig = z.infer<typeof ModelConfigSchema>;

/**
 * Model IDs and free-tier availability are configurable and must be verified
 * at runtime. Values here are defaults/placeholders only and are never used in
 * control flow.
 */
export const DEFAULT_MODELS: Record<AiRole, ModelConfig> = {
  research: {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    label: 'Nemotron 3 Ultra (research)',
    role: 'research',
  },
  writing: {
    id: 'google/gemma-4-31b-it:free',
    label: 'Gemma 4 31B (writing)',
    role: 'writing',
  },
  'quick-edit': {
    id: 'google/gemma-4-26b-a4b-it:free',
    label: 'Gemma 4 26B A4B (quick edit)',
    role: 'quick-edit',
  },
};
