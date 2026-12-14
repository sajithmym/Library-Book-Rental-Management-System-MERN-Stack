export const API_BASE_PATH = '/api/v1';
export const DEFAULT_API_PORT = 4000;
export const HEALTH_PATH = '/health';
export const HEALTH_ENDPOINT = `${API_BASE_PATH}${HEALTH_PATH}`;

export const ERROR_CODES = {
  badRequest: 'BAD_REQUEST',
  routeNotFound: 'ROUTE_NOT_FOUND',
  payloadTooLarge: 'PAYLOAD_TOO_LARGE',
  internalError: 'INTERNAL_ERROR',
  serviceUnavailable: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface HealthDto {
  status: 'ready';
}

export interface SuccessResponse<T> {
  success: true;
  data: T;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
  };
}

export type HealthResponse = SuccessResponse<HealthDto> | ErrorResponse;
