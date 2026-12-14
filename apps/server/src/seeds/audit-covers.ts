import { log } from '../config/logger.js';
import { closeDatabaseOnExit, connectDatabase } from '../config/db.js';
import { loadRuntimeConfig } from '../config/env.js';
import { ConfigurationError, COVER, MESSAGES } from '../config/settings.js';
import { auditCovers } from '../modules/books/cover.audit.js';

try {
  const flags = process.argv.slice(2);
  if (
    flags.length &&
    (flags.length !== 1 || flags[0] !== COVER.auditDeleteFlag)
  ) {
    throw new ConfigurationError(MESSAGES.audit.usage);
  }
  const { MONGODB_URI } = loadRuntimeConfig();
  await connectDatabase(MONGODB_URI);
  const summary = await auditCovers(flags.length > 0);
  log('info', MESSAGES.audit.summary, summary);
  if (summary.deletionRequested && summary.removed !== summary.candidates)
    process.exitCode = 1;
} catch (error) {
  console.error(
    error instanceof ConfigurationError ? error.message : MESSAGES.audit.failed,
  );
  process.exitCode = 1;
} finally {
  await closeDatabaseOnExit();
}
