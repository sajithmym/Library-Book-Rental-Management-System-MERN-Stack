import { ERROR_CODES, HEALTH_PATH } from '@library/shared';
import type { HealthDto } from '@library/shared';
import { Router } from 'express';
import { AppError } from '../../common/http/errors.js';
import { sendSuccess } from '../../common/http/respond.js';

export function createHealthRouter(
  checkReadiness: () => Promise<void>,
): Router {
  const router = Router();

  router.get(HEALTH_PATH, async (_request, response) => {
    response.setHeader('Cache-Control', 'no-store');

    try {
      await checkReadiness();
    } catch {
      throw new AppError(ERROR_CODES.serviceUnavailable);
    }

    sendSuccess<HealthDto>(response, { status: 'ready' });
  });

  return router;
}
