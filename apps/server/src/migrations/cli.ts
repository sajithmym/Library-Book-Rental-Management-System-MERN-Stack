import {
  closeDatabaseOnExit,
  connectDatabase,
  DatabaseConnectionError,
  getConnectedDatabase,
} from '../config/db.js';
import { ConfigurationError, DATABASE, MESSAGES } from '../config/settings.js';
import { loadRuntimeConfig } from '../config/env.js';
import {
  applyMigrations,
  getMigrationStatus,
  MigrationError,
} from './migrations.js';

async function run() {
  const { apply, status } = DATABASE.migrationCommands;
  const command = process.argv[2] ?? apply;
  if (command !== apply && command !== status) {
    throw new MigrationError(MESSAGES.migrations.command);
  }
  const { MONGODB_URI } = loadRuntimeConfig();
  await connectDatabase(MONGODB_URI);
  const db = getConnectedDatabase();

  if (command === status) {
    const { applied, pending } = await getMigrationStatus(db);
    for (const { _id, appliedAt } of applied) {
      console.info(MESSAGES.migrations.applied(_id, appliedAt));
    }
    for (const id of pending) console.info(MESSAGES.migrations.pendingId(id));
    return;
  }

  const applied = await applyMigrations(db);
  for (const id of applied) console.info(MESSAGES.migrations.applied(id));
  if (!applied.length) console.info(MESSAGES.migrations.upToDate);
}

try {
  await run();
} catch (error) {
  console.error(
    error instanceof MigrationError ||
      error instanceof ConfigurationError ||
      error instanceof DatabaseConnectionError
      ? error.message
      : MESSAGES.migrations.failed,
  );
  process.exitCode = 1;
} finally {
  await closeDatabaseOnExit();
}
