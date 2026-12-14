import { ERROR_CODES, ROLES } from '@library/shared';
import type { UserDto } from '@library/shared';
import { Router } from 'express';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { AppError } from '../../common/http/errors.js';
import { noBody, noQuery, requestLimit } from '../../common/http/protection.js';
import { sendSuccess } from '../../common/http/respond.js';
import { validate } from '../../common/http/validate.js';
import { API_ROUTES, AUTH, HTTP, MILLISECONDS } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { login, register } from './auth.service.js';
import { emailSchema, loginSchema } from '@library/shared/validation';
import { registerSchema } from './auth.schema.js';
import { readSession, revokeSession } from './session.service.js';
import { pseudonym } from '../../config/logger.js';

declare module 'express-serve-static-core' {
  interface Locals {
    auth?: UserDto;
  }
}

export function authenticatedUser(response: Response): UserDto {
  if (!response.locals.auth) throw new AppError(ERROR_CODES.authRequired);
  return response.locals.auth;
}

export function requireAuth(settings: Settings): RequestHandler {
  return async (req, res, next) => {
    const cookies: Record<string, unknown> = req.cookies;
    res.locals.auth = await readSession(cookies[AUTH.cookie], settings);
    res.setHeader(HTTP.headers.cacheControl, HTTP.cache.noStore);
    next();
  };
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (authenticatedUser(res).role !== ROLES.admin)
    throw new AppError(ERROR_CODES.forbidden);
  next();
};

export function authRoutes(settings: Settings) {
  const router = Router();
  const cookie: CookieOptions = {
    ...AUTH.cookieOptions,
    secure: settings.NODE_ENV === 'production',
  };
  const byAccount = requestLimit(
    'account',
    (_req, res) => res.locals.account ?? '',
  );
  const accountLimit: RequestHandler = (req, res, next) => {
    const parsed = emailSchema.safeParse(req.body?.email);
    if (!parsed.success) {
      next();
      return;
    }
    res.locals.account = pseudonym(parsed.data);
    byAccount(req, res, next);
  };
  const guards = [
    requestLimit('credentials'),
    requestLimit('authGlobal', () => 'all'),
    accountLimit,
  ];
  let active = 0;
  async function authenticate(
    res: Response,
    action: () => ReturnType<typeof login>,
    status: number,
  ) {
    if (active >= AUTH.maxConcurrentHashes) {
      res.setHeader(HTTP.headers.retryAfter, HTTP.retryAfterSeconds);
      throw new AppError(ERROR_CODES.rateLimited);
    }
    active++;
    try {
      const { user, token } = await action();
      res.locals.auth = user;
      res.cookie(AUTH.cookie, token, {
        ...cookie,
        maxAge: settings.JWT_TTL_SECONDS * MILLISECONDS.second,
      });
      sendSuccess(res, user, status);
    } finally {
      active--;
    }
  }
  router.use(noQuery, (_req, res, next) => {
    res.setHeader(HTTP.headers.cacheControl, HTTP.cache.noStore);
    next();
  });
  router.post(API_ROUTES.register, ...guards, (req, res) =>
    authenticate(
      res,
      () => register(validate(registerSchema, req.body), settings),
      HTTP.created,
    ),
  );
  router.post(API_ROUTES.login, ...guards, (req, res) =>
    authenticate(
      res,
      () => login(validate(loginSchema, req.body), settings),
      HTTP.ok,
    ),
  );
  router.get(API_ROUTES.session, requireAuth(settings), (_req, res) =>
    sendSuccess(res, authenticatedUser(res)),
  );
  router.post(API_ROUTES.logout, noBody, async (req, res) => {
    res.locals.actorId = await revokeSession(
      req.cookies[AUTH.cookie],
      settings,
    );
    res.clearCookie(AUTH.cookie, cookie);
    sendSuccess(res, { loggedOut: true });
  });
  return router;
}
