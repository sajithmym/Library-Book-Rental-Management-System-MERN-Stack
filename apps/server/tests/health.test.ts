import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { API_BASE_PATH, ERROR_CODES, HEALTH_ENDPOINT } from '@library/shared';
import type { ErrorResponse } from '@library/shared';
import { DEFAULTS, SERVER } from '../src/config/settings.js';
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
      headers: {
        'Content-Type': 'application/json',
        Origin: DEFAULTS.browserOrigin,
      },
      body,
    });
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), {
      success: false,
      error: { code, message, requestId: response.headers.get('X-Request-Id') },
    });
  }
});

test('rejects untrusted writes before reading JSON and rejects unsupported body formats', async (context) => {
  const origin = await startApi(context, ready);
  const register = `${origin}${API_BASE_PATH}/auth/register`;
  const untrusted = await fetch(register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(untrusted.status, 403);
  assert.equal(
    ((await untrusted.json()) as ErrorResponse).error.code,
    ERROR_CODES.originNotAllowed,
  );

  for (const headers of [
    { 'Content-Type': 'application/json; charset=iso-8859-1' },
    { 'Content-Type': 'application/json', 'Content-Encoding': 'unknown' },
  ]) {
    const response = await fetch(register, {
      method: 'POST',
      headers: { ...headers, Origin: DEFAULTS.browserOrigin },
      body: '{}',
    });
    assert.equal(response.status, 415);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(
      ((await response.json()) as ErrorResponse).error.code,
      ERROR_CODES.unsupportedMediaType,
    );
  }
});

test('rejects malformed path parameters and keeps unexpected payload keys private', async (context) => {
  const origin = await startApi(context, ready);
  const malformed = await fetch(`${origin}${API_BASE_PATH}/books/%FF`);
  assert.equal(malformed.status, 400);
  assert.equal(
    ((await malformed.json()) as ErrorResponse).error.code,
    ERROR_CODES.badRequest,
  );

  const unexpectedKey = 'private-unexpected-field-name';
  const response = await fetch(`${origin}${API_BASE_PATH}/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: DEFAULTS.browserOrigin,
    },
    body: JSON.stringify({
      name: 'Reader',
      email: 'reader@example.test',
      password: 'synthetic-password',
      [unexpectedKey]: 'ignored',
    }),
  });
  assert.equal(response.status, 400);
  const result = (await response.json()) as ErrorResponse;
  assert.equal(result.error.code, ERROR_CODES.validation);
  assert.deepEqual(result.error.details, [
    { field: '', message: 'Remove unsupported fields and try again.' },
  ]);
  assert.ok(!JSON.stringify(result).includes(unexpectedKey));
});

test('maps disconnected catalog reads to 503 with safe, correlated logs', async (context) => {
  const log = context.mock.method(console, 'error', () => {});
  const origin = await startApi(context, ready);
  const response = await fetch(
    `${origin}${API_BASE_PATH}/books?q=private-search-value`,
  );
  assert.equal(response.status, 503);
  const result = (await response.json()) as ErrorResponse;
  const requestId = response.headers.get('X-Request-Id');
  assert.equal(result.error.code, ERROR_CODES.serviceUnavailable);
  assert.equal(result.error.requestId, requestId);
  assert.equal(log.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0]?.arguments, [
    'API request failed',
    {
      requestId,
      method: 'GET',
      resource: '/books',
      route: '/',
      code: ERROR_CODES.serviceUnavailable,
      status: 503,
      mongoCode: undefined,
    },
  ]);
});

test('credential rate limits return a retry interval', async (context) => {
  const origin = await startApi(context, ready);
  const credentials = `${origin}${API_BASE_PATH}/auth/login`;
  for (
    let attempt = 0;
    attempt <= SERVER.rateLimits.credentials.limit;
    attempt++
  ) {
    const response = await fetch(credentials, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: DEFAULTS.browserOrigin,
      },
      body: '{}',
    });
    const limited = attempt === SERVER.rateLimits.credentials.limit;
    assert.equal(response.status, limited ? 429 : 400);
    const result = (await response.json()) as ErrorResponse;
    assert.equal(
      result.error.code,
      limited ? ERROR_CODES.rateLimited : ERROR_CODES.validation,
    );
    if (limited) assert.ok(Number(response.headers.get('Retry-After')) > 0);
  }
});
