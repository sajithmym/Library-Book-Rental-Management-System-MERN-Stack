import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { createApp } from './app.js';
import {
  checkDatabase,
  DatabaseConnectionError,
  closeDatabaseOnExit,
  connectDatabase,
  getConnectedDatabase,
} from './config/db.js';
import {
  MigrationError,
  requireCurrentDatabaseSchema,
} from './migrations/migrations.js';
import {
  ConfigurationError,
  loadSettings,
  MESSAGES,
  SERVER,
} from './config/settings.js';
import { loadRuntimeConfig } from './config/env.js';

function registerShutdown(server: Server): void {
  let shuttingDown = false;

  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;

    const deadline = setTimeout(() => {
      console.error(MESSAGES.startup.apiShutdownTimeout);
      process.exit(1);
    }, SERVER.shutdownTimeoutMs).unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    } catch {
      console.error(MESSAGES.startup.apiShutdown);
      process.exitCode = 1;
    } finally {
      await closeDatabaseOnExit();
      clearTimeout(deadline);
    }
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

async function start(): Promise<void> {
  const config = loadRuntimeConfig();
  const settings = loadSettings();

  await connectDatabase(config.MONGODB_URI);
  await requireCurrentDatabaseSchema(getConnectedDatabase());

  const server = createServer(createApp(checkDatabase, settings));

  try {
    server.listen(config.PORT, config.API_HOST);
    await once(server, 'listening');
  } catch (error) {
    throw new ConfigurationError(MESSAGES.startup.apiBind, { cause: error });
  }

  registerShutdown(server);
  console.info(MESSAGES.startup.apiListening(config.API_HOST, config.PORT));
}

try {
  await start();
} catch (error) {
  console.error(
    error instanceof MigrationError ||
      error instanceof ConfigurationError ||
      error instanceof DatabaseConnectionError
      ? error.message
      : MESSAGES.startup.apiFailed,
  );
  process.exitCode = 1;
  await closeDatabaseOnExit();
}
