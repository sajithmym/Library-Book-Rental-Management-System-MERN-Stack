import { ERROR_CODES } from '@library/shared';
import type { RequestHandler, Request, Response } from 'express';
import {
  rateLimit,
  ipKeyGenerator,
  type RateLimitInfo,
} from 'express-rate-limit';
import { AppError } from './errors.js';
import {
  API_ROUTES,
  HTTP,
  MILLISECONDS,
  SERVER,
} from '../../config/settings.js';

const safeMethods = new Set<string>(HTTP.readOnlyMethods);

export function requireOrigin(origin: string): RequestHandler {
  return (req, _res, next) => {
    const site = req.get('Sec-Fetch-Site');
    if (
      !safeMethods.has(req.method) &&
      (req.get(HTTP.headers.origin) !== origin ||
        (site && site !== 'same-origin'))
    ) {
      throw new AppError(ERROR_CODES.originNotAllowed);
    }
    next();
  };
}

export function requestLimit(
  policy: keyof typeof SERVER.rateLimits,
  keyGenerator?: (req: Request, res: Response) => string,
): RequestHandler {
  return rateLimit({
    ...SERVER.rateLimits[policy],
    identifier: policy,
    // Never include account-derived partition keys in response headers.
    standardHeaders: keyGenerator ? false : HTTP.rateLimitHeaders,
    legacyHeaders: false,
    // The API has no trusted proxy configuration. Ignore forwarded addresses.
    keyGenerator:
      keyGenerator ??
      ((req) =>
        ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown')),
    handler: (req: Request & { rateLimit?: RateLimitInfo }, res, next) => {
      const reset = req.rateLimit?.resetTime;
      if (reset)
        res.setHeader(
          HTTP.headers.retryAfter,
          Math.max(
            1,
            Math.ceil((reset.getTime() - Date.now()) / MILLISECONDS.second),
          ),
        );
      next(new AppError(ERROR_CODES.rateLimited));
    },
  });
}

export const noQuery: RequestHandler = (req, _res, next) => {
  if (Object.keys(req.query).length) throw new AppError(ERROR_CODES.validation);
  next();
};

export const noBody: RequestHandler = (req, _res, next) => {
  if (
    req.headers['transfer-encoding'] ||
    Number(req.headers['content-length']) > 0
  )
    throw new AppError(ERROR_CODES.badRequest);
  next();
};

export const checkRequest: RequestHandler = (req, res, next) => {
  const query = req.url.indexOf('?');
  if (
    query >= 0 &&
    Buffer.byteLength(req.url.slice(query)) > HTTP.maxQueryBytes
  )
    throw new AppError(ERROR_CODES.badRequest);
  if (safeMethods.has(req.method) || req.method === 'DELETE') {
    noBody(req, res, next);
    return;
  }
  if (
    (req.headers['transfer-encoding'] ||
      Number(req.headers['content-length']) > 0) &&
    !req.is(HTTP.content.json) &&
    !(
      res.locals.apiResource === API_ROUTES.books &&
      req.is(HTTP.content.multipart)
    )
  ) {
    throw new AppError(ERROR_CODES.unsupportedMediaType);
  }
  next();
};
