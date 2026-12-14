import { log } from './config/logger.js';
import { onShutdown } from './common/shutdown.js';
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
  HTTP,
  SERVER,
} from './config/settings.js';
import { loadRuntimeConfig } from './config/env.js';

function registerShutdown(server: Server): void {
  onShutdown(SERVER.shutdownTimeoutMs, () => {
    server.close((error) => {
      if (error) {
        log('error', MESSAGES.startup.apiShutdown);
        process.exitCode = 1;
      }
      void closeDatabaseOnExit();
    });
  });
}

async function start(): Promise<void> {
  const config = loadRuntimeConfig();
  const settings = loadSettings();

  await connectDatabase(config.MONGODB_URI);
  await requireCurrentDatabaseSchema(getConnectedDatabase());

  const server = createServer(
    HTTP.timeouts,
    createApp(checkDatabase, settings),
  );
  server.setTimeout(HTTP.socketIdleMs);

  try {
    server.listen(config.PORT, config.API_HOST);
    await once(server, 'listening');
  } catch (error) {
    throw new ConfigurationError(MESSAGES.startup.apiBind, { cause: error });
  }

  registerShutdown(server);
  log('info', MESSAGES.startup.apiListening(config.API_HOST, config.PORT));
}

try {
  await start();
} catch (error) {
  log(
    'error',
    error instanceof MigrationError ||
      error instanceof ConfigurationError ||
      error instanceof DatabaseConnectionError
      ? error.message
      : MESSAGES.startup.apiFailed,
  );
  process.exitCode = 1;
  await closeDatabaseOnExit();
}
