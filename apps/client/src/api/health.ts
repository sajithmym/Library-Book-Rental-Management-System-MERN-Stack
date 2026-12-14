import { ERROR_CODES, HEALTH_ENDPOINT } from '@library/shared';
import type { HealthDto } from '@library/shared';

const HEALTH_REQUEST_TIMEOUT_MS = 6_000;

type HealthResult = HealthDto['status'] | 'unavailable';
export type HealthState = HealthResult | 'checking' | 'offline';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function fetchHealth(signal: AbortSignal): Promise<HealthResult> {
  const response = await fetch(HEALTH_ENDPOINT, {
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(HEALTH_REQUEST_TIMEOUT_MS),
    ]),
    headers: { Accept: 'application/json' },
  });

  if (!response.ok && response.status !== 503) {
    throw new Error('The API health check failed.');
  }

  const payload: unknown = await response.json();

  if (isObject(payload)) {
    if (
      response.ok &&
      payload.success === true &&
      isObject(payload.data) &&
      payload.data.status === 'ready'
    ) {
      return 'ready';
    }

    if (
      response.status === 503 &&
      payload.success === false &&
      isObject(payload.error) &&
      payload.error.code === ERROR_CODES.serviceUnavailable
    ) {
      return 'unavailable';
    }
  }

  throw new Error('Invalid API health response.');
}
