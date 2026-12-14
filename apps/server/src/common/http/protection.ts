import { ERROR_CODES } from '@library/shared';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function requireOrigin(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (!SAFE_METHODS.has(req.method) && req.get('origin') !== origin) {
      throw new AppError(ERROR_CODES.originNotAllowed);
    }
    next();
  };
}

export function requestLimit(limit: number, windowMs = 60_000): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(ERROR_CODES.rateLimited)),
  });
}
