import { log } from '../../config/logger.js';
import { randomUUID } from 'node:crypto';
import { EMAIL_STATUS } from '@library/shared';
import { models } from '../../config/models.js';
import { EMAIL, MESSAGES } from '../../config/settings.js';
import type { SendConfirmation } from './email.service.js';

function recipientPermanentlyRejected(error: unknown): boolean {
  return (
    error instanceof Error &&
    'command' in error &&
    error.command === EMAIL.recipientCommand &&
    'responseCode' in error &&
    typeof error.responseCode === 'number' &&
    error.responseCode >= 500 &&
    error.responseCode < 600
  );
}

export async function processNextEmail(
  send: SendConfirmation,
  now = new Date(),
): Promise<boolean> {
  const { orders, emailJobs } = models();
  const expired = {
    status: EMAIL_STATUS.processing,
    leaseUntil: { $lte: now },
  };
  const exhausted = await emailJobs.updateMany(
    { ...expired, attempts: { $gte: EMAIL.maxAttempts } },
    {
      $set: {
        status: EMAIL_STATUS.failed,
        lastErrorCode: EMAIL.errors.leaseExhausted,
      },
      $unset: { leaseUntil: '', leaseToken: '' },
    },
  );
  if (exhausted.modifiedCount)
    log('warn', MESSAGES.logs.emailLeaseExhausted, {
      count: exhausted.modifiedCount,
    });
  const leaseToken = randomUUID();
  const job = await emailJobs.findOneAndUpdate(
    {
      attempts: { $lt: EMAIL.maxAttempts },
      $or: [
        { status: EMAIL_STATUS.pending, nextAttemptAt: { $lte: now } },
        expired,
      ],
    },
    {
      $set: {
        status: EMAIL_STATUS.processing,
        leaseToken,
        leaseUntil: new Date(now.getTime() + EMAIL.leaseMs),
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after', sort: { nextAttemptAt: 1, _id: 1 } },
  );
  if (!job) return false;

  const owner = { _id: job._id, leaseToken };
  const clearLease = { leaseUntil: '', leaseToken: '' } as const;
  const order = await orders.findOne({ _id: job.orderId });
  if (!order) {
    await emailJobs.updateOne(owner, {
      $set: {
        status: EMAIL_STATUS.failed,
        lastErrorCode: EMAIL.errors.orderMissing,
      },
      $unset: clearLease,
    });
    log('warn', MESSAGES.logs.emailFailed, {
      jobId: job._id.toHexString(),
      reason: EMAIL.errors.orderMissing,
    });
    return true;
  }
  try {
    await send(order._id.toHexString(), job.recipient, order);
  } catch (error) {
    // A server or authentication failure can clear after configuration is fixed.
    const permanent = recipientPermanentlyRejected(error);
    const failed = permanent || job.attempts >= EMAIL.maxAttempts;
    const lastErrorCode = permanent
      ? EMAIL.errors.recipientRejected
      : EMAIL.errors.temporaryFailure;
    const retryDelay =
      EMAIL.retryBackoffMs[
        Math.min(job.attempts, EMAIL.retryBackoffMs.length) - 1
      ] ?? EMAIL.retryBackoffMs[0];
    const persisted = await emailJobs.updateOne(owner, {
      $set: {
        status: failed ? EMAIL_STATUS.failed : EMAIL_STATUS.pending,
        lastErrorCode,
        ...(!failed
          ? { nextAttemptAt: new Date(now.getTime() + retryDelay) }
          : {}),
      },
      $unset: clearLease,
    });
    log(
      'warn',
      persisted.matchedCount
        ? failed
          ? MESSAGES.logs.emailFailed
          : MESSAGES.logs.emailRetry
        : MESSAGES.logs.emailLeaseLost,
      {
        jobId: job._id.toHexString(),
        attempt: job.attempts,
        reason: lastErrorCode,
      },
    );
    return true;
  }
  // The lease token prevents a stale worker from overwriting a new claim.
  const persisted = await emailJobs.updateOne(owner, {
    $set: { status: EMAIL_STATUS.sent, sentAt: new Date() },
    $unset: { ...clearLease, lastErrorCode: '' },
  });
  if (!persisted.matchedCount)
    log('warn', MESSAGES.logs.emailLeaseLost, {
      jobId: job._id.toHexString(),
    });
  return true;
}
