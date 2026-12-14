import { API_BASE_PATH, ERROR_CODES } from '@library/shared';
import type {
  ErrorCode,
  ErrorDetail,
  PaginatedResponse,
  SuccessResponse,
} from '@library/shared';
import { z } from 'zod';

const publicError = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    requestId: z.string().optional(),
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
  const timeout = AbortSignal.timeout(8000);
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
      ...(body ? { body } : {}),
      signal: options.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout,
    });
    const requestId = response.headers.get('X-Request-Id') ?? undefined;
    const payload: unknown = await response.json().catch((error: unknown) => {
      if (options.signal?.aborted || timeout.aborted) throw error;
      return null;
    });
    if (!response.ok) {
      const parsed = publicError.safeParse(payload);
      if (parsed.success) {
        const {
          code,
          message,
          details,
          requestId: envelopeId,
        } = parsed.data.error;
        throw new ApiError(
          response.status,
          code,
          message,
          details,
          envelopeId ?? requestId,
        );
      }
      throw new ApiError(
        response.status,
        'INVALID_RESPONSE',
        'The library service could not complete this request.',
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
        'The library returned an unexpected response.',
        [],
        requestId,
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError || options.signal?.aborted) throw error;
    if (timeout.aborted)
      throw new ApiError(
        0,
        'TIMEOUT',
        'The request timed out. Please try again.',
      );
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'The library service could not be reached. Please try again.',
    );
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
