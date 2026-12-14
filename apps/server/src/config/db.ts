import { log } from './logger.js';
import mongoose from 'mongoose';
import { DATABASE, MESSAGES } from './settings.js';

export class DatabaseConnectionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DatabaseConnectionError';
  }
}

export async function connectDatabase(uri: string): Promise<void> {
  try {
    await mongoose.connect(uri, {
      connectTimeoutMS: DATABASE.serverSelectionTimeoutMs,
      waitQueueTimeoutMS: DATABASE.serverSelectionTimeoutMs,
      socketTimeoutMS: DATABASE.socketTimeoutMs,
      readPreference: 'primary',
      serverSelectionTimeoutMS: DATABASE.serverSelectionTimeoutMs,
    });
    await checkDatabase();
  } catch (error) {
    if (error instanceof DatabaseConnectionError) throw error;
    throw new DatabaseConnectionError(MESSAGES.startup.database, {
      cause: error,
    });
  }
}

export async function checkDatabase(): Promise<void> {
  const topology: {
    setName?: unknown;
    msg?: unknown;
    isWritablePrimary?: unknown;
  } = await getConnectedDatabase()
    .admin()
    .command({ hello: 1, maxTimeMS: DATABASE.healthTimeoutMs });

  if (
    topology.msg !== DATABASE.mongosIdentifier &&
    (typeof topology.setName !== 'string' ||
      topology.isWritablePrimary !== true)
  ) {
    throw new DatabaseConnectionError(MESSAGES.startup.replica);
  }
}

export async function closeDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export async function closeDatabaseOnExit(): Promise<void> {
  try {
    await closeDatabase();
  } catch {
    log('error', MESSAGES.startup.databaseShutdown);
    process.exitCode = 1;
  }
}

export function getConnectedDatabase() {
  const { db, readyState } = mongoose.connection;

  if (readyState !== mongoose.ConnectionStates.connected || !db) {
    throw new DatabaseConnectionError(MESSAGES.startup.disconnected);
  }

  return db;
}
