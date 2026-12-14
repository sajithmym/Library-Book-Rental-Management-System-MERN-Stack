import { noQuery } from '../../common/http/protection.js';
import { ERROR_CODES, HEALTH_PATH } from '@library/shared';
import type { HealthDto } from '@library/shared';
import { Router } from 'express';
import { HTTP } from '../../config/settings.js';
import { AppError } from '../../common/http/errors.js';
import { sendSuccess } from '../../common/http/respond.js';

export function createHealthRouter(
  checkReadiness: () => Promise<void>,
): Router {
  const router = Router();

  router.get(HEALTH_PATH, noQuery, async (_request, response) => {
    response.setHeader(HTTP.headers.cacheControl, HTTP.cache.noStore);

    try {
      await checkReadiness();
    } catch (error) {
      throw new AppError(ERROR_CODES.serviceUnavailable, undefined, {
        cause: error,
      });
    }

    sendSuccess<HealthDto>(response, { status: 'ready' });
  });

  return router;
}
