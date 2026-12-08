import { Router } from 'express';
import type { HealthResponse, ServiceFeatures } from '@collabwrite/shared';

const SERVICE_VERSION = '0.0.0';

export function createHealthRouter(features: ServiceFeatures): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      service: 'collabwrite-backend',
      version: SERVICE_VERSION,
      time: new Date().toISOString(),
      features,
    };
    res.json(body);
  });

  return router;
}
