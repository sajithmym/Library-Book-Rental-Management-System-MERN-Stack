import { log } from './config/logger.js';
import { onShutdown } from './common/shutdown.js';
import { setTimeout as delay } from 'node:timers/promises';
import {
  connectDatabase,
  DatabaseConnectionError,
  closeDatabaseOnExit,
  getConnectedDatabase,
} from './config/db.js';
import { loadRuntimeConfig } from './config/env.js';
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
import { createEmailService } from './modules/email/email.service.js';
import { processNextEmail } from './modules/email/email.worker.js';

async function run() {
  const runtime = loadRuntimeConfig();
  const settings = loadSettings();
  await connectDatabase(runtime.MONGODB_URI);
  await requireCurrentDatabaseSchema(getConnectedDatabase());
  const mail = createEmailService(settings);
  const stopSignal = new AbortController();
  onShutdown(SERVER.workerShutdownMs, () => stopSignal.abort());
  log('info', MESSAGES.startup.workerStarted);
  try {
    while (!stopSignal.signal.aborted) {
      try {
        if (await processNextEmail(mail.send)) continue;
      } catch {
        log('warn', MESSAGES.logs.emailProcessingFailed);
      }
      await delay(settings.EMAIL_POLL_MS, undefined, {
        signal: stopSignal.signal,
      }).catch((error) => {
        if (!stopSignal.signal.aborted) throw error;
      });
    }
  } finally {
    mail.close();
  }
}

try {
  await run();
} catch (error) {
  log(
    'error',
    error instanceof MigrationError ||
      error instanceof ConfigurationError ||
      error instanceof DatabaseConnectionError
      ? error.message
      : MESSAGES.startup.workerFailed,
  );
  process.exitCode = 1;
} finally {
  await closeDatabaseOnExit();
}
