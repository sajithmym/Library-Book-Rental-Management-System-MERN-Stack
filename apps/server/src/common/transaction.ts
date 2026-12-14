import { ERROR_CODES } from '@library/shared';
import type { ClientSession } from 'mongodb';
import mongoose from 'mongoose';
import { DATABASE } from '../config/settings.js';
import { AppError } from './http/errors.js';

export function transaction<T>(run: (session: ClientSession) => Promise<T>) {
  const deadline = performance.now() + DATABASE.transactionMs;
  function checkDeadline() {
    if (performance.now() >= deadline)
      throw new AppError(ERROR_CODES.serviceUnavailable);
  }
  return mongoose.connection.getClient().withSession((session) =>
    session.withTransaction(
      async () => {
        // The driver retries the callback on transient errors. Refuse late retries and late commits.
        checkDeadline();
        const result = await run(session);
        checkDeadline();
        return result;
      },
      {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        maxCommitTimeMS: DATABASE.queryTimeoutMs,
      },
    ),
  );
}
