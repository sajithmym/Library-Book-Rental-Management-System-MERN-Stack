import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { ErrorCode } from '@library/shared';
import { log, pseudonym } from '../../config/logger.js';
import { HTTP, MESSAGES } from '../../config/settings.js';

declare module 'express-serve-static-core' {
  interface Locals {
    errorCode?: ErrorCode;
    account?: string;
    actorId?: string | undefined;
    mongoCode?: number;
  }
}

export const auditRequest: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const start = performance.now();
  res.locals.requestId = requestId;
  res.setHeader(HTTP.headers.requestId, requestId);
  res.once('close', () => {
    const { auth, actorId, account, apiResource, errorCode, mongoCode } =
      res.locals;
    const actor = auth?.id ?? actorId;
    const route: unknown = req.route?.path;
    const failed = !res.writableFinished || Boolean(errorCode);
    const audit =
      failed || !HTTP.readOnlyMethods.some((method) => method === req.method);
    const serverError = res.statusCode >= HTTP.failure;
    log(
      serverError ? 'error' : failed ? 'warn' : 'info',
      serverError
        ? MESSAGES.logs.apiRequestFailed
        : audit
          ? MESSAGES.logs.audit
          : MESSAGES.logs.request,
      {
        requestId,
        method: req.method,
        resource: apiResource,
        route: typeof route === 'string' ? route : undefined,
        status: res.statusCode,
        code: errorCode,
        mongoCode,
        outcome: !res.writableFinished
          ? 'aborted'
          : failed
            ? 'denied'
            : 'success',
        durationMs: Math.round(performance.now() - start),
        actor: actor ? pseudonym(actor) : undefined,
        account,
        source: req.ip ? pseudonym(req.ip) : undefined,
      },
    );
  });
  next();
};
