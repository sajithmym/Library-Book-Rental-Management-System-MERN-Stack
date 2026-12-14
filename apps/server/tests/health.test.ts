import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { API_BASE_PATH, ERROR_CODES, HEALTH_ENDPOINT } from '@library/shared';
import { createApp } from '../src/app.js';

async function startApi(
  context: TestContext,
  checkReadiness: () => Promise<void>,
) {
  const server = createServer(createApp(checkReadiness));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(
    () => new Promise<void>((resolve) => server.close(() => resolve())),
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return `http://127.0.0.1:${address.port}`;
}

const ready = () => Promise.resolve();

test('reports readiness with a server-generated request ID and no-cache headers', async (context) => {
  const origin = await startApi(context, ready);
  const response = await fetch(origin + HEALTH_ENDPOINT, {
    headers: { 'X-Request-Id': 'client-supplied' },
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('X-Request-Id') ?? '', /^[0-9a-f-]{36}$/);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Powered-By'), null);
  assert.deepEqual(await response.json(), {
    success: true,
    data: { status: 'ready' },
  });
});

test('reports an unavailable database without exposing the underlying error', async (context) => {
  const origin = await startApi(context, () =>
    Promise.reject(new Error('private database diagnostic')),
  );
  const response = await fetch(origin + HEALTH_ENDPOINT);

  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), {
    success: false,
    error: {
      code: ERROR_CODES.serviceUnavailable,
      message:
        'The service is temporarily unavailable. Please try again shortly.',
      requestId: response.headers.get('X-Request-Id'),
    },
  });
});

test('returns a consistent 404 for unknown endpoints', async (context) => {
  const origin = await startApi(context, ready);
  const response = await fetch(`${origin}${API_BASE_PATH}/missing`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    success: false,
    error: {
      code: ERROR_CODES.routeNotFound,
      message: 'This endpoint does not exist.',
      requestId: response.headers.get('X-Request-Id'),
    },
  });
});

test('maps malformed and oversized JSON to safe client errors', async (context) => {
  const origin = await startApi(context, ready);
  const cases = [
    {
      body: '{',
      status: 400,
      code: ERROR_CODES.badRequest,
      message: 'The request is invalid.',
    },
    {
      body: JSON.stringify('x'.repeat(33 * 1024)),
      status: 413,
      code: ERROR_CODES.payloadTooLarge,
      message: 'The request exceeds the size limit.',
    },
  ];

  for (const { body, status, code, message } of cases) {
    const response = await fetch(`${origin}${API_BASE_PATH}/missing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), {
      success: false,
      error: { code, message, requestId: response.headers.get('X-Request-Id') },
    });
  }
});
