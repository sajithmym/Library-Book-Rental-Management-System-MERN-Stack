import { setTimeout as delay } from 'node:timers/promises';
import {
  connectDatabase,
  closeDatabase,
  getConnectedDatabase,
} from './config/db.js';
import { loadRuntimeConfig } from './config/env.js';
import {
  MigrationError,
  requireCurrentDatabaseSchema,
} from './migrations/migrations.js';
import { loadSettings } from './config/settings.js';
import { createEmailService } from './modules/email/email.service.js';
import { processNextEmail } from './modules/email/email.worker.js';

async function run() {
  const runtime = loadRuntimeConfig();
  const settings = loadSettings();
  await connectDatabase(runtime.MONGODB_URI);
  await requireCurrentDatabaseSchema(getConnectedDatabase());
  const mail = createEmailService(settings);
  const stopSignal = new AbortController();
  const stop = () => stopSignal.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  console.info('Rental email worker is running.');
  try {
    while (!stopSignal.signal.aborted) {
      try {
        if (await processNextEmail(mail.send)) continue;
      } catch {
        console.warn('Email queue processing failed. The worker will retry.');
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
  console.error(
    error instanceof MigrationError
      ? error.message
      : 'Email worker could not start or continue.',
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
