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
  assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(
    response.headers.get('Content-Security-Policy') ?? '',
    /default-src 'none'/,
  );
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
  const [line] = log.mock.calls[0]?.arguments ?? [];
  const entry = JSON.parse(String(line));
  assert.equal(entry.requestId, requestId);
  assert.equal(entry.code, ERROR_CODES.serviceUnavailable);
  assert.equal(entry.status, 503);
  assert.equal(entry.resource, '/books');
  assert.equal(entry.route, '/');
  assert.doesNotMatch(String(line), /private-search-value/);
});

test('credential IP limits ignore untrusted forwarded addresses and return a retry interval', async (context) => {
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
        'X-Forwarded-For': '192.0.2.' + (attempt + 1),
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

test('rejects unsafe JSON keys, excessive nesting, mass assignment and unexpected queries', async (context) => {
  const origin = await startApi(context, ready);
  const base = origin + API_BASE_PATH;
  const fields = {
    name: 'Reader',
    email: 'private@example.test',
    password: 'unique phrase for a test',
  };
  for (const extra of [
    { role: 'ADMIN' },
    { email: { $ne: null } },
    { 'user.id': 1 },
    { ['__proto__']: { marker: true } },
    { nested: { constructor: { prototype: {} } } },
    { nested: JSON.parse('['.repeat(20) + ']'.repeat(20)) },
  ]) {
    const response = await fetch(base + '/auth/register', {
      method: 'POST',
      headers: {
        Origin: DEFAULTS.browserOrigin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...fields, ...extra }),
    });
    assert.equal(response.status, 400);
    assert.doesNotMatch(
      await response.text(),
      /private@|ADMIN|marker|prototype|unique phrase/,
    );
  }
  for (const path of [
    '/health?extra=1',
    '/books?limit=51',
    '/books?page=10000&limit=50',
    '/books?q=%00',
    '/books?limit=1.2',
    '/books?constructor=x',
  ]) {
    assert.equal((await fetch(base + path)).status, 400, path);
  }
});

test('audit events correlate normalized accounts, exclude secrets and enforce account limits independently of IP quota', async (context) => {
  const capture = context.mock.method(console, 'warn', () => {});
  const origin = await startApi(context, ready);
  const url = origin + API_BASE_PATH + '/auth/login';
  const attempt = (email: string) =>
    fetch(url, {
      method: 'POST',
      headers: {
        Origin: DEFAULTS.browserOrigin,
        'Content-Type': 'application/json',
        Cookie: 'library_session=private-cookie',
        Authorization: 'private-header',
      },
      body: JSON.stringify({
        email,
        password: 'private-password',
        role: 'ADMIN',
      }),
    });
  const email = 'private-email@example.test';
  const { limit } = SERVER.rateLimits.account;
  for (let i = 0; i < limit; i++)
    assert.equal((await attempt(email)).status, 400);
  const denied = await attempt(' ' + email.toUpperCase() + ' ');
  assert.equal(denied.status, 429);
  assert.ok(Number(denied.headers.get('Retry-After')) > 0);
  assert.equal((await attempt('another@example.test')).status, 400);
  const events = capture.mock.calls.map((call) => String(call.arguments[0]));
  assert.doesNotMatch(
    events.join(''),
    /private-|@example|ADMIN|library_session/i,
  );
  const limited = JSON.parse(events[limit] ?? '');
  assert.equal(limited.requestId, denied.headers.get('X-Request-Id'));
  assert.equal(limited.code, ERROR_CODES.rateLimited);
  assert.ok(limited.account);
  assert.equal(limited.account, JSON.parse(events[0] ?? '').account);
  assert.notEqual(limited.account, JSON.parse(events.at(-1) ?? '').account);
});

test('rejects cross-site fetch metadata, compressed JSON, unsupported types and logout payloads', async (context) => {
  const origin = await startApi(context, ready);
  for (const [headers, status] of [
    [{ 'Sec-Fetch-Site': 'cross-site' }, 403],
    [{ 'Content-Encoding': 'gzip' }, 415],
    [{ 'Content-Type': 'text/plain' }, 415],
    [{}, 400],
  ] as const) {
    const result = await fetch(origin + API_BASE_PATH + '/auth/logout', {
      method: 'POST',
      headers: {
        Origin: DEFAULTS.browserOrigin,
        'Content-Type': 'application/json',
        ...headers,
      },
      body: '{}',
    });
    assert.equal(result.status, status);
  }
});
