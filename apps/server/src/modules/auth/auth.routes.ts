import { ERROR_CODES, ROLES } from '@library/shared';
import type { UserDto } from '@library/shared';
import { Router } from 'express';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { AppError } from '../../common/http/errors.js';
import { requestLimit } from '../../common/http/protection.js';
import { sendSuccess } from '../../common/http/respond.js';
import { validate } from '../../common/http/validate.js';
import { SESSION_COOKIE } from '../../config/settings.js';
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
    res.locals.auth = await readSession(cookies[SESSION_COOKIE], settings);
    res.setHeader('Cache-Control', 'no-store');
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
    httpOnly: true,
    secure: settings.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
  const credentialsLimit = requestLimit(20, 15 * 60_000);

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.post('/register', credentialsLimit, async (req, res) => {
    const user = await register(validate(registerSchema, req.body), settings);
    res.cookie(SESSION_COOKIE, signSession(user, settings), {
      ...cookie,
      maxAge: settings.JWT_TTL_SECONDS * 1000,
    });
    sendSuccess(res, user, 201);
  });
  router.post('/login', credentialsLimit, async (req, res) => {
    const user = await login(validate(loginSchema, req.body), settings);
    res.cookie(SESSION_COOKIE, signSession(user, settings), {
      ...cookie,
      maxAge: settings.JWT_TTL_SECONDS * 1000,
    });
    sendSuccess(res, user);
  });
  router.get('/me', requireAuth(settings), (_req, res) =>
    sendSuccess(res, authenticatedUser(res)),
  );
  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, cookie);
    sendSuccess(res, { loggedOut: true });
  });
  return router;
}
