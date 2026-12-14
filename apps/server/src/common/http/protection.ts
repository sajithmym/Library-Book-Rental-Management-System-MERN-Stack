import { ERROR_CODES } from '@library/shared';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from './errors.js';

import { HTTP } from '../../config/settings.js';

const safeMethods = new Set<string>(HTTP.readOnlyMethods);

export function requireOrigin(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (
      !safeMethods.has(req.method) &&
      req.get(HTTP.headers.origin) !== origin
    ) {
      throw new AppError(ERROR_CODES.originNotAllowed);
    }
    next();
  };
}

export function requestLimit({
  limit,
  windowMs,
}: {
  limit: number;
  windowMs: number;
}): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: HTTP.rateLimitHeaders,
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(ERROR_CODES.rateLimited)),
  });
}
