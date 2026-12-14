import assert from 'node:assert/strict';
import sharp from 'sharp';
import bcrypt from 'bcrypt';
import { auditCovers } from '../../src/modules/books/cover.audit.js';
import { createHash, randomUUID } from 'node:crypto';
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
import { EMAIL_STATUS, ERROR_CODES, LIMITS } from '@library/shared';
import jwt from 'jsonwebtoken';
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
import { AUTH, COVER, EMAIL, loadSettings } from '../../src/config/settings.js';
import type { SendConfirmation } from '../../src/modules/email/email.service.js';
import { processNextEmail } from '../../src/modules/email/email.worker.js';
import { renderConfirmation } from '../../src/modules/email/email.template.js';
import { deleteUnusedCover } from '../../src/modules/books/cover.service.js';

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
  MAX_COVER_BYTES: '32768',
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
  return result.error;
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

test('authentication normalizes registrations, hashes passwords and checks role, origin and sessions', async (context) => {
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
  const compare = context.mock.method(bcrypt, 'compare');
  const incorrect = await error(
    await request('/auth/login', {
      email: reader.user.email,
      password: 'incorrect-password',
    }),
    401,
    ERROR_CODES.invalidCredentials,
  );
  const unknown = await error(
    await request('/auth/login', { email: 'unknown@example.test', password }),
    401,
    ERROR_CODES.invalidCredentials,
  );
  assert.equal(unknown.message, incorrect.message);
  // Verify equal bcrypt work directly instead of comparing noisy HTTP timings.
  assert.equal(compare.mock.callCount(), 2);
  for (const call of compare.mock.calls) {
    const hash = call.arguments[1];
    assert.equal(bcrypt.getRounds(hash), settings.BCRYPT_ROUNDS);
  }
  compare.mock.restore();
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
  await error(
    await request('/auth/me', undefined, { cookie: reader.cookie }),
    401,
    ERROR_CODES.sessionExpired,
  );
  const other = login.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(other && other !== reader.cookie);
  await data(await request('/auth/me', undefined, { cookie: other }));
  await data(
    await request('/auth/logout', undefined, {
      cookie: reader.cookie,
      method: 'POST',
    }),
  );
  const row = await models().users.findOne({ email: reader.user.email });
  assert.equal(row?.sessionHashes?.length, 1);
  assert.match(row?.sessionHashes?.[0] ?? '', /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(row).includes(other.split('=')[1] ?? ''));
});

test('registration handles a duplicate race and sessions reject expired or altered signatures', async () => {
  const email = 'duplicate-' + randomUUID() + '@example.test';
  const input = { name: 'Reader', email, password };
  const [left, right] = await Promise.all([
    request('/auth/register', input),
    request('/auth/register', { ...input, email: email.toUpperCase() }),
  ]);
  const [created, rejected] =
    left.status === 201 ? [left, right] : [right, left];
  const reader = await data<UserDto>(created, 201);
  await error(rejected, 409, ERROR_CODES.emailAlreadyExists);
  assert.equal(await models().users.countDocuments({ email }), 1);

  const expired = jwt.sign({}, settings.JWT_SECRET, {
    algorithm: AUTH.algorithm,
    audience: settings.JWT_AUDIENCE,
    issuer: settings.JWT_ISSUER,
    subject: reader.id,
    expiresIn: -1,
  });
  const cookie = created.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(cookie);
  const signatureIndex = cookie.lastIndexOf('.') + 1;
  const altered =
    cookie.slice(0, signatureIndex) +
    (cookie[signatureIndex] === 'A' ? 'B' : 'A') +
    cookie.slice(signatureIndex + 1);
  for (const invalid of [AUTH.cookie + '=' + expired, altered]) {
    await error(
      await request('/auth/me', undefined, { cookie: invalid }),
      401,
      ERROR_CODES.sessionExpired,
    );
  }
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

test('rejected cover uploads explain the problem without storing any files or books', async () => {
  const sendUpload = (body: string | FormData, contentType?: string) =>
    fetch(base + '/books', {
      method: 'POST',
      headers: {
        Cookie: adminCookie,
        Origin: settings.APP_ORIGIN,
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
      body,
    });
  const coverFiles = getConnectedDatabase().collection('bookCovers.files');
  const filesBefore = await coverFiles.countDocuments();
  const booksBefore = await models().books.countDocuments();

  const unsupported = await error(
    await sendUpload('{}', 'application/json'),
    415,
    ERROR_CODES.unsupportedMediaType,
  );
  assert.equal(unsupported.details?.[0]?.field, 'cover');
  const malformed = await error(
    await sendUpload('incomplete upload', 'multipart/form-data'),
    400,
    ERROR_CODES.badRequest,
  );
  assert.match(malformed.details?.[0]?.message ?? '', /Attach the cover again/);
  const noCover = new FormData();
  noCover.set('book', '{}');
  const missing = await error(
    await sendUpload(noCover),
    400,
    ERROR_CODES.validation,
  );
  assert.equal(missing.details?.[0]?.field, 'cover');
  await error(
    await upload(
      'Too large',
      4,
      adminCookie,
      Buffer.alloc(settings.MAX_COVER_BYTES + 1),
    ),
    413,
    ERROR_CODES.fileTooLarge,
  );
  const wide = await sharp({
    create: {
      width: LIMITS.coverPixelsPerSide + 1,
      height: 1,
      channels: 3,
      background: 'white',
    },
  })
    .webp()
    .toBuffer();
  const wrongType = await sharp(cover).resize(16).png().toBuffer();
  for (const bytes of [wide, wrongType, cover.subarray(0, 32)]) {
    await error(
      await upload('Invalid image', 2, adminCookie, bytes),
      415,
      ERROR_CODES.unsupportedFile,
    );
  }
  assert.equal(await coverFiles.countDocuments(), filesBefore);
  assert.equal(await models().books.countDocuments(), booksBefore);
});

test('cover cleanup removes incomplete uploads and preserves referenced covers', async () => {
  const book = await data<BookDto>(await upload('Protected cover'), 201);
  const stored = await models().books.findOne({ _id: new ObjectId(book.id) });
  assert.ok(stored);
  const chunks = getConnectedDatabase().collection('bookCovers.chunks');
  const orphanId = new ObjectId();
  await chunks.insertOne({ files_id: orphanId, n: 0, data: cover });
  assert.equal(await deleteUnusedCover(orphanId), true);
  assert.equal(await chunks.countDocuments({ files_id: orphanId }), 0);
  assert.equal(await deleteUnusedCover(stored.coverFileId), false);
  assert.equal((await fetch(new URL(book.coverUrl, base))).status, 200);
  await error(
    await request('/books/' + orphanId),
    404,
    ERROR_CODES.bookNotFound,
  );
});

test('cart reads and rejected writes are side effect free and first writes use version checks', async () => {
  const reader = await account('new-cart');
  const { cookie } = reader;
  const cartOwner = { userId: new ObjectId(reader.user.id) };
  const available = await data<BookDto>(await upload('Cart lifecycle', 4), 201);
  const unavailable = await data<BookDto>(
    await upload('Cart unavailable', 0),
    201,
  );
  const initial = await data<CartDto>(
    await request('/cart', undefined, { cookie }),
  );
  assert.equal(initial.version, 0);
  assert.deepEqual(initial.items, []);

  const quantity = await error(
    await add(cookie, unavailable.id),
    409,
    ERROR_CODES.insufficientStock,
  );
  assert.equal(quantity.details?.[0]?.field, 'quantity');
  const merge = await error(
    await request(
      '/cart/merge',
      {
        mergeId: randomUUID(),
        items: [available, unavailable].map((book) => ({
          bookId: book.id,
          format: 'Hardcover',
          quantity: 1,
        })),
      },
      { cookie },
    ),
    409,
    ERROR_CODES.insufficientStock,
  );
  assert.equal(merge.details?.[0]?.field, 'items.1.quantity');
  assert.equal(await models().carts.countDocuments(cartOwner), 0);
  assert.equal(await models().receipts.countDocuments(cartOwner), 0);

  const [left, right] = await Promise.all([
    add(cookie, available.id),
    add(cookie, available.id),
  ]);
  const [accepted, conflicted] =
    left.status === 200 ? [left, right] : [right, left];
  const created = await data<CartDto>(accepted);
  assert.equal(created.version, 1);
  await error(conflicted, 409, ERROR_CODES.cartChanged);
  assert.equal(await models().carts.countDocuments(cartOwner), 1);

  const line = '/cart/items/' + available.id + '/Hardcover';
  const edited = await data<CartDto>(
    await request(
      line,
      {
        expectedVersion: 1,
        quantity: 2,
      },
      { cookie, method: 'PATCH' },
    ),
  );
  assert.equal(edited.version, 2);
  assert.equal(edited.items[0]?.quantity, 2);
  const removed = await data<CartDto>(
    await request(line + '?expectedVersion=2', undefined, {
      cookie,
      method: 'DELETE',
    }),
  );
  assert.equal(removed.version, 3);
  assert.deepEqual(removed.items, []);
  await error(
    await request(line + '?expectedVersion=3', undefined, {
      cookie,
      method: 'DELETE',
    }),
    404,
    ERROR_CODES.cartItemNotFound,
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

test('checkout detects a stale version and the worker distinguishes SMTP authentication from recipient rejection', async (context) => {
  const { cookie } = await account('checkout-retry');
  await error(await pay(cookie, 0), 409, ERROR_CODES.cartEmpty);
  const book = await data<BookDto>(await upload('Checkout retry', 2), 201);
  const cart = await data<CartDto>(await add(cookie, book.id));
  const [left, right] = await Promise.all([
    pay(cookie, cart.version),
    pay(cookie, cart.version),
  ]);
  const [accepted, conflicted] =
    left.status === 201 ? [left, right] : [right, left];
  const order = await data<OrderDto>(accepted, 201);
  await error(conflicted, 409, ERROR_CODES.cartChanged);
  const listing = await request('/orders', undefined, { cookie });
  assert.equal(listing.status, 200);
  const orders = (await listing.json()) as PaginatedResponse<OrderDto>;
  assert.equal(orders.meta.totalItems, 1);
  assert.equal(orders.data[0]?.id, order.id);

  const job = { orderId: new ObjectId(order.id) };
  const now = new Date();
  const log = context.mock.method(console, 'warn', () => {});
  const rejectSmtp = (command: string, responseCode: number) => async () => {
    throw Object.assign(new Error('private SMTP rejection details'), {
      command,
      responseCode,
    });
  };
  assert.equal(await processNextEmail(rejectSmtp('AUTH', 535), now), true);
  const pending = await models().emailJobs.findOne(job);
  assert.equal(pending?.status, EMAIL_STATUS.pending);
  assert.equal(pending.lastErrorCode, EMAIL.errors.temporaryFailure);
  assert.equal(pending.attempts, 1);
  assert.equal(
    pending.nextAttemptAt.getTime(),
    now.getTime() + EMAIL.retryBackoffMs[0],
  );
  assert.equal(await processNextEmail(rejectSmtp('RCPT TO', 550), now), false);
  assert.equal(
    await processNextEmail(rejectSmtp('RCPT TO', 550), pending.nextAttemptAt),
    true,
  );
  const failed = await models().emailJobs.findOne(job);
  assert.equal(failed?.status, EMAIL_STATUS.failed);
  assert.equal(failed.lastErrorCode, EMAIL.errors.recipientRejected);
  assert.equal(failed.attempts, 2);
  assert.equal(failed.leaseToken, undefined);
  assert.equal(log.mock.callCount(), 2);
  assert.ok(
    !JSON.stringify(log.mock.calls.map(({ arguments: args }) => args)).includes(
      'private SMTP',
    ),
  );
});

test('the worker recovers expired leases, stops exhausted jobs, and escapes receipt text in HTML', async (context) => {
  const { cookie } = await account('worker-lease');
  const book = await data<BookDto>(await upload('Music & <Poetry>', 3), 201);
  const firstCart = await data<CartDto>(await add(cookie, book.id));
  const first = await data<OrderDto>(await pay(cookie, firstCart.version), 201);
  const secondCart = await data<CartDto>(
    await add(cookie, book.id, firstCart.version + 1),
  );
  const second = await data<OrderDto>(
    await pay(cookie, secondCart.version),
    201,
  );
  const availableJob = { orderId: new ObjectId(first.id) };
  const exhaustedJob = { orderId: new ObjectId(second.id) };
  const { emailJobs } = models();
  const leaseUntil = new Date();
  for (const [filter, attempts] of [
    [availableJob, 1],
    [exhaustedJob, EMAIL.maxAttempts],
  ] as const) {
    await emailJobs.updateOne(filter, {
      $set: {
        status: EMAIL_STATUS.processing,
        leaseUntil,
        leaseToken: randomUUID(),
        attempts,
      },
    });
  }

  const log = context.mock.method(console, 'warn', () => {});
  const send = context.mock.fn<SendConfirmation>(
    async (id, _recipient, order) => {
      assert.equal(id, first.id);
      const confirmation = renderConfirmation(id, order);
      assert.match(confirmation.text, /Music & <Poetry>/);
      assert.match(confirmation.html, /Music &amp; &lt;Poetry&gt;/);
    },
  );
  assert.equal(
    await processNextEmail(send, new Date(leaseUntil.getTime() - 1)),
    false,
  );
  assert.equal(await processNextEmail(send, leaseUntil), true);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(log.mock.callCount(), 1);
  const sent = await emailJobs.findOne(availableJob);
  assert.equal(sent?.status, EMAIL_STATUS.sent);
  assert.equal(sent.attempts, 2);
  assert.equal(sent.leaseToken, undefined);
  const failed = await emailJobs.findOne(exhaustedJob);
  assert.equal(failed?.status, EMAIL_STATUS.failed);
  assert.equal(failed.lastErrorCode, EMAIL.errors.leaseExhausted);
});

test('login supports old hashes and rejects invalid JWT claims even when fingerprints exist', async () => {
  const oldPassword = randomUUID().slice(0, 10);
  const email = randomUUID() + '@example.test';
  const { users } = models();
  const { insertedId } = await users.insertOne({
    email,
    name: 'Reader',
    passwordHash: await bcrypt.hash(oldPassword, settings.BCRYPT_ROUNDS),
    role: 'USER',
    createdAt: new Date(),
  });
  const login = await request('/auth/login', { email, password: oldPassword });
  await data(login);
  const cookie = login.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(cookie);
  await data(await request('/auth/me', undefined, { cookie }));
  const options = {
    algorithm: AUTH.algorithm,
    subject: insertedId.toHexString(),
    audience: settings.JWT_AUDIENCE,
    issuer: settings.JWT_ISSUER,
    expiresIn: settings.JWT_TTL_SECONDS,
    jwtid: randomUUID(),
  };
  for (const change of [
    { algorithm: 'HS512' as const },
    { issuer: 'other' },
    { audience: 'other' },
    { expiresIn: -1 },
    { expiresIn: settings.JWT_TTL_SECONDS + 1 },
    { jwtid: 'bad-id' },
  ]) {
    const token = jwt.sign({}, settings.JWT_SECRET, { ...options, ...change });
    await users.updateOne(
      { _id: insertedId },
      {
        $push: {
          sessionHashes: createHash('sha256').update(token).digest('hex'),
        },
      },
    );
    await error(
      await request('/auth/me', undefined, {
        cookie: AUTH.cookie + '=' + token,
      }),
      401,
      ERROR_CODES.sessionExpired,
    );
  }
  await data(await request('/auth/login', { email, password: oldPassword }));
  assert.equal(
    (await users.findOne({ _id: insertedId }))?.sessionHashes?.length,
    AUTH.maxSessions,
  );
  await error(
    await request('/auth/me', undefined, { cookie }),
    401,
    ERROR_CODES.sessionExpired,
  );
});

test('checkout rejects client fees, IDs and invalid stored lines, then concurrent retries commit once', async () => {
  const { user, cookie } = await account('fees');
  const book = await data<BookDto>(await upload('Fee validation', 4), 201);
  const cart = await data<CartDto>(await add(cookie, book.id));
  const owner = { userId: new ObjectId(user.id) };
  const key = randomUUID();
  for (const extra of [
    { totalFeeMinor: 0 },
    { userId: user.id },
    { dueDate: new Date() },
  ]) {
    await error(
      await request(
        '/orders/checkout',
        { cartVersion: cart.version, ...extra },
        { cookie, key },
      ),
      400,
      ERROR_CODES.validation,
    );
  }
  await models().carts.updateOne(owner, { $set: { 'items.0.quantity': -1 } });
  await error(
    await pay(cookie, cart.version, key),
    500,
    ERROR_CODES.internalError,
  );
  assert.equal(await models().orders.countDocuments(owner), 0);
  await models().carts.updateOne(owner, { $set: { 'items.0.quantity': 2 } });
  const responses = await Promise.all([
    pay(cookie, cart.version, key),
    pay(cookie, cart.version, key),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
  const [one, two] = await Promise.all(
    responses.map((r) => data<OrderDto>(r, r.status)),
  );
  assert.ok(one && two);
  assert.equal(one.id, two.id);
  assert.equal(one.totalFeeMinor, settings.RENTAL_FEE_MINOR * 2);
  assert.equal(
    (await models().books.findOne({ _id: new ObjectId(book.id) }))?.formats[0]
      ?.availableCopies,
    2,
  );
  assert.equal(await models().orders.countDocuments(owner), 1);
  assert.equal(
    await models().emailJobs.countDocuments({ orderId: new ObjectId(one.id) }),
    1,
  );
});

test('cover audit previews and removes only stale unreferenced files and incomplete chunks', async () => {
  const db = getConnectedDatabase();
  const files = db.collection(COVER.bucket + '.files');
  const chunks = db.collection(COVER.bucket + '.chunks');
  const oldDate = new Date(Date.now() - 2 * COVER.orphanAgeMs);
  const oldId = () =>
    ObjectId.createFromTime(Math.floor(oldDate.getTime() / 1000));
  const { insertedId } = await files.insertOne({
    metadata: { purpose: COVER.purpose },
    uploadDate: oldDate,
  });
  const recent = await files.insertOne({
    metadata: { purpose: COVER.purpose },
    uploadDate: new Date(),
  });
  const referenced = await models().books.findOne({});
  assert.ok(referenced);
  await files.updateOne(
    { _id: referenced.coverFileId },
    { $set: { uploadDate: oldDate } },
  );
  const orphan = oldId();
  await chunks.insertOne({ _id: oldId(), files_id: orphan, n: 0, data: cover });
  const active = ObjectId.createFromTime(
    Math.floor(oldDate.getTime() / 1000) + 1,
  );
  await chunks.insertOne({ files_id: active, n: 0, data: cover });
  assert.deepEqual(await auditCovers(), {
    candidates: 2,
    removed: 0,
    deletionRequested: false,
  });
  assert.deepEqual(await auditCovers(true), {
    candidates: 2,
    removed: 2,
    deletionRequested: true,
  });
  assert.equal(await files.countDocuments({ _id: insertedId }), 0);
  assert.equal(await chunks.countDocuments({ files_id: orphan }), 0);
  assert.equal(await chunks.countDocuments({ files_id: active }), 1);
  assert.equal(await files.countDocuments({ _id: recent.insertedId }), 1);
  assert.equal(await files.countDocuments({ _id: referenced.coverFileId }), 1);
});
