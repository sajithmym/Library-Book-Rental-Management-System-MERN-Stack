import {
  closeDatabase,
  connectDatabase,
  getConnectedDatabase,
} from '../config/db.js';
import { loadRuntimeConfig } from '../config/env.js';
import {
  applyMigrations,
  getMigrationStatus,
  MigrationError,
} from './migrations.js';

async function run() {
  const command = process.argv[2] ?? 'apply';
  if (!['apply', 'status'].includes(command)) {
    throw new MigrationError('Use the apply or status migration command.');
  }
  const { MONGODB_URI } = loadRuntimeConfig();
  await connectDatabase(MONGODB_URI);
  const db = getConnectedDatabase();

  if (command === 'status') {
    const { applied, pending } = await getMigrationStatus(db);
    for (const { _id, appliedAt } of applied) {
      console.info('Applied ' + _id + ' at ' + appliedAt.toISOString());
    }
    for (const id of pending) console.info('Pending ' + id);
    return;
  }

  const applied = await applyMigrations(db);
  for (const id of applied) console.info('Applied ' + id);
  if (!applied.length) console.info('Database schema is up to date.');
}

try {
  await run();
} catch (error) {
  console.error(
    error instanceof MigrationError
      ? error.message
      : 'Database migration command failed. Check the connection and database permissions.',
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
