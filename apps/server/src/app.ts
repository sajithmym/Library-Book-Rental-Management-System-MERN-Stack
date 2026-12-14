import { auditRequest } from './common/http/audit.js';
import { API_BASE_PATH, HEALTH_PATH } from '@library/shared';
import express from 'express';
import type { Express, RequestHandler } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import {
  checkRequest,
  requestLimit,
  requireOrigin,
} from './common/http/protection.js';
import { API_ROUTES, HTTP, loadSettings } from './config/settings.js';
import type { Settings } from './config/settings.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { bookRoutes } from './modules/books/book.routes.js';
import { cartRoutes } from './modules/cart/cart.routes.js';
import { orderRoutes } from './modules/orders/order.routes.js';
import { handleError, notFound } from './common/http/errors.js';
import { createHealthRouter } from './modules/health/health.routes.js';

export function createApp(
  checkReadiness: () => Promise<void>,
  settings: Settings = loadSettings(),
): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  app.use(auditRequest);
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(
    requestLimit('global', () => 'all'),
    requestLimit('ip'),
  );

  const markResource =
    (resource: string): RequestHandler =>
    (_req, res, next) => {
      res.locals.apiResource = resource;
      next();
    };
  const origin = requireOrigin(settings.APP_ORIGIN);
  const api = express.Router();
  api.use(HEALTH_PATH, markResource(HEALTH_PATH));
  for (const resource of [
    API_ROUTES.auth,
    API_ROUTES.books,
    API_ROUTES.cart,
    API_ROUTES.orders,
  ]) {
    api.use(resource, markResource(resource));
  }
  // Reject untrusted writes before parsing a body or reading session cookies.
  api.use(
    origin,
    checkRequest,
    express.json({ limit: HTTP.jsonBodyLimit, inflate: false }),
    cookieParser(),
  );
  api.use(createHealthRouter(checkReadiness));
  api.use(API_ROUTES.auth, authRoutes(settings));
  api.use(API_ROUTES.books, bookRoutes(settings));
  api.use(API_ROUTES.cart, cartRoutes(settings));
  api.use(API_ROUTES.orders, orderRoutes(settings));
  app.use(API_BASE_PATH, api);
  app.use(notFound);
  app.use(handleError);

  return app;
}
