import mongoose from 'mongoose';

const SERVER_SELECTION_TIMEOUT_MS = 3_000;
const HEALTH_TIMEOUT_MS = 2_000;

export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
  });
  const topology: { setName?: unknown; msg?: unknown } =
    await getConnectedDatabase()
      .admin()
      .command({ hello: 1 }, { timeoutMS: HEALTH_TIMEOUT_MS });

  if (typeof topology.setName !== 'string' && topology.msg !== 'isdbgrid') {
    throw new Error('A MongoDB replica set or sharded cluster is required.');
  }

  await checkDatabase();
}

export async function checkDatabase(): Promise<void> {
  await getConnectedDatabase().command(
    { ping: 1 },
    { timeoutMS: HEALTH_TIMEOUT_MS },
  );
}

export async function closeDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export function getConnectedDatabase() {
  const { db, readyState } = mongoose.connection;

  if (readyState !== mongoose.ConnectionStates.connected || !db) {
    throw new Error('MongoDB is disconnected.');
  }

  return db;
}
