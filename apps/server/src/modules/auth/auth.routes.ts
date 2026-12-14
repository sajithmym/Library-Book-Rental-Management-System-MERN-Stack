import { ERROR_CODES, ROLES } from '@library/shared';
import type { UserDto } from '@library/shared';
import { Router } from 'express';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { AppError } from '../../common/http/errors.js';
import { requestLimit } from '../../common/http/protection.js';
import { sendSuccess } from '../../common/http/respond.js';
import { validate } from '../../common/http/validate.js';
import {
  API_ROUTES,
  AUTH,
  HTTP,
  MILLISECONDS,
  SERVER,
} from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import {
  login,
  loginSchema,
  readSession,
  register,
  registerSchema,
  signSession,
} from './auth.service.js';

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
  const credentialsLimit = requestLimit(SERVER.rateLimits.credentials);

  router.use((_req, res, next) => {
    res.setHeader(HTTP.headers.cacheControl, HTTP.cache.noStore);
    next();
  });
  router.post(API_ROUTES.register, credentialsLimit, async (req, res) => {
    const user = await register(validate(registerSchema, req.body), settings);
    res.cookie(AUTH.cookie, signSession(user, settings), {
      ...cookie,
      maxAge: settings.JWT_TTL_SECONDS * MILLISECONDS.second,
    });
    sendSuccess(res, user, HTTP.created);
  });
  router.post(API_ROUTES.login, credentialsLimit, async (req, res) => {
    const user = await login(validate(loginSchema, req.body), settings);
    res.cookie(AUTH.cookie, signSession(user, settings), {
      ...cookie,
      maxAge: settings.JWT_TTL_SECONDS * MILLISECONDS.second,
    });
    sendSuccess(res, user);
  });
  router.get(API_ROUTES.session, requireAuth(settings), (_req, res) =>
    sendSuccess(res, authenticatedUser(res)),
  );
  router.post(API_ROUTES.logout, (_req, res) => {
    res.clearCookie(AUTH.cookie, cookie);
    sendSuccess(res, { loggedOut: true });
  });
  return router;
}
