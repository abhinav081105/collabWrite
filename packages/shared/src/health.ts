import { z } from 'zod';

export const ServiceFeaturesSchema = z.object({
  collaboration: z.boolean(),
  ai: z.boolean(),
});
export type ServiceFeatures = z.infer<typeof ServiceFeaturesSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('collabwrite-backend'),
  version: z.string(),
  time: z.string(),
  features: ServiceFeaturesSchema,
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
