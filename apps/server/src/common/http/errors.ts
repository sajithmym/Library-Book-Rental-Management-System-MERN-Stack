import { ERROR_CODES } from '@library/shared';
import type { ErrorCode, ErrorResponse } from '@library/shared';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

const errors: Record<ErrorCode, { status: number; message: string }> = {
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
  constructor(readonly code: ErrorCode) {
    super(errors[code].message);
    this.name = 'AppError';
  }
}

export function notFound(): never {
  throw new AppError(ERROR_CODES.routeNotFound);
}

function getErrorCode(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code;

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

  response
    .status(status)
    .json({ success: false, error: { code, message, requestId } });
}
