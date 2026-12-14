import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import type {
  BookDto,
  CartDto,
  ErrorResponse,
  OrderDto,
  PaginatedResponse,
  SuccessResponse,
  UserDto,
} from '@library/shared';
import { EMAIL_STATUS, ERROR_CODES } from '@library/shared';
import { ObjectId } from 'mongodb';
import { createApp } from '../../src/app.js';
import {
  checkDatabase,
  closeDatabase,
  connectDatabase,
  getConnectedDatabase,
} from '../../src/config/db.js';
import { models } from '../../src/config/models.js';
import { applyMigrations } from '../../src/migrations/migrations.js';
import { loadSettings } from '../../src/config/settings.js';
import { processNextEmail } from '../../src/modules/email/email.worker.js';
import { renderConfirmation } from '../../src/modules/email/email.template.js';

const uri = process.env.TEST_MONGODB_URI;
if (!uri)
  throw new Error('TEST_MONGODB_URI must point to a test-owned replica set.');
const database = 'library_assignment_test_' + randomUUID().replaceAll('-', '');
const isolated = new URL(uri);
isolated.pathname = '/' + database;
const settings = loadSettings({
  NODE_ENV: 'test',
  JWT_SECRET: randomUUID() + randomUUID(),
  BCRYPT_ROUNDS: '10',
});
const app = createServer(createApp(checkDatabase, settings));
let base = '';
let adminCookie = '';
const password = 'test-only-password';
const cover = await readFile(
  new URL('../../../../assets/demo-covers/demo-01.webp', import.meta.url),
);

before(async () => {
  await connectDatabase(isolated.toString());
  assert.equal(getConnectedDatabase().databaseName, database);
  await applyMigrations(getConnectedDatabase());
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const address = app.address();
  if (!address || typeof address === 'string')
    throw new Error('Test listener did not open.');
  base = 'http://127.0.0.1:' + address.port + '/api/v1';
  const admin = await account('admin');
  const inserted = await models().users.updateOne(
    { _id: new ObjectId(admin.user.id) },
    { $set: { role: 'ADMIN' } },
  );
  assert.equal(inserted.modifiedCount, 1);
  adminCookie = admin.cookie;
});

after(async () => {
  if (app.listening)
    await new Promise<void>((resolve, reject) =>
      app.close((error) => (error ? reject(error) : resolve())),
    );
  if (base) await getConnectedDatabase().dropDatabase();
  await closeDatabase();
});

async function request(
  path: string,
  input?: object,
  options: {
    method?: string;
    cookie?: string;
    origin?: string | null;
    key?: string;
  } = {},
) {
  const headers = new Headers();
  if (options.origin !== null)
    headers.set('Origin', options.origin ?? settings.APP_ORIGIN);
  if (options.cookie) headers.set('Cookie', options.cookie);
  if (options.key) headers.set('Idempotency-Key', options.key);
  if (input) headers.set('Content-Type', 'application/json');
  return fetch(base + path, {
    method: options.method ?? (input ? 'POST' : 'GET'),
    headers,
    ...(input ? { body: JSON.stringify(input) } : {}),
  });
}
async function data<T>(response: Response, status = 200) {
  assert.equal(response.status, status, await response.clone().text());
  const result = (await response.json()) as SuccessResponse<T>;
  assert.equal(result.success, true);
  return result.data;
}
async function error(response: Response, status: number, code: string) {
  assert.equal(response.status, status, await response.clone().text());
  const result = (await response.json()) as ErrorResponse;
  assert.equal(result.error.code, code);
  assert.equal(result.error.requestId, response.headers.get('X-Request-Id'));
}
async function account(prefix: string) {
  const response = await request('/auth/register', {
    name: 'Reader',
    email: prefix + '-' + randomUUID() + '@example.test',
    password,
  });
  const value = response.headers.get('set-cookie');
  assert.ok(value);
  assert.ok(value.includes('HttpOnly') && value.includes('SameSite=Lax'));
  const user = await data<UserDto>(response, 201);
  assert.equal(user.role, 'USER');
  assert.ok(!('passwordHash' in user));
  return { user, cookie: value.split(';', 1)[0] ?? '' };
}

async function upload(
  title: string,
  copies = 2,
  cookie = adminCookie,
  bytes: Buffer = cover,
  bookId?: string,
) {
  const form = new FormData();
  form.append(
    'cover',
    new Blob([new Uint8Array(bytes)], { type: 'image/webp' }),
    'test.webp',
  );
  if (!bookId)
    form.append(
      'book',
      JSON.stringify({
        title,
        author: 'Sample Author',
        description: 'Stories about shelves',
        category: 'Fiction',
        formats: [
          { format: 'Hardcover', totalCopies: copies },
          { format: 'E-Book', totalCopies: 2 },
        ],
      }),
    );
  return fetch(base + '/books' + (bookId ? '/' + bookId + '/cover' : ''), {
    method: bookId ? 'PUT' : 'POST',
    body: form,
    headers: { Cookie: cookie, Origin: settings.APP_ORIGIN },
  });
}
const add = (cookie: string, bookId: string, version = 0) =>
  request(
    '/cart/items',
    {
      bookId,
      format: 'Hardcover',
      quantity: 1,
      expectedVersion: version,
    },
    { cookie },
  );
const pay = (cookie: string, cartVersion: number, key = randomUUID()) =>
  request('/orders/checkout', { cartVersion }, { cookie, key });

test('authentication normalizes registrations, hashes passwords and checks role, origin and sessions', async () => {
  const reader = await account('auth');
  const stored = await models().users.findOne({
    _id: new ObjectId(reader.user.id),
  });
  assert.match(stored?.passwordHash ?? '', /^\$2/);
  await error(
    await request('/auth/register', {
      name: 'Another',
      email: reader.user.email.toUpperCase(),
      password,
    }),
    409,
    ERROR_CODES.emailAlreadyExists,
  );
  await error(
    await request('/auth/login', {
      email: reader.user.email,
      password: 'incorrect-password',
    }),
    401,
    ERROR_CODES.invalidCredentials,
  );
  await error(
    await request(
      '/auth/login',
      { email: reader.user.email, password },
      { origin: null },
    ),
    403,
    ERROR_CODES.originNotAllowed,
  );
  await error(
    await request(
      '/auth/login',
      { email: reader.user.email, password },
      { origin: 'http://untrusted.example' },
    ),
    403,
    ERROR_CODES.originNotAllowed,
  );
  await error(await request('/cart'), 401, ERROR_CODES.authRequired);
  await error(
    await request('/auth/me', undefined, { cookie: 'library_session=invalid' }),
    401,
    ERROR_CODES.sessionExpired,
  );
  await error(
    await upload('Reader upload', 2, reader.cookie),
    403,
    ERROR_CODES.forbidden,
  );
  const login = await request('/auth/login', {
    email: reader.user.email,
    password,
  });
  assert.equal((await data<UserDto>(login)).id, reader.user.id);
  assert.equal(
    (
      await data<UserDto>(
        await request('/auth/me', undefined, { cookie: reader.cookie }),
      )
    ).id,
    reader.user.id,
  );
  const logout = await request('/auth/logout', undefined, {
    method: 'POST',
    cookie: reader.cookie,
  });
  assert.match(logout.headers.get('set-cookie') ?? '', /library_session=;/);
  assert.equal((await data<{ loggedOut: boolean }>(logout)).loggedOut, true);
});

test('Multer, GridFS, cover replacement and literal same-variant filtering work through HTTP', async () => {
  const book = await data<BookDto>(await upload('A literal [star]', 0), 201);
  const file = await fetch(new URL(book.coverUrl, base));
  assert.equal(file.headers.get('Content-Type'), 'image/webp');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), cover);
  assert.ok(
    await getConnectedDatabase()
      .collection('bookCovers.chunks')
      .countDocuments(),
  );
  await error(
    await upload('Corrupt cover', 4, adminCookie, Buffer.from('invalid')),
    415,
    ERROR_CODES.unsupportedFile,
  );
  const otherCover = await readFile(
    new URL('../../../../assets/demo-covers/demo-02.webp', import.meta.url),
  );
  await data<BookDto>(await upload('', 0, adminCookie, otherCover, book.id));
  assert.deepEqual(
    Buffer.from(
      await (await fetch(new URL(book.coverUrl, base))).arrayBuffer(),
    ),
    otherCover,
  );
  const filtered = async (format: string) => {
    const response = await request(
      '/books?q=' +
        encodeURIComponent('[star]') +
        '&category=Fiction&availability=available&limit=1&format=' +
        format,
    );
    assert.equal(response.status, 200);
    return (await response.json()) as PaginatedResponse<BookDto>;
  };
  assert.equal((await filtered('Hardcover')).meta.totalItems, 0);
  assert.equal((await filtered('E-Book')).data[0]?.id, book.id);
  await error(
    await request('/books?page=1&page=2'),
    400,
    ERROR_CODES.validation,
  );
  await error(
    await request('/books?q%5B%24ne%5D=all'),
    400,
    ERROR_CODES.validation,
  );
});

test('guest merge is atomic, preserves existing stock and never applies a receipt twice', async () => {
  const reader = await account('merge');
  const book = await data<BookDto>(await upload('Merge copies', 3), 201);
  await data<CartDto>(await add(reader.cookie, book.id), 200);
  await error(await add(reader.cookie, book.id), 409, ERROR_CODES.cartChanged);
  const body = {
    mergeId: randomUUID(),
    items: [{ bookId: book.id, format: 'Hardcover', quantity: 1 }],
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await data<{ cart: CartDto }>(
      await request('/cart/merge', body, { cookie: reader.cookie }),
    );
    assert.equal(result.cart.items[0]?.quantity, 2);
    assert.equal(result.cart.version, 2);
  }
  await error(
    await request(
      '/cart/merge',
      { ...body, items: [{ ...body.items[0], quantity: 2 }] },
      { cookie: reader.cookie },
    ),
    409,
    ERROR_CODES.idempotencyConflict,
  );
  await error(
    await request(
      '/cart/merge',
      {
        ...body,
        mergeId: randomUUID(),
        items: [{ ...body.items[0], quantity: 2 }],
      },
      { cookie: reader.cookie },
    ),
    409,
    ERROR_CODES.insufficientStock,
  );
  assert.equal(
    (
      await data<CartDto>(
        await request('/cart', undefined, { cookie: reader.cookie }),
      )
    ).items[0]?.quantity,
    2,
  );
  assert.equal(
    (await data<BookDto>(await request('/books/' + book.id))).formats[0]
      ?.availableCopies,
    3,
  );
});

test('checkout rolls back earlier decrements, then serializes competing buyers and safely replays an order', async () => {
  const first = await account('first');
  const second = await account('second');
  const book = await data<BookDto>(await upload('Last hardcover', 1), 201);
  const rollbackBook = await data<BookDto>(
    await upload('Rollback title', 1),
    201,
  );
  const missing = new ObjectId([book.id, rollbackBook.id].sort().at(-1));
  const available = new ObjectId([book.id, rollbackBook.id].sort()[0]);
  await data<CartDto>(await add(first.cookie, book.id));
  await data<CartDto>(await add(first.cookie, rollbackBook.id, 1));
  await models().books.updateOne(
    { _id: missing, 'formats.format': 'Hardcover' },
    { $set: { 'formats.$.availableCopies': 0 } },
  );
  await error(await pay(first.cookie, 2), 409, ERROR_CODES.insufficientStock);
  assert.equal(
    (await models().books.findOne({ _id: available }))?.formats[0]
      ?.availableCopies,
    1,
  );
  assert.equal(
    await models().orders.countDocuments({
      userId: new ObjectId(first.user.id),
    }),
    0,
  );
  await data<CartDto>(
    await request(
      '/cart/items/' + missing.toString() + '/Hardcover?expectedVersion=2',
      undefined,
      { method: 'DELETE', cookie: first.cookie },
    ),
  );
  await data<CartDto>(await add(second.cookie, available.toString()));
  const firstKey = randomUUID();
  const secondKey = randomUUID();
  const responses = await Promise.all([
    pay(first.cookie, 3, firstKey),
    pay(second.cookie, 1, secondKey),
  ]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [201, 409],
  );
  const won = responses[0].status === 201;
  const winner = won ? first : second;
  const loser = won ? second : first;
  const version = won ? 3 : 1;
  const key = won ? firstKey : secondKey;
  const placed = await data<OrderDto>(won ? responses[0] : responses[1], 201);
  assert.equal(placed.totalFeeMinor, 10000);
  assert.equal(
    Date.parse(placed.dueDate) - Date.parse(placed.orderDate),
    14 * 86_400_000,
  );
  assert.equal(
    (await data<OrderDto>(await pay(winner.cookie, version, key))).id,
    placed.id,
  );
  await error(
    await pay(winner.cookie, version + 1, key),
    409,
    ERROR_CODES.idempotencyConflict,
  );
  await error(
    await request('/orders/' + placed.id, undefined, { cookie: loser.cookie }),
    404,
    ERROR_CODES.orderNotFound,
  );
  assert.equal(
    (
      await data<CartDto>(
        await request('/cart', undefined, { cookie: winner.cookie }),
      )
    ).items.length,
    0,
  );
  assert.equal(
    await models().emailJobs.countDocuments({
      orderId: new ObjectId(placed.id),
    }),
    1,
  );

  await processNextEmail(async () => {
    throw new Error('SMTP temporarily unavailable');
  });
  assert.equal(
    (await models().emailJobs.findOne({ orderId: new ObjectId(placed.id) }))
      ?.status,
    EMAIL_STATUS.pending,
  );
  await models().emailJobs.updateOne(
    { orderId: new ObjectId(placed.id) },
    { $set: { nextAttemptAt: new Date(0) } },
  );
  let sends = 0;
  await Promise.all(
    Array.from({ length: 2 }, () =>
      processNextEmail(async (id, recipient, order) => {
        sends++;
        assert.equal(id, placed.id);
        assert.equal(recipient, winner.user.email);
        assert.match(renderConfirmation(id, order).text, /Due date:/);
      }),
    ),
  );
  assert.equal(sends, 1);
  assert.equal(
    (
      await data<OrderDto>(
        await request('/orders/' + placed.id, undefined, {
          cookie: winner.cookie,
        }),
      )
    ).emailStatus,
    EMAIL_STATUS.sent,
  );
});
