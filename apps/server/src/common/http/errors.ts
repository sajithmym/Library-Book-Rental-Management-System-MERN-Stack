import { ERROR_CODES } from '@library/shared';
import type { ErrorCode, ErrorDetail, ErrorResponse } from '@library/shared';
import {
  MongoNetworkError,
  MongoServerSelectionError,
  MongoOperationTimeoutError,
  MongoServerError,
} from 'mongodb';
import { MulterError } from 'multer';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

const errors: Record<ErrorCode, { status: number; message: string }> = {
  [ERROR_CODES.validation]: {
    status: 400,
    message: 'Please check the highlighted fields.',
  },
  [ERROR_CODES.invalidId]: {
    status: 400,
    message: 'The requested ID is invalid.',
  },
  [ERROR_CODES.authRequired]: {
    status: 401,
    message: 'Please log in to continue.',
  },
  [ERROR_CODES.invalidCredentials]: {
    status: 401,
    message: 'Email or password is incorrect.',
  },
  [ERROR_CODES.sessionExpired]: {
    status: 401,
    message: 'Your session has expired. Please log in again.',
  },
  [ERROR_CODES.forbidden]: {
    status: 403,
    message: 'You do not have permission to do this.',
  },
  [ERROR_CODES.originNotAllowed]: {
    status: 403,
    message: 'This request is not allowed.',
  },
  [ERROR_CODES.bookNotFound]: {
    status: 404,
    message: 'The requested book could not be found.',
  },
  [ERROR_CODES.coverNotFound]: {
    status: 404,
    message: 'The cover is unavailable.',
  },
  [ERROR_CODES.orderNotFound]: {
    status: 404,
    message: 'The requested rental order could not be found.',
  },
  [ERROR_CODES.cartItemNotFound]: {
    status: 404,
    message: 'The requested cart item could not be found.',
  },
  [ERROR_CODES.emailAlreadyExists]: {
    status: 409,
    message: 'An account with this email address already exists.',
  },
  [ERROR_CODES.bookAlreadyExists]: {
    status: 409,
    message: 'This demo book already exists.',
  },
  [ERROR_CODES.insufficientStock]: {
    status: 409,
    message: 'Some requested copies are no longer available. Review your cart.',
  },
  [ERROR_CODES.cartChanged]: {
    status: 409,
    message: 'Your cart has changed. Please review it and try again.',
  },
  [ERROR_CODES.cartEmpty]: { status: 409, message: 'Your cart is empty.' },
  [ERROR_CODES.idempotencyConflict]: {
    status: 409,
    message: 'This request key was already used for a different request.',
  },
  [ERROR_CODES.resourceConflict]: {
    status: 409,
    message: 'This resource already exists or has changed.',
  },
  [ERROR_CODES.fileTooLarge]: {
    status: 413,
    message: 'The file exceeds the size limit.',
  },
  [ERROR_CODES.unsupportedFile]: {
    status: 415,
    message: 'Upload a supported JPEG, PNG or WebP image.',
  },
  [ERROR_CODES.rateLimited]: {
    status: 429,
    message: 'Too many requests. Please try again later.',
  },
  [ERROR_CODES.badRequest]: {
    status: 400,
    message: 'The request is invalid.',
  },
  [ERROR_CODES.routeNotFound]: {
    status: 404,
    message: 'This endpoint does not exist.',
  },
  [ERROR_CODES.payloadTooLarge]: {
    status: 413,
    message: 'The request exceeds the size limit.',
  },
  [ERROR_CODES.internalError]: {
    status: 500,
    message: 'Something went wrong. Please try again.',
  },
  [ERROR_CODES.serviceUnavailable]: {
    status: 503,
    message:
      'The service is temporarily unavailable. Please try again shortly.',
  },
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: ErrorDetail[],
  ) {
    super(errors[code].message);
    this.name = 'AppError';
  }
}

export function notFound(): never {
  throw new AppError(ERROR_CODES.routeNotFound);
}

function getErrorCode(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code;
  if (error instanceof MulterError)
    return error.code === 'LIMIT_FILE_SIZE'
      ? ERROR_CODES.fileTooLarge
      : ERROR_CODES.validation;
  if (
    error instanceof MongoNetworkError ||
    error instanceof MongoServerSelectionError ||
    error instanceof MongoOperationTimeoutError ||
    (error instanceof MongoServerError && error.code === 50)
  ) {
    return ERROR_CODES.serviceUnavailable;
  }

  if (error instanceof Error && 'type' in error) {
    if (error.type === 'entity.parse.failed') return ERROR_CODES.badRequest;
    if (error.type === 'entity.too.large') return ERROR_CODES.payloadTooLarge;
  }

  return ERROR_CODES.internalError;
}

export function handleError(
  error: unknown,
  _request: Request,
  response: Response<ErrorResponse, { requestId: string }>,
  next: NextFunction,
): void {
  const { requestId } = response.locals;
  const code = getErrorCode(error);
  const { status, message } = errors[code];

  if (code === ERROR_CODES.internalError) {
    console.error('Unexpected API error', { requestId });
  }

  if (response.headersSent) {
    next(new Error(message));
    return;
  }

  const details = error instanceof AppError ? error.details : undefined;
  response.status(status).json({
    success: false,
    error: { code, message, requestId, ...(details ? { details } : {}) },
  });
}
