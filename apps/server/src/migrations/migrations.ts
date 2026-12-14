import { MongoServerError } from 'mongodb';
import type { Db } from 'mongodb';
import { createLibraryCollections } from './001-library-collections.js';

const migrations = [
  { id: '001-library-collections', apply: createLibraryCollections },
] as const;

interface AppliedMigration {
  _id: string;
  appliedAt: Date;
}

const ledgerName = 'schemaMigrations';

export class MigrationError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'MigrationError';
  }
}

export async function getMigrationStatus(db: Db) {
  const applied = await db
    .collection<AppliedMigration>(ledgerName)
    .find()
    .sort({ _id: 1 })
    .toArray();

  if (applied.some(({ _id }, index) => _id !== migrations[index]?.id)) {
    throw new MigrationError(
      'The database migration history does not match this version of the application.',
    );
  }

  return {
    applied,
    pending: migrations.slice(applied.length).map(({ id }) => id),
  };
}

export async function requireCurrentDatabaseSchema(db: Db) {
  const { pending } = await getMigrationStatus(db);
  if (pending.length) {
    throw new MigrationError(
      'Database migrations are pending. Run npm run db:migrate before starting the library.',
    );
  }
}

export async function applyMigrations(db: Db): Promise<string[]> {
  const { applied } = await getMigrationStatus(db);
  const ledger = db.collection<AppliedMigration>(ledgerName);
  const completed: string[] = [];

  for (const migration of migrations.slice(applied.length)) {
    try {
      // Migration steps must be safe to retry after a partially completed run.
      await migration.apply(db);
      const result = await ledger.updateOne(
        { _id: migration.id },
        { $setOnInsert: { appliedAt: new Date() } },
        { upsert: true, writeConcern: { w: 'majority' } },
      );
      if (result.upsertedCount) completed.push(migration.id);
    } catch (error) {
      const code = error instanceof MongoServerError ? error.code : undefined;
      throw new MigrationError(
        'Migration ' +
          migration.id +
          ' failed' +
          (code === undefined ? '.' : ' (MongoDB code ' + code + ').'),
        { cause: error },
      );
    }
  }

  return completed;
}
