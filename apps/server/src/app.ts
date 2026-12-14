import { randomUUID } from 'node:crypto';
import { API_BASE_PATH } from '@library/shared';
import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { requireOrigin } from './common/http/protection.js';
import { loadSettings } from './config/settings.js';
import type { Settings } from './config/settings.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { bookRoutes } from './modules/books/book.routes.js';
import { cartRoutes } from './modules/cart/cart.routes.js';
import { orderRoutes } from './modules/orders/order.routes.js';
import {
  handleError,
  notFound,
  REQUEST_ID_HEADER,
} from './common/http/errors.js';
import { createHealthRouter } from './modules/health/health.routes.js';

const JSON_BODY_LIMIT = '32kb';

export function createApp(
  checkReadiness: () => Promise<void>,
  settings: Settings = loadSettings(),
): Express {
  const app = express();

  app.use((_request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  });
  app.use(helmet());
  app.use(cookieParser());
  const origin = requireOrigin(settings.APP_ORIGIN);
  for (const name of ['auth', 'books', 'cart', 'orders'])
    app.use(API_BASE_PATH + '/' + name, origin);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(API_BASE_PATH, createHealthRouter(checkReadiness));
  app.use(API_BASE_PATH + '/auth', authRoutes(settings));
  app.use(API_BASE_PATH + '/books', bookRoutes(settings));
  app.use(API_BASE_PATH + '/cart', cartRoutes(settings));
  app.use(API_BASE_PATH + '/orders', orderRoutes(settings));
  app.use(notFound);
  app.use(handleError);

  return app;
}
