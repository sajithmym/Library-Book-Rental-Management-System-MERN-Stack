import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MongoClient, MongoServerError } from 'mongodb';
import type { Db } from 'mongodb';
import {
  applyMigrations,
  getMigrationStatus,
  requireCurrentDatabaseSchema,
} from '../../src/migrations/migrations.js';

const uri = process.env.TEST_MONGODB_URI;
if (!uri)
  throw new Error('TEST_MONGODB_URI must point to a test-owned replica set.');
const client = new MongoClient(uri);
const testPrefix = 'library_migration_test_';
const databases = new Set<Db>();
const baseline = '001-library-collections';

function createTestDatabase() {
  const database = client.db(testPrefix + randomUUID().replaceAll('-', ''));
  databases.add(database);
  return database;
}

before(async () => {
  await client.connect();
  const hello = await client.db('admin').command({ hello: 1 });
  assert.ok(
    hello.setName && hello.isWritablePrimary,
    'Use a test replica-set primary.',
  );
});

after(async () => {
  try {
    for (const database of databases) {
      assert.match(
        database.databaseName,
        /^library_migration_test_[a-f0-9]{32}$/,
      );
      await database.dropDatabase();
    }
  } finally {
    await client.close();
  }
});

test('records one baseline and creates all domain and GridFS indexes on an empty database', async () => {
  const db = createTestDatabase();
  assert.deepEqual(await getMigrationStatus(db), {
    applied: [],
    pending: [baseline],
  });
  assert.deepEqual(
    await db.listCollections({}, { nameOnly: true }).toArray(),
    [],
  );
  await assert.rejects(
    requireCurrentDatabaseSchema(db),
    /migrations are pending/,
  );

  assert.deepEqual(await applyMigrations(db), [baseline]);
  await requireCurrentDatabaseSchema(db);
  const status = await getMigrationStatus(db);
  assert.deepEqual(status.pending, []);
  assert.deepEqual(
    status.applied.map((entry) => entry._id),
    [baseline],
  );
  assert.ok(status.applied[0]?.appliedAt instanceof Date);

  const expected = new Map([
    ['users', ['email_1']],
    [
      'books',
      [
        'seedKey_1',
        'category_1',
        'formats.format_1',
        'createdAt_-1__id_-1',
        'coverFileId_1',
      ],
    ],
    ['carts', ['userId_1']],
    ['cartMergeReceipts', ['userId_1_mergeId_1']],
    ['orders', ['userId_1_idempotencyKey_1', 'userId_1_orderDate_-1__id_-1']],
    [
      'emailJobs',
      ['orderId_1', 'status_1_nextAttemptAt_1', 'status_1_leaseUntil_1'],
    ],
    ['bookCovers.files', ['filename_1_uploadDate_1']],
    ['bookCovers.chunks', ['files_id_1_n_1']],
  ]);
  for (const [collection, names] of expected) {
    const indexes = await db.collection(collection).listIndexes().toArray();
    assert.deepEqual(
      indexes.map((index) => index.name).sort(),
      ['_id_', ...names].sort(),
    );
  }
  const seedKey = (await db.collection('books').listIndexes().toArray()).find(
    (index) => index.name === 'seedKey_1',
  );
  assert.equal(seedKey?.unique, true);
  assert.deepEqual(seedKey?.partialFilterExpression, {
    seedKey: { $type: 'string' },
  });

  const chunks = db.collection('bookCovers.chunks');
  await chunks.insertOne({ files_id: 'fixture', n: 0 });
  await assert.rejects(
    chunks.insertOne({ files_id: 'fixture', n: 0 }),
    (error: unknown) =>
      error instanceof MongoServerError && error.code === 11000,
  );
  assert.deepEqual(await applyMigrations(db), []);
  assert.deepEqual(await getMigrationStatus(db), status);
});

test('adopts matching legacy indexes and keeps existing documents during a re-run', async () => {
  const db = createTestDatabase();
  const users = db.collection('users');
  await users.createIndex({ email: 1 }, { unique: true });
  const previous = await users.insertOne({ email: 'legacy@example.test' });
  assert.deepEqual(await applyMigrations(db), [baseline]);
  assert.deepEqual(await applyMigrations(db), []);
  assert.equal(await users.countDocuments({ _id: previous.insertedId }), 1);
});

test('leaves a partially applied migration pending and safely resumes after the conflict is fixed', async () => {
  const db = createTestDatabase();
  const chunks = db.collection('bookCovers.chunks');
  await chunks.insertOne({ files_id: 'duplicate-fixture', n: 0 });
  const duplicate = await chunks.insertOne({
    files_id: 'duplicate-fixture',
    n: 0,
  });

  await assert.rejects(
    applyMigrations(db),
    /Migration 001-library-collections failed \(MongoDB code 11000\)/,
  );
  assert.deepEqual(await getMigrationStatus(db), {
    applied: [],
    pending: [baseline],
  });
  assert.equal(await chunks.countDocuments(), 2);
  assert.ok(await db.collection('users').indexExists('email_1'));

  await chunks.deleteOne({ _id: duplicate.insertedId });
  assert.deepEqual(await applyMigrations(db), [baseline]);
  assert.equal(await chunks.countDocuments(), 1);
  await requireCurrentDatabaseSchema(db);
});

test('does not apply changes over a database with an unrecognized migration history', async () => {
  const db = createTestDatabase();
  await db
    .collection<{ _id: string; appliedAt: Date }>('schemaMigrations')
    .insertOne({ _id: '002-future-version', appliedAt: new Date() });
  await assert.rejects(applyMigrations(db), /history does not match/);
  await assert.rejects(
    requireCurrentDatabaseSchema(db),
    /history does not match/,
  );
  assert.deepEqual(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (collection) => collection.name,
    ),
    ['schemaMigrations'],
  );
});
