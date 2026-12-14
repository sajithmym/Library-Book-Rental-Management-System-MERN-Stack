import { ERROR_CODES } from '@library/shared';
import type { ErrorCode, ErrorDetail, ErrorResponse } from '@library/shared';
import {
  MongoNetworkError,
  MongoNotConnectedError,
  MongoOperationTimeoutError,
  MongoServerClosedError,
  MongoServerError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
} from 'mongodb';
import { MulterError } from 'multer';
import type { NextFunction, Request, Response } from 'express';
import { DatabaseConnectionError } from '../../config/db.js';
import {
  API_ERRORS,
  COVER,
  DATABASE,
  HTTP,
  MESSAGES,
} from '../../config/settings.js';

declare module 'express-serve-static-core' {
  interface Locals {
    requestId: string;
    apiResource?: string;
  }
}

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: ErrorDetail[],
    options?: ErrorOptions,
  ) {
    super(API_ERRORS[code].message, options);
    this.name = 'AppError';
  }
}

export function notFound(): never {
  throw new AppError(ERROR_CODES.routeNotFound);
}

function getErrorCode(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code;
  if (error instanceof MulterError) {
    return error.code === 'LIMIT_FILE_SIZE'
      ? ERROR_CODES.fileTooLarge
      : ERROR_CODES.validation;
  }
  if (
    error instanceof DatabaseConnectionError ||
    error instanceof MongoNetworkError ||
    error instanceof MongoNotConnectedError ||
    error instanceof MongoServerClosedError ||
    error instanceof MongoTopologyClosedError ||
    error instanceof MongoServerSelectionError ||
    error instanceof MongoOperationTimeoutError ||
    (error instanceof MongoServerError &&
      DATABASE.transientServerCodes.some((code) => code === error.code))
  ) {
    return ERROR_CODES.serviceUnavailable;
  }

  if (
    error instanceof URIError &&
    'status' in error &&
    error.status === HTTP.badRequest
  ) {
    return ERROR_CODES.badRequest;
  }
  if (error instanceof Error && 'type' in error) {
    switch (error.type) {
      case 'entity.parse.failed':
      case 'request.size.invalid':
      case 'request.aborted':
        return ERROR_CODES.badRequest;
      case 'entity.too.large':
        return ERROR_CODES.payloadTooLarge;
      case 'encoding.unsupported':
      case 'charset.unsupported':
        return ERROR_CODES.unsupportedMediaType;
    }
  }

  return ERROR_CODES.internalError;
}

export function handleError(
  error: unknown,
  request: Request,
  response: Response<ErrorResponse>,
  next: NextFunction,
): void {
  const { requestId, apiResource } = response.locals;
  const code = getErrorCode(error);
  const { status, message } = API_ERRORS[code];
  const details =
    error instanceof AppError
      ? error.details
      : error instanceof MulterError && code === ERROR_CODES.validation
        ? [{ field: COVER.fields.file, message: MESSAGES.api.coverFields }]
        : undefined;

  if (status >= HTTP.failure || response.headersSent) {
    const route: unknown = request.route?.path;
    const cause = error instanceof AppError ? (error.cause ?? error) : error;
    // Only log static routes and typed metadata. Driver errors can contain secrets.
    console.error(MESSAGES.logs.apiRequestFailed, {
      requestId,
      method: request.method,
      resource: apiResource,
      route: typeof route === 'string' ? route : undefined,
      code,
      status,
      mongoCode:
        cause instanceof MongoServerError && typeof cause.code === 'number'
          ? cause.code
          : undefined,
    });
  }

  if (response.destroyed) return;
  if (response.headersSent) {
    // Express closes a response after a failure during streaming.
    next(new Error(message));
    return;
  }

  response.setHeader(HTTP.headers.cacheControl, HTTP.cache.noStore);
  response.status(status).json({
    success: false,
    error: {
      code,
      message,
      requestId,
      ...(details?.length ? { details } : {}),
    },
  });
}
