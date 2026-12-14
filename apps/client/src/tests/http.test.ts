import { afterEach, expect, test, vi } from 'vitest';
import { ERROR_CODES } from '@library/shared';
import { api } from '../api/http';
import { uiText } from '../config/ui.constants';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('replaces internal errors and untrusted request references with safe copy', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      {
        success: false,
        error: {
          code: ERROR_CODES.internalError,
          message: 'private diagnostic',
          details: [{ field: '', message: 'private diagnostic' }],
        },
      },
      { status: 500, headers: { 'X-Request-Id': 'private reference' } },
    ),
  );
  await expect(api('/auth/me')).rejects.toMatchObject({
    code: ERROR_CODES.internalError,
    message: uiText.errors.service,
    details: [],
    requestId: undefined,
  });
});

test('displays the server retry interval without automatically repeating a mutation', async () => {
  const fetchMock = vi.fn(async () =>
    Response.json(
      {
        success: false,
        error: { code: ERROR_CODES.rateLimited, message: 'Try later.' },
      },
      { status: 429, headers: { 'Retry-After': '30' } },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  await expect(api('/auth/login', { method: 'POST' })).rejects.toMatchObject({
    message: uiText.errors.rateLimited(30),
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
