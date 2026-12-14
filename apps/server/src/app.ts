import { randomUUID } from 'node:crypto';
import { API_BASE_PATH } from '@library/shared';
import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import {
  handleError,
  notFound,
  REQUEST_ID_HEADER,
} from './common/http/errors.js';
import { createHealthRouter } from './modules/health/health.routes.js';

const JSON_BODY_LIMIT = '32kb';

export function createApp(checkReadiness: () => Promise<void>): Express {
  const app = express();

  app.use((_request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  });
  app.use(helmet());
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(API_BASE_PATH, createHealthRouter(checkReadiness));
  app.use(notFound);
  app.use(handleError);

  return app;
}
