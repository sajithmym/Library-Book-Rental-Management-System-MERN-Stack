import { uiText } from '../config/ui.constants';
import { API_BASE_PATH, ERROR_CODES } from '@library/shared';
import type {
  ErrorCode,
  ErrorDetail,
  PaginatedResponse,
  SuccessResponse,
} from '@library/shared';
import { z } from 'zod';

const requestTimeoutMs = 8000;
const { errors } = uiText;
const publicError = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    requestId: z.uuid().optional(),
    details: z
      .array(z.object({ field: z.string(), message: z.string() }))
      .optional(),
  }),
});

type ClientCode = ErrorCode | 'NETWORK_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ClientCode,
    message: string,
    readonly details: ErrorDetail[] = [],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: object;
  signal?: AbortSignal;
  idempotencyKey?: string;
}

async function http<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const timeout = AbortSignal.timeout(requestTimeoutMs);
  const headers = new Headers({ Accept: 'application/json' });
  const body = options.body ? JSON.stringify(options.body) : undefined;
  if (body) headers.set('Content-Type', 'application/json');
  if (options.idempotencyKey)
    headers.set('Idempotency-Key', options.idempotencyKey);

  try {
    const response = await fetch(API_BASE_PATH + path, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      redirect: 'error',
      ...(body ? { body } : {}),
      signal: options.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout,
    });
    const requestId = z
      .uuid()
      .safeParse(response.headers.get('X-Request-Id')).data;
    const payload: unknown = await response.json().catch((error: unknown) => {
      if (options.signal?.aborted || timeout.aborted) throw error;
      return null;
    });
    if (!response.ok) {
      if (response.status >= 500) {
        const unavailable = response.status === 503;
        throw new ApiError(
          response.status,
          unavailable
            ? ERROR_CODES.serviceUnavailable
            : ERROR_CODES.internalError,
          unavailable ? errors.unavailable : errors.service,
          [],
          requestId,
        );
      }
      const parsed = publicError.safeParse(payload);
      if (parsed.success) {
        const {
          code,
          message,
          details,
          requestId: envelopeId,
        } = parsed.data.error;
        const wait = Number(response.headers.get('Retry-After'));
        throw new ApiError(
          response.status,
          code,
          code === ERROR_CODES.rateLimited &&
            Number.isSafeInteger(wait) &&
            wait > 0
            ? errors.rateLimited(wait)
            : message,
          details,
          envelopeId ?? requestId,
        );
      }
      throw new ApiError(
        response.status,
        'INVALID_RESPONSE',
        errors.service,
        [],
        requestId,
      );
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('success' in payload) ||
      payload.success !== true ||
      !('data' in payload)
    ) {
      throw new ApiError(
        response.status,
        'INVALID_RESPONSE',
        errors.unexpected,
        [],
        requestId,
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError || options.signal?.aborted) throw error;
    if (timeout.aborted) throw new ApiError(0, 'TIMEOUT', errors.timedOut);
    throw new ApiError(0, 'NETWORK_ERROR', errors.offline);
  }
}

export async function api<T>(
  path: string,
  options?: RequestOptions,
): Promise<T> {
  return (await http<SuccessResponse<T>>(path, options)).data;
}

export function pageApi<T>(
  path: string,
  signal: AbortSignal,
): Promise<PaginatedResponse<T>> {
  return http<PaginatedResponse<T>>(path, { signal });
}

export function queryRetry(failureCount: number, error: Error) {
  return (
    failureCount < 1 &&
    error instanceof ApiError &&
    (error.status === 0 || error.status >= 500)
  );
}

export function isUnauthenticated(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.code === ERROR_CODES.authRequired ||
      error.code === ERROR_CODES.sessionExpired)
  );
}
