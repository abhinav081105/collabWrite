import { useEffect, useState } from 'react';
import { HealthResponseSchema, type HealthResponse } from '@collabwrite/shared';

export function useHealth(apiUrl: string): HealthResponse | null {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let active = true;

    fetch(`${apiUrl}/health`)
      .then((response) => response.json())
      .then((body: unknown) => {
        const parsed = HealthResponseSchema.safeParse(body);
        if (active && parsed.success) setHealth(parsed.data);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [apiUrl]);

  return health;
}
