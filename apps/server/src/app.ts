import { randomUUID } from 'node:crypto';
import { API_BASE_PATH, HEALTH_PATH } from '@library/shared';
import express from 'express';
import type { Express, RequestHandler } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { requireOrigin } from './common/http/protection.js';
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

  app.use((_request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.setHeader(HTTP.headers.requestId, requestId);
    next();
  });
  app.use(helmet());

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
  api.use(origin, express.json({ limit: HTTP.jsonBodyLimit }), cookieParser());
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
