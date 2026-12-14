import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { LIMITS } from '@library/shared';
import { loadConfig } from '../src/config/env.js';
import { loadSettings } from '../src/config/settings.js';
import { loginSchema } from '@library/shared/validation';
import { registerSchema } from '../src/modules/auth/auth.schema.js';
import { addSchema, mergeSchema } from '../src/modules/cart/cart.schema.js';
import { rentalFee, totalFee } from '../src/modules/cart/fees.js';

test('registration counts Unicode code points, blocks common variants and respects bcrypt byte limits', () => {
  const credentials = { email: 'person@example.test', name: 'Reader' };
  const valid = (password: string) =>
    registerSchema.safeParse({ ...credentials, password }).success;
  const phrase = 'maple river fox';
  assert.equal(phrase.length, LIMITS.passwordMin);
  assert.ok(valid(phrase));
  assert.ok(!valid(phrase.slice(1)));
  assert.ok(!valid('📚' + phrase.slice(2)));
  assert.ok(valid('📚' + phrase.slice(1)));
  assert.ok(!valid(phrase + '📚'.repeat(15)));
  for (const weak of [
    'Password123456789!',
    '123456789012345',
    'passwordpassword',
    'qwertyuiop123456',
    'aaaaaaaaaaaaaaa',
    'LibraryPassword1!',
    ' '.repeat(15),
  ]) {
    assert.ok(!valid(weak));
  }
  assert.ok(
    loginSchema.safeParse({
      email: credentials.email,
      password: phrase.slice(1),
    }).success,
  );
});

test('production rejects placeholder secrets, invalid origins, unsafe database settings and incomplete SMTP', () => {
  const config = {
    NODE_ENV: 'production',
    JWT_SECRET: randomBytes(32).toString('hex'),
    APP_ORIGIN: 'https://example.test',
    SMTP_USER: 'sender',
    SMTP_PASS: randomBytes(16).toString('hex'),
  };
  assert.doesNotThrow(() => loadSettings(config));
  for (const entry of [
    { JWT_SECRET: 'x'.repeat(48) },
    { JWT_SECRET: 'replace-' + config.JWT_SECRET },
    { APP_ORIGIN: 'http://example.test' },
    { APP_ORIGIN: 'https://example.test/path' },
    { SMTP_PASS: '' },
    { JWT_TTL_SECONDS: '1e3' },
    { BCRYPT_ROUNDS: '8' },
    { MAX_COVER_BYTES: '99999999' },
  ]) {
    assert.throws(
      () => loadSettings({ ...config, ...entry }),
      (error) =>
        error instanceof Error && !error.message.includes(config.JWT_SECRET),
    );
  }
  const uri =
    'mongodb://reader:' + config.SMTP_PASS + '@example.test/library?tls=true';
  assert.doesNotThrow(() => loadConfig({ ...config, MONGODB_URI: uri }));
  for (const MONGODB_URI of [
    uri.replace('true', 'false'),
    uri + '&tlsInsecure=true',
    uri.replace('/library', '/'),
    'mongodb://example.test/library?tls=true',
  ]) {
    assert.throws(() => loadConfig({ ...config, MONGODB_URI }), {
      message: 'Check the environment variables: MONGODB_URI.',
    });
  }
});

test('fee helpers reject invalid quantities and unsafe arithmetic', () => {
  assert.deepEqual(rentalFee(123, 2), {
    unitFeeMinor: 123,
    lineTotalMinor: 246,
  });
  for (const quantity of [0, -1, 1.5, LIMITS.quantity + 1])
    assert.throws(() => rentalFee(100, quantity));
  assert.throws(() => rentalFee(Number.MAX_SAFE_INTEGER, 2));
  assert.throws(() =>
    totalFee([
      { lineTotalMinor: Number.MAX_SAFE_INTEGER },
      { lineTotalMinor: 1 },
    ]),
  );
});

test('cart requests reject unexpected fields, invalid counts and duplicate book formats', () => {
  const item = {
    bookId: '0123456789abcdef01234567',
    format: 'Paperback',
    quantity: 1,
  };
  const add = { ...item, expectedVersion: 0 };
  assert.ok(addSchema.safeParse(add).success);
  for (const quantity of [0, 1.5, '1', LIMITS.quantity + 1])
    assert.ok(!addSchema.safeParse({ ...add, quantity }).success);
  assert.ok(!addSchema.safeParse({ ...add, unitFeeMinor: 1 }).success);
  const mergeId = '6a4f869e-b187-44bd-b576-744693aaafb7';
  assert.ok(!mergeSchema.safeParse({ mergeId, items: [] }).success);
  assert.ok(
    !mergeSchema.safeParse({
      mergeId,
      items: [item, { ...item, bookId: item.bookId.toUpperCase() }],
    }).success,
  );
  assert.ok(
    mergeSchema.safeParse({
      mergeId,
      items: [item, { ...item, format: 'Hardcover' }],
    }).success,
  );
});
