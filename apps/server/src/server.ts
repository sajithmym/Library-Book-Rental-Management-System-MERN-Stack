import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { createApp } from './app.js';
import {
  checkDatabase,
  closeDatabase,
  connectDatabase,
  getConnectedDatabase,
} from './config/db.js';
import {
  MigrationError,
  requireCurrentDatabaseSchema,
} from './migrations/migrations.js';
import { loadSettings } from './config/settings.js';
import { loadRuntimeConfig } from './config/env.js';

const SHUTDOWN_TIMEOUT_MS = 8_000;

function registerShutdown(server: Server): void {
  let shuttingDown = false;

  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;

    const deadline = setTimeout(() => {
      console.error('API shutdown timed out.');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    } catch {
      console.error('The HTTP server could not close cleanly.');
      process.exitCode = 1;
    } finally {
      await disconnectSafely();
      clearTimeout(deadline);
    }
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

async function disconnectSafely(): Promise<void> {
  try {
    await closeDatabase();
  } catch {
    console.error('MongoDB could not close cleanly.');
    process.exitCode = 1;
  }
}

async function start(): Promise<void> {
  const config = loadRuntimeConfig();
  const settings = loadSettings();

  try {
    await connectDatabase(config.MONGODB_URI);
    await requireCurrentDatabaseSchema(getConnectedDatabase());
  } catch (error) {
    if (error instanceof MigrationError) throw error;
    throw new Error(
      'MongoDB startup failed. Check connection settings and replica-set readiness.',
      { cause: error },
    );
  }

  const server = createServer(createApp(checkDatabase, settings));

  try {
    server.listen(config.PORT, config.API_HOST);
    await once(server, 'listening');
  } catch {
    throw new Error(
      'The API could not listen. Check API_HOST and whether PORT is in use.',
    );
  }

  registerShutdown(server);
  console.info(`Library API listening on ${config.API_HOST}:${config.PORT}.`);
}

try {
  await start();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'API startup failed.');
  process.exitCode = 1;
  await disconnectSafely();
}
